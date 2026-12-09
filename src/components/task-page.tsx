import { and, gte, inArray, like } from 'drizzle-orm';
import { addDays, todayIn } from '@/core/dates';
import { NotFoundError } from '@/core/errors';
import { eventsFor, type TaskEvent } from '@/core/events';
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
import { formatChipDate } from '@/lib/format';
import { TaskWorkspace, type WorkspaceMode } from './task-workspace';

export interface Suggestion { task: TaskWithDetails; reason: string; late?: boolean }

export interface DetailData {
  links: TaskLinks;
  events: TaskEvent[];
  ancestors: TaskRef[];
  /** Todos los descendientes del abierto (para el árbol de hijas). */
  descendants: TaskWithDetails[];
}

/** Tareas que una IA tocó en los últimos 3 minutos (destello neón al llegar). */
async function recentAiTouches(db: DB, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.selectDistinct({ id: taskEvents.taskId }).from(taskEvents).where(and(
    inArray(taskEvents.taskId, ids), like(taskEvents.via, 'mcp:%'), gte(taskEvents.createdAt, new Date(Date.now() - 3 * 60_000)),
  ));
  return rows.map((r) => r.id);
}

/** Sugerencias para el plan de hoy: listas para arrancar, ordenadas por urgencia. */
async function suggestionsFor(db: DB, userId: string, today: string, planned: Set<string>): Promise<Suggestion[]> {
  const ready = await listTasks(db, userId, { ready: true, limit: 120 });
  const soon = addDays(today, 3);
  const scored: (Suggestion & { score: number })[] = [];
  for (const task of ready) {
    if (planned.has(task.id) || task.childCount > 0 && (task.progress ?? 0) === 100) continue;
    let reason: string | null = null;
    let score = 0;
    if (task.dueDate && task.dueDate <= soon) { reason = `Vence ${formatChipDate(task.dueDate, today).toLowerCase()}`; score = 30 - (Date.parse(task.dueDate) - Date.parse(today)) / 864e5; }
    else if (task.state === 'in_progress' || task.state === 'in_review') { reason = 'En curso'; score = 20; }
    else if (task.priority === 5) { reason = 'Prioridad alta'; score = 15; }
    else if (task.parentId && task.priority >= 3) { reason = 'Lista para arrancar'; score = 5; }
    if (reason) scored.push({ task, reason, score: score + task.priority });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 6).map(({ task, reason }) => ({ task, reason }));
}

export async function TaskPage({
  title, filter, context, selectedTaskId, mode, toolbar,
}: {
  title: string; filter: ListTasksFilter; context: QuickAddContext; selectedTaskId?: string;
  /** Barra bajo el encabezado (filtros de una vista guardada). */
  toolbar?: React.ReactNode;
  /** Hoy: 'plan' | 'all'. Listas: 'list' | 'board'. */
  mode?: string;
}) {
  const user = await requireUser();
  const db = await getDb();
  const today = todayIn(user.timezone);
  const isList = Boolean(filter.listId);
  const board = isList && mode === 'board';
  const flat = filter.view === 'trash' || filter.view === 'completed';
  // En las listas se arma el árbol desde el primer nivel; en el tablero entran todas las abiertas.
  const effective: ListTasksFilter = isList && !board ? { ...filter, topLevel: true } : board ? { ...filter, includeCompleted: true, limit: 300 } : filter;
  const [tasks, lists, folders, milestones] = await Promise.all([
    listTasks(db, user.id, effective), getLists(user.id), getFolders(user.id), listMilestones(db, user.id),
  ]);
  const shownBoard = board ? tasks.filter((t) => t.status === 'pending' || (t.completedAt && Date.now() - t.completedAt.getTime() < 7 * 864e5)) : tasks;

  // Descendientes de los padres a la vista, para desplegarlos en el lugar.
  const parentIds = flat || board ? [] : shownBoard.filter((t) => t.childCount > 0).map((t) => t.id);
  const children = parentIds.length ? await listDescendants(db, user.id, parentIds) : [];

  const todayMode: WorkspaceMode | undefined = filter.view === 'today' ? (mode === 'all' ? 'all' : 'plan') : undefined;
  const suggestions = todayMode === 'plan'
    ? await suggestionsFor(db, user.id, today, new Set([...shownBoard, ...children].map((t) => t.id)))
    : [];

  let selected: TaskWithDetails | null = null;
  if (selectedTaskId) {
    selected = await getTask(db, user.id, selectedTaskId, { includeDeleted: filter.view === 'trash' }).catch((err) => {
      if (err instanceof NotFoundError) return null;
      throw err;
    });
  }
  let detail: DetailData | null = null;
  if (selected) {
    const [links, ancestors, descendants] = await Promise.all([
      getTaskLinks(db, user.id, selected.id), ancestorsOf(db, user.id, selected.id), listDescendants(db, user.id, [selected.id]),
    ]);
    detail = { links, ancestors, descendants, events: await eventsFor(db, [selected.id]) };
  }
  const flash = await recentAiTouches(db, [...shownBoard, ...children].map((t) => t.id));

  // El selector "Asignada a" solo tiene sentido si la lista de la tarea está compartida.
  const selectedList = selected ? lists.find((l) => l.id === selected.listId) : undefined;
  // También se cargan si quedó una asignación en una lista ya no compartida, para poder limpiarla con "Sin asignar".
  // En la papelera el detalle es de solo lectura: no hace falta.
  const needsMembers = selected && !selected.deletedAt && (selectedList?.shared || selected.assigneeId);
  const members: ListMember[] = selected && needsMembers ? await getListMembers(db, user.id, selected.listId) : [];
  // Vista de una lista: su rol y miembros (pila del encabezado). Las carpetas van siempre: el diálogo de la lista y los nombres «Carpeta › Lista» las usan.
  const list = filter.listId ? lists.find((l) => l.id === filter.listId) : undefined;
  const listMembers: ListMember[] = list?.shared ? await getListMembers(db, user.id, list.id) : [];
  return (
    <TaskWorkspace
      title={title} tasks={shownBoard} childTasks={children} suggestions={suggestions} flash={flash}
      mode={board ? 'board' : isList ? 'list' : todayMode} detail={detail} milestones={milestones as MilestoneWithProgress[]}
      selected={selected} lists={lists} members={members} context={context}
      today={today} now={new Date().toISOString()} timezone={user.timezone} currentUserId={user.id}
      list={list} listMembers={listMembers} folders={folders} toolbar={toolbar}
    />
  );
}
