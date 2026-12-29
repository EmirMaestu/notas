'use client';

import { CalendarRange, CircleCheck, Hash, Inbox, ListTodo, Pencil, Plus, Sun, Trash2, UserCheck, Users, type LucideIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import type { Folder, ListWithRole } from '@/core/lists';
import type { ListMember } from '@/core/members';
import type { TaskWithDetails } from '@/core/tasks';
import type { MilestoneWithProgress } from '@/core/saved-views';
import { emptyTrashAction, type QuickAddContext } from '@/app/app/actions';
import { formatLongDate, formatWeekRange } from '@/lib/format';
import { EmojiText, ListMark } from './icons';
import { useShell, type QuickAddTarget } from './app-shell';
import type { DetailData, FolderFilter } from './task-page';
import { TaskBoard } from './task-board';
import { Avatar } from './avatar';
import { ConfirmDialog } from './confirm-dialog';
import { EmptyState } from './empty-state';
import { ListDialog } from './list-dialog';
import { MobileHeader } from './mobile-header';
import { NowCard } from './now-card';
import { QuickAdd } from './quick-add';
import { TaskList, type TaskSection } from './task-list';
import type { TaskItemVariant } from './task-item';
import { useToast } from './toast';
import { button, iconButton } from './ui';
import { ViewHeader, type ModeOption } from './view-header';
import { SAVE_ERROR, WorkspaceProvider } from './workspace-context';

/** El detalle va en su propio pedazo: la lista aparece antes y el detalle se precarga cuando el navegador está libre. */
const loadDetail = () => import('./task-detail').then((m) => m.TaskDetail);
const TaskDetail = dynamic(loadDetail);
let detailWarm = false;
function warmDetail() {
  if (detailWarm || typeof window === 'undefined') return;
  detailWarm = true;
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 900));
  idle(() => { void loadDetail(); });
}

export type WorkspaceMode = 'today' | 'list' | 'board';

/** Grupo armado en el servidor (los datos viajan; las funciones de soltar se agregan acá). */
export type WorkspaceGroup = Omit<TaskSection, 'onDropTask'>;

const EMPTY: Record<string, { icon: LucideIcon; title: string; text: string }> = {
  today: { icon: Sun, title: 'Nada para hoy', text: 'Lo que venza hoy o traigas a Hoy aparece acá.' },
  inbox: { icon: Inbox, title: 'La Bandeja está vacía', text: 'Anotá lo que se te ocurra y ordenalo después.' },
  next7: { icon: CalendarRange, title: 'Semana libre', text: 'No hay nada con fecha en los próximos 7 días.' },
  assigned: { icon: UserCheck, title: 'Nadie te asignó nada', text: 'Lo que te asignen en una lista compartida aparece acá.' },
  completed: { icon: CircleCheck, title: 'Todavía no hay nada hecho', text: 'Cuando cierres una tarea, queda guardada acá.' },
  trash: { icon: Trash2, title: 'La papelera está vacía', text: 'Lo que borres se guarda 30 días por si te arrepentís.' },
};

