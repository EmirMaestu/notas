import { and, gte, inArray, like } from 'drizzle-orm';
import { todayIn } from '@/core/dates';
import { NotFoundError } from '@/core/errors';
import { eventsFor, type TaskEvent } from '@/core/events';
import type { ListWithRole } from '@/core/lists';
import { getListMembers, type ListMember } from '@/core/members';
import { listMilestones, type MilestoneWithProgress } from '@/core/saved-views';
import {
  ancestorsOf, getTask, getTaskLinks, listDescendants, listTasks,
  type ListTasksFilter, type TaskLinks, type TaskRef, type TaskWithDetails,
} from '@/core/tasks';
import { getDb } from '@/db';
import { taskEvents } from '@/db/schema';
import type { DB } from '@/db/types';
import type { QuickAddContext } from '@/app/app/actions';
import { requireUser } from '@/lib/auth';
import { getFolders, getLists } from '@/lib/data';
import { groupTasksByCompletedDay, groupTasksByDate } from '@/lib/format';
import { glyphOf } from './issues/status';
import { TaskWorkspace, type WorkspaceGroup, type WorkspaceMode } from './task-workspace';

export interface DetailData {
  links: TaskLinks;
  events: TaskEvent[];
  ancestors: TaskRef[];
  /** Todos los descendientes del abierto (sus pasos que son tareas). */
  descendants: TaskWithDetails[];
}

/** Filtro de carpeta de Hoy: una carpeta, las compartidas o todo. */
export interface FolderFilter { key: string; label: string; icon?: string | null }

/** Tareas que una IA tocó en los últimos 3 minutos (destello neón al llegar). */
async function recentAiTouches(db: DB, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.selectDistinct({ id: taskEvents.taskId }).from(taskEvents).where(and(
    inArray(taskEvents.taskId, ids), like(taskEvents.via, 'mcp:%'), gte(taskEvents.createdAt, new Date(Date.now() - 3 * 60_000)),
  ));
  return rows.map((r) => r.id);
}

const byPriority = (a: TaskWithDetails, b: TaskWithDetails) =>
  b.priority - a.priority || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || a.number - b.number;

/**
 * Hoy responde cuatro preguntas: en qué estoy (Ahora), qué quedó de ayer, qué toca hoy y qué depende de otros.
 * El filtro de carpeta (?f=) separa, por ejemplo, Work de lo personal.
 */
