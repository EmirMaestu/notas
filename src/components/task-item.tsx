'use client';

import {
  ArrowRightLeft, Calendar, CalendarCheck, Copy, Ellipsis, Flag, ListChecks, Lock, PanelRight, Repeat, RotateCcw, Sparkles, Sun, Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { memo, useEffect, useRef, useState } from 'react';
import { addDays } from '@/core/dates';
import type { ListWithRole } from '@/core/lists';
import type { TaskWithDetails, UpdateTaskInput } from '@/core/tasks';
import type { ActionResult } from '@/lib/action-result';
import { createdViaClient, formatDueLabel, localTime, stepsOf, trashNote } from '@/lib/format';
import { moveTaskAction, planTodayAction, restoreTaskAction, setParentAction, toggleTaskAction, updateTaskAction } from '@/app/app/actions';
import { EmojiText, ListMark } from './icons';
import { Avatar } from './avatar';
import { GLYPH_LABEL, PRIORITY, PriorityFlag, StateGlyph, glyphOf } from './issues/status';
import { Menu, type MenuItem } from './menu';
import { useToast } from './toast';
import { button, iconButton } from './ui';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

export type TaskItemVariant = 'default' | 'completed' | 'trash';

/** Margen para deshacer un clic en el círculo antes de mandarlo al servidor (y lo que dura el tachado). */
const UNDO_WINDOW_MS = 650;
/** Atajos 1–4 sobre la fila: 1 = alta, 2 = media, 3 = baja, 4 = sin prioridad. */
const KEY_PRIORITY: Record<string, number> = { 1: 5, 2: 3, 3: 1, 4: 0 };
/** Tipo MIME de lo que se arrastra (el id de la tarea). */
export const DRAG_TYPE = 'application/x-notas-task';

function TaskItemImpl({
  task, selected, today, now, timezone, list, variant, index, currentUserId,
}: {
  task: TaskWithDetails; selected: boolean; today: string; now: string; timezone: string;
  /** Su lista, si hay que decirla (vistas que mezclan varias). */
  list?: ListWithRole;
  variant: TaskItemVariant;
  /** Posición en la vista: escalona la entrada. */
  index: number;
  currentUserId: string;
}) {
  const toast = useToast();
  const { lists, hidden, hide, unhide, trash, openTask, taskHref, flashIds } = useWorkspace();
  const [localDone, setLocalDone] = useState<boolean | null>(null);
  const [localPriority, setLocalPriority] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const [touched, setTouched] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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

  /** Corre una acción y avisa si falla; devuelve si salió bien. */
  async function attempt(fn: () => Promise<ActionResult<unknown>>, success?: string): Promise<boolean> {
    let error: string | null = null;
    try {
      const result = await fn();
      if (!result.ok) error = result.error;
    } catch {
      error = SAVE_ERROR;
    }
    if (error) toast({ tone: 'error', message: error });
    else if (success) toast({ tone: 'ok', message: success });
    return error === null;
  }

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
      toast({
        tone: 'ok', message: `«${task.title}» hecha`,
        action: { label: 'Deshacer', onClick: () => void attempt(() => toggleTaskAction(task.id, false)) },
      });
    }
  }

  function toggle() {
    setTouched(true);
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
    const ok = await attempt(() => restoreTaskAction(task.id), 'Tarea restaurada');
    setBusy(false);
    if (ok) hide(task.id);
  }

  async function changePriority(next: number) {
    if (next === priority) return;
    setLocalPriority(next);
    if (!await attempt(() => updateTaskAction(task.id, { priority: next }))) setLocalPriority(null);
  }

  const planned = task.plannedFor === today;
  const bringToToday = () => attempt(() => planTodayAction(task.id, !planned), planned ? 'Ya no está en Hoy' : 'Está en Hoy');
  const update = (input: UpdateTaskInput, success: string) => attempt(() => updateTaskAction(task.id, input), success);
  function copyId() {
    void navigator.clipboard?.writeText(task.shortId).then(
      () => toast({ tone: 'ok', message: `${task.shortId} copiado` }),
      () => toast({ tone: 'error', message: 'El navegador no dejó copiar.' }),
    );
  }
  function adopt(childId: string) {
    if (childId !== task.id) void attempt(() => setParentAction(childId, task.id), `Ahora es un paso de «${task.title}»`);
  }

  function menuItems(): MenuItem[] {
    const dates: [string, string | null][] = [
      ['Hoy', today], ['Mañana', addDays(today, 1)], ['En una semana', addDays(today, 7)], ['Sin fecha', null],
    ];
    return [
      { key: 'open', label: 'Abrir', icon: <PanelRight size={18} />, onSelect: () => openTask(task.id) },
      ...(done ? [] : [
        { key: 'today', label: planned ? 'Sacar de Hoy' : 'Traer a Hoy', icon: <Sun size={18} />, hint: 'H', onSelect: () => void bringToToday() },
        {
          key: 'date', label: 'Fecha', icon: <Calendar size={18} />, hint: task.dueDate ? formatDueLabel(task.dueDate, today) : undefined,
          items: dates.map(([label, value]) => ({
            key: label, label, checked: value === task.dueDate,
            onSelect: () => { if (value !== task.dueDate) void update({ dueDate: value }, value ? `Fecha: ${label.toLowerCase()}` : 'Quedó sin fecha'); },
          })),
        },
        {
          key: 'priority', label: 'Prioridad', icon: <Flag size={18} />, hint: PRIORITY[priority]?.label,
          items: Object.entries(KEY_PRIORITY).map(([key, value]) => ({
            key, label: PRIORITY[value]?.label ?? 'Sin prioridad', hint: key, checked: value === priority,
            icon: value ? <Flag size={18} fill="currentColor" style={{ color: PRIORITY[value].color }} /> : <Flag size={18} />,
            onSelect: () => void changePriority(value),
          })),
        },
      ]),
      ...(lists.length > 1 ? [{
        key: 'move', label: 'Mover a', icon: <ArrowRightLeft size={18} />,
        items: lists.map((l) => ({
          key: l.id, label: l.isInbox ? 'Bandeja' : l.name, checked: l.id === task.listId,
          icon: <ListMark icon={l.icon} color={l.color} size={18} />,
          onSelect: () => { if (l.id !== task.listId) void attempt(() => moveTaskAction(task.id, l.id), `Movida a ${l.isInbox ? 'Bandeja' : l.name}`); },
        })),
      }] : []),
      { key: 'copy', label: 'Copiar ID', icon: <Copy size={18} />, hint: task.shortId, onSelect: copyId },
      { key: 'trash', label: 'Mandar a la papelera', icon: <Trash2 size={18} />, danger: true, separator: true, onSelect: () => trash(task) },
    ];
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

  const overdue = !done && !inTrash && task.dueDate !== null && task.dueDate < today;
  const steps = stepsOf(task);
  const allTags = [...task.tags, ...task.otherTags];
  const waiting = !done && !inTrash && task.blockedBy.length > 0 ? task.blockedBy[0] : null;
  const otherAssignee = task.assignee && task.assignee.id !== currentUserId ? task.assignee : null;
  const checkboxLabel = done ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`;
  const note = inTrash && task.deletedAt ? trashNote(task.deletedAt, new Date(now)) : null;
  const when = inTrash ? null
    : variant === 'completed' && task.completedAt ? localTime(task.completedAt, timezone)
    : task.dueDate ? `${formatDueLabel(task.dueDate, today)}${task.dueTime && !overdue ? ` ${task.dueTime}` : ''}` : null;
  const whenTone = overdue ? 'font-semibold text-danger' : planned && !done ? 'font-medium text-fg' : 'text-muted';
  const whenText = <>{when}{overdue && <span className="sr-only"> (vencida)</span>}</>;
  const hasDetails = Boolean(note || waiting || list || steps.total || allTags.length || task.recurrence || aiClient);

  return (
    <li
      data-task-row={task.id} onKeyDown={onKeyDown} inert={leaving} aria-hidden={leaving || undefined}
      className={`grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-out ${leaving ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}
    >
      <div className={`min-h-0 ${leaving ? 'overflow-hidden' : ''}`}>
        <div
          draggable={!inTrash} data-selected={selected || undefined} data-drop={dropTarget || undefined}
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
            adopt(id);
          }}
          onContextMenu={(e) => {
            if (inTrash || window.matchMedia('(pointer: coarse)').matches) return;
            e.preventDefault();
            setMenuOpen(true);
          }}
          className={`row stagger group ${flashIds.has(task.id) ? 'row-flash' : ''}`}
          style={{ '--i': index } as React.CSSProperties}
        >
          {inTrash ? (
            <span aria-hidden="true" className="grid h-[22px] w-[22px] shrink-0 place-items-center text-muted"><Trash2 size={18} /></span>
          ) : (
            <button
              type="button" role="checkbox" aria-checked={done} aria-label={checkboxLabel} onClick={toggle} disabled={busy} title={GLYPH_LABEL[glyph]}
              className="relative grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full transition-transform duration-150 before:absolute before:-inset-3 before:content-[''] active:scale-90"
            >
              <span className={touched ? 'glyph-pop' : ''}><StateGlyph glyph={glyph} size={22} /></span>
            </button>
          )}
          <Link
            ref={linkRef} data-task-link={task.id} href={taskHref(task.id)} scroll={false}
            className="flex min-w-0 flex-1 items-center gap-3 self-stretch outline-none"
          >
            <span className="min-w-0 flex-1">
              <span className={`block text-body-lg font-medium lg:truncate max-lg:line-clamp-2 ${done || inTrash ? 'text-muted' : ''}`}>
                <span data-done={done || undefined} className="strike"><EmojiText>{task.title}</EmojiText></span>
              </span>
              {(hasDetails || when) && (
                <span className={`mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-muted lg:flex-nowrap lg:overflow-hidden ${hasDetails ? '' : 'sm:hidden'}`}>
                  {note && <span>{note}</span>}
                  {when && <span className={`shrink-0 sm:hidden ${whenTone}`}>{whenText}</span>}
                  {waiting && (
                    <span title={`Espera a ${task.blockedBy.map((b) => `${b.shortId} ${b.title}`).join(', ')}`} className="flex min-w-0 items-center gap-1 font-medium text-danger">
                      <Lock size={13} aria-hidden="true" className="shrink-0" />
                      <span className="truncate">Espera a <EmojiText>{waiting.title}</EmojiText></span>
                    </span>
                  )}
                  {list && (
                    <span className="flex min-w-0 shrink-0 items-center gap-1.5">
                      <ListMark icon={list.icon} color={list.color} size={14} className={list.icon ? '' : 'size-2!'} />
                      <span className="max-w-40 truncate">{list.isInbox ? 'Bandeja' : list.name}</span>
                    </span>
                  )}
                  {steps.total > 0 && (
                    <span className="flex shrink-0 items-center gap-1">
                      <ListChecks size={14} aria-hidden="true" />{steps.done}/{steps.total}<span className="sr-only"> pasos</span>
                    </span>
                  )}
                  {task.recurrence && <span title="Se repite" className="flex shrink-0 items-center"><Repeat size={13} aria-hidden="true" /><span className="sr-only">Se repite</span></span>}
                  {allTags.slice(0, 3).map((t) => <span key={t} className="shrink-0">#{t}</span>)}
                  {allTags.length > 3 && <span className="shrink-0">+{allTags.length - 3}</span>}
                  {aiClient && <span title={`Creada por ${aiClient}`} className="flex shrink-0 items-center gap-1"><Sparkles size={13} aria-hidden="true" /><span className="sr-only">Creada por {aiClient}</span></span>}
                </span>
              )}
            </span>
            {otherAssignee && (
              <span className="shrink-0">
                <Avatar person={otherAssignee} size={24} />
                <span className="sr-only">Asignada a {otherAssignee.name || otherAssignee.email}</span>
              </span>
            )}
            {priority > 0 && !inTrash && <PriorityFlag priority={priority} />}
            {when && <span className={`max-sm:hidden shrink-0 text-caption ${whenTone}`}>{whenText}</span>}
            {!when && planned && !done && !inTrash && <CalendarCheck size={16} aria-label="Planeada para hoy" className="shrink-0 text-muted" />}
          </Link>
          {inTrash ? (
            <button type="button" onClick={() => void restore()} disabled={busy} aria-label={`Restaurar "${task.title}"`} className={button('neutral', 'sm', 'relative')}>
              <RotateCcw size={15} aria-hidden="true" />
              Restaurar
            </button>
          ) : (
            <Menu
              label={`Acciones de ${task.title}`} title={task.title} align="end" items={menuItems} open={menuOpen} onOpenChange={setMenuOpen}
              trigger={(props) => (
                <button {...props} type="button" aria-label={`Más acciones para "${task.title}"`} className={iconButton('sm', 'reveal relative -mr-1')}>
                  <Ellipsis size={18} aria-hidden="true" />
                </button>
              )}
            />
          )}
        </div>
      </div>
    </li>
  );
}

/** Fila de tarea: estado, título con sus datos debajo, prioridad, fecha y el menú «⋯». */
export const TaskItem = memo(TaskItemImpl);