export function TaskWorkspace({
  title, tasks, groups, now: nowTask, stats, flash, mode, detail, milestones, toolbar,
  selected, lists, members, context, today, nowIso, timezone, currentUserId, list, listMembers, folders,
  folderOptions, folder,
}: {
  title: string; tasks: TaskWithDetails[]; groups: WorkspaceGroup[]; now: TaskWithDetails | null; stats: string[];
  selected: TaskWithDetails | null; flash: string[]; mode?: WorkspaceMode;
  detail: DetailData | null; milestones: MilestoneWithProgress[]; toolbar?: React.ReactNode;
  lists: ListWithRole[]; members: ListMember[]; context: QuickAddContext; today: string; nowIso: string; timezone: string;
  currentUserId: string; list?: ListWithRole; listMembers: ListMember[]; folders: Folder[];
  folderOptions?: FolderFilter[]; folder: string;
}) {
  const toast = useToast();
  const { setQuickAddTarget, openQuickAdd } = useShell();
  const [listDialog, setListDialog] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [emptying, startEmptying] = useTransition();
  // Detalle a pantalla completa (escritorio). Al cerrar el detalle vuelve al tamaño normal.
  const [expanded, setExpanded] = useState(false);
  const selectedId = selected?.id;
  useEffect(() => { if (!selectedId) setExpanded(false); }, [selectedId]);
  const toggleExpanded = useCallback(() => setExpanded((v) => !v), []);
  const inTrash = context.view === 'trash';
  // En «Asignadas a mí» una tarea nueva no quedaría asignada y no se vería: no se ofrece agregar.
  const canAdd = context.view !== 'completed' && context.view !== 'assigned' && !inTrash;
  const board = mode === 'board';
  const variant: TaskItemVariant = inTrash ? 'trash' : context.view === 'completed' ? 'completed' : 'default';

  const base = context.view ? `/app/${context.view}` : context.listId ? `/app/list/${context.listId}` : undefined;
  const modes: ModeOption[] | undefined = context.listId && base
    ? [{ key: 'list', label: 'Lista', href: base }, { key: 'board', label: 'Tablero', href: `${base}?m=board` }]
    : undefined;
  const folderName = list?.folderId ? folders.find((f) => f.id === list.folderId)?.name : undefined;
  const headerMeta = context.view === 'today' ? formatLongDate(today)
    : context.view === 'next7' ? formatWeekRange(today)
    : context.view === 'trash' ? 'Se borran solas a los 30 días'
    : folderName;

  useEffect(warmDetail, []);

  // Dónde cae lo que se agrega desde esta vista (acá y en el botón «Agregar tarea»).
  const destinationList = context.listId ? list : lists.find((l) => l.isInbox);
  const destinationName = destinationList?.isInbox ? 'Bandeja' : destinationList?.name ?? 'Bandeja';
  const destinationColor = destinationList?.color ?? null;
  const destinationIcon = destinationList?.icon ?? null;
  const { view, listId, tag } = context;
  const target = useMemo<QuickAddTarget>(
    () => ({ context: { view, listId, tag }, destination: { name: destinationName, color: destinationColor, icon: destinationIcon } }),
    [view, listId, tag, destinationName, destinationColor, destinationIcon],
  );
  useEffect(() => {
    setQuickAddTarget(canAdd ? target : null);
    return () => setQuickAddTarget(null);
  }, [setQuickAddTarget, target, canAdd]);

  function emptyTrashNow() {
    startEmptying(async () => {
      let error: string | null = null;
      let leftover = 0;
      try {
        const result = await emptyTrashAction();
        if (!result.ok) error = result.error;
        else if (result.data.deleted === 0) error = 'Las tareas de listas compartidas con vos solo las puede borrar su dueño.';
        else leftover = result.data.remaining;
      } catch {
        error = SAVE_ERROR;
      }
      setConfirmEmpty(false);
      if (error) toast({ tone: 'error', message: error });
      else if (leftover > 0) {
        toast({
          tone: 'error', duration: 10000,
          message: `Quedaron ${leftover} ${leftover === 1 ? 'tarea' : 'tareas'} de listas compartidas de otras personas; solo su dueño puede eliminarlas`,
        });
      }
    });
  }

  const emptyInfo = context.view ? EMPTY[context.view]
    : context.tag ? { icon: Hash, title: `Nada con #${context.tag}`, text: 'Las tareas que etiquetes así aparecen acá.' }
    : { icon: ListTodo, title: 'Todavía no hay tareas', text: list ? `Agregá la primera a ${list.name}.` : 'Ninguna tarea cumple estos filtros.' };
  const empty = nowTask ? null : (
    <EmptyState
      icon={<emptyInfo.icon />} title={emptyInfo.title}
      action={canAdd && (
        <button type="button" onClick={openQuickAdd} className={button('secondary', 'md')}>
          <Plus aria-hidden="true" />
          Agregar tarea
        </button>
      )}
    >
      {emptyInfo.text}
    </EmptyState>
  );

  const placeholder =
    context.listId && list ? `Agregar tarea en ${list.isInbox ? 'Bandeja' : list.name}`
    : context.view === 'inbox' ? 'Agregar tarea a la Bandeja'
    : context.tag ? `Agregar tarea con #${context.tag}`
    : 'Agregar tarea: «Pagar luz mañana !alta #casa»';

  const titleNode = list?.color || list?.icon ? (
    <>
      <ListMark icon={list.icon} color={list.color} size={40} badge className={list.icon ? '' : 'size-4!'} />
      <span className="min-w-0">{title}</span>
    </>
  ) : <EmojiText>{title}</EmojiText>;

  const actions = (
    <>
      {list?.shared && (
        <button
          type="button" onClick={() => setListDialog(true)} aria-label={`Miembros: ${listMembers.map((m) => m.name || m.email).join(', ')}`}
          className="flex min-h-10 items-center rounded-full px-1 transition-colors hover:bg-hover"
        >
          {listMembers.slice(0, 3).map((m, i) => <span key={m.id} className={i > 0 ? '-ml-2' : ''}><Avatar person={m} size={32} ring /></span>)}
          {listMembers.length > 3 && <span className="pl-1.5 text-caption text-muted">+{listMembers.length - 3}</span>}
          {listMembers.length === 0 && <Users size={18} aria-hidden="true" />}
        </button>
      )}
      {list && (
        <button
          type="button" onClick={() => setListDialog(true)} aria-label={list.role === 'owner' ? 'Editar lista' : 'Miembros de la lista'}
          title={list.role === 'owner' ? 'Editar lista' : 'Miembros'} className={iconButton('md', 'pui-iconbtn--neutral')}
        >
          {list.role === 'owner' ? <Pencil size={18} aria-hidden="true" /> : <Users size={18} aria-hidden="true" />}
        </button>
      )}
      {inTrash && tasks.length > 0 && (
        <button type="button" onClick={() => setConfirmEmpty(true)} className={button('danger-soft', 'md')}>Vaciar papelera</button>
      )}
    </>
  );

  return (
    <WorkspaceProvider tasks={tasks} lists={lists} selectedId={selected?.id} flash={flash}>
      <div className="flex h-full">
        <section aria-label={title} className={`min-w-0 flex-1 flex-col ${!selected ? 'flex' : expanded ? 'hidden' : 'hidden lg:flex'}`}>
          <MobileHeader />
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            <div className={`mx-auto w-full px-4 pb-12 pt-3 sm:px-6 lg:pt-9 ${board ? 'max-w-[1280px]' : 'max-w-[880px]'} ${selected ? '' : 'lg:px-10'}`}>
              <ViewHeader
                title={titleNode} meta={headerMeta} actions={actions} modes={modes} mode={mode}
                stats={stats.map((label) => ({ label, late: /vencida/.test(label), minor: /esperando/.test(label) }))}
              />
              {folderOptions && (
                <nav aria-label="Carpeta" className="scroll-x -mx-4 mt-5 flex gap-2 px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
                  {folderOptions.map((f) => (
                    <Link
                      key={f.key} href={f.key ? `/app/today?f=${f.key}` : '/app/today'} scroll={false}
                      aria-current={f.key === folder ? 'page' : undefined} className="pui-chip"
                    >
                      {f.icon && <ListMark icon={f.icon} />}
                      {f.label}
                    </Link>
                  ))}
                </nav>
              )}
              {toolbar && <div className="mt-5">{toolbar}</div>}
              {canAdd && (
                <div className="sticky top-0 z-10 -mx-2 mt-4 bg-bg px-2 py-2 max-lg:hidden">
                  <QuickAdd target={target} today={today} placeholder={placeholder} />
                </div>
              )}
              {nowTask && <NowCard key={nowTask.id} task={nowTask} lists={lists} selected={nowTask.id === selected?.id} />}
              <div className="mt-5">
                {board ? <TaskBoard tasks={tasks} selectedId={selected?.id} today={today} /> : (
                  <div className="-mx-3">
                    <TaskList
                      sections={groups} selectedId={selected?.id} today={today} now={nowIso} timezone={timezone} lists={lists}
                      showList={!context.listId && context.view !== 'inbox'} variant={variant} empty={empty} currentUserId={currentUserId}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
        {selected && (
          <aside
            aria-label="Detalle de la tarea"
            className={`flex w-full flex-col bg-bg max-lg:animate-screen-in lg:shrink-0 lg:animate-panel-in lg:border-l lg:border-line lg:transition-[width] lg:duration-300 lg:ease-out ${expanded ? 'lg:w-full' : 'lg:w-[clamp(420px,36vw,540px)]'}`}
          >
            <TaskDetail
              key={selected.id} task={selected} detail={detail} milestones={milestones} lists={lists} folders={folders} members={members} currentUserId={currentUserId}
              today={today} now={nowIso} timezone={timezone} expanded={expanded} onToggleExpanded={toggleExpanded}
            />
          </aside>
        )}
      </div>
      {listDialog && list && (
        <ListDialog
          list={list} folders={folders} owner={listMembers.find((m) => m.role === 'owner')}
          currentUserId={currentUserId} onClose={() => setListDialog(false)}
        />
      )}
      {confirmEmpty && (
        <ConfirmDialog
          title="¿Vaciar la papelera?" body="Las tareas de tus listas se borran para siempre. No se puede deshacer."
          confirmLabel="Vaciar papelera" pending={emptying} onCancel={() => setConfirmEmpty(false)} onConfirm={emptyTrashNow}
        />
      )}
    </WorkspaceProvider>
  );
}
