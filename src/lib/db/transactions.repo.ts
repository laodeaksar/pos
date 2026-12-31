import Dexie from 'dexie';
import { evaluateOfflineSession } from '@/features/auth/auth.logic';
import {
  localDateLowerBoundUtcIso,
  localDateUpperBoundUtcIso,
} from '@/lib/date-range';
import { computeCashRounding } from '@/lib/cash-rounding';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  computePointsDiscountAmount,
  computePointsEarned,
  POINT_VALUE_RUPIAH,
} from '@/lib/loyalty';
import { expandBundle, type BundleExpansion } from './bundles.repo';
import {
  buildCreditCustomerRecord,
  enqueueCreditCustomerOutbox,
} from './credits.repo';
import { generateId, generateReceiptNumber, getOrCreateDeviceId, nowUtcIso } from '@/lib/ids';
import {
  calculateCartTotals,
  calculateCashChange,
  type DiscountType,
} from '@/lib/money';
import {
  hasPackUnit,
  isPackMultiple,
  resolvePackSalePrice,
  resolveProductSaleMode,
} from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { evaluateCartItemWholesale } from '@/lib/wholesale';
import { defaultCreditDueDate } from '@/lib/due-date';
import {
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  getPosDatabase,
  type PosDatabase,
} from './database';
import {
  buildSplitPaymentRecords,
  validateAndNormalizeSplitPayments,
  type SplitPaymentLegInput,
} from '@/features/pos/split-payment.logic';
import type {
  CreditCustomerRecord,
  CustomerCreditRecord,
  MemberRecord,
  PaymentMethod,
  PointLedgerRecord,
  ProductRecord,
  RefundRecord,
  SaleUnit,
  StockMovementRecord,
  StoreSettingsRecord,
  SyncStateRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
  TransactionStatus,
} from './schema';

export interface CheckoutItemInput {
  productId: string;
  quantity: number;
  saleUnit?: SaleUnit;
  discountType?: DiscountType;
  discountValue?: number;
  priceType?: 'retail' | 'wholesale';
}

export interface CheckoutBundleInput {
  bundleId: string;
  quantity: number;
}

export interface CompleteOfflineTransactionInput {
  items: CheckoutItemInput[];
  bundles?: CheckoutBundleInput[];
  transactionDiscountType?: DiscountType;
  transactionDiscountValue?: number;
  discountReason?: string;
  discountAuthorizedByAdmin?: boolean;
  stockOverrideApproved?: boolean;
  stockOverrideReason?: string;
  /** Produk yang disetujui Admin melewati stok; persetujuan per produk. */
  stockOverrideProductIds?: string[];
  paymentMethod: PaymentMethod;
  amountReceived?: number;
  paymentProofChecked?: boolean;
  paymentReference?: string;
  /** Member loyalitas terpilih (hanya saat fitur Member & Poin aktif). */
  memberId?: string | null;
  /** Poin yang ditukar menjadi potongan (1 poin = Rp100). */
  pointsRedeemed?: number;
  /**
   * Mode utang resmi (fitur customer_credit, status stabil): pelanggan dipilih atau
   * dibuat baru di pembayaran Kasir. Hanya dalam mode ini uang diterima
   * boleh kurang dari total; sisanya tercatat sebagai utang terpisah.
   */
  credit?: {
    customerId?: string | null;
    newCustomer?: { name: string; phone?: string | null } | null;
    note?: string;
  } | null;
  /**
   * Pembayaran campuran (fitur split_payment, status beta): 2–3 metode berbeda
   * yang jumlah `amountApplied`-nya persis sama dengan `grandTotal` (atau kurang
   * hanya saat mode utang resmi aktif).
   */
  splitPayments?: SplitPaymentLegInput[] | null;
  /** Catatan pesanan opsional (fitur cash_rounding_notes). */
  orderNote?: string | null;
  cashierId?: string;
  deviceId?: string;
}

export interface CompletedTransactionDetail {
  transaction: TransactionRecord;
  items: TransactionItemRecord[];
  movements: StockMovementRecord[];
  payments?: TransactionPaymentRecord[];
  refunds?: RefundRecord[];
  pointEntries?: PointLedgerRecord[];
  credit?: CustomerCreditRecord | null;
  creditCustomer?: CreditCustomerRecord | null;
}

