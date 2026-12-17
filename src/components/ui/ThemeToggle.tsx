import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '@/lib/theme';

export interface ThemeToggleProps {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
  size?: 'xs' | 'sm';
  compact?: boolean;
  showLabels?: boolean;
  fullWidth?: boolean;
}

const options: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: 'system', label: 'Sistem', icon: Monitor },
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
];

export function ThemeToggle({
  value,
  onChange,
  size = 'xs',
  compact = false,
  showLabels = false,
  fullWidth = false,
}: ThemeToggleProps) {
  const sizeClass = size === 'sm' ? 'btn-sm' : 'btn-xs';
  const iconClass = size === 'sm' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  return (
    <div
      role="group"
      aria-label="Pilihan tema tampilan"
      className={`join border border-base-300 bg-base-200 p-0.5 rounded-lg shrink-0 ${
        fullWidth ? 'w-full grid grid-cols-3' : ''
      }`}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            title={`Tema ${opt.label}`}
            onClick={() => onChange(opt.value)}
            className={`btn ${sizeClass} join-item border-0 gap-1.5 whitespace-nowrap ${
              fullWidth ? 'min-h-10' : size === 'sm' ? 'min-h-9' : 'min-h-8'
            } ${
              active
                ? 'bg-base-100 text-primary shadow-xs font-semibold'
                : 'bg-transparent text-base-content/70 hover:text-base-content'
            }`}
          >
            <Icon className={iconClass} aria-hidden="true" />
            {!compact && (
              <span className={showLabels ? 'inline' : 'hidden md:inline'}>{opt.label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
