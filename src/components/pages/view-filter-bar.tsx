'use client';

import { Pin, PinOff, Trash2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { TaskState } from '@/core/events';
import type { SavedFilters } from '@/core/saved-views';
import { deleteViewAction, saveViewAction } from '@/app/app/actions';
import { STATE_LABEL } from '../issues/status';
import { useToast } from '../toast';

const STATES: TaskState[] = ['todo', 'in_progress', 'in_review', 'done', 'canceled'];
const DUE: [NonNullable<SavedFilters['due']>, string][] = [['overdue', 'Vencidas'], ['today', 'Hasta hoy'], ['week', 'Esta semana'], ['none', 'Sin fecha']];
const PRIO: [number, string][] = [[5, 'Alta'], [3, 'Media o más'], [1, 'Con prioridad']];

const CHIP = 'inline-flex h-7 items-center rounded-full border px-3 font-mono text-[10px] font-bold uppercase tracking-[.1em] transition-colors duration-120';
const on = 'border-fg bg-fg text-bg';
const off = 'border-line bg-surface text-fg hover:border-fg';

/** Constructor de filtros de una vista guardada: chips combinables, guardar y fijar en la barra lateral. */
export function ViewFilterBar({
  id, name, pinned, filters, dirty, lists,
}: { id?: string; name: string; pinned: boolean; filters: SavedFilters; dirty: boolean; lists: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(name);

  function apply(next: SavedFilters) {
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && v !== false && !(Array.isArray(v) && v.length === 0)));
    router.replace(`${pathname}?f=${encodeURIComponent(JSON.stringify(clean))}`, { scroll: false });
  }
  function toggleState(s: TaskState) {
    const cur = new Set(filters.states ?? []);
    if (cur.has(s)) cur.delete(s);
    else cur.add(s);
    apply({ ...filters, states: [...cur] });
  }
  function save(extra: { pinned?: boolean } = {}) {
    start(async () => {
      const result = await saveViewAction({ id, name: title || 'Vista', filters, pinned: extra.pinned ?? pinned });
      if (!result.ok) { toast({ tone: 'error', message: result.error }); return; }
      toast({ tone: 'ai', message: id ? 'Vista guardada' : 'Vista creada y fijada en la barra' });
      router.replace(`/app/views/${result.data.id}`, { scroll: false });
    });
  }

  return (
    <div className="patio-card flex flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="patio-meta mr-1 w-16 text-muted">Estado</span>
        {STATES.map((s) => (
          <button key={s} type="button" aria-pressed={filters.states?.includes(s) ?? false} onClick={() => toggleState(s)} className={`${CHIP} ${filters.states?.includes(s) ? on : off}`}>
            {STATE_LABEL[s]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="patio-meta mr-1 w-16 text-muted">Fecha</span>
        {DUE.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filters.due === k} onClick={() => apply({ ...filters, due: filters.due === k ? undefined : k })} className={`${CHIP} ${filters.due === k ? on : off}`}>{l}</button>
        ))}
        <span className="patio-meta ml-3 mr-1 text-muted">Prioridad</span>
        {PRIO.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filters.minPriority === k} onClick={() => apply({ ...filters, minPriority: filters.minPriority === k ? undefined : k })} className={`${CHIP} ${filters.minPriority === k ? on : off}`}>{l}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="patio-meta mr-1 w-16 text-muted">Más</span>
        <button type="button" aria-pressed={filters.assignee === 'me'} onClick={() => apply({ ...filters, assignee: filters.assignee === 'me' ? undefined : 'me' })} className={`${CHIP} ${filters.assignee === 'me' ? on : off}`}>Asignadas a mí</button>
        <button type="button" aria-pressed={Boolean(filters.ready)} onClick={() => apply({ ...filters, ready: !filters.ready, blocked: undefined })} className={`${CHIP} ${filters.ready ? on : off}`}>Listas para arrancar</button>
        <button type="button" aria-pressed={Boolean(filters.blocked)} onClick={() => apply({ ...filters, blocked: !filters.blocked, ready: undefined })} className={`${CHIP} ${filters.blocked ? on : off}`}>Bloqueadas</button>
        <select
          aria-label="Lista" value={filters.listId ?? ''} onChange={(e) => apply({ ...filters, listId: e.target.value || undefined })}
          className={`${CHIP} ${filters.listId ? on : off}`}
        >
          <option value="">Todas las listas</option>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <input
          aria-label="Etiqueta" placeholder="#etiqueta" defaultValue={filters.tag ?? ''}
          onKeyDown={(e) => { if (e.key === 'Enter') apply({ ...filters, tag: e.currentTarget.value.replace(/^#/, '') || undefined }); }}
          className={`${CHIP} w-28 normal-case ${filters.tag ? on : off}`}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <input
          value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Nombre de la vista" placeholder="Nombre de la vista"
          className="h-8 min-w-0 flex-1 border-b border-line bg-transparent font-display text-[16px] font-bold uppercase outline-none focus:border-fg"
        />
        <button
          type="button" disabled={pending || (!dirty && title === name)} onClick={() => save()}
          className="inline-flex h-8 items-center rounded-full bg-fg px-4 font-mono text-[10px] font-bold uppercase tracking-[.12em] text-bg hover:bg-neon hover:text-ink disabled:opacity-40"
        >
          {id ? 'Guardar' : 'Guardar vista'}
        </button>
        {id && (
          <>
            <button type="button" disabled={pending} onClick={() => save({ pinned: !pinned })} aria-label={pinned ? 'Desfijar de la barra' : 'Fijar en la barra'} title={pinned ? 'Desfijar' : 'Fijar'} className="grid h-8 w-8 place-items-center rounded-full border border-fg hover:bg-hover">
              {pinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
            </button>
            <button
              type="button" disabled={pending} aria-label="Borrar vista" title="Borrar vista"
              onClick={() => start(async () => { const r = await deleteViewAction(id); if (r.ok) router.push('/app/today'); else toast({ tone: 'error', message: r.error }); })}
              className="grid h-8 w-8 place-items-center rounded-full border border-danger text-danger hover:bg-danger-bg"
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
