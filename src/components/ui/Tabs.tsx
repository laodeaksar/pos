import { formatNumberId } from '@/lib/format';

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const daisySizeClass: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'tabs-xs',
  sm: 'tabs-sm',
  md: 'tabs-md',
};

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className = '',
}: TabsProps<T>) {
  return (
    <div className={`w-fit max-w-full overflow-x-auto touch-pan-x pb-0.5 ${className}`.trim()}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`tabs tabs-box ${daisySizeClass[size]} w-max flex-nowrap! items-center gap-1 bg-base-200 border border-base-300`}
      >
        {items.map((item) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              disabled={item.disabled}
              aria-selected={active}
              onClick={() => onChange(item.value)}
              className={`tab flex-nowrap! items-center gap-1.5 whitespace-nowrap shrink-0 px-3 font-medium leading-none transition-colors ${
                active
                  ? 'tab-active bg-base-100 text-primary font-semibold'
                  : 'text-base-content/75 hover:text-base-content'
              }`}
            >
              <span className="whitespace-nowrap">{item.label}</span>
              {item.count !== undefined && (
                <span className="text-[11px] font-money tabular-nums opacity-70 whitespace-nowrap">
                  {formatNumberId(item.count)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
