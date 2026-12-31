import { assertRolePermission } from '@/features/auth/auth.logic';
import type { ProductCsvParsedItem } from '@/features/products/product-csv.logic';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { hasPackUnit, normalizeProductSaleMode, resolveProductSaleMode } from '@/lib/pack';
import { normalizeAndValidateProductWholesale } from '@/lib/wholesale';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type {
  CategoryRecord,
  OutboxRecord,
  ProductRecord,
  StockMovementRecord,
  UserRole,
} from './schema';

export interface ApplyProductCsvImportResult {
  createdCount: number;
  updatedCount: number;
  createdCategoriesCount: number;
  skippedErrorCount: number;
}

/**
 * Menerapkan baris hasil pratinjau CSV secara atomik di IndexedDB.
 * - Khusus Admin & wajib saklar `product_csv_import_export` aktif.
 * - Kategori baru yang disebutkan di kolom `category` dibuat otomatis.
 * - Produk baru dengan stok > 0 langsung membuat `stock_movements` alasan `initial`.
 * - Produk lama diperbarui metadata/harganya (stok lama tidak ditimpa diam-diam lewat CSV;
 *   koreksi stok massal dilakukan lewat fitur Stok Opname).
 * - Seluruh perubahan diantrekan ke outbox dan dicatat di audit log.
 */
