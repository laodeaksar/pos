import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { z } from 'zod';
import { Alert, FormModal, PhoneInput, TextInput, ToggleField, useToast } from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import type { SupplierRecord, UserRole } from '@/lib/db/schema';
import { createSupplier, updateSupplier } from '@/lib/db/suppliers.repo';
import { getFieldError } from '@/lib/form';
import { PHONE_ERROR_MESSAGE, isValidIndonesianPhone } from '@/lib/phone';

const supplierFormSchema = z.object({
  name: z.string().trim().min(2, 'Nama supplier minimal 2 karakter.').max(120),
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((value) => isValidIndonesianPhone(value), {
      message: PHONE_ERROR_MESSAGE,
    }),
  address: z.string().trim().max(250),
  is_active: z.boolean(),
});

interface SupplierFormValues {
  name: string;
  phone: string;
  address: string;
  is_active: boolean;
}

const EMPTY_SUPPLIER_FORM: SupplierFormValues = {
  name: '',
  phone: '',
  address: '',
  is_active: true,
};

export interface SupplierFormModalProps {
  open: boolean;
  editingSupplier: SupplierRecord | null;
  onClose: () => void;
  actorRole?: UserRole;
  actorId?: string;
}

export function SupplierFormModal({
  open,
  editingSupplier,
  onClose,
  actorRole,
  actorId,
}: SupplierFormModalProps) {
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [modalError, setModalError] = useState<string | null>(null);
  const [supplierDefaults, setSupplierDefaults] = useState<SupplierFormValues>(EMPTY_SUPPLIER_FORM);

  const form = useForm({
    defaultValues: supplierDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: supplierFormSchema },
    onSubmit: async ({ value }) => {
      setModalError(null);
      try {
        const input = {
          name: value.name.trim(),
          phone: value.phone.trim() || null,
          address: value.address.trim() || null,
          is_active: value.is_active,
          actor_role: actorRole,
          actor_id: actorId,
        };
        if (editingSupplier) {
          await updateSupplier(editingSupplier.id, input, db);
          showToast(`Supplier "${input.name}" diperbarui.`, 'success');
        } else {
          await createSupplier(input, db);
          showToast(`Supplier "${input.name}" ditambahkan.`, 'success');
        }
        setSupplierDefaults(EMPTY_SUPPLIER_FORM);
        form.reset(EMPTY_SUPPLIER_FORM);
        onClose();
      } catch (err) {
        setModalError(err instanceof Error ? err.message : 'Gagal menyimpan supplier.');
      }
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (!open) return;
    setModalError(null);
    const nextDefaults: SupplierFormValues = editingSupplier
      ? {
          name: editingSupplier.name,
          phone: editingSupplier.phone ?? '',
          address: editingSupplier.address ?? '',
          is_active: editingSupplier.is_active,
        }
      : EMPTY_SUPPLIER_FORM;
    setSupplierDefaults(nextDefaults);
    form.reset(nextDefaults);
  }, [open, editingSupplier, form]);

  const handleClose = () => {
    setModalError(null);
    setSupplierDefaults(EMPTY_SUPPLIER_FORM);
    form.reset(EMPTY_SUPPLIER_FORM);
    onClose();
  };

  return (
    <FormModal
      open={open}
      onClose={handleClose}
      onSubmit={() => {
        void form.handleSubmit();
      }}
      title={editingSupplier ? 'Ubah Supplier' : 'Tambah Supplier'}
      description="Simpan nama, kontak, alamat, dan status aktif supplier."
      size="md"
      submitLabel={editingSupplier ? 'Simpan Supplier' : 'Tambah Supplier'}
      submitting={submitting}
    >
      <div data-sx="space-y-3">
        {modalError && <Alert variant="error">{modalError}</Alert>}
        <form.Field name="name">
          {(field) => (
            <TextInput
              label="Nama Supplier"
              required
              placeholder="Contoh: CV Sembako Makmur"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
        <form.Field name="phone">
          {(field) => (
            <PhoneInput
              label="Telepon"
              value={field.state.value}
              onBlur={field.handleBlur}
              onValueChange={field.handleChange}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
        <form.Field name="address">
          {(field) => (
            <TextInput
              label="Alamat"
              placeholder="Contoh: Jl. Pasar Baru No. 1"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
        <form.Field name="is_active">
          {(field) => (
            <ToggleField
              label="Supplier Aktif"
              description="Supplier nonaktif tidak dapat dipilih untuk pembelian baru; utangnya tetap dapat dibayar."
              checked={field.state.value}
              onCheckedChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>
      </div>
    </FormModal>
  );
}
