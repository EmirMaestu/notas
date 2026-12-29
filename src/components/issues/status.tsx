import { Flag } from 'lucide-react';
import type { TaskState } from '@/core/events';

export const STATE_LABEL: Record<TaskState, string> = {
  todo: 'Por hacer', in_progress: 'En curso', in_review: 'En revisión', done: 'Hecha', canceled: 'Cancelada',
};

/** Los estados que se ven: el círculo dice todo (vacío, medio, con barra, lleno). */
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

/** El círculo de estado: el mismo dibujo en filas, tablero, plan y detalle. Decorativo salvo que se pase `label`. */
export function StateGlyph({ glyph, size = 20, label }: { glyph: Glyph; size?: number; label?: string }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  return (
    <svg {...a11y} viewBox="0 0 24 24" width={size} height={size} fill="none" className={`glyph glyph-${glyph}`}>
      {glyph === 'done' || glyph === 'canceled' ? (
        <>
          <circle cx="12" cy="12" r="11" className="glyph-fill" />
          <path d={glyph === 'done' ? 'M7.2 12.4l3.2 3.2 6.4-6.9' : 'M8.5 8.5l7 7M15.5 8.5l-7 7'} className="glyph-mark" pathLength={1} />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="10" className="glyph-ring" />
          {glyph === 'prog' && <path d="M12 6a6 6 0 0 1 0 12z" className="glyph-fill" />}
          {glyph === 'blocked' && <path d="M7.75 12h8.5" className="glyph-mark" pathLength={1} />}
        </>
      )}
    </svg>
  );
}

/** El círculo a partir del estado del flujo (sin mirar bloqueos). */
export function StateIcon({ state, size = 18, label }: { state: TaskState; size?: number; label?: string }) {
  return <StateGlyph glyph={stateToGlyph(state)} size={size} label={label} />;
}

/** Barra de progreso (pasos, hitos). Dentro de una tarjeta bosque toma sola los colores de ahí. */
export function ProgressBar({ value, className = '', label }: { value: number; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <span
      role={label ? 'progressbar' : undefined} aria-label={label} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(pct) : undefined} aria-hidden={label ? undefined : true}
      className={`pui-progress block ${className}`} style={{ '--p': `${pct}%` } as React.CSSProperties}
    >
      {pct > 0 && <i />}
    </span>
  );
}

export const PRIORITY: Record<number, { label: string; color: string }> = {
  5: { label: 'Alta', color: 'var(--pui-prio-high)' },
  3: { label: 'Media', color: 'var(--pui-prio-mid)' },
  1: { label: 'Baja', color: 'var(--pui-prio-low)' },
};

/** Banderita de prioridad (roja alta, ámbar media, azul baja). Sin prioridad no muestra nada. */
export function PriorityFlag({ priority, size = 16 }: { priority: number; size?: number }) {
  const p = PRIORITY[priority];
  if (!p) return null;
  return (
    <span title={`Prioridad ${p.label.toLowerCase()}`} className="inline-flex shrink-0" style={{ color: p.color }}>
      <Flag size={size} strokeWidth={2} fill="currentColor" aria-hidden="true" />
      <span className="sr-only">Prioridad {p.label.toLowerCase()}</span>
    </span>
  );
}
