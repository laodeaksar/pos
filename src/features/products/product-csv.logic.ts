import type { BaseUnit, CategoryRecord, ProductRecord } from '@/lib/db/schema';
import { isValidQuantity } from '@/lib/quantity';

export const PRODUCT_CSV_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const PRODUCT_CSV_MAX_ROWS = 2000;

export const PRODUCT_CSV_HEADERS = [
  'sku',
  'barcode',
  'name',
  'category',
  'price',
  'wholesale_price',
  'wholesale_min_qty',
  'base_unit',
  'pack_size',
  'pack_price',
  'stock_on_hand',
  'low_stock_threshold',
  'is_active',
] as const;

const VALID_BASE_UNITS = new Set<BaseUnit>(['pcs', 'kg', 'butir', 'liter']);

/**
 * Menetralkan awalan formula spreadsheet (`=`, `+`, `-`, `@`, tab, CR)
 * agar ekspor CSV kebal dari CSV formula injection saat dibuka di Excel/Sheets.
 */
export function sanitizeCsvFormulaCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe =
    typeof value === 'number' || typeof value === 'boolean'
      ? raw
      : /^[=+\-@\t\r]/.test(raw)
        ? `'${raw}`
        : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Menghapus awalan kutip tunggal hasil sanitasi saat membaca ulang nilai teks yang aman. */
function cleanImportedText(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed[0] === "'" && /^[=+\-@]/.test(trimmed[1]!)) {
    return trimmed.slice(1).trim();
  }
  return trimmed;
}

/** Parser RFC 4180 ringan yang mendukung kutip ganda, koma/titik koma, dan UTF-8 BOM. */
export function parseCsvMatrix(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const firstLineEnd = text.search(/\r?\n/);
  const headerLine = firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) {
    rows.push(row);
  }
  return rows;
}

export function generateProductCatalogCsv(
  products: ProductRecord[],
  categories: CategoryRecord[],
): string {
  const categoryNameById = new Map(categories.map((cat) => [cat.id, cat.name]));
  const lines: string[] = [PRODUCT_CSV_HEADERS.join(',')];

  for (const p of products) {
    if (p.deleted_at !== null) continue;
    const cells = [
      p.sku,
      p.barcode ?? '',
      p.name,
      p.category_id ? (categoryNameById.get(p.category_id) ?? '') : '',
      p.price,
      p.wholesale_price ?? '',
      p.wholesale_min_qty ?? '',
      p.base_unit ?? 'pcs',
      p.pack_size ?? '',
      p.pack_price ?? '',
      p.stock_on_hand,
      p.low_stock_threshold,
      p.is_active ? 'true' : 'false',
    ];
    lines.push(cells.map(sanitizeCsvFormulaCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function generateProductTemplateCsv(): string {
  const lines = [
    PRODUCT_CSV_HEADERS.join(','),
    [
      'BRS-5KG',
      '8991234567890',
      'Beras Ramos 5kg',
      'Sembako',
      75000,
      72000,
      5,
      'pcs',
      '',
      '',
      20,
      5,
      'true',
    ]
      .map(sanitizeCsvFormulaCell)
      .join(','),
    [
      'GL-CURAH',
      '',
      'Gula Pasir Curah',
      'Sembako',
      17000,
      '',
      '',
      'kg',
      25,
      410000,
      50,
      10,
      'true',
    ]
      .map(sanitizeCsvFormulaCell)
      .join(','),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export type ProductCsvRowAction = 'create' | 'update' | 'error';

export interface ProductCsvParsedItem {
  rowNumber: number;
  action: ProductCsvRowAction;
  sku: string;
  barcode: string | null;
  name: string;
  categoryName: string;
  categoryId: string | null;
  price: number;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  baseUnit: BaseUnit;
  packSize: number | null;
  packPrice: number | null;
  stockOnHand: number;
  lowStockThreshold: number;
  isActive: boolean;
  existingProductId: string | null;
  errors: string[];
}

export interface ProductCsvPreviewResult {
  items: ProductCsvParsedItem[];
  createCount: number;
  updateCount: number;
  errorCount: number;
  fileError: string | null;
}

function parseOptionalInt(raw: string): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const cleaned = trimmed.replace(/\./g, '').replace(/,/g, '.');
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num < 0) return { ok: false };
  return { ok: true, value: num };
}

function parseOptionalNumber(raw: string): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const num = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return { ok: false };
  return { ok: true, value: num };
}

function parseBoolFlag(raw: string): boolean | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized === 'true' || normalized === '1' || normalized === 'ya' || normalized === 'aktif') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'tidak' || normalized === 'nonaktif') {
    return false;
  }
  return null;
}

