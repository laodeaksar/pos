import * as stylex from '@stylexjs/stylex';
import { MoneyText } from '@/components/ui';
import type { BundleRecord, ProductRecord } from '@/lib/db/schema';
import { u } from '@/styles/utilities';

export interface BundleCardProps {
  bundle: BundleRecord;
  productMap: Map<string, ProductRecord>;
  onAdd: (bundleId: string) => void;
}

export function BundleCard({ bundle, productMap, onAdd }: BundleCardProps) {
  return (
    <button
      type="button"
      onClick={() => onAdd(bundle.id)}
      {...stylex.props(
        u.rounded_box,
        u.border,
        u.border_base_300,
        u.bg_base_100,
        u.p_3,
        u.text_left,
      )}
    >
      <span
        {...stylex.props(u.block, u.font_semibold, u.text_sm, u.text_base_content, u.leading_snug)}
      >
        {bundle.name}
      </span>
      <span {...stylex.props(u.block, u.text_xs, u.text_base_content_65, u.mt_0_5)}>
        {bundle.items
          .map((item) => `${productMap.get(item.product_id)?.name ?? '?'} ×${item.quantity}`)
          .join(', ')}
      </span>
      <MoneyText amount={bundle.package_price} className={[u.block, u.mt_1, u.font_bold, u.text_primary]} />
    </button>
  );
}
