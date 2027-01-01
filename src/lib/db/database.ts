import Dexie, { type EntityTable } from 'dexie';
import { generateId, nowUtcIso } from '@/lib/ids';
import {
  buildBundleSearchTerms,
  buildCategorySearchTerms,
  buildCreditCustomerSearchTerms,
  buildCustomerCreditSearchTerms,
  buildJournalEntrySearchTerms,
  buildMemberSearchTerms,
  buildProductSearchTerms,
  buildSupplierPurchaseSearchTerms,
  buildSupplierSearchTerms,
  buildTransactionItemSearchTerms,
  buildTransactionSearchTerms,
  stripSearchTerms,
  stripSearchTermsDeep,
} from '@/lib/search-index';
import type {
  AuditLogRecord,
  BundleRecord,
  CartDraftRecord,
  CashDrawerMovementRecord,
  CashierShiftRecord,
  JournalEntryRecord,
  CategoryRecord,
  CreditCustomerRecord,
  CreditPaymentRecord,
  CustomerCreditRecord,
  DailyExpenseRecord,
  MemberRecord,
  PointLedgerRecord,
  OutboxRecord,
  ProductRecord,
  RefundRecord,
  SessionMetaRecord,
  StockMovementRecord,
  StockOpnameItemRecord,
  StockOpnameSessionRecord,
  StoreSettingsRecord,
  SupplierPaymentRecord,
  SupplierPurchaseItemRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  SupplierReturnItemRecord,
  SupplierReturnRecord,
  SyncConflictRecord,
  SyncStateRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
  UserCacheRecord,
} from './schema';

export class PosDatabase extends Dexie {
  categories!: EntityTable<CategoryRecord, 'id'>;
  products!: EntityTable<ProductRecord, 'id'>;
  stock_movements!: EntityTable<StockMovementRecord, 'id'>;
  transactions!: EntityTable<TransactionRecord, 'id'>;
  transaction_items!: EntityTable<TransactionItemRecord, 'id'>;
  refunds!: EntityTable<RefundRecord, 'id'>;
  outbox!: EntityTable<OutboxRecord, 'id'>;
  settings!: EntityTable<StoreSettingsRecord, 'id'>;
  users_cache!: EntityTable<UserCacheRecord, 'id'>;
  session_meta!: EntityTable<SessionMetaRecord, 'id'>;
  sync_state!: EntityTable<SyncStateRecord, 'id'>;
  sync_conflicts!: EntityTable<SyncConflictRecord, 'id'>;
  audit_logs!: EntityTable<AuditLogRecord, 'id'>;
  cart_draft!: EntityTable<CartDraftRecord, 'id'>;
  bundles!: EntityTable<BundleRecord, 'id'>;
  members!: EntityTable<MemberRecord, 'id'>;
  point_ledger!: EntityTable<PointLedgerRecord, 'id'>;
  credit_customers!: EntityTable<CreditCustomerRecord, 'id'>;
  customer_credits!: EntityTable<CustomerCreditRecord, 'id'>;
  credit_payments!: EntityTable<CreditPaymentRecord, 'id'>;
  suppliers!: EntityTable<SupplierRecord, 'id'>;
  supplier_purchases!: EntityTable<SupplierPurchaseRecord, 'id'>;
  supplier_purchase_items!: EntityTable<SupplierPurchaseItemRecord, 'id'>;
  supplier_payments!: EntityTable<SupplierPaymentRecord, 'id'>;
  supplier_returns!: EntityTable<SupplierReturnRecord, 'id'>;
  supplier_return_items!: EntityTable<SupplierReturnItemRecord, 'id'>;
  cashier_shifts!: EntityTable<CashierShiftRecord, 'id'>;
  journal_entries!: EntityTable<JournalEntryRecord, 'id'>;
  stock_opname_sessions!: EntityTable<StockOpnameSessionRecord, 'id'>;
  stock_opname_items!: EntityTable<StockOpnameItemRecord, 'id'>;
  cash_drawer_movements!: EntityTable<CashDrawerMovementRecord, 'id'>;
  transaction_payments!: EntityTable<TransactionPaymentRecord, 'id'>;
  daily_expenses!: EntityTable<DailyExpenseRecord, 'id'>;

