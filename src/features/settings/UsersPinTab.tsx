import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useState } from 'react';
import { KeyRound, Pencil, ShieldCheck, UserPlus } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { formatUserRoleLabel } from '@/features/auth/auth.logic';
import type { UserCacheRecord } from '@/lib/db/schema';
import { UserFormModal } from './UserFormModal';
import { UserPinModal } from './UserPinModal';

export interface UsersPinTabProps {
  users: UserCacheRecord[];
}

export function UsersPinTab({ users }: UsersPinTabProps) {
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

  return (
    <div data-sx="space-y-4">
      <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_3)}>
        <div>
          <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
            Daftar Pengguna & PIN
          </h2>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            Kasir dapat melakukan transaksi dan melihat stok, sedangkan Admin memiliki kendali penuh
            atas harga, stok manual, refund, dan pengaturan.
          </p>
        </div>
        <Button
          variant="primary"
          leftIcon={<UserPlus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          onClick={openAddUserModal}
        >
          Tambah Pengguna
        </Button>
      </div>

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
              u.border,
              u.border_base_300,
              u.bg_base_100,
              u.p_4,
              u.flex,
              u.flex_col,
              u.justify_between,
              u.gap_3,
            )}
          >
            <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_3)}>
              <div {...stylex.props(u.min_w_0)}>
                <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.flex_wrap)}>
                  <p {...stylex.props(u.font_semibold, u.text_base_content, u.truncate)}>
                    {account.name}
                  </p>
                  <Badge variant={account.role === 'admin' ? 'primary' : 'info'} size="xs">
                    {formatUserRoleLabel(account.role)}
                  </Badge>
                  {!account.is_active && (
                    <Badge variant="ghost" size="xs">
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
                    u.text_base_content_60,
                    u.mt_1,
                    u.inline_flex,
                    u.items_center,
                    u.gap_1,
                  )}
                >
                  <ShieldCheck
                    {...stylex.props(u.w_3_5, u.h_3_5, u.text_success, u.shrink_0)}
                    aria-hidden="true"
                  />
                  {account.pin_hash ? 'PIN perangkat aktif' : 'PIN belum diatur'}
                </p>
              </div>
            </div>

            <div
              {...stylex.props(
                u.flex,
                u.items_center,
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
                leftIcon={<KeyRound {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={() => setPinTargetUser(account)}
              >
                Atur PIN
              </Button>
              <Button
                size="xs"
                variant="ghost"
                leftIcon={<Pencil {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={() => openEditUserModal(account)}
              >
                Ubah
              </Button>
            </div>
          </div>
        ))}
      </div>

      <UserFormModal
        open={userModalOpen}
        editingUser={editingUser}
        onClose={() => setUserModalOpen(false)}
      />

      <UserPinModal targetUser={pinTargetUser} onClose={() => setPinTargetUser(null)} />
    </div>
  );
}
