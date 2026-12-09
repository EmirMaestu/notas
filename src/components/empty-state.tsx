import type { LucideIcon } from 'lucide-react';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
}

/** Vacío con sello: ícono en un cuadro tinta, título Phudu y una acción píldora. */
export function EmptyState({
  icon: Icon, title, body, action,
}: { icon: LucideIcon; title: string; body: string; action?: EmptyStateAction }) {
  const actionClass = action?.variant === 'secondary'
    ? 'border-fg bg-surface text-fg hover:bg-hover'
    : 'border-fg bg-fg text-bg hover:bg-neon hover:text-ink';
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-7 py-16 text-center">
      <span className="mb-2 grid h-12 w-12 -rotate-3 place-items-center bg-fg text-neon shadow-[3px_3px_0_var(--neon)]">
        <Icon size={22} aria-hidden="true" />
      </span>
      <p className="font-display text-[22px] font-bold uppercase leading-none">{title}</p>
      <p className="max-w-[280px] text-[13px] text-pretty text-muted">{body}</p>
      {action && (
        <button
          type="button" onClick={action.onClick}
          className={`mt-3 inline-flex h-9 items-center rounded-full border px-4 font-mono text-[11px] font-bold uppercase tracking-[.12em] transition-colors duration-120 ${actionClass}`}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