export async function applyProductCsvImport(
  items: ProductCsvParsedItem[],
  options: { actor_id?: string; actor_role?: UserRole } = {},
  database: PosDatabase = getPosDatabase(),
): Promise<ApplyProductCsvImportResult> {
  const session = await database.session_meta.get('current');
  const actorRole: UserRole =
    options.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengimpor produk CSV.',
  );

  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'product_csv_import_export')) {
    throw new Error('Fitur Impor & Ekspor CSV belum aktif di Pengaturan > Fitur.');
  }

  const validItems = items.filter((item) => item.action === 'create' || item.action === 'update');
  const skippedErrorCount = items.filter((item) => item.action === 'error').length;
  if (validItems.length === 0) {
    throw new Error('Tidak ada baris produk valid untuk diimpor.');
  }

  const actorId = options.actor_id ?? session?.last_user_id ?? DEFAULT_LOCAL_ADMIN_ID;
  const now = nowUtcIso();
  let createdCount = 0;
  let updatedCount = 0;
  let createdCategoriesCount = 0;

  await database.transaction(
    'rw',
    [
      database.categories,
      database.products,
      database.stock_movements,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const existingCategories = await database.categories.toArray();
      const categoryByName = new Map<string, CategoryRecord>();
      for (const cat of existingCategories) {
        if (cat.deleted_at === null) {
          categoryByName.set(cat.name.trim().toLowerCase(), cat);
        }
      }

      const resolveCategoryId = async (categoryName: string, fallbackId: string | null) => {
        if (fallbackId) return fallbackId;
        const trimmed = categoryName.trim();
        if (!trimmed) return null;
        const key = trimmed.toLowerCase();
        const found = categoryByName.get(key);
        if (found) return found.id;

        const newCat: CategoryRecord = {
          id: generateId(),
          name: trimmed,
          is_active: true,
          version: 1,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        };
        await database.categories.add(newCat);
        categoryByName.set(key, newCat);
        createdCategoriesCount++;
        const catOutbox: OutboxRecord = {
          id: generateId(),
          entity_type: 'category',
          entity_id: newCat.id,
          operation: 'create',
          payload: { ...newCat },
          idempotency_key: `category:create:${newCat.id}:v1`,
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: now,
          status: 'pending',
        };
        await database.outbox.add(catOutbox);
        return newCat.id;
      };

      const existingProducts = await database.products.toArray();
      const productById = new Map(existingProducts.map((p) => [p.id, p]));
      const productBySku = new Map(existingProducts.map((p) => [p.sku.toLowerCase(), p]));

      for (const item of validItems) {
        const categoryId = await resolveCategoryId(item.categoryName, item.categoryId);
        const existing =
          (item.existingProductId ? productById.get(item.existingProductId) : undefined) ??
          productBySku.get(item.sku.toLowerCase());

        const validPack = hasPackUnit(item.packSize);
        const normalizedPackSize = validPack ? item.packSize : null;
        const normalizedPackPrice = validPack ? item.packPrice : null;
        const normalizedDiscountPercent =
          validPack && item.discountPercent != null && item.discountPercent > 0
            ? item.discountPercent
            : null;
        const normalizedSaleMode = resolveProductSaleMode({
          pack_size: normalizedPackSize,
          sale_mode: normalizeProductSaleMode(item.saleMode),
        });
        const normalizedWholesale = validPack
          ? normalizeAndValidateProductWholesale({
              packSize: normalizedPackSize,
              wholesalePrice: item.wholesalePrice,
              wholesaleMinQty: item.wholesaleMinQty,
              lastPurchaseCost: existing?.last_purchase_cost ?? null,
              baseUnit: item.baseUnit,
            })
          : { wholesale_price: null, wholesale_min_qty: null };

        if (existing) {
          const nextVersion = await resolveNextEntityVersion(
            database,
            'product',
            existing.id,
            existing.version,
          );
          const updated: ProductRecord = {
            ...existing,
            barcode: item.barcode,
            name: item.name,
            category_id: categoryId ?? existing.category_id,
            price: item.price,
            wholesale_price: normalizedWholesale.wholesale_price,
            wholesale_min_qty: normalizedWholesale.wholesale_min_qty,
            base_unit: item.baseUnit,
            pack_size: normalizedPackSize,
            pack_price: normalizedPackPrice,
            sale_mode: normalizedSaleMode,
            discount_percent: normalizedDiscountPercent,
            low_stock_threshold: item.lowStockThreshold,
            is_active: item.isActive,
            deleted_at: null,
            version: nextVersion,
            updated_at: now,
          };
          await database.products.put(updated);
          productById.set(updated.id, updated);
          productBySku.set(updated.sku.toLowerCase(), updated);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `product:update:${updated.id}:v${updated.version}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'product',
            entity_id: updated.id,
            operation: 'update',
            payload: { ...updated },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
          updatedCount++;
        } else {
          const newProduct: ProductRecord = {
            id: generateId(),
            sku: item.sku,
            barcode: item.barcode,
            name: item.name,
            category_id: categoryId,
            price: item.price,
            wholesale_price: normalizedWholesale.wholesale_price,
            wholesale_min_qty: normalizedWholesale.wholesale_min_qty,
            base_unit: item.baseUnit,
            pack_size: normalizedPackSize,
            pack_price: normalizedPackPrice,
            sale_mode: normalizedSaleMode,
            discount_percent: normalizedDiscountPercent,
            last_purchase_cost: null,
            stock_on_hand: item.stockOnHand,
            low_stock_threshold: item.lowStockThreshold,
            is_active: item.isActive,
            version: 1,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          };
          await database.products.add(newProduct);
          productById.set(newProduct.id, newProduct);
          productBySku.set(newProduct.sku.toLowerCase(), newProduct);

          await database.outbox.add({
            id: generateId(),
            entity_type: 'product',
            entity_id: newProduct.id,
            operation: 'create',
            payload: { ...newProduct },
            idempotency_key: `product:create:${newProduct.id}:v1`,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });

          if (newProduct.stock_on_hand > 0) {
            const movementId = generateId();
            const movement: StockMovementRecord = {
              id: movementId,
              product_id: newProduct.id,
              delta: newProduct.stock_on_hand,
              balance_after: newProduct.stock_on_hand,
              reason: 'initial',
              transaction_id: null,
              actor_id: actorId,
              note: 'Stok awal dari impor CSV produk',
              created_at: now,
              sync_status: 'pending',
            };
            await database.stock_movements.add(movement);
            await database.outbox.add({
              id: generateId(),
              entity_type: 'stock_movement',
              entity_id: movementId,
              operation: 'create',
              payload: { ...movement },
              idempotency_key: movementId,
              attempt_count: 0,
              last_error: null,
              next_retry_at: null,
              created_at: now,
              status: 'pending',
            });
          }
          createdCount++;
        }
      }

      await database.audit_logs.add({
        id: generateId(),
        action: 'product_csv_imported',
        actor_id: actorId,
        entity_type: 'product',
        entity_id: 'bulk_csv',
        reason: `Impor CSV: ${createdCount} produk baru, ${updatedCount} diperbarui, ${skippedErrorCount} baris dilewati`,
        metadata: {
          created_count: createdCount,
          updated_count: updatedCount,
          created_categories_count: createdCategoriesCount,
          skipped_error_count: skippedErrorCount,
        },
        created_at: now,
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return {
    createdCount,
    updatedCount,
    createdCategoriesCount,
    skippedErrorCount,
  };
}
