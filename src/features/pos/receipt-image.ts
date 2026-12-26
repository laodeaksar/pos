import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import {
  formatPaymentMethodLabel,
  formatReceiptDateTimeId,
  formatRupiah,
} from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { computeReceiptRefundSummary, effectiveReceiptWidthMm } from './receipt.logic';

export type ReceiptImageBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'center'; text: string; size?: 'sm' | 'xs'; muted?: boolean }
  | {
      kind: 'pair';
      left: string;
      right: string;
      bold?: boolean;
      large?: boolean;
      muted?: boolean;
      breakRight?: boolean;
    }
  | { kind: 'itemTitle'; text: string }
  | { kind: 'divider'; style: 'dashed' | 'solid' }
  | { kind: 'spacer'; height: number };

export interface ReceiptImageModel {
  widthMm: 58 | 80;
  widthPx: number;
  paddingX: number;
  filename: string;
  blocks: ReceiptImageBlock[];
}

export type ReceiptImageShareOutcome =
  | 'shared'
  | 'cancelled'
  | 'copied_and_downloaded'
  | 'downloaded';

export interface ReceiptImageShareResult {
  outcome: ReceiptImageShareOutcome;
  filename: string;
}

export interface ShareReceiptImageOptions {
  cashierName?: string;
  isOnline?: boolean;
}

const FONT_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

const PAPER_BG = '#ffffff';
const PAPER_BORDER = '#d4d4d4';
const TEXT_PRIMARY = '#171717';
const TEXT_MUTED = '#525252';
const TEXT_SUBTLE = '#737373';
const DIVIDER_DASHED = '#a3a3a3';
const DIVIDER_SOLID = '#d4d4d4';

/**
 * Membuat nama file PNG yang aman dari karakter khusus untuk nomor struk.
 */
export function buildReceiptImageFilename(receiptNumber: string): string {
  const cleaned = receiptNumber
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `struk-${cleaned || 'transaksi'}.png`;
}

/**
 * Menyusun struktur visual struk tema terang yang mengikuti lebar efektif (58 / 80 mm)
 * dan isi lengkap `ReceiptPreview`, siap dirender ke canvas atau diuji tanpa DOM.
 */
