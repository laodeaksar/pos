import { assertRolePermission } from '@/features/auth/auth.logic';
import { generateId, nowUtcIso } from '@/lib/ids';
import { assertNonNegativeRupiah } from '@/lib/money';
import {
  formatProductSaleModeLabel,
  hasPackUnit,
  normalizeProductSaleMode,
} from '@/lib/pack';
import { normalizeAndValidateProductWholesale } from '@/lib/wholesale';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import { normalizeBaseUnit, packContainerLabel } from '@/lib/unit';
import type {
  BaseUnit,
  ProductRecord,
  ProductSaleMode,
  StockMovementRecord,
  UserRole,
} from './schema';

export interface CreateProductInput {
  sku: string;
  barcode?: string | null;
  name: string;
  category_id: string | null;
  price: number;
  wholesale_price?: number | null;
  wholesale_min_qty?: number | null;
  base_unit?: BaseUnit;
  pack_size?: number | null;
  pack_price?: number | null;
  sale_mode?: ProductSaleMode;
  discount_percent?: number | null;
  initial_stock: number;
  low_stock_threshold: number;
  expiry_date?: string | null;
  is_active?: boolean;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface UpdateProductInput {
  sku: string;
  barcode?: string | null;
  name: string;
  category_id: string | null;
  price: number;
  wholesale_price?: number | null;
  wholesale_min_qty?: number | null;
  base_unit?: BaseUnit;
  pack_size?: number | null;
  pack_price?: number | null;
  sale_mode?: ProductSaleMode;
  discount_percent?: number | null;
  low_stock_threshold: number;
  expiry_date?: string | null;
  is_active: boolean;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface AdjustStockInput {
  product_id: string;
  delta: number;
  note: string;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface UpdateProductDiscountInput {
  product_id: string;
  discount_percent: number | null;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface UpdateProductBarcodeInput {
  product_id: string;
  barcode: string | null;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface UpdateProductExpiryInput {
  product_id: string;
  expiry_date: string | null;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface UpdateProductWholesaleInput {
  product_id: string;
  wholesale_price: number | null;
  wholesale_min_qty: number | null;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface UpdateProductUnitSaleInput {
  product_id: string;
  sale_mode: ProductSaleMode;
  pack_size: number | null;
  pack_price: number | null;
  actor_id?: string;
  actor_role?: UserRole;
}

export function normalizeProductDiscountPercent(
  value: number | null | undefined,
): number | null {
  if (value === null || value === undefined || value === 0) {
    return null;
  }
  if (!Number.isSafeInteger(value) || value < 0 || value > 100) {
    throw new Error('Diskon produk harus berupa bilangan bulat antara 0 sampai 100 persen.');
  }
  return value;
}

async function resolveActorRole(
  explicitRole: UserRole | undefined,
  database: PosDatabase,
): Promise<UserRole> {
  if (explicitRole) return explicitRole;
  const session = await database.session_meta.get('current');
  return session?.is_authenticated ? session.last_user_role : 'cashier';
}

export async function listProducts(
  options?: { includeInactive?: boolean; includeDeleted?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord[]> {
  const all = await database.products.toArray();
  return all
    .filter(
      (p) =>
        (options?.includeDeleted ? true : p.deleted_at === null) &&
        (options?.includeInactive ? true : p.is_active),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function findProductByCode(
  code: string,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord | undefined> {
  const trimmed = code.trim();
  if (!trimmed) return undefined;

  const isSellable = (p: ProductRecord | undefined): p is ProductRecord =>
    Boolean(p && p.deleted_at === null && p.is_active);

  const byExactBarcode = await database.products.where('barcode').equals(trimmed).toArray();
  const activeBarcodeMatch = byExactBarcode.find(isSellable);
  if (activeBarcodeMatch) return activeBarcodeMatch;

  const bySku = await database.products.where('sku').equalsIgnoreCase(trimmed).first();
  if (isSellable(bySku)) return bySku;

  const byCaseInsensitiveBarcode = await database.products
    .where('barcode')
    .equalsIgnoreCase(trimmed)
    .toArray();
  return byCaseInsensitiveBarcode.find(isSellable);
}

export async function createProduct(
  input: CreateProductInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(actorRole, 'products:manage', 'Akses ditolak: hanya Admin yang dapat menambah produk.');

  const sku = input.sku.trim().toUpperCase();
  const barcode = input.barcode?.trim() ? input.barcode.trim() : null;
  const name = input.name.trim();

  if (!sku) throw new Error('Kode produk (SKU) wajib diisi.');
  if (!name) throw new Error('Nama produk wajib diisi.');
  assertNonNegativeRupiah(input.price, 'Harga jual');
  const normalizedBaseUnit = normalizeBaseUnit(input.base_unit);
  const normalizedPackSize = hasPackUnit(input.pack_size)
    ? input.pack_size
    : input.pack_size != null && !Number.isSafeInteger(input.pack_size)
      ? (() => {
          throw new Error('Isi per kemasan harus bilangan bulat lebih dari 1.');
        })()
      : (input.pack_size ?? null);
  const normalizedPackPrice =
    hasPackUnit(normalizedPackSize) && input.pack_price != null
      ? assertNonNegativeRupiah(input.pack_price, 'Harga per pack')
      : null;
  const normalizedWholesale = normalizeAndValidateProductWholesale({
    packSize: normalizedPackSize,
    wholesalePrice: input.wholesale_price,
    wholesaleMinQty: input.wholesale_min_qty,
    lastPurchaseCost: null,
    baseUnit: normalizedBaseUnit,
  });

  if (!Number.isFinite(input.initial_stock) || input.initial_stock < 0) {
    throw new Error('Stok awal harus angka 0 atau lebih.');
  }
  if (!Number.isSafeInteger(input.low_stock_threshold) || input.low_stock_threshold < 0) {
    throw new Error('Batas stok menipis harus bilangan bulat 0 atau lebih.');
  }

  const now = nowUtcIso();
  const id = generateId();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;

  const normalizedDiscountPercent = hasPackUnit(normalizedPackSize)
    ? normalizeProductDiscountPercent(input.discount_percent)
    : null;

  const product: ProductRecord = {
    id,
    sku,
    barcode,
    name,
    category_id: input.category_id,
    price: input.price,
    wholesale_price: normalizedWholesale.wholesale_price,
    wholesale_min_qty: normalizedWholesale.wholesale_min_qty,
    base_unit: normalizedBaseUnit,
    pack_size: normalizedPackSize,
    pack_price: normalizedPackPrice,
    sale_mode: hasPackUnit(normalizedPackSize)
      ? normalizeProductSaleMode(input.sale_mode)
      : 'unit_only',
    discount_percent: normalizedDiscountPercent,
    last_purchase_cost: null,
    stock_on_hand: input.initial_stock,
    low_stock_threshold: input.low_stock_threshold,
    expiry_date:
      input.expiry_date && /^\d{4}-\d{2}-\d{2}$/.test(input.expiry_date.trim())
        ? input.expiry_date.trim()
        : null,
    is_active: input.is_active ?? true,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

  await database.transaction(
    'rw',
    [database.products, database.stock_movements, database.outbox, database.sync_state],
    async () => {
      const [existingBySku, existingByBarcode] = await Promise.all([
        database.products.where('sku').equalsIgnoreCase(sku).first(),
        barcode ? database.products.where('barcode').equals(barcode).toArray() : Promise.resolve([]),
      ]);
      if (existingBySku) {
        throw new Error(`Kode SKU "${sku}" sudah digunakan produk lain.`);
      }
      if (barcode && existingByBarcode.some((p) => p.deleted_at === null)) {
        throw new Error(`Barcode "${barcode}" sudah digunakan produk lain.`);
      }

      await database.products.add(product);

      await database.outbox.add({
        id: generateId(),
        entity_type: 'product',
        entity_id: id,
        operation: 'create',
        payload: { ...product },
        idempotency_key: `product:create:${id}:v1`,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      if (input.initial_stock > 0) {
        const movementId = generateId();
        const movement: StockMovementRecord = {
          id: movementId,
          product_id: id,
          delta: input.initial_stock,
          balance_after: input.initial_stock,
          reason: 'initial',
          transaction_id: null,
          actor_id: actorId,
          note: 'Stok awal produk baru',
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

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return product;
}

export async function updateProduct(
  id: string,
  input: UpdateProductInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengubah data atau harga produk.',
  );

  const sku = input.sku.trim().toUpperCase();
  const barcodeProvided = input.barcode !== undefined;
  const requestedBarcode = input.barcode?.trim() ? input.barcode.trim() : null;
  const name = input.name.trim();

  if (!sku) throw new Error('Kode produk (SKU) wajib diisi.');
  if (!name) throw new Error('Nama produk wajib diisi.');
  assertNonNegativeRupiah(input.price, 'Harga jual');
  if (input.wholesale_price != null) {
    assertNonNegativeRupiah(input.wholesale_price, 'Harga grosir');
  }
  if (input.pack_price != null) {
    assertNonNegativeRupiah(input.pack_price, 'Harga per pack');
  }
  if (!Number.isSafeInteger(input.low_stock_threshold) || input.low_stock_threshold < 0) {
    throw new Error('Batas stok menipis harus bilangan bulat 0 atau lebih.');
  }

  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  let updated!: ProductRecord;

  await database.transaction(
    'rw',
    [database.products, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }

      const nextBarcode = barcodeProvided ? requestedBarcode : current.barcode;
      const [existingBySku, existingByBarcode] = await Promise.all([
        database.products.where('sku').equalsIgnoreCase(sku).toArray(),
        nextBarcode
          ? database.products.where('barcode').equals(nextBarcode).toArray()
          : Promise.resolve([]),
      ]);
      if (existingBySku.some((p) => p.id !== id)) {
        throw new Error(`Kode SKU "${sku}" sudah digunakan produk lain.`);
      }
      if (nextBarcode && existingByBarcode.some((p) => p.id !== id && p.deleted_at === null)) {
        throw new Error(`Barcode "${nextBarcode}" sudah digunakan produk lain.`);
      }

      const nextBaseUnit = normalizeBaseUnit(input.base_unit ?? current.base_unit);
      const nextPackSize =
        input.pack_size === undefined ? (current.pack_size ?? null) : input.pack_size;
      if (nextPackSize !== null && !Number.isSafeInteger(nextPackSize)) {
        throw new Error('Isi per kemasan harus bilangan bulat lebih dari 1.');
      }
      const rawNextPackPrice =
        input.pack_price === undefined ? (current.pack_price ?? null) : input.pack_price;
      const nextPackPrice = hasPackUnit(nextPackSize) ? rawNextPackPrice : null;
      const rawNextDiscountPercent =
        input.discount_percent === undefined
          ? (current.discount_percent ?? null)
          : normalizeProductDiscountPercent(input.discount_percent);
      const nextDiscountPercent = hasPackUnit(nextPackSize) ? rawNextDiscountPercent : null;

      const rawNextWholesalePrice =
        input.wholesale_price === undefined
          ? (current.wholesale_price ?? null)
          : input.wholesale_price;
      const rawNextWholesaleMinQty =
        input.wholesale_min_qty === undefined
          ? (current.wholesale_min_qty ?? null)
          : input.wholesale_min_qty;
      const packSizeChanged =
        input.pack_size !== undefined && input.pack_size !== (current.pack_size ?? null);
      const wholesaleTouched =
        input.wholesale_price !== undefined ||
        input.wholesale_min_qty !== undefined ||
        packSizeChanged;
      const normalizedWholesale = !hasPackUnit(nextPackSize)
        ? { wholesale_price: null, wholesale_min_qty: null }
        : wholesaleTouched
          ? normalizeAndValidateProductWholesale({
              packSize: nextPackSize,
              wholesalePrice: rawNextWholesalePrice,
              wholesaleMinQty: rawNextWholesaleMinQty,
              lastPurchaseCost: current.last_purchase_cost ?? null,
              baseUnit: nextBaseUnit,
            })
          : {
              wholesale_price: rawNextWholesalePrice,
              wholesale_min_qty: rawNextWholesaleMinQty,
            };

      const nextVersion = await resolveNextEntityVersion(
        database,
        'product',
        id,
        current.version,
      );
      updated = {
        ...current,
        sku,
        barcode: nextBarcode,
        name,
        category_id: input.category_id,
        price: input.price,
        wholesale_price: normalizedWholesale.wholesale_price,
        wholesale_min_qty: normalizedWholesale.wholesale_min_qty,
        base_unit: nextBaseUnit,
        pack_size: nextPackSize,
        pack_price: nextPackPrice,
        sale_mode: !hasPackUnit(nextPackSize)
          ? 'unit_only'
          : input.sale_mode !== undefined
            ? normalizeProductSaleMode(input.sale_mode)
            : normalizeProductSaleMode(current.sale_mode),
        discount_percent: nextDiscountPercent,
        low_stock_threshold: input.low_stock_threshold,
        expiry_date:
          input.expiry_date === undefined
            ? (current.expiry_date ?? null)
            : input.expiry_date && /^\d{4}-\d{2}-\d{2}$/.test(input.expiry_date.trim())
              ? input.expiry_date.trim()
              : null,
        is_active: input.is_active,
        version: nextVersion,
        updated_at: now,
      };

      await database.products.put(updated);

      if (current.price !== updated.price) {
        await database.audit_logs.add({
          id: generateId(),
          action: 'price_changed',
          actor_id: actorId,
          entity_type: 'product',
          entity_id: id,
          reason: `Harga diubah dari Rp${current.price} menjadi Rp${updated.price}`,
          metadata: { previous_price: current.price, next_price: updated.price },
          created_at: now,
        });
      }

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `product:update:${id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'product',
        entity_id: id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export async function softDeleteProduct(
  id: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<void> {
  const effectiveRole = await resolveActorRole(actorRole, database);
  assertRolePermission(effectiveRole, 'products:manage', 'Akses ditolak: hanya Admin yang dapat menghapus produk.');

  const now = nowUtcIso();

  await database.transaction('rw', [database.products, database.outbox, database.sync_state], async () => {
    const current = await database.products.get(id);
    if (!current || current.deleted_at !== null) {
      throw new Error('Produk tidak ditemukan.');
    }

    const nextVersion = await resolveNextEntityVersion(
      database,
      'product',
      id,
      current.version,
    );
    const next: ProductRecord = {
      ...current,
      is_active: false,
      version: nextVersion,
      updated_at: now,
      deleted_at: now,
    };

    await database.products.put(next);
    const outboxId = generateId();
    const idempotencyKey = await resolveUniqueIdempotencyKey(
      database,
      `product:delete:${id}:v${next.version}`,
      outboxId,
    );
    await database.outbox.add({
      id: outboxId,
      entity_type: 'product',
      entity_id: id,
      operation: 'delete',
      payload: { ...next },
      idempotency_key: idempotencyKey,
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: now,
      status: 'pending',
    });

    const pendingCount = await database.outbox.where('status').equals('pending').count();
    await database.sync_state.update('current', { pending_count: pendingCount });
  });
}

export interface FillMissingPurchaseCostInput {
  product_id: string;
  /** Harga beli per satuan dasar, bilangan bulat Rupiah lebih dari 0. */
  purchase_cost: number;
  actor_id?: string;
  actor_role?: UserRole;
}

export interface FillMissingPurchaseCostsInput {
  items: Array<{
    product_id: string;
    purchase_cost: number;
  }>;
  actor_id?: string;
  actor_role?: UserRole;
}

/**
 * Mengisi harga beli beberapa produk sekaligus yang belum punya harga beli
 * (dari Modal Kelengkapan HPP di Akuntansi Lengkap) dalam satu transaksi
 * IndexedDB yang atomik: jika ada satu produk gagal validasi, seluruh batch
 * dibatalkan tanpa perubahan sebagian.
 */
export async function fillMissingPurchaseCosts(
  input: FillMissingPurchaseCostsInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord[]> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengisi harga beli produk.',
  );
  if (input.items.length === 0) {
    throw new Error('Pilih dan isi minimal satu produk terlebih dahulu.');
  }

  const seenIds = new Set<string>();
  for (const item of input.items) {
    if (seenIds.has(item.product_id)) {
      throw new Error('Produk yang sama tidak boleh dikirim lebih dari sekali dalam satu simpanan.');
    }
    seenIds.add(item.product_id);
    if (!Number.isSafeInteger(item.purchase_cost) || item.purchase_cost <= 0) {
      throw new Error('Harga beli harus bilangan bulat Rupiah lebih dari 0.');
    }
  }

  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  const updatedList: ProductRecord[] = [];

  await database.transaction(
    'rw',
    [database.products, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      // Validasi seluruh produk terlebih dahulu sebelum menulis satu pun.
      const resolved: Array<{ current: ProductRecord; purchase_cost: number }> = [];
      for (const item of input.items) {
        const current = await database.products.get(item.product_id);
        if (!current || current.deleted_at !== null) {
          throw new Error('Produk tidak ditemukan.');
        }
        if (current.last_purchase_cost !== null && current.last_purchase_cost !== undefined) {
          throw new Error(
            `Harga beli ${current.name} sudah tercatat. Harga beli berikutnya dicatat lewat pembelian supplier.`,
          );
        }
        resolved.push({ current, purchase_cost: item.purchase_cost });
      }

      for (const { current, purchase_cost } of resolved) {
        const nextVersion = await resolveNextEntityVersion(
          database,
          'product',
          current.id,
          current.version,
        );
        const updated: ProductRecord = {
          ...current,
          last_purchase_cost: purchase_cost,
          version: nextVersion,
          updated_at: now,
        };
        await database.products.put(updated);

        await database.audit_logs.add({
          id: generateId(),
          action: 'price_changed',
          actor_id: actorId,
          entity_type: 'product',
          entity_id: current.id,
          reason: `Harga beli ${current.name} diisi dari daftar Kelengkapan HPP: Rp${purchase_cost} per satuan dasar`,
          metadata: {
            kind: 'purchase_cost_filled',
            previous_purchase_cost: null,
            next_purchase_cost: purchase_cost,
          },
          created_at: now,
        });

        const outboxId = generateId();
        const idempotencyKey = await resolveUniqueIdempotencyKey(
          database,
          `product:update:${current.id}:v${updated.version}`,
          outboxId,
        );
        await database.outbox.add({
          id: outboxId,
          entity_type: 'product',
          entity_id: current.id,
          operation: 'update',
          payload: { ...updated },
          idempotency_key: idempotencyKey,
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: now,
          status: 'pending',
        });

        updatedList.push(updated);
      }

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updatedList;
}

/**
 * Mengisi harga beli produk yang belum punya harga beli sama sekali
 * (jalan pintas dari daftar Kelengkapan HPP di Akuntansi Lengkap).
 * Hanya Admin dan hanya saat masih kosong: harga beli yang sudah
 * tercatat hanya berubah lewat pembelian supplier tercatat, supaya
 * riwayat pembelian tetap menjadi sumber kebenarannya. Stok dan
 * transaksi lama tidak diubah.
 */
export async function fillMissingPurchaseCost(
  input: FillMissingPurchaseCostInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const [updated] = await fillMissingPurchaseCosts(
    {
      items: [{ product_id: input.product_id, purchase_cost: input.purchase_cost }],
      actor_id: input.actor_id,
      actor_role: input.actor_role,
    },
    database,
  );
  if (!updated) {
    throw new Error('Produk tidak ditemukan.');
  }
  return updated;
}

export async function adjustProductStock(
  input: AdjustStockInput,
  database: PosDatabase = getPosDatabase(),
): Promise<{ product: ProductRecord; movement: StockMovementRecord }> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'stock:adjust',
    'Akses ditolak: hanya Admin yang dapat mengubah stok manual.',
  );

  if (!Number.isFinite(input.delta) || input.delta === 0) {
    throw new Error('Perubahan stok harus angka dan tidak boleh 0.');
  }
  const note = input.note.trim();
  if (!note) {
    throw new Error('Alasan penyesuaian stok wajib diisi.');
  }

  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  let updatedProduct!: ProductRecord;
  let movement!: StockMovementRecord;

  await database.transaction(
    'rw',
    [database.products, database.stock_movements, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(input.product_id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }

      const nextBalance = Math.round((current.stock_on_hand + input.delta) * 1000) / 1000;
      if (nextBalance < 0) {
        throw new Error(
          `Stok tidak boleh menjadi negatif. Stok saat ini ${current.stock_on_hand}, pengurangan diminta ${Math.abs(input.delta)}.`,
        );
      }

      updatedProduct = {
        ...current,
        stock_on_hand: nextBalance,
        updated_at: now,
      };
      await database.products.put(updatedProduct);

      const movementId = generateId();
      movement = {
        id: movementId,
        product_id: current.id,
        delta: input.delta,
        balance_after: nextBalance,
        reason: 'adjustment',
        transaction_id: null,
        actor_id: actorId,
        note,
        created_at: now,
        sync_status: 'pending',
      };
      await database.stock_movements.add(movement);

      await database.audit_logs.add({
        id: generateId(),
        action: 'manual_stock_adjustment',
        actor_id: actorId,
        entity_type: 'product',
        entity_id: current.id,
        reason: note,
        metadata: {
          delta: input.delta,
          previous_stock: current.stock_on_hand,
          balance_after: nextBalance,
        },
        created_at: now,
      });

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

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return { product: updatedProduct, movement };
}

export async function updateProductDiscount(
  input: UpdateProductDiscountInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengatur diskon produk.',
  );

  const nextDiscountPercent = normalizeProductDiscountPercent(input.discount_percent);
  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  let updated!: ProductRecord;

  await database.transaction(
    'rw',
    [database.products, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(input.product_id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }

      if (nextDiscountPercent !== null && !hasPackUnit(current.pack_size)) {
        throw new Error('Diskon hanya berlaku untuk produk yang memiliki Isi per Pack lebih dari 1.');
      }

      const previousDiscountPercent = normalizeProductDiscountPercent(current.discount_percent);
      if (previousDiscountPercent === nextDiscountPercent) {
        updated = current;
        return;
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        'product',
        current.id,
        current.version,
      );
      updated = {
        ...current,
        discount_percent: nextDiscountPercent,
        version: nextVersion,
        updated_at: now,
      };

      await database.products.put(updated);

      const reason =
        nextDiscountPercent === null
          ? `Diskon pack "${current.name}" dihapus (sebelumnya ${previousDiscountPercent ?? 0}%)`
          : `Diskon pack "${current.name}" diatur dari ${previousDiscountPercent ?? 0}% menjadi ${nextDiscountPercent}%`;

      await database.audit_logs.add({
        id: generateId(),
        action: 'discount_applied',
        actor_id: actorId,
        entity_type: 'product',
        entity_id: current.id,
        reason,
        metadata: {
          previous_discount_percent: previousDiscountPercent,
          next_discount_percent: nextDiscountPercent,
        },
        created_at: now,
      });

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `product:update:${current.id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'product',
        entity_id: current.id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export async function updateProductBarcode(
  input: UpdateProductBarcodeInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengatur barcode produk.',
  );

  const trimmed = input.barcode?.trim() ?? '';
  if (trimmed.length > 64) {
    throw new Error('Barcode maksimal 64 karakter.');
  }
  const nextBarcode = trimmed ? trimmed : null;
  const now = nowUtcIso();
  let updated!: ProductRecord;

  await database.transaction(
    'rw',
    [database.products, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(input.product_id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }

      if (nextBarcode) {
        const existingByBarcode = await database.products
          .where('barcode')
          .equals(nextBarcode)
          .toArray();
        if (existingByBarcode.some((p) => p.id !== current.id && p.deleted_at === null)) {
          throw new Error(`Barcode "${nextBarcode}" sudah digunakan produk lain.`);
        }
      }

      const previousBarcode = current.barcode?.trim() || null;
      if (previousBarcode === nextBarcode) {
        updated = current;
        return;
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        'product',
        current.id,
        current.version,
      );
      updated = {
        ...current,
        barcode: nextBarcode,
        version: nextVersion,
        updated_at: now,
      };

      await database.products.put(updated);

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `product:update:${current.id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'product',
        entity_id: current.id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export async function updateProductExpiry(
  input: UpdateProductExpiryInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengatur tanggal kedaluwarsa produk.',
  );

  const trimmed = input.expiry_date?.trim() ?? '';
  if (trimmed && !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error('Format tanggal kedaluwarsa harus YYYY-MM-DD.');
  }
  const nextExpiry = trimmed ? trimmed : null;
  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  let updated!: ProductRecord;

  await database.transaction(
    'rw',
    [database.products, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(input.product_id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }

      const previousExpiry = current.expiry_date?.trim() || null;
      if (previousExpiry === nextExpiry) {
        updated = current;
        return;
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        'product',
        current.id,
        current.version,
      );
      updated = {
        ...current,
        expiry_date: nextExpiry,
        version: nextVersion,
        updated_at: now,
      };

      await database.products.put(updated);

      const reason =
        nextExpiry === null
          ? `Tanggal kedaluwarsa "${current.name}" dihapus (sebelumnya ${previousExpiry})`
          : previousExpiry
            ? `Tanggal kedaluwarsa "${current.name}" diubah dari ${previousExpiry} menjadi ${nextExpiry}`
            : `Tanggal kedaluwarsa "${current.name}" diatur menjadi ${nextExpiry}`;

      await database.audit_logs.add({
        id: generateId(),
        action: 'product_expiry_updated',
        actor_id: actorId,
        entity_type: 'product',
        entity_id: current.id,
        reason,
        metadata: {
          previous_expiry_date: previousExpiry,
          next_expiry_date: nextExpiry,
        },
        created_at: now,
      });

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `product:update:${current.id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'product',
        entity_id: current.id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export async function updateProductWholesale(
  input: UpdateProductWholesaleInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengatur harga grosir produk.',
  );

  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  let updated!: ProductRecord;

  await database.transaction(
    'rw',
    [database.products, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(input.product_id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }
      if (!hasPackUnit(current.pack_size)) {
        const container = packContainerLabel(normalizeBaseUnit(current.base_unit));
        throw new Error(
          `Atur Isi per ${container} lebih dari 1 terlebih dahulu di menu Penjualan Unit / Satuan.`,
        );
      }

      if (input.wholesale_price != null) {
        assertNonNegativeRupiah(input.wholesale_price, 'Harga grosir');
      }

      const normalized = normalizeAndValidateProductWholesale({
        packSize: current.pack_size,
        wholesalePrice: input.wholesale_price,
        wholesaleMinQty: input.wholesale_min_qty,
        lastPurchaseCost: current.last_purchase_cost ?? null,
        baseUnit: normalizeBaseUnit(current.base_unit),
      });

      const prevPrice = current.wholesale_price ?? null;
      const prevMin = current.wholesale_min_qty ?? null;
      if (
        prevPrice === normalized.wholesale_price &&
        prevMin === normalized.wholesale_min_qty
      ) {
        updated = current;
        return;
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        'product',
        current.id,
        current.version,
      );
      updated = {
        ...current,
        wholesale_price: normalized.wholesale_price,
        wholesale_min_qty: normalized.wholesale_min_qty,
        version: nextVersion,
        updated_at: now,
      };
      await database.products.put(updated);

      const containerLower = packContainerLabel(normalizeBaseUnit(current.base_unit)).toLowerCase();
      const reason =
        normalized.wholesale_price === null
          ? `Harga grosir "${current.name}" dihapus`
          : `Harga grosir "${current.name}" diatur menjadi Rp${normalized.wholesale_price}/${containerLower} (min. ${normalized.wholesale_min_qty} ${containerLower})`;

      await database.audit_logs.add({
        id: generateId(),
        action: 'product_wholesale_updated',
        actor_id: actorId,
        entity_type: 'product',
        entity_id: current.id,
        reason,
        metadata: {
          previous_wholesale_price: prevPrice,
          previous_wholesale_min_qty: prevMin,
          next_wholesale_price: normalized.wholesale_price,
          next_wholesale_min_qty: normalized.wholesale_min_qty,
        },
        created_at: now,
      });

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `product:update:${current.id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'product',
        entity_id: current.id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export async function updateProductUnitSale(
  input: UpdateProductUnitSaleInput,
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord> {
  const actorRole = await resolveActorRole(input.actor_role, database);
  assertRolePermission(
    actorRole,
    'products:manage',
    'Akses ditolak: hanya Admin yang dapat mengatur mode penjualan produk.',
  );

  const requestedMode = normalizeProductSaleMode(input.sale_mode);
  const rawPackSize =
    input.pack_size === null || input.pack_size === undefined ? null : input.pack_size;
  if (rawPackSize !== null && (!Number.isSafeInteger(rawPackSize) || rawPackSize <= 1 || rawPackSize > 10000)) {
    throw new Error('Isi per kemasan harus bilangan bulat antara 2 sampai 10.000.');
  }
  if (input.pack_price !== null && input.pack_price !== undefined) {
    assertNonNegativeRupiah(input.pack_price, 'Harga per kemasan');
  }

  const now = nowUtcIso();
  const actorId = input.actor_id ?? DEFAULT_LOCAL_ADMIN_ID;
  let updated!: ProductRecord;

  await database.transaction(
    'rw',
    [database.products, database.audit_logs, database.outbox, database.sync_state],
    async () => {
      const current = await database.products.get(input.product_id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Produk tidak ditemukan.');
      }

      const baseUnit = normalizeBaseUnit(current.base_unit);
      const container = packContainerLabel(baseUnit);
      const nextPackSize = rawPackSize;

      if (requestedMode !== 'unit_only' && !hasPackUnit(nextPackSize)) {
        throw new Error(
          `Isi per ${container} wajib lebih dari 1 untuk mode ${formatProductSaleModeLabel(requestedMode, baseUnit)}.`,
        );
      }

      const nextMode: ProductSaleMode = hasPackUnit(nextPackSize) ? requestedMode : 'unit_only';
      const nextPackPrice = hasPackUnit(nextPackSize) ? (input.pack_price ?? null) : null;
      const nextDiscountPercent = hasPackUnit(nextPackSize)
        ? normalizeProductDiscountPercent(current.discount_percent)
        : null;
      const normalizedWholesale = !hasPackUnit(nextPackSize)
        ? { wholesale_price: null, wholesale_min_qty: null }
        : {
            wholesale_price: current.wholesale_price ?? null,
            wholesale_min_qty: current.wholesale_min_qty ?? null,
          };

      const prevMode = normalizeProductSaleMode(current.sale_mode);
      const prevPackSize = current.pack_size ?? null;
      const prevPackPrice = current.pack_price ?? null;

      if (
        prevMode === nextMode &&
        prevPackSize === nextPackSize &&
        prevPackPrice === nextPackPrice &&
        (current.discount_percent ?? null) === nextDiscountPercent &&
        (current.wholesale_price ?? null) === normalizedWholesale.wholesale_price &&
        (current.wholesale_min_qty ?? null) === normalizedWholesale.wholesale_min_qty
      ) {
        updated = current;
        return;
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        'product',
        current.id,
        current.version,
      );
      updated = {
        ...current,
        sale_mode: nextMode,
        pack_size: nextPackSize,
        pack_price: nextPackPrice,
        discount_percent: nextDiscountPercent,
        wholesale_price: normalizedWholesale.wholesale_price,
        wholesale_min_qty: normalizedWholesale.wholesale_min_qty,
        version: nextVersion,
        updated_at: now,
      };
      await database.products.put(updated);

      const modeLabel = formatProductSaleModeLabel(nextMode, baseUnit);
      const packSummary = hasPackUnit(nextPackSize)
        ? ` (1 ${container.toLowerCase()} = ${nextPackSize} ${baseUnit}${nextPackPrice != null ? `, Rp${nextPackPrice}` : ', harga otomatis'})`
        : '';

      await database.audit_logs.add({
        id: generateId(),
        action: 'product_sale_mode_updated',
        actor_id: actorId,
        entity_type: 'product',
        entity_id: current.id,
        reason: `Mode penjualan "${current.name}" diatur ke ${modeLabel}${packSummary}`,
        metadata: {
          previous_sale_mode: prevMode,
          previous_pack_size: prevPackSize,
          previous_pack_price: prevPackPrice,
          next_sale_mode: nextMode,
          next_pack_size: nextPackSize,
          next_pack_price: nextPackPrice,
        },
        created_at: now,
      });

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `product:update:${current.id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'product',
        entity_id: current.id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export async function listStockMovementsByProduct(
  productId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<StockMovementRecord[]> {
  const rows = await database.stock_movements.where('product_id').equals(productId).toArray();
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}
