import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { History, Pencil, SearchX, Trash2, Users } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  GuideButton,
  IconButton,
  MoneyText,
  SearchInput,
  StatCard,
  Tabs,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import {
  listMembers,
  listPointLedgerForMember,
  softDeleteMember,
} from '@/lib/db/members.repo';
import type { MemberRecord } from '@/lib/db/schema';
import { matchesMemberSearch, searchMembersIndexed } from '@/lib/db/search.repo';
import { formatNumberId, formatRupiah } from '@/lib/format';
import { POINT_VALUE_RUPIAH } from '@/lib/loyalty';
import { formatPhoneDisplay } from '@/lib/phone';
import { detailModalStyles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import { MemberDetailModal } from './MemberDetailModal';
import { MemberFormModal } from './MemberFormModal';
import { createMemberColumns } from './members.columns';

type MemberStatusFilter = 'all' | 'active' | 'inactive';

const MEMBER_POINTS_GUIDE_ITEMS = [
  'Poin bertambah otomatis 1 poin per Rp10.000 total bersih transaksi selesai yang terhubung ke member.',
  'Poin dapat ditukar kasir menjadi potongan transaksi dengan nilai 1 poin = Rp100.',
  'Penukaran poin maksimal sebesar total belanja dan saldo poin member yang tersedia.',
] as const;

/**
 * Pengelolaan member khusus Admin (route /member,
 * hanya dirender saat fitur loyalitas aktif).
 * Aturan poin: 1 poin per Rp10.000 total bersih; 1 poin = potongan Rp100.
 */
export function MembersTab({ addMemberSignal = 0 }: { addMemberSignal?: number }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberRecord | null>(null);
  const [historyMemberId, setHistoryMemberId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberStatusFilter>('all');
  const [error, setError] = useState<string | null>(null);

  const members = useLiveQuery(() => listMembers({ includeInactive: true }, db), []);
  const history = useLiveQuery(
    async () => (historyMemberId ? listPointLedgerForMember(historyMemberId, db) : []),
    [historyMemberId],
  );
  const historyMember = members?.find((member) => member.id === historyMemberId) ?? null;

  const summary = useMemo(() => {
    const list = members ?? [];
    let activeCount = 0;
    let inactiveCount = 0;
    let totalPoints = 0;
    for (const member of list) {
      if (member.is_active) activeCount += 1;
      else inactiveCount += 1;
      totalPoints += Math.max(0, member.points);
    }
    return {
      totalCount: list.length,
      activeCount,
      inactiveCount,
      totalPoints,
      estimatedValue: totalPoints * POINT_VALUE_RUPIAH,
    };
  }, [members]);

  const indexedMemberIds = useLiveQuery(async () => {
    const q = searchQuery.trim();
    if (!q) return null;
    const matched = await searchMembersIndexed(q, { includeInactive: true }, db);
    return new Set(matched.map((item) => item.id));
  }, [searchQuery]);

  const filteredMembers = useMemo(() => {
    const list = members ?? [];
    const trimmedQuery = searchQuery.trim();
    return list.filter((member) => {
      if (statusFilter === 'active' && !member.is_active) return false;
      if (statusFilter === 'inactive' && member.is_active) return false;
      if (!trimmedQuery) return true;
      if (indexedMemberIds) return indexedMemberIds.has(member.id);
      return matchesMemberSearch(member, trimmedQuery);
    });
  }, [members, searchQuery, statusFilter, indexedMemberIds]);

  const closeForm = useCallback(() => {
    setFormOpen(false);
    setEditingMember(null);
  }, []);

  const startEdit = useCallback((member: MemberRecord) => {
    setEditingMember(member);
    setFormOpen(true);
  }, []);

  const startCreate = useCallback(() => {
    setEditingMember(null);
    setFormOpen(true);
  }, []);

  // Tombol Tambah Member ada di PageHeader halaman /member.
  const lastAddSignalRef = useRef(addMemberSignal);
  useEffect(() => {
    if (addMemberSignal !== lastAddSignalRef.current) {
      lastAddSignalRef.current = addMemberSignal;
      startCreate();
    }
  }, [addMemberSignal, startCreate]);

  const handleDelete = useCallback(
    async (member: MemberRecord) => {
      const confirmed = await confirm({
        title: 'Hapus Member?',
        message: `Member "${member.name}" dihapus dari pilihan kasir. Riwayat transaksi dan poin lama tetap utuh.`,
        confirmLabel: 'Hapus',
        cancelLabel: 'Batal',
        confirmVariant: 'error',
      });
      if (!confirmed) return;
      setError(null);
      try {
        await softDeleteMember(member.id, db, user?.role, user?.id);
        if (historyMemberId === member.id) setHistoryMemberId(null);
        if (editingMember?.id === member.id) closeForm();
        showToast(`Member "${member.name}" dihapus.`, 'success');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menghapus member.');
      }
    },
    [closeForm, confirm, db, editingMember?.id, historyMemberId, showToast, user?.id, user?.role],
  );

  const memberSuggestions = useMemo(
    () => (members ?? []).slice(0, 50).map((member) => member.name),
    [members],
  );

  const memberColumns = useMemo(
    () =>
      createMemberColumns({
        onShowHistory: (member) => setHistoryMemberId(member.id),
        onEdit: (member) => startEdit(member),
        onDelete: (member) => void handleDelete(member),
      }),
    [handleDelete, startEdit],
  );

  return (
    <div data-sx="space-y-4">
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_1,
          u.sm_grid_cols_3,
          u.gap_3,
          u.combo_grid_cols_1_sm_grid_cols_3,
        )}
      >
        <StatCard
          label="Member Terdaftar"
          value={`${formatNumberId(summary.activeCount)} aktif`}
          sublabel={`${formatNumberId(summary.inactiveCount)} nonaktif · total ${formatNumberId(summary.totalCount)}`}
        />
        <StatCard
          label="Total Poin Beredar"
          value={`${formatNumberId(summary.totalPoints)} poin`}
          sublabel="Akumulasi seluruh member terdaftar"
        />
        <StatCard
          label="Estimasi Nilai Tukar"
          tone="primary"
          value={<MoneyText amount={summary.estimatedValue} />}
          sublabel={`Tarif 1 poin = ${formatRupiah(POINT_VALUE_RUPIAH)}`}
          action={
            <GuideButton
              label="Info aturan poin member"
              title="Aturan Poin Member"
              description="Cara kerja perolehan dan penukaran poin loyalitas pelanggan."
              items={MEMBER_POINTS_GUIDE_ITEMS}
            />
          }
        />
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <MemberFormModal
        open={formOpen}
        editingMember={editingMember}
        onClose={closeForm}
        actorRole={user?.role}
        actorId={user?.id}
      />

      <Card
        title={`Daftar Member (${formatNumberId(filteredMembers.length)})`}
        subtitle="Kelola data member, saldo poin, dan status keaktifan."
        actions={
          <Tabs<MemberStatusFilter>
            ariaLabel="Filter status member"
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            items={[
              { value: 'all', label: 'Semua', count: summary.totalCount },
              { value: 'active', label: 'Aktif', count: summary.activeCount },
              { value: 'inactive', label: 'Nonaktif', count: summary.inactiveCount },
            ]}
          />
        }
      >
        <div data-sx="space-y-3">
          {summary.totalCount > 0 && (
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Cari member"
              ariaLabel="Pencarian member"
              suggestions={memberSuggestions}
            />
          )}

          {summary.totalCount === 0 ? (
            <EmptyState
              icon={<Users {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Belum ada member"
              description="Tekan tombol Tambah Member untuk menambahkan member pertama."
            />
          ) : filteredMembers.length === 0 ? (
            <EmptyState
              icon={<SearchX {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Member tidak ditemukan"
              description="Ubah kata kunci pencarian atau filter status untuk melihat member lain."
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                >
                  Reset Filter
                </Button>
              }
            />
          ) : (
            <>
              <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
                <DataTable
                  caption="Daftar member dan saldo poin"
                  rows={filteredMembers}
                  rowKey={(member) => member.id}
                  pageSize={15}
                  resetPageKey={`${searchQuery}|${statusFilter}`}
                  onRowClick={(member) => setHistoryMemberId(member.id)}
                  columns={memberColumns}
                />
              </div>

              <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                {filteredMembers.map((member) => {
                  const pointsValue = member.points * POINT_VALUE_RUPIAH;
                  return (
                    <div
                      key={member.id}
                      {...stylex.props(
                        u.rounded_box,
                        u.border_default,
                        u.bg_base_100,
                        u.p_3_5,
                      )}
                      data-sx="space-y-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setHistoryMemberId(member.id)}
                        {...stylex.props(detailModalStyles.cardTapArea)}
                        data-sx="space-y-2.5"
                      >
                        <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                          <div {...stylex.props(u.min_w_0, u.flex_1)}>
                            <p
                              {...stylex.props(
                                u.font_semibold,
                                u.text_sm,
                                u.text_base_content,
                                u.truncate,
                              )}
                            >
                              {member.name}
                            </p>
                            <p {...stylex.props(u.text_xs, u.text_base_content_60, u.mt_0_5, u.truncate)}>
                              {formatPhoneDisplay(member.phone, 'Tanpa telepon')}
                            </p>
                          </div>
                          <Badge variant={member.is_active ? 'success' : 'warning'} size="xs">
                            {member.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </div>

                        <div
                          {...stylex.props(
                            u.grid,
                            u.grid_cols_2,
                            u.gap_2,
                            u.rounded_box,
                            u.bg_base_200_40,
                            u.p_2_5,
                          )}
                        >
                          <div {...stylex.props(u.min_w_0)}>
                            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Saldo Poin</p>
                            <p
                              {...stylex.props(
                                u.text_sm,
                                u.font_semibold,
                                u.font_money,
                                u.tabular_nums,
                                u.text_base_content,
                              )}
                            >
                              {formatNumberId(member.points)} poin
                            </p>
                          </div>
                          <div {...stylex.props(u.min_w_0, u.text_right)}>
                            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Nilai Tukar</p>
                            <MoneyText
                              amount={pointsValue}
                              className={[
                                u.text_sm,
                                u.font_bold,
                                pointsValue > 0 ? u.text_success : u.text_base_content_65,
                              ]}
                            />
                          </div>
                        </div>
                      </button>

                      <div
                        {...stylex.props(
                          u.border_t_default,
                          u.pt_2_5,
                          u.flex_between,
                          u.gap_2,
                        )}
                      >
                        <Button
                          size="xs"
                          variant="outline"
                          leftIcon={<History {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                          onClick={() => setHistoryMemberId(member.id)}
                        >
                          Detail
                        </Button>
                        <div {...stylex.props(u.flex_center_y, u.gap_1)}>
                          <IconButton
                            size="xs"
                            variant="ghost"
                            label={`Ubah member ${member.name}`}
                            onClick={() => startEdit(member)}
                            icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                          />
                          <IconButton
                            size="xs"
                            variant="ghost"
                            className={[u.text_error]}
                            label={`Hapus member ${member.name}`}
                            onClick={() => void handleDelete(member)}
                            icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </Card>

      <MemberDetailModal
        member={historyMember}
        history={history ?? []}
        onClose={() => setHistoryMemberId(null)}
        onEdit={startEdit}
        onDelete={(member) => void handleDelete(member)}
      />
    </div>
  );
}
