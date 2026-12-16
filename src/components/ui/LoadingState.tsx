export interface LoadingStateProps {
  label?: string;
  className?: string;
}

export function LoadingState({
  label = 'Memuat data lokal...',
  className = '',
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 py-12 text-base-content/70 ${className}`.trim()}
    >
      <span className="loading loading-spinner loading-md text-primary" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
