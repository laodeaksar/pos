import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Alert, FormModal, NumberInput, Select, TextInput } from '@/components/ui';
import { DEFAULT_ADMIN_PIN_FOR_MVP_DEV } from '@/lib/db/database';
import { verifyAdminPin } from '@/lib/db/pin.repo';
import type { DiscountType } from '@/lib/money';

export type AdminPinModalMode =
  | {
      kind: 'stock_override';
      productName: string;
      availableStock: number;
      requestedQty: number;
      onApproved: (reason: string) => void;
    }
  | {
      kind: 'transaction_discount';
      currentType: DiscountType;
      currentValue: number;
      currentReason: string;
      onApproved: (type: DiscountType, value: number, reason: string) => void;
    }
  | {
      kind: 'item_discount';
      productName: string;
      currentType: DiscountType;
      currentValue: number;
      onApproved: (type: DiscountType, value: number, reason: string) => void;
    };

export interface AdminPinModalProps {
  mode: AdminPinModalMode | null;
  onClose: () => void;
}

export function AdminPinModal({ mode, onClose }: AdminPinModalProps) {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountValue, setDiscountValue] = useState<number | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setPin('');
    setError(null);
    if (mode.kind === 'stock_override') {
      setReason('');
    } else if (mode.kind === 'transaction_discount') {
      setDiscountType(mode.currentType === 'none' ? 'nominal' : mode.currentType);
      setDiscountValue(mode.currentValue > 0 ? mode.currentValue : '');
      setReason(mode.currentReason);
    } else {
      setDiscountType(mode.currentType === 'none' ? 'nominal' : mode.currentType);
      setDiscountValue(mode.currentValue > 0 ? mode.currentValue : '');
      setReason('');
    }
  }, [mode]);

  if (!mode) return null;

  const isDiscount = mode.kind === 'transaction_discount' || mode.kind === 'item_discount';

  const title =
    mode.kind === 'stock_override'
      ? 'Otorisasi PIN Admin — Override Stok'
      : mode.kind === 'item_discount'
        ? `Diskon Item — ${mode.productName}`
        : 'Diskon Transaksi (PIN Admin)';

  const description =
    mode.kind === 'stock_override'
      ? `Stok tercatat ${mode.productName} hanya ${mode.availableStock}, diminta ${mode.requestedQty}. Hanya Admin yang dapat menyetujui pengecualian stok.`
      : 'Sesuai aturan toko, pemberian diskon memerlukan persetujuan PIN Admin.';

  const handleSubmit = async () => {
    setError(null);

    if (mode.kind === 'stock_override' && reason.trim().length < 3) {
      setError('Alasan pengecualian stok wajib diisi (minimal 3 karakter).');
      return;
    }

    if (isDiscount) {
      if (discountType !== 'none') {
        const val = discountValue === '' ? 0 : discountValue;
        if (val < 0) {
          setError('Nilai diskon tidak boleh negatif.');
          return;
        }
        if (discountType === 'percent' && val > 100) {
          setError('Diskon persen maksimal 100%.');
          return;
        }
      }
      if (discountType !== 'none' && (discountValue === '' || discountValue > 0) && reason.trim().length < 3) {
        setError('Alasan pemberian diskon wajib diisi (minimal 3 karakter).');
        return;
      }
    }

    setVerifying(true);
    try {
      const result = await verifyAdminPin(pin);
      if (!result.valid) {
        setError(result.message ?? 'PIN Admin tidak sesuai.');
        return;
      }

      if (mode.kind === 'stock_override') {
        mode.onApproved(reason.trim());
      } else {
        const finalValue = discountType === 'none' || discountValue === '' ? 0 : discountValue;
        const finalType: DiscountType = finalValue === 0 ? 'none' : discountType;
        mode.onApproved(finalType, finalValue, reason.trim());
      }
      onClose();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <FormModal
      open={Boolean(mode)}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={title}
      description={description}
      size="sm"
      submitLabel="Setujui dengan PIN"
      submitting={verifying}
    >
      <div className="space-y-3.5">
        {error && <Alert variant="error">{error}</Alert>}

        {isDiscount && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Jenis Diskon"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              options={[
                { value: 'nominal', label: 'Nominal (Rp)' },
                { value: 'percent', label: 'Persen (%)' },
                { value: 'none', label: 'Hapus Diskon' },
              ]}
            />
            {discountType !== 'none' && (
              <NumberInput
                label="Nilai Diskon"
                prefixText={discountType === 'nominal' ? 'Rp' : undefined}
                suffixText={discountType === 'percent' ? '%' : undefined}
                placeholder="0"
                value={discountValue}
                onValueChange={setDiscountValue}
              />
            )}
          </div>
        )}

        <TextInput
          label={mode.kind === 'stock_override' ? 'Alasan Override Stok' : 'Alasan Diskon'}
          requiredMark
          placeholder={
            mode.kind === 'stock_override'
              ? 'Contoh: Barang fisik baru datang belum sempat input stok'
              : 'Contoh: Pembelian grosir / pelanggan tetap'
          }
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />

        <TextInput
          label="PIN Admin"
          requiredMark
          type="password"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          placeholder="Masukkan 6 digit PIN Admin"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ''))}
          helperText={`PIN disimpan terenkripsi hash+salt di perangkat. (PIN uji lokal MVP: ${DEFAULT_ADMIN_PIN_FOR_MVP_DEV})`}
          data-autofocus
        />

        <div className="flex items-center gap-2 text-xs text-base-content/65">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>Tindakan ini otomatis dicatat ke riwayat audit lokal.</span>
        </div>
      </div>
    </FormModal>
  );
}
