import * as stylex from '@stylexjs/stylex';
import { History, Pencil, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  DetailFooter,
  DetailSection,
  DetailSummaryGrid,
  DetailSummaryItem,
  EmptyState,
  Modal,
  MoneyText,
} from '@/components/ui';
import type { MemberRecord, PointLedgerReason, PointLedgerRecord } from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { POINT_VALUE_RUPIAH } from '@/lib/loyalty';
import { formatPhoneDisplay } from '@/lib/phone';
import { u } from '@/styles/utilities';

const POINT_REASON_LABELS: Record<PointLedgerReason, string> = {
  earn: 'Poin belanja',
  redeem: 'Tukar poin',
  refund_earn_reversal: 'Refund: poin belanja dikurangi',
  refund_redeem_return: 'Refund: poin tukar dikembalikan',
  manual_adjustment: 'Penyesuaian Admin',
};

export interface MemberDetailModalProps {
  member: MemberRecord | null;
  history: PointLedgerRecord[];
  onClose: () => void;
  onEdit: (member: MemberRecord) => void;
  onDelete: (member: MemberRecord) => void;
}

export function MemberDetailModal({
  member,
  history,
  onClose,
  onEdit,
  onDelete,
}: MemberDetailModalProps) {
  return (
    <Modal
      open={member !== null}
      onClose={onClose}
      title={member ? `Detail Member · ${member.name}` : 'Detail Member'}
      description={
        member
          ? `${formatPhoneDisplay(member.phone, 'Tanpa telepon')} · Terdaftar ${formatDateTimeId(member.created_at)}`
          : undefined
      }
      size="lg"
      footer={
        <DetailFooter
          left={
            member ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Pencil {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                  onClick={() => {
                    onClose();
                    onEdit(member);
                  }}
                >
                  Ubah
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={
                    <Trash2 {...stylex.props(u.size_3_5, u.text_error)} aria-hidden="true" />
                  }
                  onClick={() => {
                    onClose();
                    onDelete(member);
                  }}
                >
                  Hapus
                </Button>
              </>
            ) : undefined
          }
          right={
            <Button variant="ghost" size="sm" onClick={onClose}>
              Tutup
            </Button>
          }
        />
      }
    >
      {member && (
        <div data-sx="space-y-4">
          <DetailSummaryGrid columns={3}>
            <DetailSummaryItem
              label="Saldo Poin"
              tone={member.points > 0 ? 'primary' : 'default'}
              value={`${formatNumberId(member.points)} poin`}
            />
            <DetailSummaryItem
              label="Nilai Tukar"
              tone={member.points > 0 ? 'success' : 'default'}
              value={<MoneyText amount={member.points * POINT_VALUE_RUPIAH} />}
              sublabel="1 poin = Rp100"
            />
            <DetailSummaryItem
              label="Status Member"
              numeric={false}
              fullSpanOnMobile
              value={
                <Badge variant={member.is_active ? 'success' : 'warning'} size="sm">
                  {member.is_active ? 'Aktif' : 'Nonaktif'}
                </Badge>
              }
              sublabel={`${formatNumberId(history.length)} mutasi poin`}
            />
          </DetailSummaryGrid>

          <DetailSection
            title="Riwayat Poin"
            count={history.length}
            isEmpty={history.length === 0}
            empty={
              <EmptyState
                icon={<History {...stylex.props(u.size_6)} aria-hidden="true" />}
                title="Belum ada riwayat poin"
                description="Mutasi poin dari belanja, penukaran, atau penyesuaian akan tercatat di sini."
              />
            }
          >
            {history.map((entry) => (
              <div
                key={entry.id}
                {...stylex.props(
                  u.flex_between,
                  u.gap_3,
                  u.px_3_5,
                  u.py_2_5,
                  u.text_sm,
                  u.text_base_content,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.font_medium, u.truncate)}>
                    {POINT_REASON_LABELS[entry.reason]}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    {formatDateTimeId(entry.created_at)}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </p>
                </div>
                <div {...stylex.props(u.text_right, u.shrink_0)}>
                  <p
                    {...stylex.props(
                      u.font_bold,
                      u.font_money,
                      u.tabular_nums,
                      entry.delta > 0 ? u.text_success : u.text_error,
                    )}
                  >
                    {entry.delta > 0 ? '+' : ''}
                    {formatNumberId(entry.delta)} poin
                  </p>
                  <p
                    {...stylex.props(
                      u.text_xs,
                      u.font_money,
                      u.tabular_nums,
                      u.text_base_content_60,
                    )}
                  >
                    Saldo {formatNumberId(entry.balance_after)} poin
                  </p>
                </div>
              </div>
            ))}
          </DetailSection>
        </div>
      )}
    </Modal>
  );
}
