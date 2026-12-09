'use client';

import { ArrowLeft, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { isValidIsoDate, isValidTime } from '@/core/dates';
import type { Folder, ListWithRole } from '@/core/lists';
import type { ListMember } from '@/core/members';
import { reminderLabel, reminderOptionsFor, type ReminderOption } from '@/core/reminder-options';
import type { TaskWithDetails, UpdateTaskInput } from '@/core/tasks';
import { ESTIMATES, type Estimate, type TaskState } from '@/core/events';
import type { MilestoneWithProgress } from '@/core/saved-views';
import type { DetailData } from './task-page';
import { ActivityPanel, LinksPanel } from './issues/detail-panels';
import { PRIORITY_GLYPH, glyphOf, type Glyph } from './issues/status';
import type { ActionResult } from '@/lib/action-result';
import { groupListsByFolder } from '@/lib/list-groups';
import { createdViaClient, formatAgo, formatRowDate, formatShortDate, localTime, trashNote } from '@/lib/format';
import { useSyncedField } from '@/lib/synced-field';
import { moveTaskAction, restoreTaskAction, setTaskStateAction, updateTaskAction } from '@/app/app/actions';
import { MarkdownEditor } from './markdown-editor';
import { useShell } from './app-shell';
import { Segmented } from './segmented';
import { useMediaQuery } from '@/lib/use-media-query';
import { Steps } from './steps';
import { TagEditor } from './tag-editor';
import { useToast } from './toast';
import { useWorkspace } from './workspace-context';

/** Píldora de propiedad: Geist 12, borde tinta; al pasar sube y se inclina (rebote). Lleva un control nativo invisible encima. */
const PILL = 'relative inline-flex h-[30px] items-center gap-1.5 rounded-full border border-fg px-[11px] text-[12px] font-medium leading-none tabular-nums transition-[transform,background-color] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-translate-y-0.5 hover:-rotate-1 hover:bg-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-fg max-md:h-11 max-md:px-3.5 max-md:text-[13px]';
const PILL_EMPTY = 'border-dashed !border-muted text-muted';
/** Input o select nativo transparente encima de la píldora: conserva el selector del sistema y el teclado. */
const OVERLAY = 'absolute inset-0 h-full w-full cursor-pointer opacity-0';

const RECURRENCES: [string, string][] = [
  ['', 'No se repite'], ['daily', 'Todos los días'], ['weekdays', 'Días hábiles'], ['weekly', 'Cada semana'],
  ['weekly:2', 'Cada 2 semanas'], ['monthly', 'Cada mes'], ['yearly', 'Cada año'],
];
const PRIORITIES: [number, string][] = [[0, 'Sin prioridad'], [1, 'Baja'], [3, 'Media'], [5, 'Alta']];

type Extra = 'time' | 'recurrence' | 'reminder' | 'estimate' | 'milestone' | 'tags' | 'links';
const EXTRA_LABEL: Record<Extra, string> = {
  time: 'Hora', recurrence: 'Repetir', reminder: 'Recordatorio', estimate: 'Tamaño', milestone: 'Hito', tags: 'Etiquetas', links: 'Dependencias',
};

const STATE_ITEMS: { key: Glyph; label: string; bg: string; fg: string }[] = [
  { key: 'todo', label: 'Por hacer', bg: 'var(--fg)', fg: 'var(--bg)' },
  { key: 'prog', label: 'En curso', bg: 'var(--st-prog)', fg: 'var(--bg)' },
  { key: 'blocked', label: 'Bloqueada', bg: 'var(--danger)', fg: 'var(--bg)' },
  { key: 'done', label: 'Hecha', bg: 'var(--done-bg)', fg: 'var(--done-fg)' },
];
const GLYPH_STATE: Partial<Record<Glyph, TaskState>> = { todo: 'todo', prog: 'in_progress', done: 'done' };

/** «Hoy 09/12», «Lun 07/12» o «21/12». */
function pillDate(iso: string, today: string): string {
  const dm = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const word = formatRowDate(iso, today).split(' ')[0];
  return /^\d/.test(word) ? dm : `${word[0]}${word.slice(1).toLowerCase()} ${dm}`;
}

function openPicker(e: React.MouseEvent<HTMLInputElement | HTMLSelectElement>) {
  try {
    (e.currentTarget as HTMLInputElement).showPicker?.();
  } catch {
    // Ya abierto o navegador sin showPicker: queda el comportamiento nativo.
  }
}

/** Un textarea que crece con su contenido (Firefox y Safari no tienen `field-sizing: content`). */
function useAutoGrow(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(() => {
      if (el.dataset.w !== String(el.clientWidth)) {
        el.dataset.w = String(el.clientWidth);
        fit();
      }
    });
    el.dataset.w = String(el.clientWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, value]);
}

