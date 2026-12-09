import type { TaskState } from '@/core/events';

export const STATE_LABEL: Record<TaskState, string> = {
  todo: 'Por hacer', in_progress: 'En curso', in_review: 'En revisión', done: 'Hecha', canceled: 'Cancelada',
};

/** Los cuatro estados que se ven: el círculo dice todo (vacío, medio, rayado, lleno). */
export type Glyph = 'todo' | 'prog' | 'blocked' | 'done' | 'canceled';

export const GLYPH_LABEL: Record<Glyph, string> = {
  todo: 'Por hacer', prog: 'En curso', blocked: 'Bloqueada', done: 'Hecha', canceled: 'Cancelada',
};

/** Estado visible de una tarea: bloqueada gana sobre por hacer/en curso; en revisión se ve como en curso. */
export function glyphOf(task: { state: TaskState; status?: string; blockedBy?: unknown[] }): Glyph {
  if (task.state === 'canceled') return 'canceled';
  if (task.state === 'done' || task.status === 'completed') return 'done';
  if (task.blockedBy && task.blockedBy.length > 0) return 'blocked';
  return task.state === 'in_progress' || task.state === 'in_review' ? 'prog' : 'todo';
}

function stateToGlyph(state: TaskState): Glyph {
  return state === 'in_progress' || state === 'in_review' ? 'prog' : state === 'done' ? 'done' : state === 'canceled' ? 'canceled' : 'todo';
}

/**
 * El círculo de estado. Decorativo salvo que se pase `label`. `pop` lo hace rebotar (al cambiar).
 */
export function StateGlyph({ glyph, size = 16, label, pop }: { glyph: Glyph; size?: number; label?: string; pop?: boolean }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  return (
    <span
      {...a11y}
      className={`st ${glyph === 'todo' ? '' : `st-${glyph}`} ${pop ? 'animate-pop' : ''}`}
      style={{ '--st-size': `${size}px` } as React.CSSProperties}
    >
      {glyph === 'done' ? '✓' : glyph === 'canceled' ? '✕' : ''}
    </span>
  );
}

/** Compatibilidad: ícono a partir del estado del flujo. */
export function StateIcon({ state, size = 16, label }: { state: TaskState; size?: number; label?: string }) {
  return <StateGlyph glyph={stateToGlyph(state)} size={size} label={label} />;
}

/** Barra fina de progreso (pasos, hijas, hitos). */
export function ProgressBar({ value, tone = 'done', className = '', label }: {
  value: number; tone?: 'done' | 'prog' | 'neon'; className?: string; label?: string;
}) {
  const color = tone === 'prog' ? 'var(--st-prog)' : tone === 'neon' ? 'var(--neon)' : 'var(--done-bg)';
  const pct = Math.max(0, Math.min(100, value));
  return (
    <span
      role={label ? 'progressbar' : undefined} aria-label={label} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(pct) : undefined} aria-hidden={label ? undefined : true}
      className={`block h-1 overflow-hidden bg-line ${className}`}
    >
      <span
        className="animate-fill block h-full transition-[width] duration-700 ease-[cubic-bezier(.76,0,.24,1)]"
        style={{ width: `${pct}%`, background: color }}
      />
    </span>
  );
}

/** Barra segmentada por estado: hechas, en curso, bloqueadas (rayado) y por hacer. */
export function SegmentedBar({ stats, height = 10 }: { stats: { done: number; active: number; blocked: number; todo: number }; height?: number }) {
  const parts: { key: string; title: string; className: string; n: number }[] = [
    { key: 'done', title: 'Hecha', className: 'bg-done', n: stats.done },
    { key: 'active', title: 'En curso', className: 'bg-st-prog', n: stats.active },
    { key: 'blocked', title: 'Bloqueada', className: 'patio-hatch', n: stats.blocked },
    { key: 'todo', title: 'Por hacer', className: 'border border-line bg-transparent', n: stats.todo },
  ];
  const cells = parts.flatMap((p) => Array.from({ length: p.n }, (_, i) => ({ ...p, id: `${p.key}-${i}` })));
  if (cells.length === 0) return null;
  return (
    <div aria-hidden="true" className="flex gap-[3px]" style={{ height }}>
      {cells.map((c, i) => <span key={c.id} title={c.title} className={`stagger box-border flex-1 ${c.className}`} style={{ '--i': i } as React.CSSProperties} />)}
    </div>
  );
}

/** ID corto en mono. */
export function ShortId({ id, className = '' }: { id: string; className?: string }) {
  return <span className={`patio-id whitespace-nowrap text-muted ${className}`}>{id}</span>;
}

export const PRIORITY_GLYPH: Record<number, [string, string, string]> = {
  5: ['!!!', 'var(--p-high)', 'Alta'], 3: ['!!', 'var(--p-med)', 'Media'], 1: ['!', 'var(--p-low)', 'Baja'],
};

/** Glifo de prioridad: !!! alta (naranja), !! media (ámbar), ! baja (verde). */
export function PriorityGlyph({ priority }: { priority: number }) {
  const p = PRIORITY_GLYPH[priority >= 5 ? 5 : priority >= 3 ? 3 : priority >= 1 ? 1 : 0];
  if (!p) return null;
  return (
    <span title={`Prioridad ${p[2].toLowerCase()}`} className="font-mono text-[12px] font-bold leading-none" style={{ color: p[1] }}>
      <span aria-hidden="true">{p[0]}</span>
      <span className="sr-only">Prioridad {p[2].toLowerCase()}</span>
    </span>
  );
}
