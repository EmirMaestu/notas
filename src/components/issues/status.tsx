import type { TaskState } from '@/core/events';

export const STATE_LABEL: Record<TaskState, string> = {
  todo: 'Por hacer', in_progress: 'En curso', in_review: 'En revisión', done: 'Hecha', canceled: 'Cancelada',
};

/**
 * Ícono de estado (nunca solo color): círculo vacío, medio círculo, círculo con punto, check y cruz.
 * Decorativo salvo que se pase `label`.
 */
export function StateIcon({ state, size = 16, label }: { state: TaskState; size?: number; label?: string }) {
  const common = 'inline-grid shrink-0 place-items-center rounded-full box-border font-mono font-bold leading-none';
  const style: React.CSSProperties = { width: size, height: size, fontSize: Math.round(size * 0.62) };
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  switch (state) {
    case 'in_progress':
      return (
        <span {...a11y} className={common} style={{
          ...style, border: '1.5px solid var(--st-prog)', background: 'linear-gradient(90deg,var(--st-prog) 50%,transparent 50%)',
        }} />
      );
    case 'in_review':
      return (
        <span {...a11y} className={common} style={{
          ...style, border: '1.5px solid var(--st-rev)',
          background: `radial-gradient(circle,var(--st-rev) 0 ${size * 0.19}px,transparent ${size * 0.22}px)`,
        }} />
      );
    case 'done':
      return <span {...a11y} className={`${common} bg-done text-done-fg`} style={style}>✓</span>;
    case 'canceled':
      return <span {...a11y} className={`${common} text-muted`} style={{ ...style, border: '1.5px solid var(--muted)' }}>✕</span>;
    default:
      return <span {...a11y} className={common} style={{ ...style, border: '1.5px solid var(--muted)' }} />;
  }
}

/** Anillo de progreso del padre (porcentaje de hijas hechas). */
export function ProgressRing({ pct, size = 18, label }: { pct: number; size?: number; label?: string }) {
  const mask = `radial-gradient(circle,transparent ${size / 2 - 4}px,#000 ${size / 2 - 3.5}px)`;
  return (
    <span
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size, height: size, background: `conic-gradient(var(--accent) ${pct}%, var(--border) 0)`,
        WebkitMask: mask, mask,
      }}
    />
  );
}

/** Barra segmentada por estado: hechas, en curso, bloqueadas (rayado) y por hacer. */
export function SegmentedBar({ stats, height = 10 }: { stats: { done: number; active: number; blocked: number; todo: number }; height?: number }) {
  const parts: { key: string; title: string; className: string; n: number }[] = [
    { key: 'done', title: 'Hecha', className: 'bg-done', n: stats.done },
    { key: 'active', title: 'En curso', className: 'bg-amber', n: stats.active },
    { key: 'blocked', title: 'Bloqueada', className: 'patio-hatch', n: stats.blocked },
    { key: 'todo', title: 'Por hacer', className: 'border border-fg/40 bg-transparent', n: stats.todo },
  ];
  const cells = parts.flatMap((p) => Array.from({ length: p.n }, (_, i) => ({ ...p, id: `${p.key}-${i}` })));
  if (cells.length === 0) return null;
  return (
    <div aria-hidden="true" className="flex gap-[3px]" style={{ height }}>
      {cells.map((c) => <span key={c.id} title={c.title} className={`flex-1 box-border ${c.className}`} />)}
    </div>
  );
}

/** ID corto como etiqueta mono entre corchetes. */
export function ShortId({ id, className = '' }: { id: string; className?: string }) {
  return <span className={`patio-id whitespace-nowrap text-muted ${className}`}>[ {id} ]</span>;
}

/** Glifo de prioridad: !!! alta (naranja), !! media (ámbar), ! baja (bosque). */
export function PriorityGlyph({ priority }: { priority: number }) {
  if (!priority) return null;
  const [glyph, color, label] = priority >= 5 ? ['!!!', 'var(--p-high)', 'Prioridad alta']
    : priority >= 3 ? ['!!', 'var(--p-med)', 'Prioridad media'] : ['!', 'var(--p-low)', 'Prioridad baja'];
  return (
    <span title={label} className="font-mono text-[12px] font-bold leading-none" style={{ color }}>
      <span aria-hidden="true">{glyph}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
