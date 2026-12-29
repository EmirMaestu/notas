'use client';

import {
  AlarmClock, ArrowLeft, Bell, Calendar, ChevronDown, ChevronRight, Copy, Ellipsis, Flag, Goal, LayoutTemplate, List as ListIcon, Maximize2,
  Minimize2, Plus, Repeat, RotateCcw, Ruler, Sparkles, Tag, Trash2, UserRound, Workflow, X, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { addDays, isValidIsoDate, isValidTime } from '@/core/dates';
import type { Folder, ListWithRole } from '@/core/lists';
import type { ListMember } from '@/core/members';
import { reminderLabel, reminderOptionsFor, type ReminderOption } from '@/core/reminder-options';
import type { TaskWithDetails, UpdateTaskInput } from '@/core/tasks';
import { ESTIMATES, type Estimate, type TaskState } from '@/core/events';
import type { MilestoneWithProgress } from '@/core/saved-views';
import { splitLeadingEmoji } from '@/lib/emoji';
import { EmojiText, ICONS, ListMark } from './icons';
import type { DetailData } from './task-page';
import { ActivityPanel, LinksPanel } from './issues/detail-panels';
import { PRIORITY, glyphOf, type Glyph } from './issues/status';
import type { ActionResult } from '@/lib/action-result';
import { groupListsByFolder } from '@/lib/list-groups';
import { createdViaClient, formatAgo, formatDetailDate, formatShortDate, localTime, trashNote } from '@/lib/format';
import { useSyncedField } from '@/lib/synced-field';
import { moveTaskAction, restoreTaskAction, setTaskStateAction, templateFromTaskAction, updateTaskAction } from '@/app/app/actions';
import { useShell } from './app-shell';
import { Avatar } from './avatar';
import { MarkdownEditor } from './markdown-editor';
import { Menu } from './menu';
import { Segmented } from './segmented';
import { Steps } from './steps';
import { TagEditor } from './tag-editor';
import { useToast } from './toast';
import { button, iconButton } from './ui';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

const RECURRENCES: [string, string][] = [
  ['', 'No se repite'], ['daily', 'Todos los días'], ['weekdays', 'Días hábiles'], ['weekly', 'Cada semana'],
  ['weekly:2', 'Cada 2 semanas'], ['monthly', 'Cada mes'], ['yearly', 'Cada año'],
];
const PRIORITIES: [number, string][] = [[0, 'Sin prioridad'], [1, 'Baja'], [3, 'Media'], [5, 'Alta']];

type Extra = 'time' | 'recurrence' | 'reminder' | 'estimate' | 'milestone' | 'tags' | 'links';
const EXTRA: Record<Extra, { label: string; icon: LucideIcon }> = {
  time: { label: 'Hora', icon: AlarmClock }, recurrence: { label: 'Repetir', icon: Repeat }, reminder: { label: 'Recordatorio', icon: Bell },
  tags: { label: 'Etiquetas', icon: Tag }, milestone: { label: 'Hito', icon: Goal }, estimate: { label: 'Tamaño', icon: Ruler },
  links: { label: 'Dependencias', icon: Workflow },
};

const STATE_ITEMS: { key: Glyph; label: string }[] = [
  { key: 'todo', label: 'Por hacer' }, { key: 'prog', label: 'En curso' }, { key: 'blocked', label: 'Bloqueada' }, { key: 'done', label: 'Hecha' },
];
const GLYPH_STATE: Partial<Record<Glyph, TaskState>> = { todo: 'todo', prog: 'in_progress', done: 'done' };

/**
 * Una propiedad: ícono, nombre y valor. `children` es un control nativo invisible (`overlay-control`) que cubre la fila,
 * así se usa el selector del sistema y anda igual con teclado y en el teléfono.
 */
function Prop({ icon: Icon, label, value, empty, late, title, action, children }: {
  icon: LucideIcon; label: string; value: React.ReactNode; empty?: boolean; late?: boolean; title?: string;
  /** Botones a la derecha, por encima del control. */
  action?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="prop" title={title}>
      <Icon size={18} aria-hidden="true" className="shrink-0 text-muted" />
      <span aria-hidden="true" className="w-28 shrink-0 text-muted">{label}</span>
      <span aria-hidden="true" className={`flex min-w-0 flex-1 items-center gap-2 ${late ? 'font-semibold text-danger' : empty ? 'text-muted' : 'font-medium'}`}>
        <span className="flex min-w-0 items-center gap-2 truncate">{value}</span>
      </span>
      {children}
      {action ? <span className="relative flex shrink-0 gap-1">{action}</span> : <ChevronDown size={16} aria-hidden="true" className="prop-more" />}
    </div>
  );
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
  const { closeDetail, trash, hide, consumeEditTitle, taskHref } = useWorkspace();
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
  const [activityOpen, setActivityOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  // El emoji del principio del título se ve como icono y el resto se edita; se guarda todo junto, como estaba.
  const lead = splitLeadingEmoji(title);
  const LeadIcon = lead.icon && ICONS[lead.icon];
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
      const active = document.activeElement;
      if (active instanceof HTMLElement && rootRef.current?.contains(active) && (active.isContentEditable || active.matches('input, textarea, select'))) {
        active.blur();
      }
      if (expanded && onToggleExpanded) onToggleExpanded();
      else closeDetail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeDetail, expanded, onToggleExpanded]);

  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void, onFail?: () => void) =>
    startTransition(async () => {
      const result = await fn().catch((): ActionResult<unknown> => ({ ok: false, error: SAVE_ERROR }));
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
    if (!clean || (!lead.rest.trim() && splitLeadingEmoji(titleBase.current).rest)) { setTitle(titleBase.current); return; }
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
  function setDueDate(value: string | null) {
    setDate(value ?? '');
    save({ dueDate: value }, () => setDate(task.dueDate ?? ''));
  }
  function reveal(extra: Extra) {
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
        toast({ tone: 'ok', message: 'Abajo, en Dependencias, poné el ID de la tarea que espera.' });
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

  function copyId() {
    void navigator.clipboard?.writeText(task.shortId).then(
      () => toast({ tone: 'ok', message: `${task.shortId} copiado` }),
      () => toast({ tone: 'error', message: 'El navegador no dejó copiar.' }),
    );
  }

  const header = (
    <div className="flex h-16 shrink-0 items-center gap-1 pl-2 pr-3 max-lg:mt-[env(safe-area-inset-top)] lg:pl-6">
      <button type="button" onClick={closeDetail} aria-label="Cerrar detalle" className={iconButton('md', 'lg:hidden')}>
        <ArrowLeft size={22} aria-hidden="true" />
      </button>
      <nav aria-label="Ubicación" className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap text-body text-muted">
        {currentList && (
          <Link href={`/app/list/${currentList.id}`} className="flex min-w-0 items-center gap-2 rounded-full py-1.5 pr-1 font-medium text-soft hover:text-fg">
            <ListMark icon={currentList.icon} color={currentList.color} size={18} />
            <span className="truncate">{folderName ? `${folderName} › ` : ''}{currentList.isInbox ? 'Bandeja' : currentList.name}</span>
          </Link>
        )}
        {ancestors.map((a) => (
          <span key={a.id} className="flex min-w-0 items-center gap-1">
            <ChevronRight size={14} aria-hidden="true" className="shrink-0" />
            <Link href={taskHref(a.id)} scroll={false} title={a.title} className="truncate hover:text-fg"><EmojiText>{a.title}</EmojiText></Link>
          </span>
        ))}
      </nav>
      {!inTrash && (
        <>
          {onToggleExpanded && (
            <button
              type="button" onClick={onToggleExpanded} aria-label={expanded ? 'Achicar el detalle' : 'Ver a pantalla completa'}
              title={expanded ? 'Achicar' : 'Pantalla completa'} className={iconButton('md', 'max-lg:hidden')}
            >
              {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
            </button>
          )}
          <Menu
            label="Más acciones" title={task.title} align="end"
            items={() => [
              { key: 'copy', label: 'Copiar ID', icon: <Copy size={18} />, hint: task.shortId, onSelect: copyId },
              {
                key: 'template', label: 'Guardar como plantilla', icon: <LayoutTemplate size={18} />,
                onSelect: () => run(() => templateFromTaskAction(task.id), () => toast({ tone: 'ok', message: 'Guardada como plantilla' })),
              },
              { key: 'trash', label: 'Mandar a la papelera', icon: <Trash2 size={18} />, danger: true, separator: true, onSelect: () => trash(task) },
            ]}
            trigger={(props) => (
              <button {...props} type="button" aria-label="Más acciones" className={iconButton('md')}><Ellipsis size={20} aria-hidden="true" /></button>
            )}
          />
        </>
      )}
      <button type="button" onClick={closeDetail} aria-label="Cerrar detalle" title="Cerrar (Esc)" className={iconButton('md', 'max-lg:hidden')}>
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  );
  const errorBox = error && (
    <p role="alert" className="animate-fade-in pui-alert pui-alert--danger">{error}</p>
  );

  if (inTrash) {
    return (
      <div ref={rootRef} className="flex h-full flex-col">
        {header}
        <div className="relative flex min-h-0 flex-1 flex-col items-start gap-4 overflow-y-auto px-4 pt-2 lg:px-6">
          <h2 className="text-title text-muted [overflow-wrap:anywhere]"><EmojiText>{task.title}</EmojiText></h2>
          <p className="text-body text-soft">Esta tarea está en la papelera. {trashNote(task.deletedAt!, new Date(now))} días.</p>
          <button type="button" onClick={() => run(() => restoreTaskAction(task.id), () => { hide(task.id); closeDetail(); })} className={button('primary', 'md')}>
            <RotateCcw size={18} aria-hidden="true" />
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
  const shownTime = isValidTime(time) ? time : task.dueTime;
  const assignee = members.find((m) => m.id === assigneeId) ?? (task.assignee?.id === assigneeId ? task.assignee : null);
  const prio = PRIORITY[priority];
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
  const hidden = (Object.keys(EXTRA) as Extra[]).filter((k) => !has[k] && !(k === 'links' && !detail) && !(k === 'time' && !task.dueDate));
  const milestone = milestones.find((m) => m.id === task.milestoneId);
  const events = detail?.events ?? [];

  return (
    <div ref={rootRef} className="flex h-full flex-col">
      {header}
      {/* En el celular el detalle tapa la vista y su título: este es el encabezado de la página. */}
      <h1 className="sr-only lg:hidden">{task.title}</h1>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto flex w-full flex-col gap-6 px-4 pb-10 pt-1 lg:px-6 ${expanded ? 'max-w-[820px] lg:pt-6' : ''}`}>
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              {LeadIcon && <LeadIcon size={26} aria-hidden="true" className="mt-0.5 shrink-0 text-soft" />}
              <textarea
                ref={titleRef} rows={1} value={lead.rest} onChange={(e) => setTitle(lead.prefix + e.target.value)} aria-label="Título"
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                  // Borrar desde el principio saca el icono.
                  if (e.key === 'Backspace' && lead.prefix && e.currentTarget.selectionEnd === 0) { e.preventDefault(); setTitle(lead.rest); }
                }}
                className={`min-w-0 flex-1 resize-none bg-transparent text-title! outline-none [field-sizing:content] focus-visible:outline-none lg:text-2xl! lg:tracking-tight! ${done ? 'text-muted line-through' : ''}`}
              />
            </div>
            <Segmented
              label="Estado" value={current} onChange={changeState} className="pui-seg--block"
              items={STATE_ITEMS.map((s) => ({ key: s.key, label: s.label }))}
            />
          </div>

          <div className="-mx-3 flex flex-col">
            <Prop
              icon={Calendar} label="Fecha" value={shownDate ? formatDetailDate(shownDate, today) : 'Sin fecha'} empty={!shownDate}
              late={Boolean(shownDate && shownDate < today && !done)}
              action={shownDate ? (
                <button type="button" onClick={() => setDueDate(null)} aria-label="Quitar la fecha" title="Quitar la fecha" className={iconButton('sm')}>
                  <X size={16} aria-hidden="true" />
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => setDueDate(today)} className={button('neutral', 'sm')}>Hoy</button>
                  <button type="button" onClick={() => setDueDate(addDays(today, 1))} className={button('neutral', 'sm')}>Mañana</button>
                </>
              )}
            >
              <input
                type="date" value={date} aria-label="Fecha" className="overlay-control" onClick={openPicker}
                onChange={(e) => { setDate(e.target.value); commitDate(e.target, false); }}
                onBlur={(e) => commitDate(e.target, true)}
              />
            </Prop>
            {has.time && (
              <Prop
                icon={AlarmClock} label="Hora" value={shownTime ?? 'Todo el día'} empty={!shownTime}
                action={shownTime ? (
                  <button
                    type="button" aria-label="Quitar la hora" title="Quitar la hora" className={iconButton('sm')}
                    onClick={() => { setTime(''); save({ dueTime: null }, () => setTime(task.dueTime ?? '')); }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                ) : undefined}
              >
                <input
                  data-extra="time" type="time" value={time} aria-label="Hora" className="overlay-control" onClick={openPicker}
                  onChange={(e) => { setTime(e.target.value); commitTime(e.target, false); }}
                  onBlur={(e) => commitTime(e.target, true)}
                />
              </Prop>
            )}
            <Prop
              icon={Flag} label="Prioridad" empty={!prio}
              value={prio ? <><Flag size={16} fill="currentColor" style={{ color: prio.color }} />{prio.label}</> : 'Sin prioridad'}
            >
              <select
                aria-label="Prioridad" value={priority} className="overlay-control"
                onChange={(e) => { const p = Number(e.target.value); setPriority(p); save({ priority: p }, () => setPriority(task.priority)); }}
              >
                {PRIORITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Prop>
            <Prop icon={ListIcon} label="Lista" value={<span className="truncate">{currentList?.isInbox ? 'Bandeja' : currentList?.name}</span>}>
              <select aria-label="Lista" value={listId} onChange={(e) => move(e.target.value)} className="overlay-control">
                {groupListsByFolder(lists, folders).map((g) => {
                  const options = g.lists.map((l) => <option key={l.id} value={l.id}>{l.isInbox ? 'Bandeja' : l.name}</option>);
                  return g.label === null ? options : <optgroup key={g.label} label={g.label}>{options}</optgroup>;
                })}
              </select>
            </Prop>
            {members.length > 0 && (
              <Prop
                icon={UserRound} label="Asignada a" empty={!assignee}
                value={assignee ? <><Avatar person={assignee} size={24} /><span className="truncate">{assignee.name || assignee.email.split('@')[0]}</span></> : 'Nadie'}
              >
                <select aria-label="Asignada a" value={assigneeId} onChange={(e) => assign(e.target.value)} className="overlay-control">
                  <option value="">Sin asignar</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name || m.email}</option>)}
                </select>
              </Prop>
            )}
            {has.recurrence && (
              <Prop
                icon={Repeat} label="Repetir" empty={!task.recurrence}
                value={RECURRENCES.find(([v]) => v === (task.recurrence ?? ''))?.[1] ?? task.recurrence}
              >
                <select
                  data-extra="recurrence" aria-label="Repetir" value={task.recurrence ?? ''} className="overlay-control"
                  onChange={(e) => save({ recurrence: e.target.value || null, ...(e.target.value && !task.dueDate ? { dueDate: today } : {}) })}
                >
                  {RECURRENCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  {task.recurrence && !RECURRENCES.some(([v]) => v === task.recurrence) && <option value={task.recurrence}>{task.recurrence}</option>}
                </select>
              </Prop>
            )}
            {has.reminder && (
              <Prop
                icon={Bell} label="Recordatorio" empty={!reminder}
                value={<span className="truncate">{!task.dueDate ? 'Primero poné una fecha' : reminder ? reminderLabel(reminder, user.allDayReminderTime) : 'Sin recordatorio'}</span>}
              >
                <select
                  data-extra="reminder" aria-label="Recordatorio" value={reminder} disabled={!task.dueDate} className="overlay-control"
                  onChange={(e) => {
                    const next = e.target.value;
                    setReminder(next as ReminderOption | '');
                    save({ reminder: next === '' ? null : (next as ReminderOption) }, () => setReminder(task.reminder ?? ''));
                  }}
                >
                  <option value="">Sin recordatorio</option>
                  {reminderChoices.map((o) => <option key={o} value={o}>{reminderLabel(o, user.allDayReminderTime)}</option>)}
                </select>
              </Prop>
            )}
            {has.milestone && (
              <Prop icon={Goal} label="Hito" empty={!milestone} value={<span className="truncate"><EmojiText>{milestone?.name ?? 'Sin hito'}</EmojiText></span>}>
                <select data-extra="milestone" aria-label="Hito" value={task.milestoneId ?? ''} className="overlay-control" onChange={(e) => save({ milestoneId: e.target.value || null })}>
                  <option value="">Sin hito</option>
                  {milestones.map((m) => <option key={m.id} value={m.id}>{m.name}{m.dueDate ? ` · ${m.dueDate.slice(8, 10)}/${m.dueDate.slice(5, 7)}` : ''}</option>)}
                </select>
              </Prop>
            )}
            {has.estimate && (
              <Prop icon={Ruler} label="Tamaño" empty={!task.estimate} value={task.estimate ?? 'Sin estimar'}>
                <select
                  data-extra="estimate" aria-label="Tamaño" value={task.estimate ?? ''} className="overlay-control"
                  onChange={(e) => save({ estimate: (e.target.value || null) as Estimate | null })}
                >
                  <option value="">Sin estimar</option>
                  {ESTIMATES.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </Prop>
            )}
            {has.tags && (
              <div className="flex min-h-12 items-start gap-3 px-3 py-2 text-body-lg">
                <Tag size={18} aria-hidden="true" className="mt-[7px] shrink-0 text-muted" />
                <span aria-hidden="true" className="mt-[5px] w-28 shrink-0 text-muted">Etiquetas</span>
                <TagEditor tags={task.tags} otherTags={task.otherTags} onChange={(tags, onFail) => save({ tags }, onFail)} autoFocus={revealed.has('tags') && task.tags.length === 0} />
              </div>
            )}
            {hidden.length > 0 && (
              <div className="px-1 pt-1">
                <Menu
                  label="Más detalles" title="Más detalles"
                  items={() => hidden.map((k) => {
                    const { label, icon: Icon } = EXTRA[k];
                    return { key: k, label, icon: <Icon size={18} />, onSelect: () => reveal(k) };
                  })}
                  trigger={(props) => (
                    <button {...props} type="button" className={button('ghost', 'md', 'px-3!')}>
                      <Plus size={18} aria-hidden="true" />
                      Más detalles
                    </button>
                  )}
                />
              </div>
            )}
          </div>

          {task.dueDate && task.childLatestDue && task.childLatestDue > task.dueDate && (
            <p className="pui-alert pui-alert--warn">
              Un paso vence el {task.childLatestDue.slice(8, 10)}/{task.childLatestDue.slice(5, 7)}, después que la tarea.
            </p>
          )}

          <section aria-label="Notas de la tarea" className="rounded-card border border-line px-4 py-3.5 text-body-lg transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:shadow-[inset_0_0_0_1px_var(--accent)]">
            <MarkdownEditor
              value={description} onChange={setDescription} onBlur={saveDescription} label="Descripción"
              placeholder="Agregar una descripción" minHeight={expanded ? '30vh' : undefined}
            />
          </section>

          <Steps task={task} descendants={detail?.descendants ?? []} onError={setError} />

          {has.links && links && <LinksPanel task={task} links={links} focusInput={revealed.has('links')} />}

          {errorBox}

          {detail && (
            <section aria-label="Actividad" className="border-t border-line pt-2">
              <button
                type="button" onClick={() => setActivityOpen((v) => !v)} aria-expanded={activityOpen}
                className="-mx-3 flex min-h-11 w-[calc(100%+24px)] items-center gap-2 rounded-card px-3 text-left transition-colors hover:bg-hover"
              >
                <span className="text-heading">Actividad</span>
                <span className="text-body text-muted">{events.length}</span>
                <ChevronDown aria-hidden="true" className="pui-caret pui-caret--down ml-auto size-5 text-muted" />
              </button>
              {activityOpen && <div className="animate-fade-in pt-3"><ActivityPanel task={task} events={events} now={now} timezone={timezone} /></div>}
            </section>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line py-2 pl-4 pr-2 text-caption text-muted max-lg:pb-[calc(8px+env(safe-area-inset-bottom))] lg:pl-6">
        <span aria-live="polite" className="flex min-w-0 items-center gap-1.5">
          {aiClient && (
            <span title={`Creada por ${aiClient} ${createdWhen}`} className="flex shrink-0 items-center gap-1 font-medium text-soft">
              <Sparkles size={14} aria-hidden="true" />{aiClient}<span aria-hidden="true">·</span>
            </span>
          )}
          <span className="truncate">{saving ? 'Guardando…' : `Modificada ${formatAgo(task.updatedAt, new Date(now), timezone)}`}</span>
        </span>
        <button type="button" onClick={() => trash(task)} aria-label="Mandar a la papelera" title="Mandar a la papelera" className={iconButton('md', 'text-danger!')}>
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
