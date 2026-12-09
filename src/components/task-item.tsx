'use client';

import { ChevronDown, ChevronRight, ListChecks, Lock, RotateCcw, Sparkles, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { TaskWithDetails } from '@/core/tasks';
import { createdViaClient, formatChipDate, localTime, trashNote } from '@/lib/format';
import { restoreTaskAction, setParentAction, toggleTaskAction, updateTaskAction } from '@/app/app/actions';
import { Avatar } from './avatar';
import { PriorityGlyph, ProgressRing, StateIcon, STATE_LABEL } from './issues/status';
import { useToast } from './toast';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

export type TaskItemVariant = 'default' | 'completed' | 'trash';

/** Margen para deshacer un clic en el checkbox antes de mandarlo al servidor. */
const UNDO_WINDOW_MS = 600;
/** Atajos 1–4 sobre la fila: 1 = alta, 2 = media, 3 = baja, 4 = sin prioridad. */
const KEY_PRIORITY: Record<string, number> = { 1: 5, 2: 3, 3: 1, 4: 0 };
/** Tipo MIME de lo que se arrastra (el id de la tarea). */
export const DRAG_TYPE = 'application/x-notas-task';

function joinIds(ids: string[]): string {
  return ids.length <= 1 ? ids.join('') : `${ids.slice(0, -1).join(', ')} y ${ids.at(-1)}`;
}

export function TaskItem({
  task, selected, today, now, timezone, list, variant, isNew, level = 0, open, onToggleOpen, reason, parentDue,
}: {
  task: TaskWithDetails; selected: boolean; today: string; now: string; timezone: string;
  /** Lista de la tarea (solo en vistas mixtas: el ID ya la dice, esto suma el color). */
  list?: { name: string; color: string | null };
  variant: TaskItemVariant; isNew: boolean;
  /** Nivel en el árbol (0 = primer nivel). */
  level?: number;
  /** Desplegada (solo padres). */
  open?: boolean;
  onToggleOpen?: () => void;
  /** Por qué se sugiere: «VENCIDA», «LISTA PARA ARRANCAR»… */
  reason?: { label: string; late?: boolean };
  /** Fecha del padre: si la hija vence después, se avisa. */
  parentDue?: string | null;
}) {
  const pathname = usePathname();
  const toast = useToast();
  const { hidden, hide, unhide, trash, openTask, flashIds } = useWorkspace();
  const [localDone, setLocalDone] = useState<boolean | null>(null);
  const [localPriority, setLocalPriority] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDone = useRef<boolean | null>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);

  const done = localDone ?? task.status === 'completed';
  const priority = localPriority ?? task.priority;
  // Las hijas completadas se quedan a la vista (tachadas) dentro del padre; las de primer nivel salen.
  const leaving = hidden.has(task.id) && !(level > 0 && localDone === true);
  const inTrash = variant === 'trash';
  const isParent = task.childCount > 0;
  const blocked = !done && task.blockedBy.length > 0;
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
    if (level === 0) hide(task.id);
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
    } else if (next && level === 0) {
      toast({ tone: 'trash', message: `${task.shortId} completada`, action: { label: 'Deshacer', onClick: () => void toggleTaskAction(task.id, false) } });
    }
  }

  function toggle() {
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

  async function adopt(childId: string) {
    if (childId === task.id) return;
    try {
      const result = await setParentAction(childId, task.id);
      if (!result.ok) toast({ tone: 'error', message: result.error });
      else toast({ tone: 'ai', message: `Ahora es hija de ${task.shortId}` });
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
    if (isParent && onToggleOpen && ((e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open))) {
      e.preventDefault();
      onToggleOpen();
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
    } else if (Object.hasOwn(KEY_PRIORITY, e.key)) {
      e.preventDefault();
      void changePriority(KEY_PRIORITY[e.key]);
    }
  }

  const overdue = !done && task.dueDate !== null && task.dueDate < today;
  const subtasksDone = task.subtasks.filter((s) => s.done).length;
  const allTags = [...task.tags, ...task.otherTags];
  const note = inTrash && task.deletedAt ? trashNote(task.deletedAt, new Date(now))
    : variant === 'completed' && task.completedAt ? localTime(task.completedAt, timezone)
    : null;
  const showDate = variant === 'default' && (task.dueDate !== null || (isParent && task.childLatestDue !== null));
  const dueShown = task.dueDate ?? task.childLatestDue;
  const lateChild = isParent && task.dueDate && task.childLatestDue && task.childLatestDue > task.dueDate;
  const lateVsParent = Boolean(parentDue && task.dueDate && task.dueDate > parentDue);
  const flashing = flashIds.has(task.id);
  const state = done ? (task.state === 'canceled' ? 'canceled' : 'done') : task.state === 'done' || task.state === 'canceled' ? 'todo' : task.state;
  const checkboxLabel = done ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`;

  // Control de estado: anillo en los padres, ícono de estado en listas con estados, cuadrado en las simples.
  const statusControl = inTrash ? (
    <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-dashed border-muted" />
  ) : (
    <button
      type="button" role="checkbox" aria-checked={done} aria-label={checkboxLabel} onClick={toggle} disabled={busy}
      title={isParent ? `${task.progress ?? 0} % de sus hijas hechas` : task.statesEnabled ? STATE_LABEL[state] : undefined}
      className="relative grid h-5 w-5 shrink-0 place-items-center before:absolute before:-inset-2.5 before:content-[''] disabled:cursor-default"
    >
      {isParent && !done ? <ProgressRing pct={task.progress ?? 0} size={20} />
        : task.statesEnabled ? <StateIcon state={state} size={18} />
        : (
          <span
            aria-hidden="true"
            className={`grid h-[18px] w-[18px] place-items-center border-[1.5px] font-mono text-[11px] font-bold ${done ? 'border-done bg-done text-done-fg' : 'border-fg'}`}
            style={{ borderRadius: 2 }}
          >
            {done ? '✓' : ''}
          </span>
        )}
    </button>
  );

  return (
    <li
      data-task-row={task.id} onKeyDown={onKeyDown} inert={leaving} aria-hidden={leaving || undefined}
      className={`grid transition-[grid-template-rows,opacity] duration-280 ease-out ${leaving ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'} ${isNew ? 'animate-fade-in' : ''}`}
    >
      <div className={`min-h-0 ${leaving ? 'overflow-hidden' : ''}`}>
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
          className={`relative isolate flex min-h-[52px] items-center gap-3.5 border-b border-line-soft px-5 py-2.5 text-[15.5px] transition-colors duration-120 has-[a:focus-visible]:shadow-[inset_0_0_0_2px_var(--fg)] ${selected ? 'bg-selected shadow-[inset_3px_0_0_var(--fg)]' : 'hover:bg-hover'} ${flashing ? 'animate-destello' : ''} ${dropTarget ? 'shadow-[inset_0_0_0_2px_var(--accent)]' : ''}`}
        >
          {level > 0 && (
            <span
              aria-hidden="true" className="shrink-0 self-stretch"
              style={{ width: 40 * level - 10, background: `linear-gradient(var(--border),var(--border)) ${40 * level - 12}px 0/1px 100% no-repeat` }}
            />
          )}
          {(level === 0 || isParent) && (
            <span className="flex w-4 shrink-0 justify-center text-muted">
              {isParent && onToggleOpen && (
                <button
                  type="button" onClick={onToggleOpen} aria-expanded={Boolean(open)}
                  aria-label={open ? `Plegar hijas de ${task.shortId}` : `Desplegar hijas de ${task.shortId}`}
                  className="grid h-6 w-6 place-items-center hover:text-fg"
                >
                  {open ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
                </button>
              )}
            </span>
          )}
          {statusControl}
          <Link
            ref={linkRef} data-task-link={task.id} href={`${pathname}?t=${task.id}`} scroll={false}
            className="flex min-w-0 flex-1 items-center gap-3.5 self-stretch @container focus-visible:outline-none"
          >
            <span className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
              <span
                className={`min-w-[72px] shrink truncate transition-colors duration-120 ${isParent ? 'font-semibold' : ''} ${done || inTrash || blocked ? 'text-muted' : 'text-fg'} ${done ? 'line-through' : ''}`}
              >
                {task.title}
              </span>
              {isParent && !done && (
                <span className="patio-id shrink-0 text-muted">
                  {task.progress ?? 0} %<span className="sr-only"> de sus hijas hechas</span>
                </span>
              )}
              {blocked && (
                <span
                  title={`Esperando a ${joinIds(task.blockedBy.map((b) => b.shortId))}`}
                  className="flex min-w-4 shrink-[4] items-center gap-[5px] overflow-hidden whitespace-nowrap text-[13px] text-muted"
                >
                  <Lock size={12} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">Esperando a {joinIds(task.blockedBy.map((b) => b.shortId))}</span>
                </span>
              )}
              {aiClient && (
                <span title={`Creada por ${aiClient}`} className="flex shrink-0 items-center gap-[3px] bg-neon px-[5px] py-[3px] font-mono text-[9px] font-bold leading-none tracking-[.08em] text-ink">
                  <Sparkles size={9} aria-hidden="true" />IA<span className="sr-only">: creada por IA</span>
                </span>
              )}
              {reason && (
                <span className={`patio-meta hidden min-w-0 shrink-[6] truncate tracking-[.1em] @[520px]:inline ${reason.late ? 'text-danger' : 'text-accent'}`}>
                  [ {reason.label} ]
                </span>
              )}
              {(lateChild || lateVsParent) && (
                <TriangleAlert
                  size={13} className="shrink-0 text-st-prog"
                  aria-label={lateChild ? 'Una hija vence después que el padre' : 'Vence después que el padre'}
                />
              )}
              {list && (
                <span className="hidden min-w-0 shrink-[8] items-center gap-[5px] text-[13px] text-muted @[560px]:flex">
                  <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0" style={{ backgroundColor: list.color ?? 'var(--muted)' }} />
                  <span className="truncate">{list.name}</span>
                </span>
              )}
            </span>
            {task.subtasks.length > 0 && (
              <span className="patio-id hidden shrink-0 items-center gap-1 text-muted @[620px]:flex">
                <ListChecks size={13} aria-hidden="true" />
                {subtasksDone}/{task.subtasks.length}
                <span className="sr-only"> subtareas</span>
              </span>
            )}
            {allTags.length > 0 && (
              <span className="patio-id hidden shrink-0 text-muted @[620px]:inline">{allTags.map((t) => `#${t}`).join(' ')}</span>
            )}
            {note && <span className="patio-id shrink-0 text-muted">{note}</span>}
            {showDate && dueShown && (
              <span
                className={`patio-id w-[84px] shrink-0 text-right ${overdue ? 'font-bold text-danger' : 'text-muted'}`}
                title={!task.dueDate ? 'Fecha más tardía de sus hijas' : undefined}
              >
                {overdue && <span className="sr-only">Vencida: </span>}
                {!task.dueDate && '≤ '}{formatChipDate(dueShown, today)}{task.dueTime ? ` ${task.dueTime}` : ''}
              </span>
            )}
            <span className="w-[26px] shrink-0"><PriorityGlyph priority={priority} /></span>
            <span className="flex w-[26px] shrink-0 justify-center">
              {task.assignee && (
                <>
                  <Avatar person={task.assignee} size={24} />
                  <span className="sr-only">Asignada a {task.assignee.name || task.assignee.email}</span>
                </>
              )}
            </span>
            <span className="patio-id hidden w-[92px] shrink-0 whitespace-nowrap text-right text-muted @[480px]:inline">
              [ {task.shortId} ]
            </span>
          </Link>
          {inTrash && (
            <button
              type="button" onClick={() => void restore()} disabled={busy} aria-label={`Restaurar "${task.title}"`}
              className="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-full border border-fg bg-surface px-3 text-[12px] font-semibold text-fg transition-colors duration-120 hover:bg-hover disabled:opacity-50"
            >
              <RotateCcw size={13} strokeWidth={2.2} aria-hidden="true" />
              Restaurar
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