export async function completeOfflineTransaction(
  input: CompleteOfflineTransactionInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CompletedTransactionDetail> {
  if (!input.items.length && !(input.bundles?.length)) {
    throw new Error('Keranjang masih kosong. Tambahkan produk terlebih dahulu.');
  }

  const pointsRedeemedInput = input.pointsRedeemed ?? 0;
  if (!Number.isSafeInteger(pointsRedeemedInput) || pointsRedeemedInput < 0) {
    throw new Error('Poin yang ditukar harus bilangan bulat minimal 0.');
  }
  if (pointsRedeemedInput > 0 && !input.memberId) {
    throw new Error('Pilih member terlebih dahulu untuk menukar poin.');
  }

  const isSplitRequest = Boolean(input.splitPayments && input.splitPayments.length > 0);
  if (!isSplitRequest && (input.paymentMethod === 'bank_transfer_manual' || input.paymentMethod === 'qris_manual')) {
    if (!input.paymentProofChecked) {
      throw new Error('Pastikan bukti pembayaran manual sudah diperiksa dan dicentang lunas.');
    }
  }

  const deviceId = input.deviceId ?? getOrCreateDeviceId();
  const now = nowUtcIso();
  const transactionId = generateId();
  const receiptNumber = generateReceiptNumber(deviceId, new Date(now));

  let savedTransaction!: TransactionRecord;
  let savedItems: TransactionItemRecord[] = [];
  let savedMovements: StockMovementRecord[] = [];
  let savedPayments: TransactionPaymentRecord[] = [];
  let savedPointEntries: PointLedgerRecord[] = [];
  let savedCredit: CustomerCreditRecord | null = null;
  let savedCreditCustomer: CreditCustomerRecord | null = null;

  try {
    await database.transaction(
      'rw',
      [
        database.products,
        database.bundles,
        database.members,
        database.point_ledger,
        database.credit_customers,
        database.customer_credits,
        database.cashier_shifts,
        database.settings,
        database.session_meta,
        database.transactions,
        database.transaction_items,
        database.transaction_payments,
        database.stock_movements,
        database.outbox,
        database.audit_logs,
        database.cart_draft,
        database.sync_state,
      ],
      async () => {
        const session = await database.session_meta.get('current');
        if (!session || session.is_authenticated === false) {
          throw new Error('Silakan masuk terlebih dahulu untuk mulai menggunakan layar kasir.');
        }
        {
          const sessionEval = evaluateOfflineSession(session);
          if (!sessionEval.canCreateTransactions) {
            throw new Error(
              sessionEval.message ??
                'Masa sesi offline telah berakhir. Silakan login ulang saat online sebelum membuat transaksi baru.',
            );
          }
        }

        const cashierId = input.cashierId ?? session?.last_user_id ?? DEFAULT_LOCAL_CASHIER_ID;
        const settings = await database.settings.get('default');

        // Shift kasir hanya mengaitkan transaksi saat saklar aktif dan
        // kasir punya shift terbuka. Selama mati (atau tanpa shift
        // terbuka) transaksi berjalan seperti MVP dengan shift_id null;
        // kasir tidak pernah terblokir hanya karena belum membuka shift.
        let shiftId: string | null = null;
        if (isFeatureEnabled(settings, 'cashier_shift')) {
          const openShifts = await database.cashier_shifts
            .where('[cashier_id+status]')
            .equals([cashierId, 'open'])
            .toArray();
          openShifts.sort((a, b) => b.opened_at.localeCompare(a.opened_at));
          shiftId = openShifts[0]?.id ?? null;
        }

        // Member & poin hanya berjalan saat saklar aktif; selama mati
        // logika poin ditolak di checkout, bukan hanya UI disembunyikan.
        const loyaltyEnabled = isFeatureEnabled(settings, 'loyalty');
        if ((input.memberId || pointsRedeemedInput > 0) && !loyaltyEnabled) {
          throw new Error('Fitur Member & Poin belum aktif di Pengaturan > Fitur.');
        }
        let member: MemberRecord | null = null;
        if (input.memberId) {
          const found = await database.members.get(input.memberId);
          if (!found || found.deleted_at !== null || !found.is_active) {
            throw new Error('Member yang dipilih sudah tidak tersedia atau dinonaktifkan.');
          }
          member = found;
        }

        // Utang pelanggan hanya berjalan saat saklar aktif; selama mati
        // logika utang ditolak di checkout, bukan hanya UI disembunyikan.
        const creditInput = input.credit ?? null;
        if (creditInput && !isFeatureEnabled(settings, 'customer_credit')) {
          throw new Error('Fitur Utang Pelanggan belum aktif di Pengaturan > Fitur.');
        }
        if (isSplitRequest && !isFeatureEnabled(settings, 'split_payment')) {
          throw new Error('Fitur Pembayaran Campuran belum aktif di Pengaturan > Fitur.');
        }
        let creditCustomer: CreditCustomerRecord | null = null;
        let creditCustomerIsNew = false;
        if (creditInput) {
          if (creditInput.customerId) {
            const found = await database.credit_customers.get(creditInput.customerId);
            if (!found || found.deleted_at !== null || !found.is_active) {
              throw new Error('Pelanggan utang yang dipilih sudah tidak tersedia.');
            }
            creditCustomer = found;
          } else if (creditInput.newCustomer?.name?.trim()) {
            creditCustomer = buildCreditCustomerRecord(creditInput.newCustomer, now);
            creditCustomerIsNew = true;
          } else {
            throw new Error('Pilih pelanggan atau isi nama pelanggan baru untuk transaksi utang.');
          }
        }

        const taxEnabled = settings?.tax_enabled ?? false;
        const taxRatePercent = settings?.tax_rate_percent ?? 0;

        // Paket bundle resmi (Admin yang mendefinisikan) diuraikan menjadi
        // item komponen; diskon paketnya bukan diskon bebas kasir.
        const bundleInputs = input.bundles ?? [];
        if (bundleInputs.length > 0 && !isFeatureEnabled(settings, 'bundle_promo')) {
          throw new Error('Fitur Promo Bundle belum aktif di Pengaturan > Fitur.');
        }
        const bundleRecords = [];
        for (const bundleInput of bundleInputs) {
          const bundle = await database.bundles.get(bundleInput.bundleId);
          if (!bundle || bundle.deleted_at !== null || !bundle.is_active) {
            throw new Error('Ada paket di keranjang yang sudah tidak tersedia.');
          }
          bundleRecords.push({ bundle, quantity: bundleInput.quantity });
        }

        const neededProductIds = new Set<string>([
          ...input.items.map((item) => item.productId),
          ...bundleRecords.flatMap(({ bundle }) => bundle.items.map((item) => item.product_id)),
        ]);
        const loadedProducts = new Map<string, ProductRecord>();
        for (const productId of neededProductIds) {
          const product = await database.products.get(productId);
          if (!product || product.deleted_at !== null || !product.is_active) {
            throw new Error('Ada produk di keranjang yang sudah tidak tersedia atau dinonaktifkan.');
          }
          loadedProducts.set(productId, product);
        }

        const bundleExpansions: BundleExpansion[] = bundleRecords.map(({ bundle, quantity }) =>
          expandBundle(bundle, quantity, loadedProducts),
        );
        const bundleDiscountTotal = bundleExpansions.reduce(
          (sum, expansion) => sum + expansion.discountTotal,
          0,
        );

        type EffectiveItem = CheckoutItemInput & { bundleId?: string; bundleName?: string };
        const effectiveItems: EffectiveItem[] = [
          ...input.items,
          ...bundleExpansions.flatMap((expansion) =>
            expansion.lines.map((line) => ({
              productId: line.product.id,
              quantity: line.quantity,
              discountType: 'nominal' as const,
              discountValue: line.discountAmount,
              bundleId: expansion.bundle.id,
              bundleName: expansion.bundle.name,
            })),
          ),
        ];

        // Gabungkan kuantitas per productId untuk validasi stok yang akurat
        const totalQtyByProduct = new Map<string, number>();
        for (const item of effectiveItems) {
          if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
            throw new Error('Jumlah item harus lebih dari 0.');
          }
          totalQtyByProduct.set(
            item.productId,
            (totalQtyByProduct.get(item.productId) ?? 0) + item.quantity,
          );
        }

        const insufficientList: string[] = [];
        const insufficientProductIds: string[] = [];
        for (const [productId, requestedQty] of totalQtyByProduct.entries()) {
          const product = loadedProducts.get(productId)!;
          if (requestedQty > product.stock_on_hand) {
            insufficientList.push(
              `${product.name} (stok ${product.stock_on_hand}, diminta ${requestedQty})`,
            );
            insufficientProductIds.push(productId);
          }
        }

        const isStockOverrideUsed = insufficientList.length > 0;
        if (isStockOverrideUsed) {
          const approvedIds = new Set(input.stockOverrideProductIds ?? []);
          const uncovered = insufficientProductIds.filter((id) => !approvedIds.has(id));
          if (
            !input.stockOverrideApproved ||
            !input.stockOverrideReason?.trim() ||
            uncovered.length > 0
          ) {
            throw new Error(
              `Stok tidak cukup untuk: ${insufficientList.join(', ')}. Diperlukan PIN Admin dan alasan pengecualian stok untuk setiap produk tersebut.`,
            );
          }
        }

        const wholesaleEnabled = isFeatureEnabled(settings, 'wholesale_price');

        interface ResolvedItemPricing {
          saleUnit: SaleUnit;
          packSize: number | null;
          packPrice: number | null;
          priceType: 'retail' | 'wholesale';
          discountType: DiscountType;
          discountValue: number;
          isOfficialPackDiscount: boolean;
        }

        const resolveItemPricing = (item: EffectiveItem): ResolvedItemPricing => {
          const prod = loadedProducts.get(item.productId)!;
          const baseUnit = productBaseUnit(prod);
          const containerLower = packContainerLabel(baseUnit).toLowerCase();

          if (!item.bundleId) {
            const effectiveSaleMode = resolveProductSaleMode(prod);
            if (effectiveSaleMode === 'unit_only' && item.saleUnit === 'pack') {
              throw new Error(
                `Produk ${prod.name} hanya dijual per ${baseUnit} (Satuan saja).`,
              );
            }
            if (effectiveSaleMode === 'pack_only' && hasPackUnit(prod.pack_size)) {
              if (item.saleUnit !== 'pack' || !isPackMultiple(item.quantity, prod.pack_size)) {
                throw new Error(
                  `Produk ${prod.name} hanya dijual per ${containerLower} (${prod.pack_size} ${baseUnit}).`,
                );
              }
            }
          }

          if (item.saleUnit === 'pack') {
            if (!hasPackUnit(prod.pack_size)) {
              throw new Error(
                `Produk ${prod.name} tidak memiliki isi per ${containerLower} (> 1) untuk dijual per ${containerLower}.`,
              );
            }
            if (!isPackMultiple(item.quantity, prod.pack_size)) {
              throw new Error(
                `Jumlah ${prod.name} (${item.quantity} ${baseUnit}) harus kelipatan isi per ${containerLower} (${prod.pack_size} ${baseUnit}).`,
              );
            }
          }

          const wholesaleEval = evaluateCartItemWholesale({
            wholesaleEnabled,
            saleUnit: item.saleUnit,
            quantity: item.quantity,
            product: prod,
          });

          if (item.priceType === 'wholesale' && !wholesaleEval.qualifies) {
            if (!wholesaleEnabled) {
              throw new Error(
                `Harga grosir ${prod.name} tidak tersedia. Aktifkan fitur Harga Grosir di Pengaturan > Fitur.`,
              );
            }
            if (item.saleUnit !== 'pack') {
              throw new Error(
                `Harga grosir ${prod.name} hanya berlaku untuk pembelian per ${containerLower}.`,
              );
            }
            if (!wholesaleEval.config.configured || wholesaleEval.config.wholesaleMinQty === null) {
              throw new Error(
                `Harga grosir atau batas minimum ${prod.name} belum diatur oleh Admin.`,
              );
            }
            if (!wholesaleEval.meetsMinQty) {
              throw new Error(
                `Harga grosir ${prod.name} minimal ${wholesaleEval.config.wholesaleMinQty} ${containerLower}.`,
              );
            }
            if (wholesaleEval.config.blockedByPurchaseCost) {
              throw new Error(
                `Harga grosir ${prod.name} dinonaktifkan karena kurang atau sama dengan harga beli per ${containerLower}.`,
              );
            }
            throw new Error(`Harga grosir ${prod.name} tidak memenuhi syarat.`);
          }

          const isWholesale = wholesaleEval.qualifies;
          const priceType: 'retail' | 'wholesale' = isWholesale ? 'wholesale' : 'retail';
          const saleUnit: SaleUnit = item.saleUnit === 'pack' ? 'pack' : 'pcs';
          const packSize =
            saleUnit === 'pack' && hasPackUnit(prod.pack_size) ? prod.pack_size : null;
          const packPrice =
            saleUnit === 'pack' && packSize !== null
              ? isWholesale && wholesaleEval.config.wholesalePrice !== null
                ? wholesaleEval.config.wholesalePrice
                : resolvePackSalePrice(prod.price, packSize, prod.pack_price)
              : null;

          const rawDiscountType: DiscountType = item.discountType ?? 'none';
          const rawDiscountValue = item.discountValue ?? 0;
          const isOfficialPackDiscountRaw =
            !item.bundleId &&
            saleUnit === 'pack' &&
            hasPackUnit(prod.pack_size) &&
            (prod.discount_percent ?? 0) > 0 &&
            rawDiscountType === 'percent' &&
            rawDiscountValue === prod.discount_percent;

          // Diskon kemasan otomatis produk tidak digabung dengan harga grosir.
          const discountType: DiscountType =
            isWholesale && isOfficialPackDiscountRaw ? 'none' : rawDiscountType;
          const discountValue = isWholesale && isOfficialPackDiscountRaw ? 0 : rawDiscountValue;

          return {
            saleUnit,
            packSize,
            packPrice,
            priceType,
            discountType,
            discountValue,
            isOfficialPackDiscount: !isWholesale && isOfficialPackDiscountRaw,
          };
        };

        const resolvedPackPricings = effectiveItems.map((item) => resolveItemPricing(item));

        const hasTxDiscount = Boolean(
          input.transactionDiscountType &&
            input.transactionDiscountType !== 'none' &&
            (input.transactionDiscountValue ?? 0) > 0,
        );
        let hasManualItemDiscount = false;
        let hasOfficialPackDiscount = false;
        for (let idx = 0; idx < effectiveItems.length; idx++) {
          const item = effectiveItems[idx]!;
          if (item.bundleId) continue;
          const pack = resolvedPackPricings[idx]!;
          const hasItemDiscount = pack.discountType !== 'none' && pack.discountValue > 0;
          if (!hasItemDiscount) continue;
          if (pack.isOfficialPackDiscount) {
            hasOfficialPackDiscount = true;
          } else {
            hasManualItemDiscount = true;
          }
        }
        const requiresAdminDiscountAuth = hasTxDiscount || hasManualItemDiscount;
        if (requiresAdminDiscountAuth && !input.discountAuthorizedByAdmin) {
          throw new Error('Diskon hanya dapat diberikan oleh Admin atau dengan PIN Admin.');
        }

        const totals = calculateCartTotals({
          items: effectiveItems.map((item, idx) => {
            const prod = loadedProducts.get(item.productId)!;
            const pack = resolvedPackPricings[idx]!;
            return {
              unitPrice: prod.price,
              quantity: item.quantity,
              discountType: pack.discountType,
              discountValue: pack.discountValue,
              packSize: pack.packSize,
              packPrice: pack.packPrice,
            };
          }),
          transactionDiscountType: input.transactionDiscountType,
          transactionDiscountValue: input.transactionDiscountValue,
          taxEnabled,
          taxRatePercent,
        });

        // Potongan poin resmi: 1 poin = Rp100, maksimal total sebelum
        // potongan poin dan tidak melebihi saldo member. Poin bertambah
        // 1 per Rp10.000 total bersih (grand_total akhir).
        const pointsDiscountAmount = computePointsDiscountAmount(pointsRedeemedInput);
        if (member && pointsRedeemedInput > member.points) {
          throw new Error(
            `Poin member tidak cukup. Saldo ${member.name} ${member.points} poin, diminta ${pointsRedeemedInput} poin.`,
          );
        }
        if (pointsDiscountAmount > totals.grandTotal) {
          throw new Error(
            `Potongan poin melebihi total belanja. Maksimal ${Math.floor(totals.grandTotal / POINT_VALUE_RUPIAH)} poin untuk transaksi ini.`,
          );
        }
        const grandTotal = totals.grandTotal - pointsDiscountAmount;
        const pointsEarned = member ? computePointsEarned(grandTotal) : 0;

        let effectivePaymentMethod: PaymentMethod = input.paymentMethod;
        let amountReceived = grandTotal;
        let changeAmount = 0;
        let creditAmount = 0;
        let isSplitPayment = false;
        let roundingAmount = 0;
        let paymentReference: string | null = input.paymentReference?.trim() || null;
        const cashRoundingNotesEnabled = isFeatureEnabled(settings, 'cash_rounding_notes');
        const normalizedOrderNote =
          cashRoundingNotesEnabled && input.orderNote?.trim()
            ? input.orderNote.trim().slice(0, 300)
            : null;

        if (isSplitRequest && input.splitPayments) {
          const normalizedSplit = validateAndNormalizeSplitPayments(
            input.splitPayments,
            grandTotal,
            { allowCreditRemainder: Boolean(creditInput) },
          );
          isSplitPayment = true;
          effectivePaymentMethod = normalizedSplit.primaryPaymentMethod;
          amountReceived = normalizedSplit.totalReceived;
          changeAmount = normalizedSplit.changeAmount;
          creditAmount = normalizedSplit.creditAmount;
          savedPayments = buildSplitPaymentRecords(
            normalizedSplit,
            transactionId,
            now,
            generateId,
          );
          const refs = normalizedSplit.legs
            .map((leg) => leg.paymentReference)
            .filter((val): val is string => Boolean(val));
          if (!paymentReference && refs.length > 0) {
            paymentReference = refs.join(' · ');
          }
        } else if (creditInput) {
          // Mode utang resmi: uang diterima wajib diisi untuk semua metode
          // dan harus kurang dari total; sisa persisnya menjadi utang.
          if (input.amountReceived === undefined) {
            throw new Error('Masukkan nominal uang diterima untuk transaksi utang.');
          }
          if (!Number.isSafeInteger(input.amountReceived) || input.amountReceived < 0) {
            throw new Error('Nominal uang diterima harus bilangan bulat minimal 0.');
          }
          if (input.amountReceived >= grandTotal) {
            throw new Error(
              'Uang diterima sudah mencapai total; selesaikan sebagai transaksi lunas tanpa utang.',
            );
          }
          amountReceived = input.amountReceived;
          changeAmount = 0;
          creditAmount = grandTotal - amountReceived;
        } else if (input.paymentMethod === 'cash') {
          if (input.amountReceived === undefined) {
            throw new Error('Masukkan nominal uang diterima untuk pembayaran tunai.');
          }
          const rounding = computeCashRounding(grandTotal, {
            enabled: cashRoundingNotesEnabled,
            paymentMethod: 'cash',
          });
          roundingAmount = rounding.roundingAmount;
          amountReceived = input.amountReceived;
          changeAmount = calculateCashChange(rounding.payableTotal, amountReceived);
        } else if (
          input.amountReceived !== undefined &&
          input.amountReceived < grandTotal
        ) {
          throw new Error('Nominal pembayaran manual kurang dari total transaksi.');
        }

        savedTransaction = {
          id: transactionId,
          receipt_number: receiptNumber,
          cashier_id: cashierId,
          device_id: deviceId,
          status: 'completed',
          subtotal: totals.grossSubtotal,
          // discount_total mencakup potongan poin agar total tetap dapat
          // dihitung ulang server; rinciannya di points_discount_amount.
          discount_total: totals.discountTotal + pointsDiscountAmount,
          tax_total: totals.taxTotal,
          grand_total: grandTotal,
          payment_method: effectivePaymentMethod,
          amount_received: amountReceived,
          change_amount: changeAmount,
          payment_reference: paymentReference,
          member_id: member?.id ?? null,
          member_name_snapshot: member?.name ?? null,
          points_redeemed: pointsRedeemedInput,
          points_discount_amount: pointsDiscountAmount,
          points_earned: pointsEarned,
          credit_customer_id: creditCustomer?.id ?? null,
          credit_customer_name_snapshot: creditCustomer?.name ?? null,
          credit_amount: creditAmount,
          shift_id: shiftId,
          ...(isSplitPayment ? { is_split_payment: true } : {}),
          ...(roundingAmount !== 0 ? { rounding_amount: roundingAmount } : {}),
          ...(normalizedOrderNote ? { order_note: normalizedOrderNote } : {}),
          sync_status: 'pending',
          created_at: now,
          synced_at: null,
        };

        savedItems = effectiveItems.map((item, idx) => {
          const prod = loadedProducts.get(item.productId)!;
          const lineCalc = totals.lineResults[idx]!;
          const pack = resolvedPackPricings[idx]!;
          return {
            id: generateId(),
            transaction_id: transactionId,
            product_id: prod.id,
            product_name_snapshot: prod.name,
            sku_snapshot: prod.sku,
            unit_price_snapshot: prod.price,
            sale_unit: pack.saleUnit,
            base_unit_snapshot: productBaseUnit(prod),
            pack_size_snapshot: pack.packSize,
            pack_price_snapshot: pack.packPrice,
            price_type: pack.priceType,
            bundle_id: item.bundleId ?? null,
            quantity: item.quantity,
            discount_amount: lineCalc.discountAmount,
            line_total: lineCalc.lineTotal,
          };
        });

        savedMovements = [];
        for (const [productId, requestedQty] of totalQtyByProduct.entries()) {
          const prod = loadedProducts.get(productId)!;
          const nextStock = Math.round((prod.stock_on_hand - requestedQty) * 1000) / 1000;
          const usedOverrideForThisProduct = nextStock < 0;

          await database.products.update(productId, {
            stock_on_hand: nextStock,
            updated_at: now,
          });

          const movement: StockMovementRecord = {
            id: generateId(),
            product_id: productId,
            delta: -requestedQty,
            balance_after: nextStock,
            reason: usedOverrideForThisProduct ? 'override_sale' : 'sale',
            transaction_id: transactionId,
            actor_id: usedOverrideForThisProduct ? DEFAULT_LOCAL_ADMIN_ID : cashierId,
            note: usedOverrideForThisProduct
              ? `Override stok: ${input.stockOverrideReason?.trim()}`
              : `Penjualan ${receiptNumber}`,
            created_at: now,
            sync_status: 'pending',
          };
          savedMovements.push(movement);
        }

        await database.transactions.add(savedTransaction);
        await database.transaction_items.bulkAdd(savedItems);
        if (savedPayments.length > 0) {
          await database.transaction_payments.bulkAdd(savedPayments);
        }
        await database.stock_movements.bulkAdd(savedMovements);

        savedCredit = null;
        savedCreditCustomer = creditCustomer;
        if (creditCustomer && creditAmount > 0) {
          if (creditCustomerIsNew) {
            await database.credit_customers.add(creditCustomer);
            // Pelanggan baru diantrekan sebelum transaksi (prioritas outbox)
            // agar server mengenal pelanggan saat memverifikasi utang.
            await enqueueCreditCustomerOutbox(database, creditCustomer, 'create', now);
          }
          savedCredit = {
            id: generateId(),
            customer_id: creditCustomer.id,
            customer_name_snapshot: creditCustomer.name,
            transaction_id: transactionId,
            source: 'transaction',
            principal_amount: creditAmount,
            outstanding_amount: creditAmount,
            status: 'unpaid',
            due_date: defaultCreditDueDate(),
            note: creditInput?.note?.trim() || `Utang transaksi ${receiptNumber}`,
            created_by: cashierId,
            version: 1,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          };
          await database.customer_credits.add(savedCredit);
          await database.audit_logs.add({
            id: generateId(),
            action: 'credit_recorded',
            actor_id: cashierId,
            entity_type: 'customer_credit',
            entity_id: savedCredit.id,
            reason: `Utang transaksi ${receiptNumber} untuk ${creditCustomer.name}`,
            metadata: {
              customer_id: creditCustomer.id,
              transaction_id: transactionId,
              principal_amount: creditAmount,
              amount_received: amountReceived,
              grand_total: grandTotal,
            },
            created_at: now,
          });
        }

        savedPointEntries = [];
        if (member) {
          let balance = member.points;
          if (pointsRedeemedInput > 0) {
            balance -= pointsRedeemedInput;
            savedPointEntries.push({
              id: generateId(),
              member_id: member.id,
              delta: -pointsRedeemedInput,
              balance_after: balance,
              reason: 'redeem',
              transaction_id: transactionId,
              refund_id: null,
              actor_id: cashierId,
              note: `Tukar poin ${receiptNumber}`,
              created_at: now,
              sync_status: 'pending',
            });
          }
          if (pointsEarned > 0) {
            balance += pointsEarned;
            savedPointEntries.push({
              id: generateId(),
              member_id: member.id,
              delta: pointsEarned,
              balance_after: balance,
              reason: 'earn',
              transaction_id: transactionId,
              refund_id: null,
              actor_id: cashierId,
              note: `Poin belanja ${receiptNumber}`,
              created_at: now,
              sync_status: 'pending',
            });
          }
          if (savedPointEntries.length > 0) {
            await database.point_ledger.bulkAdd(savedPointEntries);
            // Saldo berubah tanpa menaikkan version definisi member
            // (version khusus CRUD Admin, seperti stok pada produk).
            await database.members.update(member.id, { points: balance, updated_at: now });
          }
          if (pointsDiscountAmount > 0) {
            await database.audit_logs.add({
              id: generateId(),
              action: 'discount_applied',
              actor_id: cashierId,
              entity_type: 'transaction',
              entity_id: transactionId,
              reason: `Potongan poin member ${member.name}: ${pointsRedeemedInput} poin`,
              metadata: {
                member_id: member.id,
                points_redeemed: pointsRedeemedInput,
                points_discount_amount: pointsDiscountAmount,
                receipt_number: receiptNumber,
              },
              created_at: now,
            });
          }
        }

        if (bundleDiscountTotal > 0) {
          await database.audit_logs.add({
            id: generateId(),
            action: 'discount_applied',
            actor_id: cashierId,
            entity_type: 'transaction',
            entity_id: transactionId,
            reason: `Diskon paket resmi: ${bundleExpansions.map((e) => `${e.bundle.name} x${e.quantity}`).join(', ')}`,
            metadata: {
              bundle_discount_total: bundleDiscountTotal,
              bundles: bundleExpansions.map((e) => ({
                bundle_id: e.bundle.id,
                name: e.bundle.name,
                quantity: e.quantity,
                package_total: e.packageTotal,
              })),
              receipt_number: receiptNumber,
            },
            created_at: now,
          });
        }

        if (requiresAdminDiscountAuth) {
          await database.audit_logs.add({
            id: generateId(),
            action: 'discount_applied',
            actor_id: DEFAULT_LOCAL_ADMIN_ID,
            entity_type: 'transaction',
            entity_id: transactionId,
            reason: input.discountReason?.trim() || 'Diskon disetujui Admin',
            metadata: {
              discount_total: totals.discountTotal,
              receipt_number: receiptNumber,
            },
            created_at: now,
          });
        } else if (hasOfficialPackDiscount) {
          await database.audit_logs.add({
            id: generateId(),
            action: 'discount_applied',
            actor_id: cashierId,
            entity_type: 'transaction',
            entity_id: transactionId,
            reason: 'Diskon pack resmi produk',
            metadata: {
              discount_total: totals.discountTotal,
              receipt_number: receiptNumber,
            },
            created_at: now,
          });
        }

        if (isStockOverrideUsed) {
          await database.audit_logs.add({
            id: generateId(),
            action: 'stock_override',
            actor_id: DEFAULT_LOCAL_ADMIN_ID,
            entity_type: 'transaction',
            entity_id: transactionId,
            reason: input.stockOverrideReason!.trim(),
            metadata: {
              affected_products: insufficientList,
              affected_product_ids: insufficientProductIds,
              receipt_number: receiptNumber,
            },
            created_at: now,
          });
        }

        await database.outbox.add({
          id: generateId(),
          entity_type: 'transaction',
          entity_id: transactionId,
          operation: 'create',
          payload: {
            transaction: savedTransaction,
            items: savedItems,
            ...(savedPayments.length > 0 ? { payments: savedPayments } : {}),
            stock_movements: savedMovements,
            point_entries: savedPointEntries,
            // Utang transaksi masuk atomik bersama transaksi (pola poin)
            // agar server dapat memverifikasi pembayaran sebagian resmi.
            credit: savedCredit,
          },
          idempotency_key: transactionId,
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: now,
          status: 'pending',
        });

        await database.cart_draft.delete('active');

        const pendingCount = await database.outbox.where('status').equals('pending').count();
        await database.sync_state.update('current', { pending_count: pendingCount });
      },
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'QuotaExceededError') {
        throw new Error(
          'Penyimpanan perangkat hampir penuh sehingga transaksi tidak dapat disimpan. Hubungi Admin untuk membuat cadangan data.',
        );
      }
      throw error;
    }
    throw new Error('Gagal menyimpan transaksi lokal. Transaksi dibatalkan agar data tetap aman.');
  }

  return {
    transaction: savedTransaction,
    items: savedItems,
    movements: savedMovements,
    payments: savedPayments,
    refunds: [],
    pointEntries: savedPointEntries,
    credit: savedCredit,
    creditCustomer: savedCreditCustomer,
  };
}