  constructor(name = 'pos_kasir_offline_db') {
    super(name);

    this.version(1).stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
      transactions: 'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
    });

    // Migrasi non-destruktif v2: seluruh transaksi, outbox, dan stok lama tetap utuh
    this.version(2)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
      })
      .upgrade(async (tx) => {
        const currentSession = await tx.table('session_meta').get('current');
        if (currentSession) {
          await tx.table('session_meta').put({
            ...currentSession,
            is_authenticated: currentSession.is_authenticated ?? true,
            auth_mode: currentSession.auth_mode ?? 'local_offline',
            last_unlocked_at: currentSession.last_unlocked_at ?? null,
          });
        }
      });

    // Migrasi non-destruktif v3: menambahkan tabel sync_conflicts tanpa menyentuh transaksi/outbox lama
    this.version(3).stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
    });

    // Migrasi v4 (Fase 1): akun lokal bawaan lama wajib membuat PIN baru lewat login online.
    // Transaksi, stok, dan outbox lama tidak disentuh.
    this.version(4)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
      })
      .upgrade(async (tx) => {
        const legacyIds = new Set(['local-admin-001', 'local-cashier-001']);
        const users = await tx.table('users_cache').toArray();
        for (const user of users) {
          if (legacyIds.has(user.id)) {
            await tx.table('users_cache').update(user.id, { pin_must_change: true });
          }
        }
        const session = await tx.table('session_meta').get('current');
        if (session && legacyIds.has(session.last_user_id)) {
          await tx.table('session_meta').update('current', {
            is_authenticated: false,
            pin_must_change: true,
            last_unlocked_at: null,
          });
        }
      });

    // Migrasi v5: saklar fitur masa depan pada pengaturan toko.
    // Record lama tanpa feature_flags dibaca sebagai semua fitur mati.
    this.version(5)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
      })
      .upgrade(async (tx) => {
        const settings = await tx.table('settings').get('default');
        if (settings && settings.feature_flags === undefined) {
          await tx.table('settings').update('default', { feature_flags: {} });
        }
      });

    // Migrasi v6: harga grosir opsional per produk (fitur beta).
    // Produk lama mendapat wholesale_price null; transaksi/outbox utuh.
    this.version(6)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
      })
      .upgrade(async (tx) => {
        const products = await tx.table('products').toArray();
        for (const product of products) {
          if (product.wholesale_price === undefined) {
            await tx.table('products').update(product.id, { wholesale_price: null });
          }
        }
      });

    // Migrasi v7: tabel paket promo bundle (fitur beta). Data lama utuh.
    this.version(7).stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
      });

    // Migrasi v8: member + riwayat poin loyalitas (fitur beta).
    // Non-destruktif: seluruh data lama termasuk transaksi/outbox utuh.
    this.version(8).stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
        members: 'id, name, phone, is_active, deleted_at, updated_at',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      });

    // Migrasi v9: pelanggan utang + utang + pembayaran cicilan (fitur beta).
    // Non-destruktif: seluruh data lama termasuk transaksi/outbox utuh.
    this.version(9).stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
        members: 'id, name, phone, is_active, deleted_at, updated_at',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
        customer_credits:
          'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
        credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
      });

    // Migrasi v10: supplier + pembelian + item + pembayaran utang
    // supplier (fitur beta). Non-destruktif: data lama utuh, produk lama
    // mendapat last_purchase_cost null (belum pernah dibeli tercatat).
    this.version(10)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements:
          'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
        members: 'id, name, phone, is_active, deleted_at, updated_at',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
        customer_credits:
          'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
        credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
        suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
        supplier_purchases:
          'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
        supplier_purchase_items: 'id, purchase_id, product_id',
        supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
      })
      .upgrade(async (tx) => {
        const products = await tx.table('products').toArray();
        for (const product of products) {
          if (product.last_purchase_cost === undefined) {
            await tx.table('products').update(product.id, { last_purchase_cost: null });
          }
        }
      });

    // Migrasi v11: shift kasir (fitur beta). Non-destruktif: data lama
    // utuh, transaksi lama mendapat shift_id null (tanpa shift, seperti
    // MVP) dan tabel cashier_shifts mulai kosong.
    this.version(11)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements:
          'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
        members: 'id, name, phone, is_active, deleted_at, updated_at',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
        customer_credits:
          'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
        credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
        suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
        supplier_purchases:
          'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
        supplier_purchase_items: 'id, purchase_id, product_id',
        supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
        cashier_shifts: 'id, cashier_id, status, sync_status, opened_at, updated_at',
      })
      .upgrade(async (tx) => {
        const transactions = await tx.table('transactions').toArray();
        for (const transaction of transactions) {
          if (transaction.shift_id === undefined) {
            await tx.table('transactions').update(transaction.id, { shift_id: null });
          }
        }
      });

    // Migrasi v12: jurnal manual akuntansi (fitur beta). Non-destruktif:
    // data lama utuh dan tabel journal_entries mulai kosong; jurnal
    // otomatis diturunkan saat dibaca, tidak disimpan.
    this.version(12).stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements:
          'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
        members: 'id, name, phone, is_active, deleted_at, updated_at',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
        customer_credits:
          'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
        credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
        suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
        supplier_purchases:
          'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
        supplier_purchase_items: 'id, purchase_id, product_id',
        supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
        cashier_shifts: 'id, cashier_id, status, sync_status, opened_at, updated_at',
        journal_entries:
          'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at',
      });

    // Migrasi v13 (Dexie v4): indeks komposit non-destruktif untuk kueri cepat
    // outbox, konflik sinkronisasi, transaksi, shift kasir, dan riwayat stok.
    // Seluruh 26 tabel dan data lama tetap utuh tanpa mutasi isi record.
    this.version(13).stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at]',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at',
      members: 'id, name, phone, is_active, deleted_at, updated_at',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
      customer_credits:
        'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
      credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
      supplier_purchases:
        'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at',
    });
    // Migrasi v14: satuan dasar produk (pcs/kg/butir/liter). Non-destruktif:
    // produk lama tanpa base_unit diisi 'pcs', data lain utuh.
    this.version(14)
      .stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at]',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at',
      members: 'id, name, phone, is_active, deleted_at, updated_at',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
      customer_credits:
        'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
      credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
      supplier_purchases:
        'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at',
    })
      .upgrade(async (tx) => {
        const products = await tx.table('products').toArray();
        for (const product of products) {
          if (product.base_unit === undefined) {
            await tx.table('products').update(product.id, { base_unit: 'pcs' });
          }
        }
      });

    // Migrasi v15: batas minimum jumlah kemasan untuk harga grosir otomatis.
    // Non-destruktif: produk lama mendapat wholesale_min_qty null; transaksi/outbox utuh.
    this.version(15)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at',
        products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
        stock_movements:
          'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at]',
        transaction_items: 'id, transaction_id, product_id',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts:
          'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at',
        members: 'id, name, phone, is_active, deleted_at, updated_at',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
        customer_credits:
          'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
        credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
        suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
        supplier_purchases:
          'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
        supplier_purchase_items: 'id, purchase_id, product_id',
        supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
        cashier_shifts:
          'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status]',
        journal_entries:
          'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at',
      })
      .upgrade(async (tx) => {
        const products = await tx.table('products').toArray();
        for (const product of products) {
          if (product.wholesale_min_qty === undefined) {
            await tx.table('products').update(product.id, { wholesale_min_qty: null });
          }
        }
      });

    // Migrasi v16: indeks kolom pencarian + indeks multi-entry `*search_terms`
    // untuk pencarian lokal cepat di seluruh tabel yang memiliki fitur cari.
    // Non-destruktif: seluruh transaksi, outbox, stok, dan data lama tetap utuh.
    this.version(16)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
        products:
          'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at, *search_terms',
        stock_movements:
          'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], *search_terms',
        transaction_items:
          'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts:
          'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
        audit_logs: 'id, action, entity_id, created_at',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
        members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
        customer_credits:
          'id, customer_id, customer_name_snapshot, transaction_id, source, status, deleted_at, updated_at, created_at, *search_terms',
        credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
        suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
        supplier_purchases:
          'id, supplier_id, supplier_name_snapshot, purchase_date, status, sync_status, updated_at, created_at, *search_terms',
        supplier_purchase_items: 'id, purchase_id, product_id',
        supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
        cashier_shifts:
          'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status]',
        journal_entries:
          'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
      })
      .upgrade(async (tx) => {
        const backfill = async <T extends { id: string }>(
          tableName: string,
          builder: (row: T) => string[],
        ) => {
          const tbl = tx.table(tableName);
          const rows = (await tbl.toArray()) as T[];
          for (const row of rows) {
            await tbl.update(row.id, { search_terms: builder(row) });
          }
        };

        await backfill<CategoryRecord>('categories', buildCategorySearchTerms);
        await backfill<ProductRecord>('products', buildProductSearchTerms);
        await backfill<TransactionRecord>('transactions', buildTransactionSearchTerms);
        await backfill<TransactionItemRecord>('transaction_items', buildTransactionItemSearchTerms);
        await backfill<BundleRecord>('bundles', buildBundleSearchTerms);
        await backfill<MemberRecord>('members', buildMemberSearchTerms);
        await backfill<CreditCustomerRecord>('credit_customers', buildCreditCustomerSearchTerms);
        await backfill<CustomerCreditRecord>('customer_credits', buildCustomerCreditSearchTerms);
        await backfill<SupplierRecord>('suppliers', buildSupplierSearchTerms);
        await backfill<SupplierPurchaseRecord>(
          'supplier_purchases',
          buildSupplierPurchaseSearchTerms,
        );
        await backfill<JournalEntryRecord>('journal_entries', buildJournalEntrySearchTerms);
      });

    // Migrasi v17: indeks komposit non-destruktif untuk menghilangkan full-table scan
    // pada Riwayat, Laporan, Akuntansi, Shift Kasir, jatuh tempo utang, dan antrean audit log.
    // Seluruh transaksi, outbox, stok, dan data lama tetap utuh.
    this.version(17)
      .stores({
        categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
        products:
          'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at, *search_terms',
        stock_movements:
          'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
        transactions:
          'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], [payment_method+created_at], [status+created_at], *search_terms',
        transaction_items:
          'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
        refunds: 'id, transaction_id, sync_status, created_at',
        outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
        settings: 'id',
        users_cache: 'id, role, is_active',
        session_meta: 'id',
        sync_state: 'id',
        sync_conflicts:
          'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
        audit_logs: 'id, action, entity_id, sync_status, created_at, [sync_status+created_at]',
        cart_draft: 'id',
        bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
        members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
        point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
        credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
        customer_credits:
          'id, customer_id, customer_name_snapshot, transaction_id, source, status, due_date, deleted_at, updated_at, created_at, [status+due_date], [source+created_at], *search_terms',
        credit_payments:
          'id, credit_id, customer_id, kind, refund_id, sync_status, created_at, [kind+created_at]',
        suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
        supplier_purchases:
          'id, supplier_id, supplier_name_snapshot, purchase_date, status, due_date, sync_status, updated_at, created_at, [status+due_date], [supplier_id+purchase_date], *search_terms',
        supplier_purchase_items: 'id, purchase_id, product_id',
        supplier_payments:
          'id, purchase_id, supplier_id, kind, sync_status, created_at, [kind+created_at]',
        cashier_shifts:
          'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status], [cashier_id+opened_at]',
        journal_entries:
          'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
      })
      .upgrade(async (tx) => {
        const auditTable = tx.table('audit_logs');
        const rows = (await auditTable.toArray()) as AuditLogRecord[];
        for (const row of rows) {
          const nextStatus: 'pending' | 'synced' = row.sync_enqueued === true ? 'synced' : 'pending';
          if (row.sync_status !== nextStatus) {
            await auditTable.update(row.id, { sync_status: nextStatus });
          }
        }
      });

    // Migrasi v18: fitur operasional inti (stock opname massal, kas masuk/keluar laci shift,
    // pembayaran campuran split payment, dan catatan pengeluaran harian).
    // Non-destruktif: seluruh transaksi, outbox, stok, dan data lama tetap utuh.
    this.version(18).stores({
      categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      products:
        'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at, *search_terms',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], [payment_method+created_at], [status+created_at], *search_terms',
      transaction_items:
        'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, sync_status, created_at, [sync_status+created_at]',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      customer_credits:
        'id, customer_id, customer_name_snapshot, transaction_id, source, status, due_date, deleted_at, updated_at, created_at, [status+due_date], [source+created_at], *search_terms',
      credit_payments:
        'id, credit_id, customer_id, kind, refund_id, sync_status, created_at, [kind+created_at]',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      supplier_purchases:
        'id, supplier_id, supplier_name_snapshot, purchase_date, status, due_date, sync_status, updated_at, created_at, [status+due_date], [supplier_id+purchase_date], *search_terms',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments:
        'id, purchase_id, supplier_id, kind, sync_status, created_at, [kind+created_at]',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status], [cashier_id+opened_at]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
      stock_opname_sessions:
        'id, status, created_by, sync_status, created_at, completed_at, [status+created_at]',
      stock_opname_items: 'id, session_id, product_id, [session_id+product_id]',
      cash_drawer_movements:
        'id, shift_id, cashier_id, type, expense_id, sync_status, created_at, [shift_id+created_at], [cashier_id+created_at]',
      transaction_payments:
        'id, transaction_id, payment_method, [transaction_id+payment_method]',
      daily_expenses:
        'id, expense_date, category, payment_method, drawer_movement_id, deleted_at, sync_status, updated_at, [expense_date+deleted_at]',
    });

    // Migrasi v19: fitur Tahap 2 (pembulatan tunai + catatan pesanan,
    // pelacakan tanggal kedaluwarsa produk, dan retur barang ke supplier).
    // Non-destruktif: seluruh data lama, transaksi, stok, dan outbox tetap utuh.
    this.version(19).stores({
      categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      products:
        'id, &sku, barcode, name, category_id, expiry_date, is_active, deleted_at, updated_at, *search_terms',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, return_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], [payment_method+created_at], [status+created_at], *search_terms',
      transaction_items:
        'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, sync_status, created_at, [sync_status+created_at]',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      customer_credits:
        'id, customer_id, customer_name_snapshot, transaction_id, source, status, due_date, deleted_at, updated_at, created_at, [status+due_date], [source+created_at], *search_terms',
      credit_payments:
        'id, credit_id, customer_id, kind, refund_id, sync_status, created_at, [kind+created_at]',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      supplier_purchases:
        'id, supplier_id, supplier_name_snapshot, purchase_date, status, due_date, sync_status, updated_at, created_at, [status+due_date], [supplier_id+purchase_date], *search_terms',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments:
        'id, purchase_id, supplier_id, kind, sync_status, created_at, [kind+created_at]',
      supplier_returns:
        'id, purchase_id, supplier_id, return_date, sync_status, created_at, [supplier_id+return_date]',
      supplier_return_items: 'id, return_id, purchase_id, purchase_item_id, product_id',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status], [cashier_id+opened_at]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
      stock_opname_sessions:
        'id, status, created_by, sync_status, created_at, completed_at, [status+created_at]',
      stock_opname_items: 'id, session_id, product_id, [session_id+product_id]',
      cash_drawer_movements:
        'id, shift_id, cashier_id, type, expense_id, sync_status, created_at, [shift_id+created_at], [cashier_id+created_at]',
      transaction_payments:
        'id, transaction_id, payment_method, [transaction_id+payment_method]',
      daily_expenses:
        'id, expense_date, category, payment_method, drawer_movement_id, deleted_at, sync_status, updated_at, [expense_date+deleted_at]',
    });

    // Migrasi v20: mode penjualan produk (sale_mode: both | unit_only | pack_only).
    // Produk lama tanpa sale_mode otomatis diperlakukan sebagai 'both' (unit & satuan).
    // Non-destruktif: seluruh data lama, transaksi, stok, dan outbox tetap utuh.
    this.version(20).stores({
      categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      products:
        'id, &sku, barcode, name, category_id, expiry_date, is_active, deleted_at, updated_at, *search_terms',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, return_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], [payment_method+created_at], [status+created_at], *search_terms',
      transaction_items:
        'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, sync_status, created_at, [sync_status+created_at]',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      customer_credits:
        'id, customer_id, customer_name_snapshot, transaction_id, source, status, due_date, deleted_at, updated_at, created_at, [status+due_date], [source+created_at], *search_terms',
      credit_payments:
        'id, credit_id, customer_id, kind, refund_id, sync_status, created_at, [kind+created_at]',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      supplier_purchases:
        'id, supplier_id, supplier_name_snapshot, purchase_date, status, due_date, sync_status, updated_at, created_at, [status+due_date], [supplier_id+purchase_date], *search_terms',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments:
        'id, purchase_id, supplier_id, kind, sync_status, created_at, [kind+created_at]',
      supplier_returns:
        'id, purchase_id, supplier_id, return_date, sync_status, created_at, [supplier_id+return_date]',
      supplier_return_items: 'id, return_id, purchase_id, purchase_item_id, product_id',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status], [cashier_id+opened_at]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
      stock_opname_sessions:
        'id, status, created_by, sync_status, created_at, completed_at, [status+created_at]',
      stock_opname_items: 'id, session_id, product_id, [session_id+product_id]',
      cash_drawer_movements:
        'id, shift_id, cashier_id, type, expense_id, sync_status, created_at, [shift_id+created_at], [cashier_id+created_at]',
      transaction_payments:
        'id, transaction_id, payment_method, [transaction_id+payment_method]',
      daily_expenses:
        'id, expense_date, category, payment_method, drawer_movement_id, deleted_at, sync_status, updated_at, [expense_date+deleted_at]',
    });

    // Migrasi v21: indeks komposit tambahan untuk optimasi query lokal
    // (produk aktif terurut, pergerakan stok per transaksi, dan retur supplier per pembelian).
    // Non-destruktif: seluruh data lama, transaksi, stok, dan outbox tetap utuh.
    this.version(21).stores({
      categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      products:
        'id, &sku, barcode, name, category_id, expiry_date, is_active, deleted_at, updated_at, [is_active+name], *search_terms',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, return_id, reason, sync_status, created_at, [product_id+created_at], [transaction_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], [payment_method+created_at], [status+created_at], *search_terms',
      transaction_items:
        'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, sync_status, created_at, [sync_status+created_at]',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      customer_credits:
        'id, customer_id, customer_name_snapshot, transaction_id, source, status, due_date, deleted_at, updated_at, created_at, [status+due_date], [source+created_at], *search_terms',
      credit_payments:
        'id, credit_id, customer_id, kind, refund_id, sync_status, created_at, [kind+created_at]',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      supplier_purchases:
        'id, supplier_id, supplier_name_snapshot, purchase_date, status, due_date, sync_status, updated_at, created_at, [status+due_date], [supplier_id+purchase_date], *search_terms',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments:
        'id, purchase_id, supplier_id, kind, sync_status, created_at, [kind+created_at]',
      supplier_returns:
        'id, purchase_id, supplier_id, return_date, sync_status, created_at, [supplier_id+return_date], [purchase_id+created_at]',
      supplier_return_items: 'id, return_id, purchase_id, purchase_item_id, product_id',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status], [cashier_id+opened_at]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
      stock_opname_sessions:
        'id, status, created_by, sync_status, created_at, completed_at, [status+created_at]',
      stock_opname_items: 'id, session_id, product_id, [session_id+product_id]',
      cash_drawer_movements:
        'id, shift_id, cashier_id, type, expense_id, sync_status, created_at, [shift_id+created_at], [cashier_id+created_at]',
      transaction_payments:
        'id, transaction_id, payment_method, [transaction_id+payment_method]',
      daily_expenses:
        'id, expense_date, category, payment_method, drawer_movement_id, deleted_at, sync_status, updated_at, [expense_date+deleted_at]',
    });

    this.attachSearchIndexHooks();
  }

  private attachSearchIndexHooks(): void {
    const bind = <T extends { id: string; search_terms?: string[] }>(
      table: EntityTable<T, 'id'>,
      fields: ReadonlyArray<keyof T>,
      builder: (row: T) => string[],
    ) => {
      table.hook('creating', (_primKey, obj) => {
        obj.search_terms = builder(obj);
      });
      table.hook('updating', (modifications, _primKey, obj) => {
        const mods = modifications as Partial<T> & Record<string, unknown>;
        const shouldRecompute =
          !Array.isArray(obj.search_terms) ||
          'search_terms' in mods ||
          fields.some((field) => String(field) in mods);
        if (!shouldRecompute) return undefined;
        const merged = { ...obj, ...mods } as T;
        return { search_terms: builder(merged) };
      });
    };

    bind(this.categories, ['name'], buildCategorySearchTerms);
    bind(this.products, ['name', 'sku', 'barcode'], buildProductSearchTerms);
    bind(
      this.transactions,
      ['receipt_number', 'payment_reference', 'member_name_snapshot', 'credit_customer_name_snapshot'],
      buildTransactionSearchTerms,
    );
    bind(
      this.transaction_items,
      ['product_name_snapshot', 'sku_snapshot'],
      buildTransactionItemSearchTerms,
    );
    bind(this.bundles, ['name'], buildBundleSearchTerms);
    bind(this.members, ['name', 'phone'], buildMemberSearchTerms);
    bind(this.credit_customers, ['name', 'phone'], buildCreditCustomerSearchTerms);
    bind(this.customer_credits, ['customer_name_snapshot', 'note'], buildCustomerCreditSearchTerms);
    bind(this.suppliers, ['name', 'phone', 'address'], buildSupplierSearchTerms);
    bind(
      this.supplier_purchases,
      ['supplier_name_snapshot', 'note'],
      buildSupplierPurchaseSearchTerms,
    );
    bind(
      this.journal_entries,
      ['description', 'debit_account', 'credit_account'],
      buildJournalEntrySearchTerms,
    );

    // Pastikan kolom indeks lokal `sync_status` pada audit_logs selalu sinkron dengan `sync_enqueued`
    this.audit_logs.hook('creating', (_primKey, obj) => {
      if (obj.sync_status === undefined) {
        obj.sync_status = obj.sync_enqueued === true ? 'synced' : 'pending';
      }
    });
    this.audit_logs.hook('updating', (modifications) => {
      const mods = modifications as Partial<AuditLogRecord>;
      if ('sync_enqueued' in mods && !('sync_status' in mods)) {
        return { sync_status: mods.sync_enqueued === true ? 'synced' : 'pending' };
      }
      return undefined;
    });

    // Pastikan kolom turunan lokal `search_terms` tidak pernah masuk payload outbox ke server
    this.outbox.hook('creating', (_primKey, obj) => {
      if (obj.payload && typeof obj.payload === 'object') {
        obj.payload = stripSearchTermsDeep(obj.payload);
      }
    });
    this.outbox.hook('updating', (modifications) => {
      const mods = modifications as Partial<OutboxRecord>;
      if (mods.payload && typeof mods.payload === 'object') {
        return { payload: stripSearchTermsDeep(mods.payload) };
      }
      return undefined;
    });
  }
}

