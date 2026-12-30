import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useState } from 'react';
import {
  KeyRound,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, useConfirm, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import { formatUserRoleLabel } from '@/features/auth/auth.logic';
import type { UserCacheRecord } from '@/lib/db/schema';
import { UserFormModal } from './UserFormModal';
import { UserPinModal } from './UserPinModal';

export interface UsersPinTabProps {
  users: UserCacheRecord[];
}

export function UsersPinTab({ users }: UsersPinTabProps) {
  const { user: currentUser, isAdmin } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [accessBusyId, setAccessBusyId] = useState<string | null>(null);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserCacheRecord | null>(null);
  const [pinTargetUser, setPinTargetUser] = useState<UserCacheRecord | null>(null);

  const openAddUserModal = () => {
    setEditingUser(null);
    setUserModalOpen(true);
  };

  const openEditUserModal = (target: UserCacheRecord) => {
    setEditingUser(target);
    setUserModalOpen(true);
  };

  const handleToggleServerAccess = async (account: UserCacheRecord) => {
    const nextActive = !account.is_active;
    const accepted = await confirm({
      title: nextActive ? 'Aktifkan Kembali Akses Pengguna?' : 'Putuskan Sesi Pengguna?',
      message: nextActive
        ? `${account.name} dapat masuk online lagi dengan kata sandinya.`
        : `Sesi online ${account.name} diputus dan akunnya dinonaktifkan di server, misalnya bila HP-nya hilang. Ia tidak dapat masuk atau sinkron sampai Admin mengaktifkan kembali. Data lokal di perangkatnya tidak terhapus.`,
      confirmLabel: nextActive ? 'Aktifkan Kembali' : 'Putuskan Sesi',
      cancelLabel: 'Batal',
      confirmVariant: nextActive ? 'primary' : 'error',
    });
    if (!accepted) return;
    setAccessBusyId(account.id);
    try {
      const resp = await fetch('/api/auth/user-access', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: account.id, active: nextActive }),
      });
      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;
      if (!resp.ok || !payload?.ok) {
        throw new Error(payload?.message ?? 'Gagal mengubah akses pengguna di server.');
      }
      await getPosDatabase().users_cache.update(account.id, { is_active: nextActive });
      showToast(payload.message ?? 'Akses pengguna diperbarui.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengubah akses pengguna di server.',
        'error',
      );
    } finally {
      setAccessBusyId(null);
    }
  };

  return (
    <div data-sx="space-y-4">
      <Card
        title="Daftar Pengguna & PIN"
        subtitle="Kasir dapat melakukan transaksi dan melihat stok, sedangkan Admin memiliki kendali penuh atas harga, stok manual, refund, dan pengaturan."
        actions={
          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={openAddUserModal}
          >
            Tambah Pengguna
          </Button>
        }
      >
        {users.length === 0 ? (
          <EmptyState
            icon={<Users {...stylex.props(u.size_6)} aria-hidden="true" />}
            title="Belum ada pengguna tersimpan"
            description="Tambahkan akun Admin atau Kasir untuk mulai mengatur akses dan PIN perangkat."
          />
        ) : (
          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_1,
              u.md_grid_cols_2,
              u.gap_3,
              u.combo_grid_cols_1_md_grid_cols_2,
            )}
          >
            {users.map((account) => (
              <div
                key={account.id}
                {...stylex.props(
                  u.rounded_box,
                  u.border_default,
                  u.bg_base_100,
                  u.p_4,
                  u.flex_col_box,
                  u.justify_between,
                  u.gap_3,
                )}
              >
                <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_3)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <div {...stylex.props(u.flex_center_y, u.gap_2, u.flex_wrap)}>
                      <p {...stylex.props(u.font_semibold, u.text_base_content, u.truncate)}>
                        {account.name}
                      </p>
                      <Badge variant={account.role === 'admin' ? 'primary' : 'info'} size="xs">
                        {formatUserRoleLabel(account.role)}
                      </Badge>
                      {!account.is_active && (
                        <Badge variant="warning" size="xs">
                          Nonaktif
                        </Badge>
                      )}
                    </div>
                    {account.email && (
                      <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5, u.truncate)}>
                        {account.email}
                      </p>
                    )}
                    <p
                      {...stylex.props(
                        u.text_xs,
                        account.pin_hash ? u.text_base_content_60 : u.text_warning,
                        u.mt_1,
                        u.inline_flex_center_y,
                        u.gap_1,
                      )}
                    >
                      {account.pin_hash ? (
                        <ShieldCheck
                          {...stylex.props(u.size_3_5, u.text_success, u.shrink_0)}
                          aria-hidden="true"
                        />
                      ) : (
                        <ShieldAlert
                          {...stylex.props(u.size_3_5, u.text_warning, u.shrink_0)}
                          aria-hidden="true"
                        />
                      )}
                      {account.pin_hash ? 'PIN perangkat aktif' : 'PIN belum diatur'}
                    </p>
                  </div>
                </div>

                <div
                  {...stylex.props(
                    u.flex_center_y,
                    u.justify_end,
                    u.gap_2,
                    u.pt_2,
                    u.border_t,
                    u.border_base_300_70,
                  )}
                >
                  <Button
                    size="xs"
                    variant="outline"
                    leftIcon={<KeyRound {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    onClick={() => setPinTargetUser(account)}
                  >
                    Atur PIN
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    leftIcon={<Pencil {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    onClick={() => openEditUserModal(account)}
                  >
                    Ubah
                  </Button>
                  {isAdmin && account.id !== currentUser?.id && (
                    <Button
                      size="xs"
                      variant={account.is_active ? 'error' : 'outline'}
                      loading={accessBusyId === account.id}
                      leftIcon={<UserX {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                      onClick={() => void handleToggleServerAccess(account)}
                    >
                      {account.is_active ? 'Putuskan Sesi' : 'Aktifkan Akses'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <UserFormModal
        open={userModalOpen}
        editingUser={editingUser}
        onClose={() => setUserModalOpen(false)}
      />

      <UserPinModal targetUser={pinTargetUser} onClose={() => setPinTargetUser(null)} />
    </div>
  );
}