export function TaskDetail({
  task, detail, milestones, lists, folders, members, currentUserId, today, now, timezone, expanded = false, onToggleExpanded,
}: {
  task: TaskWithDetails; detail: DetailData | null; milestones: MilestoneWithProgress[]; lists: ListWithRole[]; folders: Folder[]; members: ListMember[]; currentUserId: string;
  today: string; now: string; timezone: string;
  /** Panel a pantalla completa (solo en escritorio): ocupa el lugar de la lista de tareas. */
  expanded?: boolean; onToggleExpanded?: () => void;
}) {
  const inTrash = task.deletedAt !== null;
  const pathname = usePathname();
  const { closeDetail, trash, hide, consumeEditTitle } = useWorkspace();
  const { user } = useShell();
  const toast = useToast();
  const { value: title, setValue: setTitle, baseline: titleBase } = useSyncedField(task.title);
  const { value: description, setValue: setDescription, baseline: descriptionBase } = useSyncedField(task.description);
  const [date, setDate] = useState(task.dueDate ?? '');
  const [time, setTime] = useState(task.dueTime ?? '');
  const [priority, setPriority] = useState(task.priority);
  const [listId, setListId] = useState(task.listId);
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? '');
  const [reminder, setReminder] = useState<ReminderOption | ''>(task.reminder ?? '');
  const [glyph, setGlyph] = useState<Glyph | null>(null);
  const [revealed, setRevealed] = useState<Set<Extra>>(() => new Set());
  const [moreOpen, setMoreOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 768px)', true);
  const [activityOpen, setActivityOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  useAutoGrow(titleRef, title);

  useEffect(() => setDate(task.dueDate ?? ''), [task.dueDate]);
  useEffect(() => setTime(task.dueTime ?? ''), [task.dueTime]);
  useEffect(() => setPriority(task.priority), [task.priority]);
  useEffect(() => setListId(task.listId), [task.listId]);
  useEffect(() => setAssigneeId(task.assigneeId ?? ''), [task.assigneeId]);
  useEffect(() => setReminder(task.reminder ?? ''), [task.reminder]);
  useEffect(() => setGlyph(null), [task.state, task.status, task.blockedBy.length]);

  // Atajo E desde la fila: el detalle abre con el título listo para editar.
  useEffect(() => {
    if (!consumeEditTitle()) return;
    const el = titleRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [consumeEditTitle]);

  // Esc cierra el detalle (guardando antes el campo que se estaba editando). A pantalla completa, el primer Esc achica.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (moreOpen) { setMoreOpen(false); return; }
      const active = document.activeElement;
      if (active instanceof HTMLElement && rootRef.current?.contains(active) && (active.isContentEditable || active.matches('input, textarea, select'))) {
        active.blur();
      }
      if (expanded && onToggleExpanded) onToggleExpanded();
      else closeDetail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeDetail, expanded, onToggleExpanded, moreOpen]);

  // El menú «+ Más» se cierra al hacer clic afuera.
  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: PointerEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false); };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [moreOpen]);

  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void, onFail?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      setError(result.ok ? null : result.error);
      if (result.ok) after?.();
      else onFail?.();
    });
  const save = (input: UpdateTaskInput, onFail?: () => void) => run(() => updateTaskAction(task.id, input), undefined, onFail);

  // Fecha y hora: se guarda solo con un valor completo o al salir del campo; vacío borra el valor.
  function commitDate(input: HTMLInputElement, onBlur: boolean) {
    const value = input.value;
    if (value === '') {
      if (input.validity.badInput) { if (onBlur) setDate(task.dueDate ?? ''); return; }
      if (task.dueDate !== null) save({ dueDate: null }, () => setDate(task.dueDate ?? ''));
    } else if (isValidIsoDate(value)) {
      if (value !== task.dueDate) save({ dueDate: value }, () => setDate(task.dueDate ?? ''));
    } else if (onBlur) {
      setDate(task.dueDate ?? '');
    }
  }
  function commitTime(input: HTMLInputElement, onBlur: boolean) {
    const value = input.value;
    if (value === '') {
      if (input.validity.badInput) { if (onBlur) setTime(task.dueTime ?? ''); return; }
      if (task.dueTime !== null) save({ dueTime: null }, () => setTime(task.dueTime ?? ''));
    } else if (isValidTime(value)) {
      if (value !== task.dueTime) save({ dueTime: value }, () => setTime(task.dueTime ?? ''));
    } else if (onBlur) {
      setTime(task.dueTime ?? '');
    }
  }
  function saveTitle() {
    const clean = title.replace(/\s*\n\s*/g, ' ').trim();
    if (!clean) { setTitle(titleBase.current); return; }
    setTitle(clean);
    if (clean === titleBase.current) return;
    const previous = titleBase.current;
    titleBase.current = clean;
    save({ title: clean }, () => { titleBase.current = previous; setTitle(previous); });
  }
  function saveDescription(next: string = description) {
    if (next === descriptionBase.current) return;
    const previous = descriptionBase.current;
    descriptionBase.current = next;
    save({ description: next }, () => { descriptionBase.current = previous; setDescription(previous); });
  }
  function move(newListId: string) {
    setListId(newListId);
    run(
      () => moveTaskAction(task.id, newListId),
      () => { if (pathname.startsWith('/app/list/') && !pathname.includes(newListId)) closeDetail(); },
      () => setListId(task.listId),
    );
  }
  function assign(next: string) {
    setAssigneeId(next);
    run(
      () => updateTaskAction(task.id, { assigneeId: next || null }),
      () => { if (pathname.startsWith('/app/assigned') && next !== currentUserId) closeDetail(); },
      () => setAssigneeId(task.assigneeId ?? ''),
    );
  }
  function reveal(extra: Extra) {
    setMoreOpen(false);
    setRevealed((prev) => new Set(prev).add(extra));
    // El control recién aparecido toma el foco (y abre su selector, donde se puede).
    setTimeout(() => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-extra="${extra}"]`);
      el?.focus();
      if (el instanceof HTMLSelectElement) { try { el.showPicker(); } catch { /* sin showPicker */ } }
    }, 60);
  }
  function changeState(next: string) {
    const g = next as Glyph;
    if (g === 'blocked') {
      if (task.blockedBy.length === 0) {
        reveal('links');
        toast({ tone: 'ai', message: 'Decí a qué tarea espera: elegí «Bloqueada por» y su ID' });
      }
      return;
    }
    const state = GLYPH_STATE[g];
    if (!state) return;
    setGlyph(g);
    run(() => setTaskStateAction(task.id, state), undefined, () => setGlyph(null));
  }

  const currentList = lists.find((l) => l.id === listId);
  const folderName = currentList?.folderId ? folders.find((f) => f.id === currentList.folderId)?.name : undefined;
  const aiClient = createdViaClient(task.createdVia);
  const createdWhen = `el ${formatShortDate(task.createdAt, timezone)} a las ${localTime(task.createdAt, timezone)}`;
  const ancestors = detail?.ancestors ?? [];

  const header = (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line pl-[18px] pr-2 max-md:h-12 max-md:pl-2">
      <button type="button" onClick={closeDetail} aria-label="Cerrar detalle" className="grid h-9 w-9 place-items-center text-fg lg:hidden">
        <ArrowLeft size={18} aria-hidden="true" />
      </button>
      <nav aria-label="Ubicación" className="meta-10 relative flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden whitespace-nowrap text-muted">
        {folderName && <span className="hidden shrink-0 sm:inline">{folderName} ›</span>}
        {currentList && (
          <Link href={`/app/list/${currentList.id}`} className="link-wipe truncate hover:text-fg max-md:font-bold max-md:text-fg">
            {currentList.isInbox ? 'Bandeja' : currentList.name}
          </Link>
        )}
        {ancestors.map((a) => (
          <span key={a.id} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true">›</span>
            <Link href={`${pathname}?t=${a.id}`} scroll={false} title={a.title} className="link-wipe truncate hover:text-fg">{a.shortId}</Link>
          </span>
        ))}
        <span aria-hidden="true" className="max-md:hidden">·</span>
        <button
          type="button" title="Copiar ID"
          onClick={() => { void navigator.clipboard?.writeText(task.shortId); toast({ tone: 'ai', message: `${task.shortId} copiado` }); }}
          className="shrink-0 uppercase hover:text-fg max-md:order-last max-md:ml-auto max-md:pr-2"
        >
          {task.shortId}<span className="sr-only"> (copiar ID)</span>
        </button>
        {aiClient && (
          <>
            <span aria-hidden="true">·</span>
            <span title={`Creada por ${aiClient} ${createdWhen}`} className="shrink-0 animate-sticker bg-neon px-1 py-0.5 font-bold text-ink [--tilt:0deg]">
              IA<span className="sr-only">: creada por {aiClient}, {createdWhen}</span>
            </span>
          </>
        )}
      </nav>
      <button
        type="button" onClick={closeDetail} aria-label="Cerrar detalle" title="Cerrar (Esc)"
        className="hidden h-8 w-8 place-items-center text-fg transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:rotate-90 lg:grid"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
  const errorBox = error && (
    <p role="alert" className="animate-pop-in border border-danger bg-danger-bg px-3 py-2.5 text-[13px] font-semibold text-danger">{error}</p>
  );

  if (inTrash) {
    return (
      <div ref={rootRef} className="flex h-full flex-col">
        {header}
        <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-[18px]">
          <h2 className="font-display text-[26px] font-bold uppercase leading-none text-muted">{task.title}</h2>
          <p className="text-[13.5px] text-muted">Esta tarea está en la papelera. {trashNote(task.deletedAt!, new Date(now))}.</p>
          <button
            type="button" onClick={() => run(() => restoreTaskAction(task.id), () => { hide(task.id); closeDetail(); })}
            className="patio-btn patio-btn-solid h-9 self-start px-4"
          >
            <RotateCcw size={13} aria-hidden="true" />
            Restaurar
          </button>
          {errorBox}
        </div>
      </div>
    );
  }

  const baseChoices = reminderOptionsFor(task.dueTime !== null);
  const reminderChoices: readonly ReminderOption[] = reminder && !baseChoices.includes(reminder) ? [...baseChoices, reminder] : baseChoices;
  const done = task.status === 'completed';
  const current = glyph ?? (glyphOf(task) === 'canceled' ? 'done' : glyphOf(task));
  const shownDate = isValidIsoDate(date) ? date : task.dueDate;
  const dateTone = !shownDate ? PILL_EMPTY : shownDate < today && !done ? '!border-danger text-danger' : '';
  const shownTime = isValidTime(time) ? time : task.dueTime;
  const assignee = members.find((m) => m.id === assigneeId) ?? (task.assignee?.id === assigneeId ? task.assignee : null);
  const prio = PRIORITY_GLYPH[priority];
  const links = detail?.links;
  const linkCount = links ? links.blockedBy.length + links.blocks.length + links.relates.length + links.duplicateOf.length + links.duplicates.length + links.spawnedFrom.length + links.spawned.length : 0;
  const has: Record<Extra, boolean> = {
    time: Boolean(task.dueDate) && (Boolean(task.dueTime) || revealed.has('time')),
    recurrence: Boolean(task.recurrence) || revealed.has('recurrence'),
    reminder: Boolean(reminder) || revealed.has('reminder'),
    estimate: Boolean(task.estimate) || revealed.has('estimate'),
    milestone: Boolean(task.milestoneId) || revealed.has('milestone'),
    tags: task.tags.length + task.otherTags.length > 0 || revealed.has('tags'),
    links: linkCount > 0 || revealed.has('links'),
  };
  const hidden = (Object.keys(EXTRA_LABEL) as Extra[]).filter((k) => !has[k] && !(k === 'links' && !detail) && !(k === 'time' && !task.dueDate));
  const milestone = milestones.find((m) => m.id === task.milestoneId);
  const events = detail?.events ?? [];

  return (
    <div ref={rootRef} className="flex h-full flex-col">
      {header}

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto flex w-full flex-col gap-[18px] p-[18px] pb-10 ${expanded ? 'max-w-[820px] lg:px-10 lg:pt-10' : ''}`}>
          {isDesktop ? (
            <Segmented
              label="Estado" value={current} onChange={changeState} className="self-start"
              items={STATE_ITEMS.map((s) => ({ key: s.key, label: s.label, activeBg: s.bg, activeFg: s.fg }))}
            />
          ) : (
            <div role="radiogroup" aria-label="Estado" className="grid grid-cols-4 border border-fg">
              {STATE_ITEMS.map((s) => {
                const on = s.key === current;
                return (
                  <button
                    key={s.key} type="button" role="radio" aria-checked={on} onClick={() => changeState(s.key)}
                    className="h-12 border-l border-fg font-mono text-[10px] font-bold uppercase tracking-[.1em] transition-colors duration-200 first:border-l-0"
                    style={on ? { background: s.bg, color: s.fg } : undefined}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          )}

          <textarea
            ref={titleRef} rows={1} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Título"
            onBlur={saveTitle}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
            className={`w-full animate-title resize-none bg-transparent font-display text-[26px] font-bold uppercase leading-none outline-none [field-sizing:content] [text-wrap:pretty] focus-visible:outline-none max-md:text-[22px] ${done ? 'text-muted line-through' : ''}`}
          />

          <div className="flex flex-wrap gap-1.5">
            <label className={`${PILL} stagger ${dateTone}`} style={{ '--i': 0 } as React.CSSProperties}>
              <span aria-hidden="true">{shownDate ? pillDate(shownDate, today) : 'Fecha'}</span>
              <input
                type="date" value={date} aria-label="Fecha" className={OVERLAY} onClick={openPicker}
                onChange={(e) => { setDate(e.target.value); commitDate(e.target, false); }}
                onBlur={(e) => commitDate(e.target, true)}
              />
            </label>
            {has.time && (
              <label className={`${PILL} animate-pop-in ${shownTime ? '' : PILL_EMPTY}`}>
                <span aria-hidden="true" className="font-mono">{shownTime ?? '--:--'}</span>
                <input
                  data-extra="time" type="time" value={time} aria-label="Hora" className={OVERLAY} onClick={openPicker}
                  onChange={(e) => { setTime(e.target.value); commitTime(e.target, false); }}
                  onBlur={(e) => commitTime(e.target, true)}
                />
              </label>
            )}
            <label className={`${PILL} stagger ${prio ? '' : PILL_EMPTY}`} style={{ '--i': 2 } as React.CSSProperties}>
              {prio ? <><b aria-hidden="true" className="font-mono font-bold" style={{ color: prio[1] }}>{prio[0]}</b><span aria-hidden="true">{prio[2]}</span></> : <span aria-hidden="true">Prioridad</span>}
              <select
                aria-label="Prioridad" value={priority} className={OVERLAY}
                onChange={(e) => { const p = Number(e.target.value); setPriority(p); save({ priority: p }, () => setPriority(task.priority)); }}
              >
                {PRIORITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className={`${PILL} stagger`} style={{ '--i': 3 } as React.CSSProperties}>
              <span aria-hidden="true" className="max-w-[150px] truncate">{currentList?.isInbox ? 'Bandeja' : currentList?.name}</span>
              <select aria-label="Lista" value={listId} onChange={(e) => move(e.target.value)} className={OVERLAY}>
                {groupListsByFolder(lists, folders).map((g) => {
                  const options = g.lists.map((l) => <option key={l.id} value={l.id}>{l.isInbox ? 'Bandeja' : l.name}</option>);
                  return g.label === null ? options : <optgroup key={g.label} label={g.label}>{options}</optgroup>;
                })}
              </select>
            </label>
            {members.length > 0 && (
              <label className={`${PILL} stagger ${assignee ? '' : PILL_EMPTY}`} style={{ '--i': 4 } as React.CSSProperties}>
                <span aria-hidden="true">{assignee ? assignee.name || assignee.email.split('@')[0] : 'Asignar'}</span>
                <select aria-label="Asignada a" value={assigneeId} onChange={(e) => assign(e.target.value)} className={OVERLAY}>
                  <option value="">Sin asignar</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name || m.email}</option>)}
                </select>
              </label>
            )}
            {has.recurrence && (
              <label className={`${PILL} animate-pop-in`}>
                <span aria-hidden="true">↻ {RECURRENCES.find(([v]) => v === (task.recurrence ?? ''))?.[1] ?? task.recurrence}</span>
                <select
                  data-extra="recurrence" aria-label="Repetir" value={task.recurrence ?? ''} className={OVERLAY}
                  onChange={(e) => save({ recurrence: e.target.value || null, ...(e.target.value && !task.dueDate ? { dueDate: today } : {}) })}
                >
                  {RECURRENCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  {task.recurrence && !RECURRENCES.some(([v]) => v === task.recurrence) && <option value={task.recurrence}>{task.recurrence}</option>}
                </select>
              </label>
            )}
            {has.reminder && (
              <label className={`${PILL} animate-pop-in ${task.dueDate ? '' : 'opacity-60'}`} title={task.dueDate ? undefined : 'Poné una fecha para usar recordatorios'}>
                <span aria-hidden="true">⏰ {reminder ? reminderLabel(reminder, user.allDayReminderTime) : 'Sin recordatorio'}</span>
                <select
                  data-extra="reminder" aria-label="Recordatorio" value={reminder} disabled={!task.dueDate} className={OVERLAY}
                  onChange={(e) => {
                    const next = e.target.value;
                    setReminder(next as ReminderOption | '');
                    save({ reminder: next === '' ? null : (next as ReminderOption) }, () => setReminder(task.reminder ?? ''));
                  }}
                >
                  <option value="">Sin recordatorio</option>
                  {reminderChoices.map((o) => <option key={o} value={o}>{reminderLabel(o, user.allDayReminderTime)}</option>)}
                </select>
              </label>
            )}
            {has.estimate && (
              <label className={`${PILL} animate-pop-in`}>
                <span aria-hidden="true">Tamaño {task.estimate ?? '—'}</span>
                <select
                  data-extra="estimate" aria-label="Tamaño" value={task.estimate ?? ''} className={OVERLAY}
                  onChange={(e) => save({ estimate: (e.target.value || null) as Estimate | null })}
                >
                  <option value="">Sin estimar</option>
                  {ESTIMATES.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </label>
            )}
            {has.milestone && (
              <label className={`${PILL} animate-pop-in`}>
                <span aria-hidden="true" className="h-2 w-2 rotate-45 bg-neon" />
                <span aria-hidden="true" className="max-w-[140px] truncate">{milestone?.name ?? 'Sin hito'}</span>
                <select data-extra="milestone" aria-label="Hito" value={task.milestoneId ?? ''} className={OVERLAY} onChange={(e) => save({ milestoneId: e.target.value || null })}>
                  <option value="">Sin hito</option>
                  {milestones.map((m) => <option key={m.id} value={m.id}>{m.name}{m.dueDate ? ` · ${m.dueDate.slice(8, 10)}/${m.dueDate.slice(5, 7)}` : ''}</option>)}
                </select>
              </label>
            )}
            {hidden.length > 0 && (
              <div ref={moreRef} className="relative">
                <button
                  type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} aria-haspopup="menu"
                  className={`${PILL} stagger ${PILL_EMPTY} hover:!border-fg hover:text-fg`} style={{ '--i': 5 } as React.CSSProperties}
                >
                  + Más
                </button>
                {moreOpen && (
                  <ul role="menu" className="absolute left-0 top-[calc(100%+6px)] z-20 min-w-[180px] origin-top-left animate-pop-in border border-fg bg-surface py-1 shadow-[3px_3px_0_var(--shadow-color)]">
                    {hidden.map((k, i) => (
                      <li key={k} role="none" className="stagger" style={{ '--i': i } as React.CSSProperties}>
                        <button
                          type="button" role="menuitem" onClick={() => reveal(k)}
                          className="flex h-9 w-full items-center px-3.5 text-left text-[13px] transition-colors hover:bg-neon hover:text-ink"
                        >
                          {EXTRA_LABEL[k]}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {task.dueDate && task.childLatestDue && task.childLatestDue > task.dueDate && (
            <p className="meta-10 -mt-2 text-st-prog">Un paso vence el {task.childLatestDue.slice(8, 10)}/{task.childLatestDue.slice(5, 7)}, después que la tarea</p>
          )}

          {has.tags && (
            <div className="-mt-1 animate-fade-in" data-extra-wrap="tags">
              <TagEditor tags={task.tags} otherTags={task.otherTags} onChange={(tags, onFail) => save({ tags }, onFail)} autoFocus={revealed.has('tags') && task.tags.length === 0} />
            </div>
          )}

          <div className="border-t border-line pt-3.5 text-[13.5px] leading-[1.55]">
            <MarkdownEditor
              value={description} onChange={setDescription} onBlur={saveDescription} label="Descripción"
              placeholder="Agregar una descripción… (admite Markdown)" minHeight={expanded ? '40vh' : undefined}
            />
          </div>

          <Steps task={task} descendants={detail?.descendants ?? []} onError={setError} />

          {has.links && links && (
            <div className="animate-fade-in border-t border-line pt-3.5">
              <LinksPanel task={task} links={links} focusInput={revealed.has('links')} />
            </div>
          )}

          {errorBox}

          <div className={`grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(.76,0,.24,1)] ${activityOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`} inert={!activityOpen}>
            <div className="min-h-0 overflow-hidden">
              {detail && activityOpen && <div className="border-t border-line pt-3.5"><ActivityPanel task={task} events={events} now={now} timezone={timezone} /></div>}
            </div>
          </div>
        </div>
      </div>

      <div className="meta-10 flex shrink-0 items-center justify-between gap-3 border-t border-line px-[18px] py-3 text-muted">
        <button type="button" onClick={() => setActivityOpen((v) => !v)} aria-expanded={activityOpen} className="flex items-center gap-1 uppercase transition-colors hover:text-fg">
          <span aria-hidden="true" className={`inline-block transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${activityOpen ? 'rotate-90' : ''}`}>▸</span>
          Actividad · {events.length}
        </button>
        <span aria-live="polite" className="hidden truncate sm:inline">
          {saving ? 'Guardando…' : `Modificada ${formatAgo(task.updatedAt, new Date(now), timezone)}`}
        </span>
        <button type="button" onClick={() => trash(task)} aria-label="Mandar a la papelera" className="link-wipe uppercase text-danger">
          A la papelera
        </button>
      </div>
    </div>
  );
}