export const POS_DB_SCHEMA_VERSION = 21;

export type PosDbLifecycleEvent = 'versionchange' | 'blocked';

type PosDbLifecycleListener = (event: PosDbLifecycleEvent) => void;

const lifecycleListeners = new Set<PosDbLifecycleListener>();

export function subscribePosDatabaseLifecycle(listener: PosDbLifecycleListener): () => void {
  lifecycleListeners.add(listener);
  return () => {
    lifecycleListeners.delete(listener);
  };
}

export function notifyPosDatabaseLifecycle(event: PosDbLifecycleEvent): void {
  for (const listener of lifecycleListeners) {
    listener(event);
  }
}

/**
 * Menghubungkan penanganan multi-tab Dexie v4 (`versionchange` dan `blocked`)
 * pada instance database. Ketika tab lain meningkatkan versi database, koneksi
 * tab lama langsung ditutup agar upgrade tidak terblokir lalu UI diberitahu
 * untuk menampilkan banner muat ulang.
 */
export function attachPosDatabaseLifecycle(
  db: PosDatabase,
  onEvent: PosDbLifecycleListener = notifyPosDatabaseLifecycle,
): void {
  db.on('versionchange', () => {
    db.close();
    onEvent('versionchange');
    return false;
  });

  db.on('blocked', () => {
    onEvent('blocked');
    return false;
  });
}

