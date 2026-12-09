'use client';

import { RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { memo, useEffect, useRef, useState } from 'react';
import type { TaskWithDetails } from '@/core/tasks';
import { createdViaClient, formatRowDate, localTime, stepsOf, trashNote } from '@/lib/format';
import { planTodayAction, restoreTaskAction, setParentAction, toggleTaskAction, updateTaskAction } from '@/app/app/actions';
import { Avatar } from './avatar';
import { GLYPH_LABEL, PriorityGlyph, StateGlyph, glyphOf } from './issues/status';
import { useToast } from './toast';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

export type TaskItemVariant = 'default' | 'completed' | 'trash';

/** Margen para deshacer un clic en el círculo antes de mandarlo al servidor (y lo que dura el tachado). */
const UNDO_WINDOW_MS = 650;
/** Atajos 1–4 sobre la fila: 1 = alta, 2 = media, 3 = baja, 4 = sin prioridad. */
const KEY_PRIORITY: Record<string, number> = { 1: 5, 2: 3, 3: 1, 4: 0 };
/** Tipo MIME de lo que se arrastra (el id de la tarea). */
export const DRAG_TYPE = 'application/x-notas-task';

/** Qué va en la columna de 128 px: la lista (vistas mixtas) o los pasos (dentro de una lista). */
export type RowMeta = { kind: 'list'; name: string; color: string | null } | { kind: 'steps' } | { kind: 'none' };

function TaskItemImpl({
  task, selected, today, now, timezone, meta, variant, index, compact = false, currentUserId,
}: {
  task: TaskWithDetails; selected: boolean; today: string; now: string; timezone: string;
  meta: RowMeta; variant: TaskItemVariant;
  /** Posición en la vista: escalona la entrada. */
  index: number;
  /** Con el detalle abierto: sin columna de lista ni «espera a». */
  compact?: boolean;
  currentUserId: string;
}) {
  const pathname = usePathname();
  const toast = useToast();
  const { hidden, hide, unhide, trash, openTask, flashIds } = useWorkspace();
  const [localDone, setLocalDone] = useState<boolean | null>(null);
  const [localPriority, setLocalPriority] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDone = useRef<boolean | null>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);

  const done = localDone ?? task.status === 'completed';
  const priority = localPriority ?? task.priority;
  const leaving = hidden.has(task.id);
  const inTrash = variant === 'trash';
  const glyph = done ? (task.state === 'canceled' ? 'canceled' : 'done') : glyphOf({ ...task, state: task.state === 'done' ? 'todo' : task.state });
  const aiClient = createdViaClient(task.createdVia);

  useEffect(() => setLocalPriority(null), [task.priority]);
  useEffect(() => setLocalDone(null), [task.status]);

  // Si la fila se desmonta (p. ej. al navegar) con un clic todavía en su margen, el cambio se manda igual.
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    if (pendingDone.current !== null) void toggleTaskAction(task.id, pendingDone.current);
  }, [task.id]);

  async function commit(next: boolean) {
    timer.current = null;
    pendingDone.current = null;
    hide(task.id);
    setBusy(true);
    let error: string | null = null;
    try {
      const result = await toggleTaskAction(task.id, next);
      if (!result.ok) error = result.error;
    } catch {
      error = SAVE_ERROR;
    }
    setBusy(false);
    if (error) {
      unhide(task.id);
      setLocalDone(null);
      toast({
        tone: 'error', message: error,
        action: { label: 'Reintentar', onClick: () => { setLocalDone(next); void commit(next); } },
      });
    } else if (next) {
      toast({ tone: 'trash', message: `${task.shortId} hecha`, action: { label: 'Deshacer', onClick: () => void toggleTaskAction(task.id, false) } });
    }
  }

  function toggle() {
    setPopKey((k) => k + 1);
    if (timer.current) {
      // Segundo clic dentro del margen: se deshace sin tocar el servidor.
      clearTimeout(timer.current);
      timer.current = null;
      pendingDone.current = null;
      setLocalDone(null);
      return;
    }
    const next = !done;
    setLocalDone(next);
    pendingDone.current = next;
    timer.current = setTimeout(() => void commit(next), UNDO_WINDOW_MS);
  }

  async function restore() {
    setBusy(true);
    let error: string | null = null;
    try {
      const result = await restoreTaskAction(task.id);
      if (!result.ok) error = result.error;
    } catch {
      error = SAVE_ERROR;
    }
    setBusy(false);
    if (error) toast({ tone: 'error', message: error });
    else hide(task.id);
  }

  async function changePriority(next: number) {
    if (next === priority) return;
    setLocalPriority(next);
    let error: string | null = null;
    try {
      const result = await updateTaskAction(task.id, { priority: next });
      if (!result.ok) error = result.error;
    } catch {
      error = SAVE_ERROR;
    }
    if (error) {
      setLocalPriority(null);
      toast({ tone: 'error', message: error });
    }
  }

  async function bringToToday() {
    const planned = task.plannedFor !== today;
    try {
      const result = await planTodayAction(task.id, planned);
      if (!result.ok) toast({ tone: 'error', message: result.error });
      else toast({ tone: 'ai', message: planned ? `${task.shortId} va para hoy` : `${task.shortId} sale de hoy` });
    } catch {
      toast({ tone: 'error', message: SAVE_ERROR });
    }
  }

  async function adopt(childId: string) {
    if (childId === task.id) return;
    try {
      const result = await setParentAction(childId, task.id);
      if (!result.ok) toast({ tone: 'error', message: result.error });
      else toast({ tone: 'ai', message: `Ahora es un paso de ${task.shortId}` });
    } catch {
      toast({ tone: 'error', message: SAVE_ERROR });
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLLIElement>) {
    if (e.target !== linkRef.current || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const links = [...document.querySelectorAll<HTMLElement>('[data-task-link]')].filter((l) => !l.closest('[inert]'));
      links[links.indexOf(linkRef.current!) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
      return;
    }
    if (inTrash) return;
    if (e.key === ' ' || e.key === 'x' || e.key === 'X') {
      e.preventDefault();
      toggle();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      trash(task);
    } else if (e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      openTask(task.id, { editTitle: true });
    } else if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      void bringToToday();
    } else if (Object.hasOwn(KEY_PRIORITY, e.key)) {
      e.preventDefault();
      void changePriority(KEY_PRIORITY[e.key]);
    }
  }

  const overdue = !done && task.dueDate !== null && task.dueDate < today;
  const steps = stepsOf(task);
  const allTags = [...task.tags, ...task.otherTags];
  const note = inTrash && task.deletedAt ? trashNote(task.deletedAt, new Date(now))
    : variant === 'completed' && task.completedAt ? localTime(task.completedAt, timezone)
    : null;
  const waiting = !done && task.blockedBy.length > 0 ? task.blockedBy[0] : null;
  const otherAssignee = task.assignee && task.assignee.id !== currentUserId ? task.assignee : null;
  const flashing = flashIds.has(task.id);
  const checkboxLabel = done ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`;
  const metaText = meta.kind === 'steps' ? (steps.total ? `Pasos ${steps.done}/${steps.total}` : '') : meta.kind === 'list' ? meta.name : '';

  return (
    <li
      data-task-row={task.id} onKeyDown={onKeyDown} inert={leaving} aria-hidden={leaving || undefined}
      className={`grid transition-[grid-template-rows,opacity] duration-[380ms] ease-[cubic-bezier(.76,0,.24,1)] ${leaving ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          draggable={!inTrash}
          onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, task.id); e.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(e) => {
            if (inTrash || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            setDropTarget(true);
          }}
          onDragLeave={() => setDropTarget(false)}
          onDrop={(e) => {
            setDropTarget(false);
            const id = e.dataTransfer.getData(DRAG_TYPE);
            if (!id) return;
            e.preventDefault();
            e.stopPropagation();
            void adopt(id);
          }}
          className={`stagger group/row relative flex h-[var(--row,44px)] items-center gap-3 border-b border-line-soft px-2.5 text-[14px] transition-colors duration-150 has-[a:focus-visible]:shadow-[inset_0_0_0_2px_var(--fg)] max-md:h-auto max-md:min-h-14 max-md:py-2 ${selected ? 'bg-hover shadow-[inset_3px_0_0_var(--fg)]' : 'hover:bg-hover'} ${flashing ? 'animate-destello' : ''} ${localDone ? 'animate-done-flash' : ''} ${dropTarget ? 'shadow-[inset_0_0_0_2px_var(--fg)]' : ''}`}
          style={{ '--i': index } as React.CSSProperties}
        >
          {inTrash ? (
            <span aria-hidden="true" className="st shrink-0 border-dashed opacity-60" />
          ) : (
            <button
              type="button" role="checkbox" aria-checked={done} aria-label={checkboxLabel} onClick={toggle} disabled={busy}
              title={GLYPH_LABEL[glyph]}
              className="relative grid h-5 w-5 shrink-0 place-items-center transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] before:absolute before:-inset-2.5 before:content-[''] hover:scale-110 disabled:cursor-default max-md:h-6 max-md:w-6"
            >
              <span key={popKey} className={popKey ? 'animate-pop' : ''}><StateGlyph glyph={glyph} size={16} /></span>
            </button>
          )}
          <Link
            ref={linkRef} data-task-link={task.id} href={`${pathname}?t=${task.id}`} scroll={false}
            className="flex min-w-0 flex-1 items-center gap-3 self-stretch focus-visible:outline-none max-md:flex-wrap max-md:gap-x-2 max-md:gap-y-1"
          >
            <span className={`min-w-0 flex-1 truncate leading-[1.25] max-md:basis-full ${done || inTrash ? 'text-muted' : 'text-fg'}`}>
              <span data-done={done || undefined} className="strike-wipe">{task.title}</span>
            </span>
            {waiting && !compact && (
              <span
                title={`Espera a ${task.blockedBy.map((b) => `${b.shortId} ${b.title}`).join(', ')}`}
                className="hidden shrink-0 border border-dashed border-danger px-1.5 py-1 font-mono text-[10px] font-medium uppercase leading-none tracking-[.08em] text-danger sm:inline"
              >
                Espera a {waiting.shortId}
                <span className="sr-only">: {waiting.title}</span>
              </span>
            )}
            {/* Al pasar el mouse (o con el foco): etiquetas, clave e IA. */}
            <span className="hidden shrink-0 items-center gap-2 font-mono text-[11px] text-muted opacity-0 transition-opacity duration-200 group-hover/row:opacity-100 group-focus-within/row:opacity-100 md:flex">
              {allTags.slice(0, 3).map((t) => <span key={t}>#{t}</span>)}
              <span>{task.shortId}</span>
              {aiClient && <span title={`Creada por ${aiClient}`} className="bg-neon px-1 py-0.5 text-[9px] font-bold text-ink">IA</span>}
            </span>
            {otherAssignee && (
              <span className="shrink-0">
                <Avatar person={otherAssignee} size={20} />
                <span className="sr-only">Asignada a {otherAssignee.name || otherAssignee.email}</span>
              </span>
            )}
            {!compact && meta.kind !== 'none' && (
              <span className={`flex w-[128px] shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[12px] max-md:w-auto max-md:max-w-[60%] max-md:font-mono max-md:text-[10px] ${overdue ? 'text-muted max-md:text-danger' : 'text-muted'}`}>
                {meta.kind === 'list' && <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 max-md:hidden" style={{ backgroundColor: meta.color ?? 'var(--muted)' }} />}
                <span className="truncate">{metaText}</span>
                {(note ?? task.dueDate) && <span aria-hidden="true" className="md:hidden">·</span>}
              </span>
            )}
            <span
              className={`w-[58px] shrink-0 text-right font-mono text-[11px] font-medium max-md:-ml-1 max-md:w-auto max-md:text-left max-md:text-[10px] ${overdue ? 'text-danger' : 'text-muted'}`}
            >
              {note ?? (task.dueDate ? formatRowDate(task.dueDate, today) : '')}
              {overdue && <span className="sr-only"> (vencida)</span>}
            </span>
            <span className="w-6 shrink-0 text-right max-md:hidden"><PriorityGlyph priority={priority} /></span>
          </Link>
          <span className="shrink-0 md:hidden"><PriorityGlyph priority={priority} /></span>
          {inTrash && (
            <button
              type="button" onClick={() => void restore()} disabled={busy} aria-label={`Restaurar "${task.title}"`}
              className="patio-btn patio-btn-ghost h-[30px] shrink-0 gap-1.5 px-3"
            >
              <RotateCcw size={12} strokeWidth={2.4} aria-hidden="true" />
              Restaurar
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** Fila de tarea en columnas: estado, título, (lista o pasos), fecha y prioridad, siempre en el mismo lugar. */
export const TaskItem = memo(TaskItemImpl);
