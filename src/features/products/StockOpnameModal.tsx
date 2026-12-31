import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardCheck, Save, Trash2 } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Modal,
  NumberInput,
  SearchInput,
  Select,
  TextInput,
  useConfirm,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import type { CategoryRecord, ProductRecord } from '@/lib/db/schema';
import {
  cancelStockOpnameDraft,
  completeStockOpname,
  getStockOpnameDetail,
  listStockOpnameSessions,
  saveStockOpnameDraft,
} from '@/lib/db/stock-opname.repo';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { isDecimalUnit } from '@/lib/quantity';
import { productBaseUnit } from '@/lib/unit';
import { u } from '@/styles/utilities';
import { computeOpnameVariance, summarizeOpnameEntries } from './stock-opname.logic';

export interface StockOpnameModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductRecord[];
  categories: CategoryRecord[];
  onCompleted: (message: string) => void;
}

export function StockOpnameModal({
  open,
  onClose,
  products,
  categories,
  onCompleted,
}: StockOpnameModalProps) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [physicalMap, setPhysicalMap] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'count' | 'history'>('count');

  const sessions = useLiveQuery(
    () => (open ? listStockOpnameSessions(db) : Promise.resolve([])),
    [open],
  );
  const draftSession = useMemo(
    () => (sessions ?? []).find((s) => s.status === 'draft') ?? null,
    [sessions],
  );

  const activeProducts = useMemo(
    () => products.filter((p) => p.deleted_at === null && p.is_active),
    [products],
  );

  // Muat draf terakhir saat modal dibuka
  useEffect(() => {
    if (!open) return;
    setError(null);
    let cancelled = false;
    const hydrate = async () => {
      const existingSessions = await listStockOpnameSessions(db);
      const draft = existingSessions.find((s) => s.status === 'draft');
      if (cancelled) return;
      if (draft) {
        const detail = await getStockOpnameDetail(draft.id, db);
        if (cancelled || !detail) return;
        setActiveSessionId(draft.id);
        setCategoryFilter(draft.category_id ?? 'all');
        setReason(draft.note ?? '');
        const nextMap: Record<string, number> = {};
        for (const item of detail.items) {
          nextMap[item.product_id] = item.physical_stock;
        }
        setPhysicalMap(nextMap);
      } else {
        setActiveSessionId(null);
        setCategoryFilter('all');
        setReason('');
        setPhysicalMap({});
      }
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [open, db]);

  const scopedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [activeProducts, categoryFilter, search]);

  const draftEntries = useMemo(() => {
    return activeProducts
      .filter((p) => (categoryFilter === 'all' ? true : p.category_id === categoryFilter))
      .filter((p) => Object.prototype.hasOwnProperty.call(physicalMap, p.id))
      .map((p) => ({
        productId: p.id,
        systemStock: p.stock_on_hand,
        physicalStock: physicalMap[p.id] ?? p.stock_on_hand,
        baseUnit: productBaseUnit(p),
      }));
  }, [activeProducts, categoryFilter, physicalMap]);

  const summary = useMemo(() => summarizeOpnameEntries(draftEntries), [draftEntries]);

  const actor = useMemo(
    () => ({ actor_id: user?.id, actor_role: user?.role, actor_name: user?.name }),
    [user?.id, user?.name, user?.role],
  );

  const handleSaveDraft = async (): Promise<string | null> => {
    if (draftEntries.length === 0) {
      setError('Masukkan minimal satu angka stok fisik sebelum menyimpan draf.');
      return null;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveStockOpnameDraft(
        {
          sessionId: activeSessionId,
          categoryId: categoryFilter === 'all' ? null : categoryFilter,
          note: reason.trim() || null,
          items: draftEntries.map((e) => ({
            product_id: e.productId,
            physical_stock: e.physicalStock,
          })),
          ...actor,
        },
        db,
      );
      setActiveSessionId(saved.session.id);
      return saved.session.id;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan draf opname.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    if (reason.trim().length < 3) {
      setError('Alasan penyelesaian stock opname wajib diisi minimal 3 karakter.');
      return;
    }
    const confirmed = await confirm({
      title: 'Selesaikan Stock Opname?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          <strong>{formatNumberId(summary.discrepancyCount)}</strong> produk yang berselisih dari{' '}
          <strong>{formatNumberId(summary.itemCount)}</strong> produk terhitung akan disesuaikan
          stoknya melalui riwayat stok resmi.
        </p>
      ),
      confirmLabel: 'Terapkan Opname',
      cancelLabel: 'Batal',
      confirmVariant: 'primary',
    });
    if (!confirmed) return;

    const sessionId = await handleSaveDraft();
    if (!sessionId) return;

    setSaving(true);
    setError(null);
    try {
      const res = await completeStockOpname({ sessionId, reason: reason.trim(), ...actor }, db);
      onCompleted(
        `Stock opname selesai: ${res.adjustedCount} produk disesuaikan stoknya.`,
      );
      setActiveSessionId(null);
      setPhysicalMap({});
      setReason('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan stock opname.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelDraft = async () => {
    if (!activeSessionId) return;
    const confirmed = await confirm({
      title: 'Batalkan Draf Opname?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Draf penghitungan fisik ini akan dibatalkan. Stok produk tidak berubah.
        </p>
      ),
      confirmLabel: 'Batalkan Draf',
      cancelLabel: 'Kembali',
      confirmVariant: 'error',
    });
    if (!confirmed) return;

    setSaving(true);
    try {
      await cancelStockOpnameDraft(activeSessionId, actor, db);
      setActiveSessionId(null);
      setPhysicalMap({});
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan draf.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Stock Opname Massal"
      description="Hitung stok fisik beberapa produk sekaligus. Selisih otomatis menjadi riwayat penyesuaian stok."
      size="lg"
      footer={
        view === 'history' ? (
          <Button variant="primary" onClick={onClose}>
            Tutup
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Tutup
            </Button>
            {activeSessionId && (
              <Button
                variant="outline"
                leftIcon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={() => void handleCancelDraft()}
                disabled={saving}
              >
                Batal Draf
              </Button>
            )}
            <Button
              variant="secondary"
              leftIcon={<Save {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => void handleSaveDraft()}
              disabled={saving || draftEntries.length === 0}
            >
              Simpan Draf
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleComplete()}
              disabled={saving || draftEntries.length === 0}
            >
              {saving ? 'Menyimpan...' : 'Selesaikan'}
            </Button>
          </>
        )
      }
    >
      <div data-sx="space-y-4">
        <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
          <div {...stylex.props(u.flex, u.gap_2)}>
            <Button
              size="xs"
              variant={view === 'count' ? 'primary' : 'outline'}
              onClick={() => setView('count')}
            >
              Hitung Fisik
            </Button>
            <Button
              size="xs"
              variant={view === 'history' ? 'primary' : 'outline'}
              onClick={() => setView('history')}
            >
              Riwayat ({formatNumberId(sessions?.length ?? 0)})
            </Button>
          </div>
          {draftSession && view === 'count' && (
            <Badge variant="warning" size="sm">
              Draf Aktif
            </Badge>
          )}
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {view === 'history' ? (
          (sessions ?? []).length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Belum ada riwayat opname"
              description="Sesi stock opname yang disimpan atau diselesaikan akan muncul di sini."
            />
          ) : (
            <div {...stylex.props(u.flex_col, u.gap_2, u.max_h_80, u.overflow_y_auto)}>
              {(sessions ?? []).map((s) => (
                <div
                  key={s.id}
                  {...stylex.props(u.rounded_lg, u.border_default, u.px_3, u.py_2_5)}
                  data-sx="space-y-1"
                >
                  <div {...stylex.props(u.flex_between, u.gap_2)}>
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                      {formatDateTimeId(s.completed_at ?? s.created_at)}
                    </p>
                    <Badge
                      size="sm"
                      variant={
                        s.status === 'completed'
                          ? 'success'
                          : s.status === 'draft'
                            ? 'warning'
                            : 'ghost'
                      }
                    >
                      {s.status === 'completed'
                        ? 'Selesai'
                        : s.status === 'draft'
                          ? 'Draf'
                          : 'Batal'}
                    </Badge>
                  </div>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    {formatNumberId(s.item_count)} dihitung · {formatNumberId(s.discrepancy_count)}{' '}
                    berselisih · Oleh {s.created_by_name_snapshot}
                  </p>
                  {s.note && <p {...stylex.props(u.text_xs, u.text_base_content_75)}>{s.note}</p>}
                </div>
              ))}
            </div>
          )
        ) : (
          <div data-sx="space-y-3">
            <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.combo_grid_cols_1_sm_grid_cols_2, u.gap_2)}>
              <div>
                <p {...stylex.props(u.mb_1, u.text_xs, u.font_medium, u.text_base_content_75)}>
                  Cari Produk
                </p>
                <SearchInput
                  ariaLabel="Cari produk stock opname"
                  value={search}
                  onChange={setSearch}
                  placeholder="Nama, SKU, atau barcode..."
                />
              </div>
              <Select
                label="Kategori"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'Semua Kategori' },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>

            <div {...stylex.props(u.flex, u.flex_wrap, u.gap_2)}>
              <Badge variant="ghost">Terhitung: {formatNumberId(summary.itemCount)}</Badge>
              <Badge variant={summary.discrepancyCount > 0 ? 'warning' : 'success'}>
                Berselisih: {formatNumberId(summary.discrepancyCount)}
              </Badge>
            </div>

            <div {...stylex.props(u.flex_col, u.gap_2, u.max_h_80, u.overflow_y_auto)}>
              {scopedProducts.map((product) => {
                const baseUnit = productBaseUnit(product);
                const hasValue = Object.prototype.hasOwnProperty.call(physicalMap, product.id);
                const physicalVal = hasValue ? physicalMap[product.id]! : '';
                const variance =
                  hasValue
                    ? computeOpnameVariance(product.stock_on_hand, physicalMap[product.id]!, baseUnit)
                    : 0;

                return (
                  <div
                    key={product.id}
                    {...stylex.props(u.rounded_lg, u.border_default, u.px_3, u.py_2_5)}
                  >
                    <div {...stylex.props(u.flex_between, u.gap_3)}>
                      <div {...stylex.props(u.min_w_0)}>
                        <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content, u.truncate)}>
                          {product.name}
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                          {product.sku} · Sistem: {formatNumberId(product.stock_on_hand)} {baseUnit}
                          {hasValue && variance !== 0 && (
                            <span
                              {...stylex.props(
                                u.font_semibold,
                                variance > 0 ? u.text_success : u.text_error,
                              )}
                            >
                              {` · Selisih: ${variance > 0 ? '+' : ''}${formatNumberId(variance)} ${baseUnit}`}
                            </span>
                          )}
                        </p>
                      </div>
                      <div {...stylex.props(u.w_34, u.shrink_0)}>
                        <NumberInput
                          aria-label={`Stok fisik ${product.name}`}
                          placeholder={String(product.stock_on_hand)}
                          value={physicalVal}
                          allowDecimal={isDecimalUnit(baseUnit)}
                          suffixText={baseUnit}
                          onValueChange={(val) => {
                            setPhysicalMap((prev) => {
                              if (val === '') {
                                const next = { ...prev };
                                delete next[product.id];
                                return next;
                              }
                              return { ...prev, [product.id]: Number(val) };
                            });
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <TextInput
              label="Alasan / Catatan Opname"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Mis. opname akhir bulan Desember"
              helperText="Wajib diisi minimal 3 karakter saat menyelesaikan opname."
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
