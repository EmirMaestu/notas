'use client';

import { Pin, PinOff, Trash2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import type { TaskState } from '@/core/events';
import type { SavedFilters } from '@/core/saved-views';
import { deleteViewAction, saveViewAction } from '@/app/app/actions';
import { ConfirmDialog } from '../confirm-dialog';
import { STATE_LABEL } from '../issues/status';
import { useToast } from '../toast';
import { button, field, iconButton, selectField } from '../ui';
import { SAVE_ERROR } from '../workspace-context';

const STATES: TaskState[] = ['todo', 'in_progress', 'in_review', 'done', 'canceled'];
const DUE: [NonNullable<SavedFilters['due']>, string][] = [['overdue', 'Vencidas'], ['today', 'Hasta hoy'], ['week', 'Esta semana'], ['none', 'Sin fecha']];
const PRIO: [number, string][] = [[5, 'Alta'], [3, 'Media o más'], [1, 'Con prioridad']];

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      <span id={id} className="text-label">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className="pui-chip">{children}</button>;
}

/** Constructor de filtros de una vista guardada: se combinan, se le pone nombre y se fija en la barra lateral. */
export function ViewFilterBar({
  id, name, pinned, filters, dirty, lists,
}: { id?: string; name: string; pinned: boolean; filters: SavedFilters; dirty: boolean; lists: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(name);
  const [confirming, setConfirming] = useState(false);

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
  function applyTag(raw: string) {
    const tag = raw.trim().replace(/^#/, '') || undefined;
    if (tag !== filters.tag) apply({ ...filters, tag });
  }
  function save(extra: { pinned?: boolean } = {}) {
    start(async () => {
      const result = await saveViewAction({ id, name: title.trim() || 'Vista', filters, pinned: extra.pinned ?? pinned })
        .catch(() => ({ ok: false as const, error: SAVE_ERROR }));
      if (!result.ok) { toast({ tone: 'error', message: result.error }); return; }
      toast({
        tone: 'ok',
        message: extra.pinned !== undefined ? (extra.pinned ? 'Vista fijada en la barra' : 'Vista sacada de la barra') : id ? 'Vista guardada' : 'Vista creada y fijada en la barra',
      });
      router.replace(`/app/views/${result.data.id}`, { scroll: false });
    });
  }
  function remove() {
    if (!id) return;
    start(async () => {
      const r = await deleteViewAction(id).catch(() => ({ ok: false as const, error: SAVE_ERROR }));
      setConfirming(false);
      if (!r.ok) { toast({ tone: 'error', message: r.error }); return; }
      toast({ tone: 'ok', message: 'Vista borrada' });
      router.push('/app/today');
    });
  }

  return (
    <div className="pui-card flex flex-col gap-5">
      <Group label="Estado">
        {STATES.map((s) => <Chip key={s} on={filters.states?.includes(s) ?? false} onClick={() => toggleState(s)}>{STATE_LABEL[s]}</Chip>)}
      </Group>
      <div className="flex flex-wrap gap-x-10 gap-y-5">
        <Group label="Fecha">
          {DUE.map(([k, l]) => <Chip key={k} on={filters.due === k} onClick={() => apply({ ...filters, due: filters.due === k ? undefined : k })}>{l}</Chip>)}
        </Group>
        <Group label="Prioridad">
          {PRIO.map(([k, l]) => (
            <Chip key={k} on={filters.minPriority === k} onClick={() => apply({ ...filters, minPriority: filters.minPriority === k ? undefined : k })}>{l}</Chip>
          ))}
        </Group>
        <Group label="Mostrar solo">
          <Chip on={filters.assignee === 'me'} onClick={() => apply({ ...filters, assignee: filters.assignee === 'me' ? undefined : 'me' })}>Asignadas a mí</Chip>
          <Chip on={Boolean(filters.ready)} onClick={() => apply({ ...filters, ready: !filters.ready, blocked: undefined })}>Listas para empezar</Chip>
          <Chip on={Boolean(filters.blocked)} onClick={() => apply({ ...filters, blocked: !filters.blocked, ready: undefined })}>Bloqueadas</Chip>
        </Group>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-label">
          Lista
          <select aria-label="Lista" value={filters.listId ?? ''} onChange={(e) => apply({ ...filters, listId: e.target.value || undefined })} className={selectField}>
            <option value="">Todas las listas</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-label">
          Etiqueta
          <input
            key={filters.tag ?? ''} aria-label="Etiqueta" placeholder="Por ejemplo, cliente" defaultValue={filters.tag ?? ''}
            onBlur={(e) => applyTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') applyTag(e.currentTarget.value); }}
            className={field}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t border-line pt-5">
        <label className="flex min-w-0 flex-1 basis-60 flex-col gap-2 text-label">
          Nombre de la vista
          <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Nombre de la vista" placeholder="Por ejemplo, Urgentes de la semana" className={field} />
        </label>
        <div className="flex h-12 items-center gap-2 max-sm:w-full">
          {id && (
            <>
              <button
                type="button" disabled={pending} onClick={() => save({ pinned: !pinned })} title={pinned ? 'Sacar de la barra' : 'Fijar en la barra'}
                aria-label={pinned ? 'Sacar de la barra' : 'Fijar en la barra'} className={iconButton()}
              >
                {pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
              </button>
              <button type="button" disabled={pending} aria-label="Borrar vista" title="Borrar vista" onClick={() => setConfirming(true)} className={iconButton()}>
                <Trash2 aria-hidden="true" />
              </button>
            </>
          )}
          <button type="button" disabled={pending || (!dirty && title === name)} onClick={() => save()} className={button('secondary', 'lg', 'max-sm:flex-1')}>
            Guardar vista
          </button>
        </div>
      </div>
      {confirming && (
        <ConfirmDialog
          title={`¿Borrar «${name}»?`} body="Se borra la vista. Las tareas que muestra no cambian." confirmLabel="Borrar vista"
          pending={pending} onCancel={() => setConfirming(false)} onConfirm={remove}
        />
      )}
    </div>
  );
}