export function createPosDatabase(name?: string): PosDatabase {
  return new PosDatabase(name);
}

let browserDbInstance: PosDatabase | null = null;

export function getPosDatabase(): PosDatabase {
  if (!browserDbInstance) {
    browserDbInstance = new PosDatabase();
    attachPosDatabaseLifecycle(browserDbInstance);
  }
  return browserDbInstance;
}

const PIN_PBKDF2_ITERATIONS = 210_000;

export async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(salt),
        iterations: PIN_PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      key,
      256,
    );
    const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
    return `pbkdf2$${PIN_PBKDF2_ITERATIONS}$${hex}`;
  }
  throw new Error('WebCrypto tidak tersedia untuk hash PIN.');
}

/** Hash PIN lama (SHA-256 cepat) yang wajib dinaikkan ke PBKDF2. */
export function isLegacyPinHash(stored: string): boolean {
  return !stored.startsWith('pbkdf2$');
}

/** Verifikasi PIN terhadap hash PBKDF2 baru maupun SHA-256 lama. */
export async function verifyPinHash(pin: string, salt: string, stored: string): Promise<boolean> {
  if (stored.startsWith('pbkdf2$')) {
    return (await hashPinWithSalt(pin, salt)) === stored;
  }
  const input = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex === stored;
}

