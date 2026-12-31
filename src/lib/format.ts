const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  const absFormatted = rupiahFormatter.format(Math.abs(safe));
  return safe < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

export function formatNumberId(value: number): string {
  const safe = Number.isFinite(value) ? Math.trunc(value) : 0;
  return rupiahFormatter.format(safe);
}

export function formatDateTimeId(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatReceiptDateTimeId(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatPaymentMethodLabel(
  method: 'cash' | 'bank_transfer_manual' | 'qris_manual',
): string {
  switch (method) {
    case 'cash':
      return 'Tunai';
    case 'bank_transfer_manual':
      return 'Transfer Bank (Manual)';
    case 'qris_manual':
      return 'QRIS (Manual)';
  }
}

export function formatStockReasonLabel(
  reason:
    | 'initial'
    | 'sale'
    | 'refund'
    | 'adjustment'
    | 'override_sale'
    | 'purchase'
    | 'supplier_return',
): string {
  switch (reason) {
    case 'initial':
      return 'Stok Awal';
    case 'sale':
      return 'Penjualan';
    case 'refund':
      return 'Pengembalian (Refund)';
    case 'adjustment':
      return 'Penyesuaian Stok';
    case 'override_sale':
      return 'Penjualan (Override Admin)';
    case 'purchase':
      return 'Pembelian Supplier';
    case 'supplier_return':
      return 'Retur ke Supplier';
  }
}

export function formatDateOnlyId(dateKeyOrIso: string): string {
  const normalized =
    /^\d{4}-\d{2}-\d{2}$/.test(dateKeyOrIso) ? `${dateKeyOrIso}T00:00:00` : dateKeyOrIso;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatShortDateId(dateKeyOrIso: string): string {
  const normalized =
    /^\d{4}-\d{2}-\d{2}$/.test(dateKeyOrIso) ? `${dateKeyOrIso}T00:00:00` : dateKeyOrIso;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatTimeOnlyId(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatTransactionStatusLabel(
  status: 'completed' | 'refunded' | 'partially_refunded',
): string {
  switch (status) {
    case 'completed':
      return 'Selesai';
    case 'partially_refunded':
      return 'Refund Sebagian';
    case 'refunded':
      return 'Refund Penuh';
  }
}

export function formatSyncStatusLabel(status: 'pending' | 'synced' | 'failed'): string {
  switch (status) {
    case 'pending':
      return 'Menunggu Sinkronisasi';
    case 'synced':
      return 'Tersinkron';
    case 'failed':
      return 'Gagal Sinkron';
  }
}