export function previewProductCsvImport(
  csvText: string,
  existingProducts: ProductRecord[],
  categories: CategoryRecord[],
  defaultLowStockThreshold = 5,
): ProductCsvPreviewResult {
  if (new Blob([csvText]).size > PRODUCT_CSV_MAX_BYTES) {
    return {
      items: [],
      createCount: 0,
      updateCount: 0,
      errorCount: 0,
      fileError: 'Ukuran file CSV terlalu besar (maksimal 2 MB).',
    };
  }

  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      items: [],
      createCount: 0,
      updateCount: 0,
      errorCount: 0,
      fileError: 'File CSV kosong atau belum memiliki baris data di bawah header.',
    };
  }

  const headerRow = matrix[0]!.map((h) => h.trim().toLowerCase());
  const colIndex = (name: string) => headerRow.indexOf(name);
  const idxSku = colIndex('sku');
  const idxName = colIndex('name');
  const idxPrice = colIndex('price');
  if (idxSku === -1 || idxName === -1 || idxPrice === -1) {
    return {
      items: [],
      createCount: 0,
      updateCount: 0,
      errorCount: 0,
      fileError: 'Header CSV wajib memuat kolom sku, name, dan price. Gunakan Template CSV agar format sesuai.',
    };
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length > PRODUCT_CSV_MAX_ROWS) {
    return {
      items: [],
      createCount: 0,
      updateCount: 0,
      errorCount: 0,
      fileError: `Jumlah baris melebihi batas (${PRODUCT_CSV_MAX_ROWS} produk per impor).`,
    };
  }

  const productBySku = new Map<string, ProductRecord>();
  const activeBarcodeOwner = new Map<string, string>();
  for (const p of existingProducts) {
    productBySku.set(p.sku.toLowerCase(), p);
    if (p.deleted_at === null && p.barcode) {
      activeBarcodeOwner.set(p.barcode.toLowerCase(), p.id);
    }
  }

  const categoryByName = new Map<string, CategoryRecord>();
  for (const cat of categories) {
    if (cat.deleted_at === null) {
      categoryByName.set(cat.name.trim().toLowerCase(), cat);
    }
  }

  const seenSkus = new Set<string>();
  const seenBarcodes = new Set<string>();
  const items: ProductCsvParsedItem[] = [];
  let createCount = 0;
  let updateCount = 0;
  let errorCount = 0;

  const getCell = (row: string[], key: string) => {
    const idx = colIndex(key);
    return idx >= 0 ? (row[idx] ?? '') : '';
  };

  dataRows.forEach((row, index) => {
    const rowNumber = index + 2;
    const errors: string[] = [];

    const sku = cleanImportedText(getCell(row, 'sku')).toUpperCase();
    const barcodeRaw = cleanImportedText(getCell(row, 'barcode'));
    const barcode = barcodeRaw || null;
    const name = cleanImportedText(getCell(row, 'name'));
    const categoryName = cleanImportedText(getCell(row, 'category'));

    if (!sku) errors.push('SKU wajib diisi.');
    if (!name) errors.push('Nama produk wajib diisi.');

    const skuKey = sku.toLowerCase();
    if (sku && seenSkus.has(skuKey)) {
      errors.push(`SKU "${sku}" ganda di dalam file CSV.`);
    } else if (sku) {
      seenSkus.add(skuKey);
    }

    const existing = sku ? productBySku.get(skuKey) ?? null : null;

    if (barcode) {
      const bcKey = barcode.toLowerCase();
      if (seenBarcodes.has(bcKey)) {
        errors.push(`Barcode "${barcode}" ganda di dalam file CSV.`);
      } else {
        seenBarcodes.add(bcKey);
        const ownerId = activeBarcodeOwner.get(bcKey);
        if (ownerId && ownerId !== existing?.id) {
          errors.push(`Barcode "${barcode}" sudah dipakai produk lain.`);
        }
      }
    }

    const parsedPrice = parseOptionalInt(getCell(row, 'price'));
    let price = 0;
    if (!parsedPrice.ok || parsedPrice.value === null) {
      errors.push('Harga jual wajib bilangan bulat Rupiah >= 0.');
    } else {
      price = parsedPrice.value;
    }

    const parsedWholesale = parseOptionalInt(getCell(row, 'wholesale_price'));
    let wholesalePrice: number | null = null;
    if (!parsedWholesale.ok) {
      errors.push('Harga grosir harus bilangan bulat Rupiah >= 0.');
    } else {
      wholesalePrice = parsedWholesale.value;
    }

    const parsedWholesaleMin = parseOptionalInt(getCell(row, 'wholesale_min_qty'));
    let wholesaleMinQty: number | null = null;
    if (!parsedWholesaleMin.ok || (parsedWholesaleMin.value !== null && parsedWholesaleMin.value < 1)) {
      errors.push('Minimum grosir harus bilangan bulat >= 1.');
    } else {
      wholesaleMinQty = parsedWholesaleMin.value;
    }

    const unitRaw = cleanImportedText(getCell(row, 'base_unit')).toLowerCase();
    let baseUnit: BaseUnit = existing?.base_unit ?? 'pcs';
    if (unitRaw) {
      if (VALID_BASE_UNITS.has(unitRaw as BaseUnit)) {
        baseUnit = unitRaw as BaseUnit;
      } else {
        errors.push(`Satuan dasar "${unitRaw}" tidak valid (gunakan pcs, kg, butir, atau liter).`);
      }
    }

    const parsedPackSize = parseOptionalNumber(getCell(row, 'pack_size'));
    let packSize: number | null = null;
    if (!parsedPackSize.ok) {
      errors.push('Isi per pack harus angka positif.');
    } else if (parsedPackSize.value !== null && parsedPackSize.value > 1) {
      packSize = parsedPackSize.value;
    }

    const parsedPackPrice = parseOptionalInt(getCell(row, 'pack_price'));
    let packPrice: number | null = null;
    if (!parsedPackPrice.ok) {
      errors.push('Harga per pack harus bilangan bulat Rupiah >= 0.');
    } else if (packSize !== null && parsedPackPrice.value !== null) {
      packPrice = parsedPackPrice.value;
    }

    const parsedStock = parseOptionalNumber(getCell(row, 'stock_on_hand'));
    let stockOnHand = existing ? existing.stock_on_hand : 0;
    if (!parsedStock.ok) {
      errors.push('Stok harus angka >= 0.');
    } else if (parsedStock.value !== null) {
      if (parsedStock.value !== 0 && !isValidQuantity(parsedStock.value, baseUnit)) {
        errors.push(
          baseUnit === 'kg' || baseUnit === 'liter'
            ? `Stok untuk satuan ${baseUnit} maksimal 3 angka di belakang koma.`
            : `Stok untuk satuan ${baseUnit} harus bilangan bulat.`,
        );
      } else {
        stockOnHand = parsedStock.value;
      }
    }

    const parsedThreshold = parseOptionalInt(getCell(row, 'low_stock_threshold'));
    let lowStockThreshold = existing ? existing.low_stock_threshold : defaultLowStockThreshold;
    if (!parsedThreshold.ok) {
      errors.push('Batas stok menipis harus bilangan bulat >= 0.');
    } else if (parsedThreshold.value !== null) {
      lowStockThreshold = parsedThreshold.value;
    }

    const parsedActive = parseBoolFlag(getCell(row, 'is_active'));
    let isActive = existing ? existing.is_active : true;
    if (parsedActive === null) {
      errors.push('Kolom is_active harus true/false atau aktif/nonaktif.');
    } else if (getCell(row, 'is_active').trim() !== '') {
      isActive = parsedActive;
    }

    let categoryId: string | null = existing?.category_id ?? null;
    if (categoryName) {
      const cat = categoryByName.get(categoryName.toLowerCase());
      if (cat) {
        categoryId = cat.id;
      } else {
        categoryId = null;
      }
    }

    const action: ProductCsvRowAction =
      errors.length > 0 ? 'error' : existing ? 'update' : 'create';
    if (action === 'error') errorCount++;
    else if (action === 'update') updateCount++;
    else createCount++;

    items.push({
      rowNumber,
      action,
      sku,
      barcode,
      name,
      categoryName,
      categoryId,
      price,
      wholesalePrice,
      wholesaleMinQty,
      baseUnit,
      packSize,
      packPrice,
      stockOnHand,
      lowStockThreshold,
      isActive,
      existingProductId: existing?.id ?? null,
      errors,
    });
  });

  return { items, createCount, updateCount, errorCount, fileError: null };
}
