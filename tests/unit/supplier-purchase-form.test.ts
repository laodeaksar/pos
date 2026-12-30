import { describe, expect, it } from 'vitest';
import {
  applyModeChangeToPurchaseItem,
  applyProductSelectionToPurchaseItem,
  computePurchaseItemTotals,
  computePurchaseTotal,
  createEmptyPurchaseForm,
  createEmptyPurchaseItem,
  evaluatePurchaseItemPriceWarnings,
  findWholesaleAffectedProductNames,
  purchaseFormSchema,
  toSupplierPurchaseItemInput,
  type PurchaseProductRef,
} from '@/features/suppliers/supplier-purchase-form.logic';

const RICE_PACK_PRODUCT: PurchaseProductRef = {
  id: 'prod-beras',
  name: 'Beras Pandan Wangi',
  sku: 'BRS-01',
  price: 15000,
  stock_on_hand: 25,
  base_unit: 'kg',
  pack_size: 25,
  pack_price: 360000,
  wholesale_price: 340000,
  wholesale_min_qty: 2,
  last_purchase_cost: 12000,
};

const EGGS_NEW_PRODUCT: PurchaseProductRef = {
  id: 'prod-telur',
  name: 'Telur Ayam',
  sku: 'TLR-01',
  price: 2500,
  stock_on_hand: 30,
  base_unit: 'butir',
  pack_size: 30,
  pack_price: null,
  wholesale_price: null,
  wholesale_min_qty: null,
  last_purchase_cost: null,
};

const SOAP_UNIT_PRODUCT: PurchaseProductRef = {
  id: 'prod-sabun',
  name: 'Sabun Batang',
  sku: 'SBN-01',
  price: 5000,
  stock_on_hand: 10,
  base_unit: 'pcs',
  pack_size: null,
  pack_price: null,
  wholesale_price: null,
  wholesale_min_qty: null,
  last_purchase_cost: 3500,
};