export async function getTransactionDetail(
  transactionId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<CompletedTransactionDetail | null> {
  const transaction = await database.transactions.get(transactionId);
  if (!transaction) return null;
  const [items, movements, payments, refundsRaw, pointEntries] = await Promise.all([
    database.transaction_items.where('transaction_id').equals(transactionId).toArray(),
    database.stock_movements.where('transaction_id').equals(transactionId).toArray(),
    transaction.is_split_payment
      ? database.transaction_payments.where('transaction_id').equals(transactionId).toArray()
      : Promise.resolve([]),
    database.refunds.where('transaction_id').equals(transactionId).toArray(),
    database.point_ledger.where('transaction_id').equals(transactionId).toArray(),
  ]);
  const refunds = refundsRaw.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const credits = await database.customer_credits
    .where('transaction_id')
    .equals(transactionId)
    .toArray();
  return {
    transaction,
    items,
    movements,
    payments,
    refunds,
    credit: credits.find((credit) => credit.deleted_at === null) ?? credits[0] ?? null,
    pointEntries: pointEntries.sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

export async function listRecentTransactions(
  limit = 20,
  database: PosDatabase = getPosDatabase(),
): Promise<TransactionRecord[]> {
  const rows = await database.transactions.orderBy('created_at').reverse().limit(limit).toArray();
  return rows;
}

export async function getStoreSettings(
  database: PosDatabase = getPosDatabase(),
): Promise<StoreSettingsRecord | undefined> {
  return database.settings.get('default');
}

export async function getSyncStateSummary(
  database: PosDatabase = getPosDatabase(),
): Promise<SyncStateRecord> {
  const [pendingCount, existing] = await Promise.all([
    database.outbox.where('status').anyOf(['pending', 'sending', 'failed']).count(),
    database.sync_state.get('current'),
  ]);
  return {
    id: 'current',
    last_synced_at: existing?.last_synced_at ?? null,
    server_cursor: existing?.server_cursor ?? null,
    pending_count: pendingCount,
    last_error: existing?.last_error ?? null,
  };
}

export interface LocalHistorySnapshot {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
}

export interface HistoryDateRangeFilter {
  /** Tanggal lokal awal (inklusif) `YYYY-MM-DD`. */
  startDateKey?: string;
  /** Tanggal lokal akhir (inklusif) `YYYY-MM-DD`. */
  endDateKey?: string;
  paymentMethod?: PaymentMethod;
  status?: TransactionStatus;
}

async function fetchSnapshotChildrenForTransactions(
  transactions: TransactionRecord[],
  database: PosDatabase,
): Promise<LocalHistorySnapshot> {
  if (transactions.length === 0) {
    return { transactions: [], items: [], refunds: [] };
  }
  const txIds = transactions.map((tx) => tx.id);
  const [items, refundsRaw] = await Promise.all([
    database.transaction_items.where('transaction_id').anyOf(txIds).toArray(),
    database.refunds.where('transaction_id').anyOf(txIds).toArray(),
  ]);
  const refunds = refundsRaw.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { transactions, items, refunds };
}

/**
 * Membaca snapshot transaksi beserta item & refund menggunakan indeks Dexie
 * (`created_at`, `[payment_method+created_at]`, `[status+created_at]`, dan
 * `transaction_id`) tanpa full-table scan pada tabel `transaction_items` atau `refunds`.
 */
export async function listHistorySnapshotByDateRange(
  filter: HistoryDateRangeFilter = {},
  database: PosDatabase = getPosDatabase(),
): Promise<LocalHistorySnapshot> {
  const lowerBound = filter.startDateKey
    ? localDateLowerBoundUtcIso(filter.startDateKey)
    : Dexie.minKey;
  const hasUpperDate = Boolean(filter.endDateKey);
  const upperBound = filter.endDateKey
    ? localDateUpperBoundUtcIso(filter.endDateKey)
    : Dexie.maxKey;
  const includeUpper = !hasUpperDate;

  let transactions: TransactionRecord[];
  if (filter.paymentMethod) {
    transactions = await database.transactions
      .where('[payment_method+created_at]')
      .between([filter.paymentMethod, lowerBound], [filter.paymentMethod, upperBound], true, includeUpper)
      .reverse()
      .toArray();
    if (filter.status) {
      transactions = transactions.filter((tx) => tx.status === filter.status);
    }
  } else if (filter.status) {
    transactions = await database.transactions
      .where('[status+created_at]')
      .between([filter.status, lowerBound], [filter.status, upperBound], true, includeUpper)
      .reverse()
      .toArray();
  } else if (filter.startDateKey || filter.endDateKey) {
    transactions = await database.transactions
      .where('created_at')
      .between(lowerBound, upperBound, true, includeUpper)
      .reverse()
      .toArray();
  } else {
    transactions = await database.transactions.orderBy('created_at').reverse().toArray();
  }

  return fetchSnapshotChildrenForTransactions(transactions, database);
}

/**
 * Membaca snapshot transaksi hanya untuk himpunan ID hasil pencarian terindeks
 * (`*search_terms`), sehingga mode "Semua Hari" + cari juga bebas full-table scan.
 */
export async function listHistorySnapshotByTransactionIds(
  transactionIds: Iterable<string>,
  filter: Pick<HistoryDateRangeFilter, 'paymentMethod' | 'status'> = {},
  database: PosDatabase = getPosDatabase(),
): Promise<LocalHistorySnapshot> {
  const ids = Array.from(new Set(transactionIds));
  if (ids.length === 0) {
    return { transactions: [], items: [], refunds: [] };
  }
  const fetched = await database.transactions.bulkGet(ids);
  const transactions = fetched
    .filter((tx): tx is TransactionRecord => {
      if (!tx) return false;
      if (filter.paymentMethod && tx.payment_method !== filter.paymentMethod) return false;
      if (filter.status && tx.status !== filter.status) return false;
      return true;
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return fetchSnapshotChildrenForTransactions(transactions, database);
}

export async function listLocalHistorySnapshot(
  database: PosDatabase = getPosDatabase(),
): Promise<LocalHistorySnapshot> {
  const [transactions, items, refunds] = await Promise.all([
    database.transactions.orderBy('created_at').reverse().toArray(),
    database.transaction_items.toArray(),
    database.refunds.orderBy('created_at').reverse().toArray(),
  ]);
  return { transactions, items, refunds };
}