export function buildReceiptImageModel(
  detail: CompletedTransactionDetail,
  settings?: StoreSettingsRecord,
  cashierName = 'Kasir Utama',
): ReceiptImageModel {
  const { transaction, items } = detail;
  const refundSummary = computeReceiptRefundSummary(detail);
  const widthMm = effectiveReceiptWidthMm(settings);
  const widthPx = widthMm === 80 ? 420 : 320;
  const paddingX = widthMm === 80 ? 20 : 16;

  const storeName = settings?.store_name ?? 'Toko Sembako Berkah';
  const storeAddress = settings?.store_address?.trim() ?? '';
  const storePhone = formatPhoneDisplay(settings?.store_phone);
  const receiptFooter =
    settings?.receipt_footer ?? 'Terima kasih sudah berbelanja di toko kami.';

  const pointsDiscountAmount = transaction.points_discount_amount ?? 0;
  const nonPointsDiscount = Math.max(0, transaction.discount_total - pointsDiscountAmount);
  const refundPointsEarnedReversed = (detail.refunds ?? []).reduce(
    (sum, refund) => sum + (refund.points_earned_reversed ?? 0),
    0,
  );
  const refundPointsRedeemedReturned = (detail.refunds ?? []).reduce(
    (sum, refund) => sum + (refund.points_redeemed_returned ?? 0),
    0,
  );
  const lastPointEntry = detail.pointEntries?.at(-1);

  const blocks: ReceiptImageBlock[] = [];

  // Header toko
  blocks.push({ kind: 'heading', text: storeName.toUpperCase() });
  if (storeAddress) {
    blocks.push({ kind: 'center', text: storeAddress, size: 'sm' });
  }
  if (storePhone) {
    blocks.push({ kind: 'center', text: `Telp: ${storePhone}`, size: 'sm' });
  }
  blocks.push({ kind: 'divider', style: 'dashed' });

  // Info transaksi
  blocks.push({
    kind: 'pair',
    left: 'No. Struk',
    right: transaction.receipt_number,
    bold: true,
    breakRight: true,
  });
  blocks.push({
    kind: 'pair',
    left: 'Waktu',
    right: formatReceiptDateTimeId(transaction.created_at),
  });
  blocks.push({ kind: 'pair', left: 'Kasir', right: cashierName });
  blocks.push({
    kind: 'pair',
    left: 'Bayar',
    right: formatPaymentMethodLabel(transaction.payment_method),
  });
  if (transaction.member_name_snapshot) {
    blocks.push({
      kind: 'pair',
      left: 'Member',
      right: transaction.member_name_snapshot,
    });
  }
  if (transaction.credit_customer_name_snapshot) {
    blocks.push({
      kind: 'pair',
      left: 'Pelanggan Utang',
      right: transaction.credit_customer_name_snapshot,
    });
  }
  if (transaction.payment_reference) {
    blocks.push({
      kind: 'pair',
      left: 'Ref',
      right: transaction.payment_reference,
      breakRight: true,
    });
  }
  if (refundSummary.refundStatusLabel) {
    blocks.push({
      kind: 'pair',
      left: 'Status',
      right: refundSummary.refundStatusLabel,
      bold: true,
    });
  }
  blocks.push({ kind: 'divider', style: 'dashed' });

  // Daftar item
  items.forEach((item, index) => {
    if (index > 0) {
      blocks.push({ kind: 'spacer', height: 6 });
    }
    const wholesaleTag = item.price_type === 'wholesale' ? ' (Grosir)' : '';
    blocks.push({ kind: 'itemTitle', text: item.product_name_snapshot });
    blocks.push({
      kind: 'pair',
      left: `${item.quantity} × ${formatRupiah(item.unit_price_snapshot)}${wholesaleTag}`,
      right: formatRupiah(item.line_total),
      bold: true,
    });
    if (item.discount_amount > 0) {
      blocks.push({
        kind: 'pair',
        left: item.bundle_id ? 'Diskon paket' : 'Diskon item',
        right: `-${formatRupiah(item.discount_amount)}`,
        muted: true,
      });
    }
    const itemRefund = refundSummary.itemRefundsById[item.id];
    if (itemRefund && itemRefund.refundedQty > 0) {
      blocks.push({
        kind: 'pair',
        left: `Refund ${itemRefund.refundedQty} item`,
        right: `-${formatRupiah(itemRefund.refundedAmount)}`,
        muted: true,
      });
    }
  });
  blocks.push({ kind: 'divider', style: 'dashed' });

  // Ringkasan total
  blocks.push({
    kind: 'pair',
    left: 'Subtotal',
    right: formatRupiah(transaction.subtotal),
  });
  if (nonPointsDiscount > 0) {
    blocks.push({
      kind: 'pair',
      left: 'Total Diskon',
      right: `-${formatRupiah(nonPointsDiscount)}`,
    });
  }
  if (pointsDiscountAmount > 0) {
    blocks.push({
      kind: 'pair',
      left: `Potongan Poin (${(transaction.points_redeemed ?? 0).toLocaleString('id-ID')} poin)`,
      right: `-${formatRupiah(pointsDiscountAmount)}`,
    });
  }
  if (transaction.tax_total > 0) {
    blocks.push({
      kind: 'pair',
      left: 'Pajak',
      right: formatRupiah(transaction.tax_total),
    });
  }
  blocks.push({ kind: 'divider', style: 'solid' });
  blocks.push({
    kind: 'pair',
    left: refundSummary.hasRefund ? 'Total Awal' : 'TOTAL',
    right: formatRupiah(transaction.grand_total),
    bold: true,
    large: !refundSummary.hasRefund,
  });
  blocks.push({ kind: 'spacer', height: 4 });
  blocks.push({
    kind: 'pair',
    left: 'Diterima',
    right: formatRupiah(transaction.amount_received),
  });
  if ((transaction.credit_amount ?? 0) > 0) {
    blocks.push({
      kind: 'pair',
      left: 'Sisa Utang',
      right: formatRupiah(transaction.credit_amount ?? 0),
      bold: true,
    });
  } else {
    blocks.push({
      kind: 'pair',
      left: 'Kembalian',
      right: formatRupiah(transaction.change_amount),
      bold: true,
    });
  }
  if (transaction.member_id) {
    const balanceNote = lastPointEntry
      ? ` · Saldo ${lastPointEntry.balance_after.toLocaleString('id-ID')}`
      : '';
    blocks.push({
      kind: 'pair',
      left: 'Poin Didapat',
      right: `+${(transaction.points_earned ?? 0).toLocaleString('id-ID')} poin${balanceNote}`,
    });
  }

  if (refundSummary.hasRefund) {
    if (refundPointsEarnedReversed > 0) {
      blocks.push({
        kind: 'pair',
        left: 'Poin Refund Dikurangi',
        right: `-${refundPointsEarnedReversed.toLocaleString('id-ID')} poin`,
      });
    }
    if (refundPointsRedeemedReturned > 0) {
      blocks.push({
        kind: 'pair',
        left: 'Poin Tukar Dikembalikan',
        right: `+${refundPointsRedeemedReturned.toLocaleString('id-ID')} poin`,
      });
    }
    blocks.push({ kind: 'divider', style: 'solid' });
    blocks.push({
      kind: 'pair',
      left:
        refundSummary.refundedUnitsTotal > 0
          ? `Refund (${refundSummary.refundedUnitsTotal} item)`
          : 'Refund',
      right: `-${formatRupiah(refundSummary.refundTotal)}`,
      bold: true,
    });
    blocks.push({ kind: 'divider', style: 'solid' });
    blocks.push({
      kind: 'pair',
      left: 'TOTAL BERSIH',
      right: formatRupiah(refundSummary.netTotal),
      bold: true,
      large: true,
    });
  }

  blocks.push({ kind: 'divider', style: 'dashed' });

  // Footer
  blocks.push({ kind: 'center', text: receiptFooter, size: 'sm' });
  blocks.push({ kind: 'spacer', height: 2 });
  blocks.push({
    kind: 'center',
    text: `Status: ${transaction.sync_status === 'synced' ? 'Tersinkron' : 'Tersimpan Lokal'}`,
    size: 'xs',
    muted: true,
  });

  return {
    widthMm,
    widthPx,
    paddingX,
    filename: buildReceiptImageFilename(transaction.receipt_number),
    blocks,
  };
}