export const DEFAULT_LOCAL_CASHIER_ID = 'local-cashier-001';
export const DEFAULT_LOCAL_ADMIN_ID = 'local-admin-001';

export interface EnsureInitialLocalDataOptions {
  /**
   * Hanya untuk pengujian/demo eksplisit. Mode produksi (bawaan) tidak membuat
   * akun, sesi Admin, produk contoh, atau PIN apa pun.
   */
  seedDemoData?: boolean;
  demoAdminPin?: string;
  demoCashierPin?: string;
}

let seedPromise: Promise<void> | null = null;

function makeOutboxRecord(input: {
  entity_type: OutboxRecord['entity_type'];
  entity_id: string;
  operation: OutboxRecord['operation'];
  payload: Record<string, unknown>;
  idempotency_key: string;
  created_at: string;
}): OutboxRecord {
  return {
    id: generateId(),
    ...input,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    status: 'pending',
  };
}

/**
 * Perbaikan sekali jalan untuk database lama (Fase 3): kategori, produk,
 * pengaturan yang pernah diubah, dan riwayat stok awal yang belum pernah
 * masuk outbox diantrekan tanpa duplikat. Transaksi selesai tidak diubah.
 * Data hasil unduhan server tidak diantrekan ulang karena penanda
 * `bootstrap_repair_done` hanya absen pada database lama.
 */