async function todayData(db: DB, userId: string, today: string, lists: ListWithRole[], folderKey: string | undefined) {
  const [due, active] = await Promise.all([
    listTasks(db, userId, { view: 'today', limit: 300 }),
    listTasks(db, userId, { states: ['in_progress', 'in_review'], limit: 100 }),
  ]);
  const listById = new Map(lists.map((l) => [l.id, l]));
  const inFolder = (t: TaskWithDetails) => {
    if (!folderKey) return true;
    const l = listById.get(t.listId);
    if (!l) return false;
    return folderKey === 'shared' ? l.shared || l.role === 'member' : l.folderId === folderKey;
  };
  const mine = (t: TaskWithDetails) => !t.assigneeId || t.assigneeId === userId;
  const ownedOrMine = (t: TaskWithDetails) => listById.get(t.listId)?.role === 'owner' || t.assigneeId === userId;

  const activeMine = active.filter((t) => mine(t) && ownedOrMine(t) && t.blockedBy.length === 0 && inFolder(t));
  const now = [...activeMine].sort((a, b) => byPriority(a, b) || b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null;

  const waitingIds = new Set<string>();
  const waiting: TaskWithDetails[] = [];
  const addWaiting = (t: TaskWithDetails) => { if (!waitingIds.has(t.id) && t.id !== now?.id) { waitingIds.add(t.id); waiting.push(t); } };
  for (const t of due) if (t.blockedBy.length > 0 && inFolder(t)) addWaiting(t);
  for (const t of active) if ((t.blockedBy.length > 0 || !mine(t)) && listById.get(t.listId)?.role === 'owner' && inFolder(t)) addWaiting(t);

  const rest = due.filter((t) => inFolder(t) && t.id !== now?.id && !waitingIds.has(t.id));
  const yesterday = rest.filter((t) => t.dueDate && t.dueDate < today).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || byPriority(a, b));
  const forToday = rest.filter((t) => !(t.dueDate && t.dueDate < today));
  // Las que están en curso van primero, después por hora y prioridad.
  forToday.sort((a, b) => Number(glyphOf(b) === 'prog') - Number(glyphOf(a) === 'prog') || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') || byPriority(a, b));

  const groups: WorkspaceGroup[] = [
    { key: 'ayer', label: 'De ayer', hint: 'Quedaron sin cerrar', tasks: yesterday },
    { key: 'hoy', label: 'Para hoy', tasks: forToday },
    { key: 'esperando', label: 'Esperando a otros', hint: 'No dependen de vos', tasks: waiting.sort(byPriority) },
  ];
  const inProgress = (now ? 1 : 0) + forToday.filter((t) => glyphOf(t) === 'prog').length;
  const stats = [
    inProgress ? `${inProgress} en curso` : '',
    yesterday.length ? `${yesterday.length} de ayer` : '',
    `${forToday.length} para hoy`,
    waiting.length ? `${waiting.length} esperando` : '',
  ].filter(Boolean);
  return { groups, now, stats, all: [...(now ? [now] : []), ...yesterday, ...forToday, ...waiting] };
}

/** Dentro de una lista: agrupada por estado, con las hechas plegadas al final. */
function listGroups(open: TaskWithDetails[], done: TaskWithDetails[]): { groups: WorkspaceGroup[]; stats: string[] } {
  const by = { prog: [] as TaskWithDetails[], todo: [] as TaskWithDetails[], blocked: [] as TaskWithDetails[] };
  for (const t of open) {
    const g = glyphOf(t);
    if (g === 'prog' || g === 'todo' || g === 'blocked') by[g].push(t);
  }
  const groups: WorkspaceGroup[] = [
    { key: 'prog', label: 'En curso', tasks: by.prog },
    { key: 'todo', label: 'Por hacer', tasks: by.todo },
    { key: 'blocked', label: 'Bloqueadas', tasks: by.blocked },
    { key: 'done', label: 'Hechas', tasks: done, folded: true },
  ];
  const stats = [
    by.prog.length ? `${by.prog.length} en curso` : '',
    `${by.todo.length} por hacer`,
    by.blocked.length ? `${by.blocked.length} ${by.blocked.length === 1 ? 'bloqueada' : 'bloqueadas'}` : '',
  ].filter(Boolean);
  return { groups, stats };
}

export async function TaskPage({
  title, filter, context, selectedTaskId, mode, toolbar, folder,
}: {
  title: string; filter: ListTasksFilter; context: QuickAddContext; selectedTaskId?: string;
  /** Barra bajo el encabezado (filtros de una vista guardada). */
  toolbar?: React.ReactNode;
  /** Listas: 'list' | 'board'. */
  mode?: string;
  /** Hoy: carpeta elegida (id de carpeta o 'shared'). */
  folder?: string;
}) {
  const user = await requireUser();
  const db = await getDb();
  const today = todayIn(user.timezone);
  const isList = Boolean(filter.listId);
  const board = isList && mode === 'board';
  const isToday = filter.view === 'today';
  const [lists, folders, milestones] = await Promise.all([getLists(user.id), getFolders(user.id), listMilestones(db, user.id)]);

  let groups: WorkspaceGroup[];
  let tasks: TaskWithDetails[];
  let stats: string[] = [];
  let now: TaskWithDetails | null = null;
  let folderOptions: FolderFilter[] | undefined;

  if (isToday) {
    const validFolder = folder && (folder === 'shared' || folders.some((f) => f.id === folder)) ? folder : undefined;
    const data = await todayData(db, user.id, today, lists, validFolder);
    ({ groups, now, stats } = data);
    tasks = data.all;
    const withLists = folders.filter((f) => lists.some((l) => l.folderId === f.id && l.role === 'owner'));
    const hasShared = lists.some((l) => l.shared || l.role === 'member');
    if (withLists.length > 0 || hasShared) {
      folderOptions = [
        { key: '', label: 'Todo' },
        ...withLists.slice(0, 4).map((f) => ({ key: f.id, label: f.name, icon: f.icon })),
        ...(hasShared ? [{ key: 'shared', label: 'Compartidas' }] : []),
      ];
    }
    folder = validFolder;
  } else if (board) {
    // Igual que la lista: solo tareas de primer nivel (las hijas son pasos de su tarea).
    const all = await listTasks(db, user.id, { ...filter, topLevel: true, includeCompleted: true, limit: 300 });
    tasks = all.filter((t) => t.status === 'pending' || (t.completedAt && Date.now() - t.completedAt.getTime() < 7 * 864e5));
    groups = [];
    stats = listGroups(tasks.filter((t) => t.status === 'pending'), []).stats;
  } else if (isList) {
    const [open, done] = await Promise.all([
      listTasks(db, user.id, { ...filter, topLevel: true, limit: 300 }),
      listTasks(db, user.id, { listId: filter.listId, view: 'completed', limit: 40 }).then((d) => d.filter((t) => !t.parentId)),
    ]);
    ({ groups, stats } = listGroups(open, done));
    tasks = [...open, ...done];
  } else {
    tasks = await listTasks(db, user.id, filter);
    if (filter.view === 'next7') {
      groups = groupTasksByDate(tasks, today).map((g) => ({ key: g.key, label: g.label, tasks: g.tasks, late: g.key === 'overdue' }));
    } else if (filter.view === 'completed') {
      groups = groupTasksByCompletedDay(tasks, today, user.timezone).map((g) => ({ key: g.key, label: g.label, tasks: g.tasks }));
    } else {
      groups = [{ key: 'all', label: title, tasks, bare: true }];
    }
    const pending = tasks.filter((t) => t.status === 'pending');
    const overdue = pending.filter((t) => t.dueDate && t.dueDate < today).length;
    if (filter.view !== 'trash' && filter.view !== 'completed') {
      stats = [`${pending.length} ${pending.length === 1 ? 'pendiente' : 'pendientes'}`, overdue ? `${overdue} ${overdue === 1 ? 'vencida' : 'vencidas'}` : ''].filter(Boolean);
    } else {
      stats = tasks.length ? [`${tasks.length} ${tasks.length === 1 ? 'tarea' : 'tareas'}`] : [];
    }
  }

  let selected: TaskWithDetails | null = null;
  if (selectedTaskId) {
    selected = await getTask(db, user.id, selectedTaskId, { includeDeleted: filter.view === 'trash' }).catch((err) => {
      if (err instanceof NotFoundError) return null;
      throw err;
    });
  }
  // Detalle, destellos de IA y miembros en paralelo.
  const selectedList = selected ? lists.find((l) => l.id === selected.listId) : undefined;
  // El selector «Asignada a» solo tiene sentido si la lista de la tarea está compartida (o si quedó una asignación vieja).
  const needsMembers = selected && !selected.deletedAt && (selectedList?.shared || selected.assigneeId);
  const list = filter.listId ? lists.find((l) => l.id === filter.listId) : undefined;
  const [detail, flash, members, listMembers] = await Promise.all([
    selected
      ? Promise.all([
        getTaskLinks(db, user.id, selected.id), ancestorsOf(db, user.id, selected.id),
        listDescendants(db, user.id, [selected.id]), eventsFor(db, [selected.id]),
      ]).then(([links, ancestors, descendants, events]): DetailData => ({ links, ancestors, descendants, events }))
      : Promise.resolve(null),
    recentAiTouches(db, tasks.map((t) => t.id)),
    selected && needsMembers ? getListMembers(db, user.id, selected.listId) : Promise.resolve([] as ListMember[]),
    list?.shared ? getListMembers(db, user.id, list.id) : Promise.resolve([] as ListMember[]),
  ]);

  const workspaceMode: WorkspaceMode | undefined = board ? 'board' : isList ? 'list' : isToday ? 'today' : undefined;
  return (
    <TaskWorkspace
      title={title} tasks={tasks} groups={groups} now={now} stats={stats} flash={flash}
      mode={workspaceMode} detail={detail} milestones={milestones as MilestoneWithProgress[]}
      selected={selected} lists={lists} members={members} context={context}
      today={today} nowIso={new Date().toISOString()} timezone={user.timezone} currentUserId={user.id}
      list={list} listMembers={listMembers} folders={folders} toolbar={toolbar}
      folderOptions={folderOptions} folder={folder ?? ''}
    />
  );
}