function breakLongWord(
  ctx: CanvasRenderingContext2D,
  word: string,
  maxWidth: number,
): string[] {
  if (ctx.measureText(word).width <= maxWidth) return [word];
  const chunks: string[] = [];
  let current = '';
  for (const ch of word) {
    const next = current + ch;
    if (current && ctx.measureText(next).width > maxWidth) {
      chunks.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  breakWords = false,
): string[] {
  const safeMax = Math.max(40, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = '';
    for (const rawWord of words) {
      const parts = breakWords ? breakLongWord(ctx, rawWord, safeMax) : [rawWord];
      for (const word of parts) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(candidate).width > safeMax) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      }
    }
    if (line) lines.push(line);
  }

  return lines.length > 0 ? lines : [''];
}

interface DrawCommand {
  height: number;
  draw: (ctx: CanvasRenderingContext2D, topY: number) => void;
}

function layoutReceiptCommands(
  ctx: CanvasRenderingContext2D,
  model: ReceiptImageModel,
): { commands: DrawCommand[]; contentHeight: number } {
  const innerWidth = model.widthPx - model.paddingX * 2;
  const commands: DrawCommand[] = [];
  let contentHeight = 0;

  const push = (height: number, draw: DrawCommand['draw']) => {
    commands.push({ height, draw });
    contentHeight += height;
  };

  for (const block of model.blocks) {
    if (block.kind === 'spacer') {
      push(block.height, () => {});
      continue;
    }

    if (block.kind === 'divider') {
      const isDashed = block.style === 'dashed';
      push(isDashed ? 16 : 10, (ctx2, y) => {
        const lineY = Math.round(y + (isDashed ? 8 : 5)) + 0.5;
        ctx2.save();
        ctx2.strokeStyle = isDashed ? DIVIDER_DASHED : DIVIDER_SOLID;
        ctx2.lineWidth = 1;
        if (isDashed) ctx2.setLineDash([4, 3]);
        ctx2.beginPath();
        ctx2.moveTo(model.paddingX, lineY);
        ctx2.lineTo(model.widthPx - model.paddingX, lineY);
        ctx2.stroke();
        ctx2.restore();
      });
      continue;
    }

    if (block.kind === 'heading') {
      const font = `700 15px ${FONT_STACK}`;
      ctx.font = font;
      const lines = wrapTextLines(ctx, block.text, innerWidth);
      const lineHeight = 20;
      push(lines.length * lineHeight + 2, (ctx2, y) => {
        ctx2.font = font;
        ctx2.fillStyle = TEXT_PRIMARY;
        ctx2.textAlign = 'center';
        ctx2.textBaseline = 'top';
        lines.forEach((line, idx) => {
          ctx2.fillText(line, model.widthPx / 2, y + idx * lineHeight);
        });
      });
      continue;
    }

    if (block.kind === 'center') {
      const isXs = block.size === 'xs';
      const font = `400 ${isXs ? 10 : 11}px ${FONT_STACK}`;
      const lineHeight = isXs ? 14 : 16;
      const color = block.muted ? TEXT_SUBTLE : TEXT_PRIMARY;
      ctx.font = font;
      const lines = wrapTextLines(ctx, block.text, innerWidth);
      push(lines.length * lineHeight + 1, (ctx2, y) => {
        ctx2.font = font;
        ctx2.fillStyle = color;
        ctx2.textAlign = 'center';
        ctx2.textBaseline = 'top';
        lines.forEach((line, idx) => {
          ctx2.fillText(line, model.widthPx / 2, y + idx * lineHeight);
        });
      });
      continue;
    }

    if (block.kind === 'itemTitle') {
      const font = `700 11.5px ${FONT_STACK}`;
      const lineHeight = 16;
      ctx.font = font;
      const lines = wrapTextLines(ctx, block.text, innerWidth);
      push(lines.length * lineHeight + 1, (ctx2, y) => {
        ctx2.font = font;
        ctx2.fillStyle = TEXT_PRIMARY;
        ctx2.textAlign = 'left';
        ctx2.textBaseline = 'top';
        lines.forEach((line, idx) => {
          ctx2.fillText(line, model.paddingX, y + idx * lineHeight);
        });
      });
      continue;
    }

    // block.kind === 'pair'
    const fontSize = block.large ? 13 : 11;
    const lineHeight = block.large ? 19 : 16;
    const leftFont = `${block.bold ? 700 : 400} ${fontSize}px ${FONT_STACK}`;
    const rightFont = `${block.bold ? 700 : 400} ${fontSize}px ${FONT_STACK}`;
    const color = block.muted ? TEXT_MUTED : TEXT_PRIMARY;
    const gap = 8;

    ctx.font = rightFont;
    const rightMaxWidth = Math.floor(innerWidth * 0.62);
    const rightLines = wrapTextLines(ctx, block.right, rightMaxWidth, block.breakRight);
    const measuredRightWidth = Math.max(
      ...rightLines.map((line) => ctx.measureText(line).width),
      0,
    );

    ctx.font = leftFont;
    const leftMaxWidth = Math.max(64, innerWidth - Math.ceil(measuredRightWidth) - gap);
    const leftLines = wrapTextLines(ctx, block.left, leftMaxWidth);
    const totalLines = Math.max(leftLines.length, rightLines.length);

    push(totalLines * lineHeight + 2, (ctx2, y) => {
      ctx2.fillStyle = color;
      ctx2.textBaseline = 'top';

      ctx2.font = leftFont;
      ctx2.textAlign = 'left';
      leftLines.forEach((line, idx) => {
        ctx2.fillText(line, model.paddingX, y + idx * lineHeight);
      });

      ctx2.font = rightFont;
      ctx2.textAlign = 'right';
      rightLines.forEach((line, idx) => {
        ctx2.fillText(line, model.widthPx - model.paddingX, y + idx * lineHeight);
      });
    });
  }

  return { commands, contentHeight };
}