describe('supplier-purchase-form.logic', () => {
  describe('applyProductSelectionToPurchaseItem', () => {
    it('mengisi otomatis mode kemasan, isi per kemasan, dan harga beli terakhir untuk produk ber-kemasan', () => {
      const next = applyProductSelectionToPurchaseItem(
        createEmptyPurchaseItem(),
        RICE_PACK_PRODUCT,
      );
      expect(next).toEqual({
        productId: 'prod-beras',
        mode: 'pack',
        quantity: 1,
        unitCost: 12000,
        packCount: 1,
        packPrice: 300000,
        pcsPerPack: 25,
      });
    });

    it('mengosongkan harga bila produk ber-kemasan belum memiliki catatan harga beli terakhir', () => {
      const next = applyProductSelectionToPurchaseItem(
        createEmptyPurchaseItem(),
        EGGS_NEW_PRODUCT,
      );
      expect(next.mode).toBe('pack');
      expect(next.pcsPerPack).toBe(30);
      expect(next.packPrice).toBe('');
      expect(next.unitCost).toBe('');
    });

    it('memilih mode satuan dasar dan mengisi harga beli terakhir untuk produk tanpa kemasan', () => {
      const next = applyProductSelectionToPurchaseItem(
        createEmptyPurchaseItem(),
        SOAP_UNIT_PRODUCT,
      );
      expect(next).toEqual({
        productId: 'prod-sabun',
        mode: 'pcs',
        quantity: 1,
        unitCost: 3500,
        packCount: 1,
        packPrice: '',
        pcsPerPack: '',
      });
    });

    it('mereset baris saat pilihan produk dikosongkan', () => {
      const filled = applyProductSelectionToPurchaseItem(
        createEmptyPurchaseItem(),
        RICE_PACK_PRODUCT,
      );
      expect(applyProductSelectionToPurchaseItem(filled, undefined)).toEqual(
        createEmptyPurchaseItem(),
      );
    });
  });

  describe('applyModeChangeToPurchaseItem', () => {
    it('mengizinkan produk tanpa kemasan beralih ke mode kemasan dengan isi per kemasan diisi manual', () => {
      const selected = applyProductSelectionToPurchaseItem(
        createEmptyPurchaseItem(),
        SOAP_UNIT_PRODUCT,
      );
      const packMode = applyModeChangeToPurchaseItem(selected, 'pack', SOAP_UNIT_PRODUCT);
      expect(packMode.mode).toBe('pack');
      expect(packMode.pcsPerPack).toBe('');
      expect(packMode.packCount).toBe(1);
      expect(packMode.packPrice).toBe('');
    });

    it('mengonversi harga beli secara otomatis saat beralih kemasan <-> satuan dasar', () => {
      const selected = applyProductSelectionToPurchaseItem(
        createEmptyPurchaseItem(),
        RICE_PACK_PRODUCT,
      );
      const editedPack = { ...selected, packPrice: 325000 };
      const unitMode = applyModeChangeToPurchaseItem(editedPack, 'pcs', RICE_PACK_PRODUCT);
      expect(unitMode.mode).toBe('pcs');
      expect(unitMode.unitCost).toBe(13000);

      const backToPack = applyModeChangeToPurchaseItem(
        { ...unitMode, unitCost: 14000 },
        'pack',
        RICE_PACK_PRODUCT,
      );
      expect(backToPack.mode).toBe('pack');
      expect(backToPack.pcsPerPack).toBe(25);
      expect(backToPack.packPrice).toBe(350000);
    });
  });

  describe('computePurchaseItemTotals & pembulatan kemasan', () => {
    it('menghitung total kemasan yang habis dibagi tanpa selisih pembulatan', () => {
      const item = {
        ...createEmptyPurchaseItem(),
        productId: 'prod-beras',
        mode: 'pack' as const,
        packCount: 2,
        packPrice: 300000,
        pcsPerPack: 25,
      };
      const totals = computePurchaseItemTotals(item);
      expect(totals).toEqual({
        quantityBase: 50,
        unitCostBase: 12000,
        effectiveTotal: 600000,
        rawPackTotal: 600000,
        hasRoundingDiff: false,
      });
      expect(toSupplierPurchaseItemInput(item)).toEqual({
        productId: 'prod-beras',
        quantity: 50,
        unitCost: 12000,
      });
    });

    it('menyelaraskan effectiveTotal dengan angka integer database saat terjadi pembulatan harga kemasan', () => {
      const item = {
        ...createEmptyPurchaseItem(),
        productId: 'prod-sabun',
        mode: 'pack' as const,
        packCount: 1,
        packPrice: 10000,
        pcsPerPack: 12,
      };
      const totals = computePurchaseItemTotals(item);
      const payload = toSupplierPurchaseItemInput(item);
      expect(totals.quantityBase).toBe(12);
      expect(totals.unitCostBase).toBe(833);
      expect(totals.rawPackTotal).toBe(10000);
      expect(totals.effectiveTotal).toBe(9996);
      expect(totals.hasRoundingDiff).toBe(true);
      expect(payload.quantity * payload.unitCost).toBe(totals.effectiveTotal);
    });
  });

  describe('evaluatePurchaseItemPriceWarnings & findWholesaleAffectedProductNames', () => {
    it('menampilkan peringatan grosir saat harga beli baru per kemasan >= harga grosir dan fitur grosir aktif', () => {
      const item = {
        ...applyProductSelectionToPurchaseItem(createEmptyPurchaseItem(), RICE_PACK_PRODUCT),
        packPrice: 350000, // Rp14.000/kg -> Rp350.000/karung >= grosir Rp340.000
      };
      const warnings = evaluatePurchaseItemPriceWarnings({
        item,
        product: RICE_PACK_PRODUCT,
        wholesaleEnabled: true,
      });
      expect(warnings.map((w) => w.kind)).toContain('wholesale_blocked');
      expect(warnings[0]?.message).toContain('karung');

      const affected = findWholesaleAffectedProductNames({
        items: [item],
        products: [RICE_PACK_PRODUCT],
        wholesaleEnabled: true,
      });
      expect(affected).toEqual(['Beras Pandan Wangi']);
    });

    it('tidak menampilkan peringatan grosir saat fitur wholesale_price mati', () => {
      const item = {
        ...applyProductSelectionToPurchaseItem(createEmptyPurchaseItem(), RICE_PACK_PRODUCT),
        packPrice: 350000,
      };
      const warnings = evaluatePurchaseItemPriceWarnings({
        item,
        product: RICE_PACK_PRODUCT,
        wholesaleEnabled: false,
      });
      expect(warnings.map((w) => w.kind)).not.toContain('wholesale_blocked');
      expect(
        findWholesaleAffectedProductNames({
          items: [item],
          products: [RICE_PACK_PRODUCT],
          wholesaleEnabled: false,
        }),
      ).toEqual([]);
    });

    it('menampilkan peringatan harga jual satuan dan harga jual kemasan khusus bila terlampaui', () => {
      const aboveRetail = evaluatePurchaseItemPriceWarnings({
        item: {
          ...createEmptyPurchaseItem(),
          productId: 'prod-sabun',
          mode: 'pcs',
          quantity: 5,
          unitCost: 5000,
        },
        product: SOAP_UNIT_PRODUCT,
        wholesaleEnabled: true,
      });
      expect(aboveRetail.map((w) => w.kind)).toEqual(['above_retail_price']);

      // Beras: harga ecer Rp15.000/kg, harga karung khusus Rp360.000 (Rp14.400/kg)
      // Beli Rp14.500/kg (< Rp15.000 ecer, tetapi Rp362.500/karung >= Rp360.000 pack_price)
      const abovePack = evaluatePurchaseItemPriceWarnings({
        item: {
          ...createEmptyPurchaseItem(),
          productId: 'prod-beras',
          mode: 'pcs',
          quantity: 10,
          unitCost: 14500,
        },
        product: RICE_PACK_PRODUCT,
        wholesaleEnabled: false,
      });
      expect(abovePack.map((w) => w.kind)).toEqual(['above_pack_price']);
    });

    it('memakai harga baris paling akhir bila produk sama muncul lebih dari sekali', () => {
      const highRow = {
        ...applyProductSelectionToPurchaseItem(createEmptyPurchaseItem(), RICE_PACK_PRODUCT),
        packPrice: 350000,
      };
      const safeRow = {
        ...applyProductSelectionToPurchaseItem(createEmptyPurchaseItem(), RICE_PACK_PRODUCT),
        packPrice: 300000,
      };
      expect(
        findWholesaleAffectedProductNames({
          items: [highRow, safeRow],
          products: [RICE_PACK_PRODUCT],
          wholesaleEnabled: true,
        }),
      ).toEqual([]);
    });
  });

  describe('purchaseFormSchema', () => {
    it('menolak mode kemasan dengan jumlah kemasan 0 atau isi kemasan kurang dari 2', () => {
      const form = {
        ...createEmptyPurchaseForm('2026-12-27'),
        supplierId: 'sup-1',
        items: [
          {
            productId: 'prod-beras',
            mode: 'pack' as const,
            quantity: '' as const,
            unitCost: '' as const,
            packCount: 0,
            packPrice: 300000,
            pcsPerPack: 1,
          },
        ],
      };
      const parsed = purchaseFormSchema.safeParse(form);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        const paths = parsed.error.issues.map((issue) => issue.path.join('.'));
        expect(paths).toContain('items.0.packCount');
        expect(paths).toContain('items.0.pcsPerPack');
        expect(paths).not.toContain('items.0.quantity');
        expect(paths).not.toContain('items.0.unitCost');
      }
    });

    it('menolak paidAmount melebihi total pembelian efektif termasuk hasil pembulatan kemasan', () => {
      const baseForm = {
        ...createEmptyPurchaseForm('2026-12-27'),
        supplierId: 'sup-1',
        items: [
          {
            productId: 'prod-sabun',
            mode: 'pack' as const,
            quantity: '' as const,
            unitCost: '' as const,
            packCount: 1,
            packPrice: 10000,
            pcsPerPack: 12,
          },
        ],
        paidAmount: 10000,
      };
      expect(computePurchaseTotal(baseForm.items)).toBe(9996);

      const overpaid = purchaseFormSchema.safeParse(baseForm);
      expect(overpaid.success).toBe(false);
      if (!overpaid.success) {
        expect(overpaid.error.issues.some((issue) => issue.path.join('.') === 'paidAmount')).toBe(
          true,
        );
      }

      const exactPaid = purchaseFormSchema.safeParse({ ...baseForm, paidAmount: 9996 });
      expect(exactPaid.success).toBe(true);
    });

    it('menerima pembelian mode satuan dasar yang valid (termasuk utang penuh Rp0)', () => {
      const form = {
        ...createEmptyPurchaseForm('2026-12-27'),
        supplierId: 'sup-1',
        items: [
          {
            productId: 'prod-sabun',
            mode: 'pcs' as const,
            quantity: 10,
            unitCost: 3500,
            packCount: '' as const,
            packPrice: '' as const,
            pcsPerPack: '' as const,
          },
        ],
        paidAmount: 0,
      };
      const parsed = purchaseFormSchema.safeParse(form);
      expect(parsed.success).toBe(true);
    });
  });
});