export async function queueUnsyncedInitialData(database: PosDatabase): Promise<number> {
  const state = await database.sync_state.get('current');
  if (!state || state.bootstrap_repair_done) return 0;

  let queued = 0;
  await database.transaction(
    'rw',
    [
      database.categories,
      database.products,
      database.stock_movements,
      database.settings,
      database.outbox,
      database.sync_state,
    ],
    async () => {
      const now = nowUtcIso();
      const existingOutbox = await database.outbox.toArray();
      const queuedKeys = new Set(existingOutbox.map((item) => item.idempotency_key));
      const queuedEntities = new Set(
        existingOutbox.map((item) => `${item.entity_type}:${item.entity_id}`),
      );
      const toQueue: OutboxRecord[] = [];
      const addIfMissing = (record: OutboxRecord) => {
        if (queuedKeys.has(record.idempotency_key)) return;
        queuedKeys.add(record.idempotency_key);
        toQueue.push(record);
      };

      const settings = await database.settings.get('default');
      if (settings && settings.version > 1 && !queuedEntities.has('settings:default')) {
        addIfMissing(
          makeOutboxRecord({
            entity_type: 'settings',
            entity_id: 'default',
            operation: 'update',
            payload: { ...settings },
            idempotency_key: `settings:update:default:v${settings.version}`,
            created_at: settings.updated_at || now,
          }),
        );
      }

      for (const category of await database.categories.toArray()) {
        if (queuedEntities.has(`category:${category.id}`)) continue;
        addIfMissing(
          makeOutboxRecord({
            entity_type: 'category',
            entity_id: category.id,
            operation: category.deleted_at ? 'delete' : 'create',
            payload: stripSearchTerms(category) as Record<string, unknown>,
            idempotency_key: `category:create:${category.id}:v${category.version}`,
            created_at: category.created_at || now,
          }),
        );
      }

      for (const product of await database.products.toArray()) {
        if (queuedEntities.has(`product:${product.id}`)) continue;
        addIfMissing(
          makeOutboxRecord({
            entity_type: 'product',
            entity_id: product.id,
            operation: product.deleted_at ? 'delete' : 'create',
            payload: stripSearchTerms(product) as Record<string, unknown>,
            idempotency_key: `product:create:${product.id}:v${product.version}`,
            created_at: product.created_at || now,
          }),
        );
      }

      for (const movement of await database.stock_movements.toArray()) {
        if (movement.reason !== 'initial') continue;
        if (queuedEntities.has(`stock_movement:${movement.id}`)) continue;
        if (movement.sync_status === 'synced') {
          await database.stock_movements.update(movement.id, { sync_status: 'pending' });
        }
        addIfMissing(
          makeOutboxRecord({
            entity_type: 'stock_movement',
            entity_id: movement.id,
            operation: 'create',
            payload: { ...movement, sync_status: 'pending' },
            idempotency_key: movement.id,
            created_at: movement.created_at || now,
          }),
        );
      }

      if (toQueue.length > 0) {
        await database.outbox.bulkAdd(toQueue);
        queued = toQueue.length;
      }
      const pendingCount = await database.outbox
        .where('status')
        .anyOf(['pending', 'failed', 'sending'])
        .count();
      await database.sync_state.update('current', {
        bootstrap_repair_done: true,
        pending_count: pendingCount,
      });
    },
  );
  return queued;
}