/**
 * Merender model struk menjadi Blob PNG resolusi tajam (2x DPR) secara lokal di browser.
 */
export async function renderReceiptPngBlob(model: ReceiptImageModel): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Pembuatan gambar struk hanya tersedia di browser.');
  }

  const paddingTop = 20;
  const paddingBottom = 22;
  const scale = 2;

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) {
    throw new Error('Browser tidak mendukung pembuatan gambar struk.');
  }

  const { commands, contentHeight } = layoutReceiptCommands(measureCtx, model);
  const totalHeight = Math.ceil(paddingTop + contentHeight + paddingBottom);

  const canvas = document.createElement('canvas');
  canvas.width = model.widthPx * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menyiapkan kanvas gambar struk.');
  }

  ctx.scale(scale, scale);

  // Kertas struk terang (selalu terang walau aplikasi mode gelap)
  ctx.fillStyle = PAPER_BG;
  ctx.fillRect(0, 0, model.widthPx, totalHeight);
  ctx.strokeStyle = PAPER_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, model.widthPx - 1, totalHeight - 1);

  let cursorY = paddingTop;
  for (const cmd of commands) {
    cmd.draw(ctx, cursorY);
    cursorY += cmd.height;
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal mengekspor gambar struk ke PNG.'));
      },
      'image/png',
    );
  });
}

async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Mencoba membagikan gambar struk PNG langsung lewat Web Share API saat online.
 * Jika offline atau browser belum mendukung berbagi file, otomatis menyalin PNG ke clipboard
 * (bila diizinkan) dan mengunduh file PNG ke perangkat.
 */
export async function shareOrDownloadReceiptImage(
  detail: CompletedTransactionDetail,
  settings?: StoreSettingsRecord,
  options: ShareReceiptImageOptions = {},
): Promise<ReceiptImageShareResult> {
  const model = buildReceiptImageModel(detail, settings, options.cashierName);
  const blob = await renderReceiptPngBlob(model);
  const isOnline = options.isOnline ?? true;

  if (isOnline && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], model.filename, { type: 'image/png' });
    const canShareFiles =
      typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });

    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title: `Struk ${detail.transaction.receipt_number}`,
        });
        return { outcome: 'shared', filename: model.filename };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { outcome: 'cancelled', filename: model.filename };
        }
        // Lanjut ke fallback salin + unduh bila berbagi file ditolak/tidak didukung browser.
      }
    }
  }

  const copied = await copyPngBlobToClipboard(blob);
  downloadPngBlob(blob, model.filename);
  return {
    outcome: copied ? 'copied_and_downloaded' : 'downloaded',
    filename: model.filename,
  };
}
