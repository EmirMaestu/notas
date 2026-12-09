'use client';

import { Pencil, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useTransition } from 'react';
import type { Folder, ListWithRole } from '@/core/lists';
import type { ListMember } from '@/core/members';
import type { TaskWithDetails } from '@/core/tasks';
import type { MilestoneWithProgress } from '@/core/saved-views';
import { emptyTrashAction, type QuickAddContext } from '@/app/app/actions';
import { formatHeaderDay, formatWeekRange } from '@/lib/format';
import { useMediaQuery } from '@/lib/use-media-query';
import type { DetailData, FolderFilter } from './task-page';
import { TaskBoard } from './task-board';
import { Avatar } from './avatar';
import { ConfirmDialog } from './confirm-dialog';
import { EmptyLine } from './empty-state';
import { ListDialog } from './list-dialog';
import { MobileHeader } from './mobile-header';
import { NowCard } from './now-card';
import { QuickAdd } from './quick-add';
import { Segmented } from './segmented';

import { TaskList, type TaskSection } from './task-list';
import type { TaskItemVariant } from './task-item';
import { useToast } from './toast';
import { ViewHeader, type ModeOption } from './view-header';
import { SAVE_ERROR, WorkspaceProvider, isEditableTarget } from './workspace-context';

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

const EMPTY: Record<string, string> = {
  today: 'Nada para hoy · apretá H sobre una tarea para traerla',
  inbox: 'Bandeja vacía · escribí arriba o apretá N',
  next7: 'Semana libre · nada en los próximos 7 días',
  assigned: 'Nadie te asignó nada todavía',
  completed: 'Todavía nada hecho · cuando cierres una tarea, aparece acá',
  trash: 'Papelera vacía · lo que borres se guarda 30 días',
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
  const router = useRouter();
  const isDesktop = useMediaQuery('(min-width: 768px)', true);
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

  const sections: TaskSection[] = groups;

  const base = context.view ? `/app/${context.view}` : context.listId ? `/app/list/${context.listId}` : undefined;
  const modes: ModeOption[] | undefined = context.listId && base
    ? [{ key: 'list', label: 'Lista', href: base }, { key: 'board', label: 'Tablero', href: `${base}?m=board` }]
    : undefined;
  const folderName = list?.folderId ? folders.find((f) => f.id === list.folderId)?.name : undefined;
  const headerMeta = context.view === 'today' ? formatHeaderDay(today)
    : context.view === 'next7' ? formatWeekRange(today)
    : list ? `${folderName ? `${folderName} › ` : ''}${list.key}`.toLowerCase()
    : context.view === 'trash' ? 'se borran solas a los 30 días'
    : context.view === 'completed' ? 'las más recientes primero'
    : context.view === 'inbox' ? 'sin lista'
    : context.tag ? 'etiqueta' : undefined;

  useEffect(warmDetail, []);

  // N enfoca el agregado rápido (fuera de campos de texto y sin diálogos abiertos).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'n' && e.key !== 'N') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      const input = document.getElementById('quick-add-input');
      if (!input) return;
      e.preventDefault();
      input.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  const emptyText = context.view ? EMPTY[context.view] : context.tag ? `Nada con #${context.tag} · las que etiquetes así aparecen acá` : 'Lista vacía · escribí arriba o apretá N';
  const empty = nowTask ? null : <EmptyLine>{emptyText}</EmptyLine>;

  const destinationList = context.listId ? list : lists.find((l) => l.isInbox);
  const destination = { name: destinationList?.name ?? 'Bandeja', color: destinationList?.color ?? null };
  const placeholder =
    context.listId && list ? `Agregar tarea en ${list.name}…`
    : context.view === 'inbox' ? 'Agregar tarea a la Bandeja…'
    : context.tag ? `Agregar tarea con #${context.tag}…`
    : 'Agregar tarea… «Pagar luz mañana !alta #casa»';

  const titleNode = list?.color ? (
    <>
      <span aria-hidden="true" className="h-[.36em] w-[.36em] shrink-0 animate-sticker [--tilt:45deg]" style={{ backgroundColor: list.color }} />
      <span className="truncate">{title}</span>
    </>
  ) : title;

  const trashAction = inTrash && tasks.length > 0 ? (
    <button type="button" onClick={() => setConfirmEmpty(true)} className="patio-btn h-8 border-danger px-3.5 text-danger hover:bg-danger-bg">
      Vaciar papelera
    </button>
  ) : undefined;

  const listAction = list ? (
    <>
      {list.shared && (
        <button
          type="button" onClick={() => setListDialog(true)} aria-label={`Miembros: ${listMembers.map((m) => m.name || m.email).join(', ')}`}
          className="flex items-center rounded-full p-0.5 transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-rotate-3"
        >
          {listMembers.slice(0, 3).map((m, i) => (
            <span key={m.id} className={i > 0 ? '-ml-2' : ''}><Avatar person={m} size={26} ring /></span>
          ))}
          {listMembers.length === 0 && <Users size={16} aria-hidden="true" />}
        </button>
      )}
      <button
        type="button" onClick={() => setListDialog(true)} aria-label={list.role === 'owner' ? 'Editar lista' : 'Miembros de la lista'}
        title={list.role === 'owner' ? 'Editar lista' : 'Miembros'}
        className="grid h-8 w-8 place-items-center rounded-full border border-line text-muted transition-[color,border-color,transform] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-rotate-12 hover:border-fg hover:text-fg"
      >
        <Pencil size={13} aria-hidden="true" />
      </button>
    </>
  ) : undefined;

  const folderFilter = folderOptions ? (
    <Segmented
      label="Carpeta" value={folder}
      items={folderOptions.map((f) => ({ key: f.key, label: f.label, href: f.key ? `/app/today?f=${f.key}` : '/app/today' }))}
    />
  ) : undefined;
  const mobileFolder = folderOptions ? (
    <label className="relative mr-2 inline-flex items-center bg-neon px-2 py-[5px] font-mono text-[11px] font-bold uppercase tracking-[.12em] text-ink">
      {folderOptions.find((f) => f.key === folder)?.label ?? 'Todo'} ▾
      <select
        aria-label="Carpeta" value={folder} onChange={(e) => router.push(e.target.value ? `/app/today?f=${e.target.value}` : '/app/today')}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {folderOptions.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
      </select>
    </label>
  ) : undefined;

  const compact = Boolean(selected);
  const metaKind = context.listId ? 'steps' : context.view === 'inbox' ? 'none' : 'list';

  return (
    <WorkspaceProvider tasks={tasks} selectedId={selected?.id} flash={flash}>
      <div className="flex h-full">
        <section
          aria-label={title}
          className={`min-w-0 flex-1 flex-col ${!selected ? 'flex' : expanded ? 'hidden' : 'hidden lg:flex'}`}
        >
          <MobileHeader right={mobileFolder} />
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            <div className={`w-full px-4 pb-24 pt-5 md:px-12 md:pt-9 ${board ? 'max-w-[984px]' : 'max-w-[896px]'} ${compact ? 'md:px-7' : ''}`}>
              <ViewHeader
                title={titleNode} meta={headerMeta}
                metaShort={context.view === 'today' ? headerMeta?.replace(/^(\S{3})\S*/, '$1') : undefined}
                stats={stats.map((label) => ({ label, short: /esperando/.test(label) ? '' : label.replace(' para hoy', ' hoy') }))}
                actions={<>{listAction}{trashAction}<span className="hidden md:contents">{folderFilter}</span></>}
                modes={modes} mode={mode}
              />
              {toolbar && <div className="mt-5">{toolbar}</div>}
              {canAdd && isDesktop && (
                <div className="sticky top-0 z-10 -mx-1 mt-5 bg-bg/90 px-1 pb-1 pt-0 backdrop-blur-[2px]">
                  <QuickAdd context={context} today={today} placeholder={placeholder} destination={destination} />
                </div>
              )}
              {nowTask && (
                <NowCard task={nowTask} lists={lists} today={today} selected={nowTask.id === selected?.id} />
              )}
              <div className="mt-[22px]">
                {board ? (
                  <TaskBoard tasks={tasks} selectedId={selected?.id} today={today} />
                ) : (
                  <TaskList
                    sections={sections} selectedId={selected?.id} today={today} now={nowIso} timezone={timezone}
                    lists={lists} folders={folders} metaKind={metaKind} variant={variant} empty={empty}
                    compact={compact} currentUserId={currentUserId}
                  />
                )}
              </div>
            </div>
          </div>
          {canAdd && !isDesktop && (
            <div className="shrink-0 px-4 pb-4 pt-2">
              <QuickAdd context={context} today={today} placeholder="Agregar tarea…" destination={destination} />
            </div>
          )}
        </section>
        {selected && (
          <aside
            className={`flex w-full flex-col bg-surface max-lg:animate-screen-in lg:shrink-0 lg:animate-panel-in lg:border-l lg:border-fg lg:transition-[width] lg:duration-[420ms] lg:ease-[cubic-bezier(.76,0,.24,1)] ${expanded ? 'lg:w-full' : 'lg:w-[clamp(400px,34vw,480px)]'}`}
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