export async function ensureInitialLocalData(
  database: PosDatabase = getPosDatabase(),
  options: EnsureInitialLocalDataOptions = {},
): Promise<void> {
  if (database === browserDbInstance && seedPromise) {
    return seedPromise;
  }

  const run = async () => {
    const existingSettings = await database.settings.get('default');
    const now = nowUtcIso();

    if (!existingSettings) {
      await database.settings.put({
        id: 'default',
        store_name: options.seedDemoData ? 'Toko Sembako Berkah' : 'Toko Saya',
        store_address: options.seedDemoData ? 'Jl. Pasar Baru No. 18, Kel. Mekar Jaya' : '',
        store_phone: options.seedDemoData ? '0812-3456-7890' : '',
        receipt_footer: 'Terima kasih sudah berbelanja. Barang yang sudah dibeli dapat ditukar sesuai ketentuan toko.',
        tax_enabled: false,
        tax_rate_percent: 0,
        receipt_width_mm: 58,
        default_low_stock_threshold: 5,
        feature_flags: {},
        version: 1,
        updated_at: now,
      });
    }

    const existingSyncState = await database.sync_state.get('current');
    if (!existingSyncState) {
      await database.sync_state.put({
        id: 'current',
        last_synced_at: null,
        server_cursor: null,
        pending_count: 0,
        last_error: null,
      });
    }

    if (!options.seedDemoData) {
      const existingSession = await database.session_meta.get('current');
      if (existingSession && existingSession.is_authenticated === undefined) {
        await database.session_meta.update('current', { is_authenticated: false });
      }
      await queueUnsyncedInitialData(database);
      return;
    }

    if (
      !/^\d{6}$/.test(options.demoAdminPin ?? '') ||
      !/^\d{6}$/.test(options.demoCashierPin ?? '')
    ) {
      throw new Error('Mode demo wajib diberi PIN Admin dan Kasir secara eksplisit (6 digit).');
    }

    const existingUsersCount = await database.users_cache.count();
    let seededAdminSalt: string | null = null;
    let seededAdminHash: string | null = null;

    if (existingUsersCount === 0) {
      seededAdminSalt = generateId();
      seededAdminHash = await hashPinWithSalt(options.demoAdminPin!, seededAdminSalt);
      const cashierSalt = generateId();
      const cashierHash = await hashPinWithSalt(options.demoCashierPin!, cashierSalt);

      await database.users_cache.bulkPut([
        {
          id: DEFAULT_LOCAL_ADMIN_ID,
          name: 'Pemilik Toko',
          email: 'admin@toko.local',
          role: 'admin',
          is_active: true,
          pin_hash: seededAdminHash,
          pin_salt: seededAdminSalt,
          pin_failed_attempts: 0,
          pin_locked_until: null,
          pin_must_change: false,
          updated_at: now,
        },
        {
          id: DEFAULT_LOCAL_CASHIER_ID,
          name: 'Kasir Utama',
          email: 'kasir@toko.local',
          role: 'cashier',
          is_active: true,
          pin_hash: cashierHash,
          pin_salt: cashierSalt,
          pin_failed_attempts: 0,
          pin_locked_until: null,
          pin_must_change: false,
          updated_at: now,
        },
      ]);
    }

    const existingSession = await database.session_meta.get('current');
    if (!existingSession) {
      const salt = seededAdminSalt ?? generateId();
      const pinHash = seededAdminHash ?? (await hashPinWithSalt(options.demoAdminPin!, salt));
      await database.session_meta.put({
        id: 'current',
        last_user_id: DEFAULT_LOCAL_ADMIN_ID,
        last_user_name: 'Pemilik Toko',
        last_user_role: 'admin',
        last_online_login_at: now,
        offline_session_max_days: 7,
        admin_pin_hash: pinHash,
        admin_pin_salt: salt,
        pin_failed_attempts: 0,
        pin_locked_until: null,
        is_authenticated: true,
        auth_mode: 'local_offline',
        last_unlocked_at: null,
      });
    } else if (existingSession.is_authenticated === undefined) {
      await database.session_meta.update('current', {
        is_authenticated: true,
        auth_mode: existingSession.auth_mode ?? 'local_offline',
      });
    }

    const categoryCount = await database.categories.count();
    const productCount = await database.products.count();
    if (categoryCount > 0 || productCount > 0) {
      await queueUnsyncedInitialData(database);
      return;
    }

    const catSembakoId = generateId();
    const catMinumanId = generateId();
    const catSnackId = generateId();
    const catRumahId = generateId();

    const categories: CategoryRecord[] = [
      { id: catSembakoId, name: 'Sembako', is_active: true, version: 1, created_at: now, updated_at: now, deleted_at: null },
      { id: catMinumanId, name: 'Minuman', is_active: true, version: 1, created_at: now, updated_at: now, deleted_at: null },
      { id: catSnackId, name: 'Makanan & Mie', is_active: true, version: 1, created_at: now, updated_at: now, deleted_at: null },
      { id: catRumahId, name: 'Kebutuhan Rumah', is_active: true, version: 1, created_at: now, updated_at: now, deleted_at: null },
    ];

    const seedProducts: Array<{
      sku: string;
      barcode: string;
      name: string;
      category_id: string;
      price: number;
      stock: number;
      lowStock: number;
    }> = [
      { sku: 'SMB-001', barcode: '8991001000011', name: 'Beras Ramos 5 kg', category_id: catSembakoId, price: 72000, stock: 24, lowStock: 5 },
      { sku: 'SMB-002', barcode: '8991001000028', name: 'Minyak Goreng 1 L', category_id: catSembakoId, price: 18500, stock: 18, lowStock: 5 },
      { sku: 'SMB-003', barcode: '8991001000035', name: 'Gula Pasir 1 kg', category_id: catSembakoId, price: 17500, stock: 15, lowStock: 5 },
      { sku: 'SMB-004', barcode: '8991001000042', name: 'Telur Ayam 1 kg', category_id: catSembakoId, price: 29000, stock: 4, lowStock: 5 },
      { sku: 'SMB-005', barcode: '8991001000059', name: 'Garam Dapur 250 g', category_id: catSembakoId, price: 3000, stock: 0, lowStock: 5 },
      { sku: 'MKN-001', barcode: '8992001000018', name: 'Mie Instan Goreng', category_id: catSnackId, price: 3500, stock: 48, lowStock: 10 },
      { sku: 'MKN-002', barcode: '8992001000025', name: 'Biskuit Kelapa 300 g', category_id: catSnackId, price: 11500, stock: 14, lowStock: 5 },
      { sku: 'MNM-001', barcode: '8993001000015', name: 'Air Mineral 600 ml', category_id: catMinumanId, price: 4000, stock: 30, lowStock: 6 },
      { sku: 'MNM-002', barcode: '8993001000022', name: 'Teh Botol 350 ml', category_id: catMinumanId, price: 5500, stock: 20, lowStock: 5 },
      { sku: 'MNM-003', barcode: '8993001000039', name: 'Kopi Hitam Sachet', category_id: catMinumanId, price: 2000, stock: 36, lowStock: 8 },
      { sku: 'RMH-001', barcode: '8994001000012', name: 'Sabun Mandi Batang', category_id: catRumahId, price: 5000, stock: 12, lowStock: 5 },
      { sku: 'RMH-002', barcode: '8994001000029', name: 'Deterjen Bubuk 800 g', category_id: catRumahId, price: 21000, stock: 3, lowStock: 5 },
    ];

    const products: ProductRecord[] = [];
    const movements: StockMovementRecord[] = [];

    for (const item of seedProducts) {
      const productId = generateId();
      products.push({
        id: productId,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        category_id: item.category_id,
        price: item.price,
        stock_on_hand: item.stock,
        low_stock_threshold: item.lowStock,
        is_active: true,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      });

      if (item.stock > 0) {
        movements.push({
          id: generateId(),
          product_id: productId,
          delta: item.stock,
          balance_after: item.stock,
          reason: 'initial',
          transaction_id: null,
          actor_id: DEFAULT_LOCAL_ADMIN_ID,
          note: 'Stok awal toko',
          created_at: now,
          sync_status: 'pending',
        });
      }
    }

    const settings = await database.settings.get('default');
    const seedOutbox: OutboxRecord[] = [
      ...(settings
        ? [
            makeOutboxRecord({
              entity_type: 'settings',
              entity_id: 'default',
              operation: 'update',
              payload: { ...settings },
              idempotency_key: `settings:update:default:v${settings.version}`,
              created_at: now,
            }),
          ]
        : []),
      ...categories.map((category) =>
        makeOutboxRecord({
          entity_type: 'category',
          entity_id: category.id,
          operation: 'create',
          payload: { ...category },
          idempotency_key: `category:create:${category.id}:v1`,
          created_at: now,
        }),
      ),
      ...products.map((product) =>
        makeOutboxRecord({
          entity_type: 'product',
          entity_id: product.id,
          operation: 'create',
          payload: { ...product },
          idempotency_key: `product:create:${product.id}:v1`,
          created_at: now,
        }),
      ),
      ...movements.map((movement) =>
        makeOutboxRecord({
          entity_type: 'stock_movement',
          entity_id: movement.id,
          operation: 'create',
          payload: { ...movement },
          idempotency_key: movement.id,
          created_at: now,
        }),
      ),
    ];

    await database.transaction(
      'rw',
      [
        database.categories,
        database.products,
        database.stock_movements,
        database.outbox,
        database.sync_state,
      ],
      async () => {
        await database.categories.bulkPut(categories);
        await database.products.bulkPut(products);
        await database.stock_movements.bulkPut(movements);
        await database.outbox.bulkAdd(seedOutbox);
        await database.sync_state.update('current', {
          bootstrap_repair_done: true,
          pending_count: seedOutbox.length,
        });
      },
    );
  };

  if (database === browserDbInstance) {
    seedPromise = run();
    return seedPromise;
  }

  return run();
}
