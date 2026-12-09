import { type SQL, and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { lists, milestones, subtasks, tags, taskLinks, taskTags, tasks, users } from '@/db/schema';
import type { DB } from '@/db/types';
import { accessibleListIds, canAccessList, getAccessibleList, lockList, ownedListIds } from './access';
import { addDays, isValidIsoDate, isValidTime, todayIn } from './dates';
import { NotFoundError, ValidationError, isForeignKeyViolation, isUniqueViolation, isUuid } from './errors';
import {
  ESTIMATES, ESTIMATE_WEIGHT, addNotice, isClosedState, isTaskState, logEvent, type Actor, type Estimate, type TaskState,
} from './events';
import { getInbox, getList } from './lists';
import { PRIORITIES, type Priority } from './priority';
import { checkReminderFits, parseReminderOption, type ReminderOption } from './reminder-options';
import { applyDefaultReminder, remindersFor, touchReminders, writeReminder } from './reminders';
import { ensureTags, normalizeTagName } from './tags';
import { getUser } from './users';

export type Task = typeof tasks.$inferSelect;
export type Subtask = typeof subtasks.$inferSelect;
/** Persona asignada (datos mínimos para mostrar). */
export interface TaskAssignee {
  id: string;
  email: string;
  name: string;
}

export type TaskWithDetails = Task & {
  subtasks: Subtask[];
  /** Etiquetas del usuario que consulta (las únicas que puede editar). */
  tags: string[];
  /** Etiquetas que pusieron otros usuarios con acceso a la tarea, sin repetir nombres de `tags`. */
  otherTags: string[];
  assignee: TaskAssignee | null;
  /** Recordatorio del usuario que consulta (cada persona tiene el suyo), o null. */
  reminder: ReminderOption | null;
  /** ID corto (TRAB-42). */
  shortId: string;
  /** Si la lista usa estados intermedios (false = lista simple, solo checkbox). */
  statesEnabled: boolean;
  /** Hijas directas (no borradas). */
  childCount: number;
  /** Progreso derivado de las hijas (0 a 100), o null si no tiene hijas. Sube por toda la cadena. */
  progress: number | null;
  /** Hijas directas por estado: hechas, en curso (incluye en revisión), bloqueadas y por hacer. */
  childStats: { done: number; active: number; blocked: number; todo: number };
  /** Fecha más tardía de sus descendientes (para mostrar el rango y avisar si una vence después). */
  childLatestDue: string | null;
  /** Tareas abiertas que la bloquean. */
  blockedBy: TaskRef[];
};

/** Referencia mínima a otra tarea (para vínculos, bloqueos y el breadcrumb). */
export interface TaskRef {
  id: string;
  shortId: string;
  title: string;
  state: TaskState;
  status: 'pending' | 'completed';
  listId: string;
}

export interface SubtaskInput {
  /** En updateTask: id de una subtarea existente de la misma tarea, para conservarla en vez de recrearla. */
  id?: string;
  title: string;
  done?: boolean;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  listId?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: number;
  tags?: string[];
  subtasks?: (string | SubtaskInput)[];
  status?: 'pending' | 'completed';
  completedAt?: Date | null;
  externalId?: string;
  /** Id del usuario asignado: el dueño o un miembro de la lista. */
  assigneeId?: string | null;
  /** Origen de la tarea: 'web' o 'mcp:<cliente>'. Solo al crear; no se edita. */
  createdVia?: string | null;
  /** Recordatorio de quien crea/modifica: una opción de REMINDER_OPTIONS, null = ninguno. Sin el campo: no se toca
   *  (al crear con hora, o al ponerle hora a una tarea que no tenía, se aplica el recordatorio por defecto). */
  reminder?: ReminderOption | null;
  /** Tarea padre (id o ID corto). La hija va a la lista del padre. */
  parentId?: string | null;
  /** Estado inicial (por defecto: todo, o done si `status` es completed). */
  state?: TaskState;
  estimate?: Estimate | null;
  /** Repetición (ver `parseRecurrence`). */
  recurrence?: string | null;
  milestoneId?: string | null;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: number;
  /** Reemplaza las etiquetas del usuario (las de otros usuarios se conservan). */
  tags?: string[];
  /** Reemplaza todas las subtareas (las que traen `id` de una existente se conservan). */
  subtasks?: (string | SubtaskInput)[];
  /** Id del usuario asignado (dueño o miembro de la lista); null quita la asignación. */
  assigneeId?: string | null;
  /** Recordatorio de quien crea/modifica: una opción de REMINDER_OPTIONS, null = ninguno. Sin el campo: no se toca
   *  (al crear con hora, o al ponerle hora a una tarea que no tenía, se aplica el recordatorio por defecto). */
  reminder?: ReminderOption | null;
  estimate?: Estimate | null;
  recurrence?: string | null;
  milestoneId?: string | null;
  /** Fecha (local) en que se agregó al plan de hoy; null la saca del plan. */
  plannedFor?: string | null;
}

// ---------- Validación ----------

export function checkEstimate(value: unknown): Estimate | null {
  if (value === null) return null;
  if (!(ESTIMATES as readonly unknown[]).includes(value)) throw new ValidationError('Tamaño inválido: usá XS, S, M, L o XL');
  return value as Estimate;
}

const RECURRENCE_RE = /^(daily|weekly|monthly|yearly|weekdays)(?::([1-9]\d?))?$/;

/** Repetición válida: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'weekdays', con intervalo opcional ('weekly:2'). */
export function checkRecurrence(value: unknown): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !RECURRENCE_RE.test(value)) {
    throw new ValidationError("Repetición inválida: usá daily, weekly, monthly, yearly o weekdays (opcional ':N' de intervalo)");
  }
  return value;
}

/** Próxima fecha de una tarea repetitiva a partir de su fecha actual. */
export function nextOccurrence(dueDate: string, recurrence: string): string {
  const [, unit, n] = recurrence.match(RECURRENCE_RE)!;
  const every = Number(n ?? 1);
  if (unit === 'daily') return addDays(dueDate, every);
  if (unit === 'weekly') return addDays(dueDate, 7 * every);
  if (unit === 'weekdays') {
    let next = addDays(dueDate, 1);
    while ([0, 6].includes(new Date(`${next}T12:00:00Z`).getUTCDay())) next = addDays(next, 1);
    return next;
  }
  const [y, m, d] = dueDate.split('-').map(Number);
  const months = unit === 'monthly' ? every : 12 * every;
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

const MAX_SUBTASKS = 100;
const MAX_TAGS = 30;
const SUBTASKS_LIMIT_MSG = `Una tarea no puede tener más de ${MAX_SUBTASKS} subtareas`;

function cleanTitle(title: string): string {
  if (typeof title !== 'string') throw new ValidationError('El título debe ser texto');
  const clean = title.trim();
  if (!clean) throw new ValidationError('El título no puede estar vacío');
  if (clean.length > 500) throw new ValidationError('El título no puede superar los 500 caracteres');
  return clean;
}

const MAX_CREATED_VIA = 120;

function checkCreatedVia(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > MAX_CREATED_VIA || (value !== 'web' && !/^mcp:\S/.test(value))) {
    throw new ValidationError("Origen de la tarea inválido: usá 'web' o 'mcp:<cliente>'");
  }
  return value;
}

function checkDescription(description: string): string {
  if (typeof description !== 'string') throw new ValidationError('La descripción debe ser texto');
  if (description.length > 10000) throw new ValidationError('La descripción no puede superar los 10000 caracteres');
  return description;
}

function checkPriority(priority: number): Priority {
  if (!PRIORITIES.includes(priority as Priority)) {
    throw new ValidationError('Prioridad inválida: usá 0 (ninguna), 1 (baja), 3 (media) o 5 (alta)');
  }
  return priority as Priority;
}

function checkDue(dueDate: string | null, dueTime: string | null) {
  if (dueDate !== null && !isValidIsoDate(dueDate)) {
    throw new ValidationError(`Fecha inválida: ${dueDate} (formato YYYY-MM-DD)`);
  }
  if (dueTime !== null) {
    if (!isValidTime(dueTime)) throw new ValidationError(`Hora inválida: ${dueTime} (formato HH:mm, 24 hs)`);
    if (dueDate === null) throw new ValidationError('No se puede poner hora sin fecha');
  }
  return { dueDate, dueTime };
}

interface NormalizedSubtask {
  id?: string;
  title: string;
  /** undefined = conservar el valor existente (o false si es nueva). */
  done?: boolean;
}

function checkDone(done: unknown): boolean | undefined {
  if (done !== undefined && typeof done !== 'boolean') {
    throw new ValidationError('El estado de la subtarea debe ser verdadero o falso');
  }
  return done;
}

function normalizeSubtasks(items: (string | SubtaskInput)[]): NormalizedSubtask[] {
  if (!Array.isArray(items)) throw new ValidationError('Las subtareas deben ser una lista');
  if (items.length > MAX_SUBTASKS) throw new ValidationError(SUBTASKS_LIMIT_MSG);
  return items.map((item) => {
    if (typeof item === 'string') return { title: cleanTitle(item) };
    if (typeof item !== 'object' || item === null) throw new ValidationError('Subtarea inválida');
    return { id: item.id, title: cleanTitle(item.title), done: checkDone(item.done) };
  });
}

function normalizeTags(names: string[]): string[] {
  if (!Array.isArray(names)) throw new ValidationError('Las etiquetas deben ser una lista');
  if (names.length > MAX_TAGS) throw new ValidationError(`Una tarea no puede tener más de ${MAX_TAGS} etiquetas`);
  return names.map((name) => {
    if (typeof name !== 'string') throw new ValidationError('Las etiquetas deben ser texto');
    return normalizeTagName(name);
  });
}

const ASSIGNEE_MSG = 'Solo se puede asignar la tarea al dueño o a un miembro de la lista';

/**
 * Valida que el asignado tenga acceso a la lista. Depende de la base: llamar dentro de la transacción.
 * Bloquea la fila de la lista (FOR SHARE) para que quitar al miembro o borrar la lista espere a que termine.
 */
async function checkAssignee(db: DB, assigneeId: string | null, listId: string): Promise<string | null> {
  if (assigneeId === null) return null;
  await lockList(db, listId, 'share');
  if (typeof assigneeId !== 'string' || !(await canAccessList(db, assigneeId, listId))) {
    throw new ValidationError(ASSIGNEE_MSG);
  }
  return assigneeId;
}

// ---------- Lectura ----------

const MAX_DEPTH = 3;

interface TreeNode {
  id: string;
  parentId: string | null;
  state: TaskState;
  estimate: Estimate | null;
  dueDate: string | null;
}

/** Todos los descendientes (no borrados) de las tareas dadas. */
async function descendantsOf(db: DB, ids: string[]): Promise<TreeNode[]> {
  if (ids.length === 0) return [];
  const idList = sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
  const result = await db.execute(sql`
    with recursive d as (
      select id, parent_id, state, estimate, due_date, 1 as depth from tasks
        where parent_id in (${idList}) and deleted_at is null
      union all
      select t.id, t.parent_id, t.state, t.estimate, t.due_date, d.depth + 1 from tasks t
        join d on t.parent_id = d.id where t.deleted_at is null and d.depth < 5
    )
    select id, parent_id, state, estimate, due_date from d`);
  const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id), parentId: r.parent_id ? String(r.parent_id) : null, state: r.state as TaskState,
    estimate: (r.estimate as Estimate | null) ?? null,
    dueDate: r.due_date == null ? null : typeof r.due_date === 'string' ? r.due_date.slice(0, 10) : (r.due_date as Date).toISOString().slice(0, 10),
  }));
}

/** Tareas abiertas que bloquean a cada una de `ids`. */
async function openBlockers(db: DB, ids: string[]): Promise<Map<string, TaskRef[]>> {
  const map = new Map<string, TaskRef[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({ to: taskLinks.toTaskId, task: tasks, key: lists.key })
    .from(taskLinks)
    .innerJoin(tasks, eq(tasks.id, taskLinks.fromTaskId))
    .innerJoin(lists, eq(lists.id, tasks.listId))
    .where(and(
      eq(taskLinks.kind, 'blocks'), inArray(taskLinks.toTaskId, ids), eq(tasks.status, 'pending'), isNull(tasks.deletedAt),
    ))
    .orderBy(asc(tasks.number));
  for (const r of rows) {
    const list = map.get(r.to) ?? [];
    list.push(refOf(r.task, r.key));
    map.set(r.to, list);
  }
  return map;
}

export function refOf(task: Task, key: string): TaskRef {
  return {
    id: task.id, shortId: `${key}-${task.number}`, title: task.title, state: task.state, status: task.status, listId: task.listId,
  };
}

async function hydrate(db: DB, viewerId: string, rows: Task[]): Promise<TaskWithDetails[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const subs = await db.select().from(subtasks).where(inArray(subtasks.taskId, ids)).orderBy(asc(subtasks.sortOrder));
  const tagRows = await db
    .select({ taskId: taskTags.taskId, name: tags.name, ownerId: tags.userId })
    .from(taskTags)
    .innerJoin(tags, eq(tags.id, taskTags.tagId))
    .where(inArray(taskTags.taskId, ids))
    .orderBy(asc(tags.name));
  const assigneeIds = [...new Set(rows.flatMap((r) => (r.assigneeId ? [r.assigneeId] : [])))];
  const people: TaskAssignee[] = assigneeIds.length
    ? await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(inArray(users.id, assigneeIds))
    : [];
  const reminders = await remindersFor(db, viewerId, ids);
  const listIds = [...new Set(rows.map((r) => r.listId))];
  const listRows = await db
    .select({ id: lists.id, key: lists.key, statesEnabled: lists.statesEnabled })
    .from(lists)
    .where(inArray(lists.id, listIds));
  const listById = new Map(listRows.map((l) => [l.id, l]));
  const tree = await descendantsOf(db, ids);
  const childrenOf = new Map<string, TreeNode[]>();
  for (const n of tree) {
    if (!n.parentId) continue;
    const list = childrenOf.get(n.parentId) ?? [];
    list.push(n);
    childrenOf.set(n.parentId, list);
  }
  const blockers = await openBlockers(db, [...ids, ...tree.map((n) => n.id)]);
  // Valor de una tarea en el progreso: 1 si está hecha, el de sus hijas si las tiene, 0 si no. Las canceladas no cuentan.
  const memo = new Map<string, number>();
  const valueOf = (id: string, state: TaskState): number => {
    if (state === 'done') return 1;
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    const kids = (childrenOf.get(id) ?? []).filter((k) => k.state !== 'canceled');
    let value = 0;
    if (kids.length) {
      const weighted = kids.some((k) => k.estimate);
      let total = 0;
      let sum = 0;
      for (const k of kids) {
        const w = weighted ? ESTIMATE_WEIGHT[k.estimate ?? 'M'] : 1;
        total += w;
        sum += w * valueOf(k.id, k.state);
      }
      value = total ? sum / total : 0;
    }
    memo.set(id, value);
    return value;
  };
  const latestDue = (id: string): string | null => {
    let max: string | null = null;
    for (const k of childrenOf.get(id) ?? []) {
      for (const d of [k.dueDate, latestDue(k.id)]) if (d && (!max || d > max)) max = d;
    }
    return max;
  };
  // Índices por tarea: con muchas filas, filtrar el arreglo entero por cada una es cuadrático.
  const subsByTask = new Map<string, typeof subs>();
  for (const sub of subs) {
    const arr = subsByTask.get(sub.taskId);
    if (arr) arr.push(sub);
    else subsByTask.set(sub.taskId, [sub]);
  }
  const tagsByTask = new Map<string, typeof tagRows>();
  for (const t of tagRows) {
    const arr = tagsByTask.get(t.taskId);
    if (arr) arr.push(t);
    else tagsByTask.set(t.taskId, [t]);
  }
  const peopleById = new Map(people.map((p) => [p.id, p]));
  return rows.map((row) => {
    const onTask = tagsByTask.get(row.id) ?? [];
    const own = onTask.filter((t) => t.ownerId === viewerId).map((t) => t.name);
    const others = onTask.filter((t) => t.ownerId !== viewerId && !own.includes(t.name)).map((t) => t.name);
    const list = listById.get(row.listId);
    const kids = childrenOf.get(row.id) ?? [];
    const stats = { done: 0, active: 0, blocked: 0, todo: 0 };
    for (const k of kids) {
      if (k.state === 'canceled') continue;
      if (k.state === 'done') stats.done++;
      else if (blockers.get(k.id)?.length) stats.blocked++;
      else if (k.state === 'in_progress' || k.state === 'in_review') stats.active++;
      else stats.todo++;
    }
    const counted = kids.filter((k) => k.state !== 'canceled').length;
    return {
      ...row,
      subtasks: subsByTask.get(row.id) ?? [],
      tags: own,
      otherTags: [...new Set(others)],
      assignee: (row.assigneeId && peopleById.get(row.assigneeId)) || null,
      reminder: reminders.get(row.id) ?? null,
      shortId: `${list?.key ?? 'NOTA'}-${row.number}`,
      statesEnabled: list?.statesEnabled ?? true,
      childCount: kids.length,
      progress: counted ? Math.round(valueOf(row.id, 'todo') * 100) : null,
      childStats: stats,
      childLatestDue: latestDue(row.id),
      blockedBy: blockers.get(row.id) ?? [],
    };
  });
}

/** Resuelve un ID corto (TRAB-42) a la tarea entre las listas a las que accede el usuario (primero las propias). */
async function findByShortId(db: DB, userId: string, ref: string, includeDeleted: boolean): Promise<string | null> {
  const m = /^([A-Za-z0-9]{1,6})-(\d{1,9})$/.exec(ref.trim());
  if (!m) return null;
  const conditions = [
    eq(lists.key, m[1].toUpperCase()), eq(tasks.number, Number(m[2])), inArray(tasks.listId, accessibleListIds(db, userId)),
  ];
  if (!includeDeleted) conditions.push(isNull(tasks.deletedAt));
  const rows = await db
    .select({ id: tasks.id, owner: lists.userId })
    .from(tasks)
    .innerJoin(lists, eq(lists.id, tasks.listId))
    .where(and(...conditions));
  return (rows.find((r) => r.owner === userId) ?? rows[0])?.id ?? null;
}

/** Id (uuid) de una tarea a partir de su uuid o ID corto; NotFoundError si no existe o no accede. */
export async function resolveTaskId(db: DB, userId: string, ref: string, opts: { includeDeleted?: boolean } = {}): Promise<string> {
  if (isUuid(ref)) return ref;
  const id = typeof ref === 'string' ? await findByShortId(db, userId, ref, opts.includeDeleted ?? false) : null;
  if (!id) throw new NotFoundError('La tarea');
  return id;
}

async function findTask(
  db: DB, userId: string, taskRef: string, opts: { includeDeleted?: boolean; forUpdate?: boolean } = {},
): Promise<Task> {
  const taskId = await resolveTaskId(db, userId, taskRef, opts);
  // El acceso se decide por la lista (dueño o miembro); `tasks.user_id` es solo "creada por".
  const conditions = [eq(tasks.id, taskId), inArray(tasks.listId, accessibleListIds(db, userId))];
  if (!opts.includeDeleted) conditions.push(isNull(tasks.deletedAt));
  const query = db.select().from(tasks).where(and(...conditions));
  const [task] = await (opts.forUpdate ? query.for('update') : query);
  if (!task) throw new NotFoundError('La tarea');
  return task;
}

export async function getTask(
  db: DB, userId: string, taskId: string, opts: { includeDeleted?: boolean } = {},
): Promise<TaskWithDetails> {
  const [task] = await hydrate(db, userId, [await findTask(db, userId, taskId, opts)]);
  return task;
}

/**
 * Busca una tarea (no borrada) por el id que tenía en el sistema de origen (importación idempotente).
 * Solo entre las creadas por el usuario que además sigan en una lista a la que accede.
 */
export async function getTaskByExternalId(db: DB, userId: string, externalId: string): Promise<TaskWithDetails | null> {
  const [row] = await db
    .select()
    .from(tasks)
    .where(and(
      eq(tasks.userId, userId),
      eq(tasks.externalId, externalId),
      isNull(tasks.deletedAt),
      inArray(tasks.listId, accessibleListIds(db, userId)),
    ));
  if (!row) return null;
  return (await hydrate(db, userId, [row]))[0];
}

// ---------- Escritura ----------

/** Reemplaza las etiquetas del usuario en la tarea; las que pusieron otros usuarios no se tocan. */
async function replaceTags(db: DB, userId: string, taskId: string, names: string[]): Promise<void> {
  await db.delete(taskTags).where(and(
    eq(taskTags.taskId, taskId),
    inArray(taskTags.tagId, db.select({ id: tags.id }).from(tags).where(eq(tags.userId, userId))),
  ));
  const tagRows = await ensureTags(db, userId, names);
  if (tagRows.length) {
    await db
      .insert(taskTags)
      .values(tagRows.map((t) => ({ taskId, tagId: t.id })))
      .onConflictDoNothing();
  }
}

/**
 * Reemplaza las subtareas. Los ítems con `id` de una subtarea existente de esta misma tarea la conservan
 * (se actualiza título y, si viene, `done`); el resto se inserta y las que no aparecen se borran.
 */
async function replaceSubtasks(db: DB, taskId: string, items: NormalizedSubtask[]): Promise<void> {
  const existing = await db.select().from(subtasks).where(eq(subtasks.taskId, taskId));
  const existingById = new Map(existing.map((s) => [s.id, s]));
  const keptIds = new Set<string>();
  const plan = items.map((item) => {
    const prev = item.id && !keptIds.has(item.id) ? existingById.get(item.id) : undefined;
    if (prev) keptIds.add(prev.id);
    return { item, prev };
  });

  const toDelete = existing.filter((s) => !keptIds.has(s.id)).map((s) => s.id);
  if (toDelete.length) await db.delete(subtasks).where(inArray(subtasks.id, toDelete));

  for (const [i, { item, prev }] of plan.entries()) {
    if (prev) {
      await db
        .update(subtasks)
        .set({ title: item.title, done: item.done ?? prev.done, sortOrder: i })
        .where(eq(subtasks.id, prev.id));
    } else {
      await db.insert(subtasks).values({ taskId, title: item.title, done: item.done ?? false, sortOrder: i });
    }
  }
}

/** Reserva el próximo número de la lista (bloquea su fila hasta el fin de la transacción). */
export async function allocateNumber(db: DB, listId: string): Promise<number> {
  const [row] = await db
    .update(lists)
    .set({ nextNumber: sql`${lists.nextNumber} + 1` })
    .where(eq(lists.id, listId))
    .returning({ next: lists.nextNumber });
  if (!row) throw new NotFoundError('La lista');
  return row.next - 1;
}

/** Profundidad de la tarea (1 = sin padre) siguiendo la cadena de padres. */
async function depthOf(db: DB, taskId: string): Promise<number> {
  let depth = 1;
  let current: string | null = taskId;
  while (current && depth <= MAX_DEPTH + 1) {
    const [row] = await db.select({ parentId: tasks.parentId }).from(tasks).where(eq(tasks.id, current));
    current = row?.parentId ?? null;
    if (current) depth++;
  }
  return depth;
}

/** Altura del subárbol de la tarea (1 = sin hijas). */
async function heightOf(db: DB, taskId: string): Promise<number> {
  const all = await descendantsOf(db, [taskId]);
  const depth = new Map<string, number>([[taskId, 1]]);
  let height = 1;
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of all) {
      const pd = n.parentId ? depth.get(n.parentId) : undefined;
      if (pd !== undefined && !depth.has(n.id)) {
        depth.set(n.id, pd + 1);
        height = Math.max(height, pd + 1);
        changed = true;
      }
    }
  }
  return height;
}

const DEPTH_MSG = `Las tareas pueden anidarse hasta ${MAX_DEPTH} niveles`;

export async function createTask(
  db: DB, userId: string, input: CreateTaskInput, opts: { via?: string | null } = {},
): Promise<TaskWithDetails> {
  // Validación pura primero: si algo está mal no se toca la base.
  const title = cleanTitle(input.title);
  const { dueDate, dueTime } = checkDue(input.dueDate ?? null, input.dueTime ?? null);
  const priority = checkPriority(input.priority ?? 0);
  const subtaskItems = normalizeSubtasks(input.subtasks ?? []);
  const tagNames = normalizeTags(input.tags ?? []);
  if (input.state !== undefined && !isTaskState(input.state)) throw new ValidationError('Estado inválido');
  const state: TaskState = input.state ?? (input.status === 'completed' ? 'done' : 'todo');
  const status = input.state !== undefined ? (isClosedState(state) ? 'completed' : 'pending') : (input.status ?? 'pending');
  const description = checkDescription(input.description ?? '');
  const createdVia = checkCreatedVia(input.createdVia);
  const estimate = input.estimate !== undefined ? checkEstimate(input.estimate) : null;
  const recurrence = input.recurrence !== undefined ? checkRecurrence(input.recurrence) : null;
  const reminder = input.reminder !== undefined ? parseReminderOption(input.reminder) : undefined;
  if (reminder !== undefined) checkReminderFits(reminder, dueDate, dueTime);

  try {
    return await db.transaction(async (tx) => {
      const parent = input.parentId ? await findTask(tx, userId, input.parentId) : null;
      if (parent && (await depthOf(tx, parent.id)) >= MAX_DEPTH) throw new ValidationError(DEPTH_MSG);
      // getList acepta listas propias y compartidas con el usuario; sin lista, va a su Bandeja. Las hijas van con el padre.
      const listId = parent ? parent.listId
        : input.listId ? (await getList(tx, userId, input.listId)).id : (await getInbox(tx, userId)).id;
      // Con la lista bloqueada, borrarla o quitar al miembro espera a que se inserte la tarea.
      await lockList(tx, listId, 'share');
      const assigneeId = await checkAssignee(tx, input.assigneeId ?? null, listId);
      const number = await allocateNumber(tx, listId);
      const milestoneId = input.milestoneId ? await checkMilestone(tx, userId, input.milestoneId) : null;
      const [task] = await tx
        .insert(tasks)
        .values({
          userId, listId, assigneeId, title, dueDate, dueTime, priority, status, description, state, number,
          parentId: parent?.id ?? null, estimate, recurrence, milestoneId,
          completedAt: status === 'completed' ? (input.completedAt ?? new Date()) : null,
          externalId: input.externalId ?? null, createdVia,
        })
        .returning();
      if (subtaskItems.length) await replaceSubtasks(tx, task.id, subtaskItems);
      if (tagNames.length) await replaceTags(tx, userId, task.id, tagNames);
      if (reminder !== undefined) await writeReminder(tx, userId, task.id, reminder);
      else if (dueTime !== null) await applyDefaultReminder(tx, userId, task.id);
      const actor: Actor = { userId, via: opts.via ?? createdVia ?? 'web' };
      await logEvent(tx, task.id, actor, 'created', parent ? { parentId: parent.id } : {});
      if (parent) await logEvent(tx, parent.id, actor, 'child_added', { childId: task.id, title });
      if (assigneeId && assigneeId !== userId) {
        await addNotice(tx, assigneeId, actor, 'assigned', task.id, { title });
      }
      if (createdVia?.startsWith('mcp:')) {
        const [owner] = await tx.select({ id: lists.userId }).from(lists).where(eq(lists.id, listId));
        await addNotice(tx, owner.id, actor, 'ai_created', task.id, { title });
      }
      return getTask(tx, userId, task.id);
    });
  } catch (err) {
    if (isForeignKeyViolation(err)) throw new NotFoundError('La lista');
    if (input.externalId !== undefined && isUniqueViolation(err)) {
      throw new ValidationError(`Ya existe una tarea con el id externo "${input.externalId}"`);
    }
    throw err;
  }
}

async function checkMilestone(db: DB, userId: string, milestoneId: string): Promise<string> {
  if (!isUuid(milestoneId)) throw new NotFoundError('El hito');
  const [row] = await db
    .select({ id: milestones.id })
    .from(milestones)
    .where(and(eq(milestones.id, milestoneId), eq(milestones.userId, userId)));
  if (!row) throw new NotFoundError('El hito');
  return row.id;
}

export async function updateTask(
  db: DB, userId: string, taskId: string, input: UpdateTaskInput, opts: { via?: string | null } = {},
): Promise<TaskWithDetails> {
  // Validación pura primero (lo que depende de la fila actual se valida adentro, con la fila bloqueada).
  const patch: Partial<typeof tasks.$inferInsert> = {};
  if (input.title !== undefined) patch.title = cleanTitle(input.title);
  if (input.description !== undefined) patch.description = checkDescription(input.description);
  if (input.priority !== undefined) patch.priority = checkPriority(input.priority);
  const subtaskItems = input.subtasks !== undefined ? normalizeSubtasks(input.subtasks) : undefined;
  const tagNames = input.tags !== undefined ? normalizeTags(input.tags) : undefined;
  const reminder = input.reminder !== undefined ? parseReminderOption(input.reminder) : undefined;
  if (input.estimate !== undefined) patch.estimate = checkEstimate(input.estimate);
  if (input.recurrence !== undefined) patch.recurrence = checkRecurrence(input.recurrence);
  if (input.plannedFor !== undefined) {
    if (input.plannedFor !== null && !isValidIsoDate(input.plannedFor)) throw new ValidationError('Fecha de plan inválida');
    patch.plannedFor = input.plannedFor;
  }

  return db.transaction(async (tx) => {
    const current = await findTask(tx, userId, taskId, { forUpdate: true });
    if (input.milestoneId !== undefined) {
      patch.milestoneId = input.milestoneId === null ? null : await checkMilestone(tx, userId, input.milestoneId);
    }
    if (input.dueDate !== undefined || input.dueTime !== undefined) {
      const dueDate = input.dueDate !== undefined ? input.dueDate : current.dueDate;
      let dueTime = input.dueTime !== undefined ? input.dueTime : current.dueTime;
      if (dueDate === null && input.dueTime === undefined) dueTime = null;
      Object.assign(patch, checkDue(dueDate, dueTime));
    }
    if (input.assigneeId !== undefined) patch.assigneeId = await checkAssignee(tx, input.assigneeId, current.listId);
    // Fecha y hora con las que queda la tarea (para validar y para el recordatorio por defecto).
    const finalDate = patch.dueDate !== undefined ? patch.dueDate : current.dueDate;
    const finalTime = patch.dueTime !== undefined ? patch.dueTime : current.dueTime;
    if (reminder !== undefined) checkReminderFits(reminder, finalDate, finalTime);
    await tx.update(tasks).set({ ...patch, updatedAt: new Date() }).where(eq(tasks.id, current.id));
    // Otra fecha u hora: los recordatorios cuentan como puestos ahora (no avisan un instante que ya pasó).
    if (finalDate !== current.dueDate || finalTime !== current.dueTime) await touchReminders(tx, current.id);
    if (reminder !== undefined) await writeReminder(tx, userId, current.id, reminder);
    // Sin marca de "no quiero recordatorio" en la base (el CHECK de task_reminders no admite kind 'none'), si la
    // persona lo quitó a propósito y luego se saca y se vuelve a poner la hora, el por defecto vuelve a aplicarse.
    else if (current.dueTime === null && finalTime !== null) await applyDefaultReminder(tx, userId, current.id);
    if (subtaskItems) await replaceSubtasks(tx, current.id, subtaskItems);
    if (tagNames) await replaceTags(tx, userId, current.id, tagNames);
    const actor: Actor = { userId, via: opts.via ?? 'web' };
    if (patch.assigneeId !== undefined && patch.assigneeId !== current.assigneeId) {
      await logEvent(tx, current.id, actor, 'assigned', { from: current.assigneeId, to: patch.assigneeId });
      if (patch.assigneeId && patch.assigneeId !== userId) {
        await addNotice(tx, patch.assigneeId, actor, 'assigned', current.id, { title: patch.title ?? current.title });
      }
    }
    const changed = (['title', 'description', 'dueDate', 'dueTime', 'priority', 'estimate', 'recurrence', 'milestoneId'] as const)
      .filter((f) => patch[f] !== undefined && patch[f] !== current[f]);
    if (changed.length) {
      const payload: Record<string, unknown> = { fields: changed };
      if (changed.includes('dueDate')) Object.assign(payload, { fromDue: current.dueDate, toDue: patch.dueDate });
      if (changed.includes('priority')) Object.assign(payload, { fromPriority: current.priority, toPriority: patch.priority });
      if (changed.includes('title')) Object.assign(payload, { fromTitle: current.title });
      await logEvent(tx, current.id, actor, 'edited', payload);
    }
    return getTask(tx, userId, current.id);
  });
}

type ActorOpts = { via?: string | null };

/**
 * Cambia el estado del flujo. Hecha y Cancelada cierran la tarea (status completed); el resto la abre.
 * Efectos: si una hija arranca, el padre en «Por hacer» pasa a «En curso»; al cerrar una tarea que bloqueaba a otras,
 * las que quedan sin bloqueos avisan «Ya podés arrancar»; una repetitiva al completarse crea la próxima.
 */
export async function setTaskState(
  db: DB, userId: string, taskRef: string, state: TaskState, opts: ActorOpts = {},
): Promise<TaskWithDetails> {
  if (!isTaskState(state)) throw new ValidationError('Estado inválido: usá todo, in_progress, in_review, done o canceled');
  return db.transaction(async (tx) => {
    const task = await findTask(tx, userId, taskRef, { forUpdate: true });
    if (task.state === state) return getTask(tx, userId, task.id);
    const closed = isClosedState(state);
    const wasClosed = task.status === 'completed';
    await tx.update(tasks).set({
      state, status: closed ? 'completed' : 'pending',
      completedAt: closed ? (wasClosed ? task.completedAt : new Date()) : null, updatedAt: new Date(),
    }).where(eq(tasks.id, task.id));
    const actor: Actor = { userId, via: opts.via ?? 'web' };
    await logEvent(tx, task.id, actor, 'state', { from: task.state, to: state });
    if (actor.via?.startsWith('mcp:')) {
      const [owner] = await tx.select({ id: lists.userId }).from(lists).where(eq(lists.id, task.listId));
      await addNotice(tx, task.assigneeId ?? owner.id, actor, 'ai_state', task.id, { title: task.title, from: task.state, to: state });
    }
    if (task.parentId && state !== 'todo' && state !== 'canceled') {
      const [parent] = await tx.select().from(tasks).where(eq(tasks.id, task.parentId));
      if (parent && parent.state === 'todo' && !parent.deletedAt) {
        await tx.update(tasks).set({ state: 'in_progress', updatedAt: new Date() }).where(eq(tasks.id, parent.id));
        await logEvent(tx, parent.id, actor, 'state', { from: 'todo', to: 'in_progress', inferred: true });
      }
    }
    if (closed && !wasClosed) {
      await notifyUnblocked(tx, task, actor);
      if (state === 'done' && task.recurrence && task.dueDate) await spawnNextOccurrence(tx, userId, task, actor);
    }
    return getTask(tx, userId, task.id);
  });
}

/** Avisa a quien corresponda que las tareas que `task` bloqueaba quedaron libres. */
async function notifyUnblocked(db: DB, task: Task, actor: Actor): Promise<void> {
  const blocked = await db
    .select({ task: tasks, key: lists.key, owner: lists.userId })
    .from(taskLinks)
    .innerJoin(tasks, eq(tasks.id, taskLinks.toTaskId))
    .innerJoin(lists, eq(lists.id, tasks.listId))
    .where(and(eq(taskLinks.fromTaskId, task.id), eq(taskLinks.kind, 'blocks'), eq(tasks.status, 'pending'), isNull(tasks.deletedAt)));
  for (const b of blocked) {
    const still = await openBlockers(db, [b.task.id]);
    if (still.get(b.task.id)?.length) continue;
    const who = b.task.assigneeId ?? b.owner;
    await addNotice(db, who, { ...actor, userId: actor.userId }, 'unblocked', b.task.id, {
      title: b.task.title, shortId: `${b.key}-${b.task.number}`,
    });
  }
}

/** Crea la próxima ocurrencia de una repetitiva (misma lista, datos y etiquetas; checklist sin marcar). */
async function spawnNextOccurrence(db: DB, userId: string, task: Task, actor: Actor): Promise<void> {
  const full = await getTask(db, userId, task.id);
  const number = await allocateNumber(db, task.listId);
  const [next] = await db.insert(tasks).values({
    userId: task.userId, listId: task.listId, assigneeId: task.assigneeId, title: task.title, description: task.description,
    dueDate: nextOccurrence(task.dueDate!, task.recurrence!), dueTime: task.dueTime, priority: task.priority, number,
    parentId: task.parentId, estimate: task.estimate, recurrence: task.recurrence, milestoneId: task.milestoneId,
    createdVia: task.createdVia,
  }).returning();
  if (full.subtasks.length) await replaceSubtasks(db, next.id, full.subtasks.map((s) => ({ title: s.title, done: false })));
  if (full.tags.length) await replaceTags(db, userId, next.id, full.tags);
  await logEvent(db, next.id, actor, 'created', { recurringFrom: task.id });
}

/** Completar una tarea ya completada no cambia nada (conserva `completedAt`). */
export async function completeTask(db: DB, userId: string, taskId: string, opts: ActorOpts = {}): Promise<TaskWithDetails> {
  const task = await getTask(db, userId, taskId);
  if (task.status === 'completed') return task;
  return setTaskState(db, userId, task.id, 'done', opts);
}

export async function uncompleteTask(db: DB, userId: string, taskId: string, opts: ActorOpts = {}) {
  const task = await getTask(db, userId, taskId);
  if (task.status === 'pending') return task;
  return setTaskState(db, userId, task.id, 'todo', opts);
}

/** Ids de los descendientes (no borrados, o borrados en el mismo instante si se pasa `deletedAt`). */
async function subtreeIds(db: DB, taskId: string, deletedAt?: Date | null): Promise<string[]> {
  const result = await db.execute(sql`
    with recursive d as (
      select id, deleted_at from tasks where parent_id = ${taskId}::uuid
      union all
      select t.id, t.deleted_at from tasks t join d on t.parent_id = d.id
    )
    select id, deleted_at from d`);
  const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as { id: string; deleted_at: unknown }[];
  return rows
    .filter((r) => {
      if (deletedAt === undefined) return r.deleted_at == null;
      if (deletedAt === null || r.deleted_at == null) return false;
      return new Date(r.deleted_at as string).getTime() === deletedAt.getTime();
    })
    .map((r) => String(r.id));
}

const MOVE_MSG = 'Solo podés mover tareas de una lista compartida a otras listas del mismo dueño';

/**
 * Mueve la tarea (con todas sus descendientes) a otra lista accesible; si el asignado no accede a la lista nueva,
 * se quita la asignación. Cada tarea movida recibe un número nuevo en la lista destino. Una hija movida sola deja de
 * ser hija. Quien no es dueño de la lista de origen (un miembro) solo puede moverla a listas del mismo dueño.
 */
export async function moveTask(
  db: DB, userId: string, taskId: string, listId: string, opts: ActorOpts = {},
): Promise<TaskWithDetails> {
  try {
    return await db.transaction(async (tx) => {
      const list = await getList(tx, userId, listId);
      const task = await findTask(tx, userId, taskId, { forUpdate: true });
      if (task.listId === list.id) return getTask(tx, userId, task.id);
      const source = await getAccessibleList(tx, userId, task.listId);
      if (source.role !== 'owner' && source.list.userId !== list.userId) throw new ValidationError(MOVE_MSG);
      // Con la lista destino bloqueada no se puede borrar ni quitar al asignado mientras se decide si conserva la asignación.
      await lockList(tx, list.id, 'share');
      for (const id of [task.id, ...(await subtreeIds(tx, task.id))]) {
        const [row] = await tx.select().from(tasks).where(eq(tasks.id, id));
        const keepAssignee = row.assigneeId !== null && (await canAccessList(tx, row.assigneeId, list.id));
        await tx.update(tasks).set({
          listId: list.id, assigneeId: keepAssignee ? row.assigneeId : null, number: await allocateNumber(tx, list.id),
          parentId: id === task.id ? null : row.parentId, updatedAt: new Date(),
        }).where(eq(tasks.id, id));
      }
      await logEvent(tx, task.id, { userId, via: opts.via ?? 'web' }, 'moved', { fromList: task.listId, toList: list.id });
      return getTask(tx, userId, task.id);
    });
  } catch (err) {
    if (isForeignKeyViolation(err)) throw new NotFoundError('La lista');
    throw err;
  }
}

/** Envía la tarea y sus descendientes a la papelera (se purgan a los 30 días). */
export async function deleteTask(db: DB, userId: string, taskId: string, opts: ActorOpts = {}): Promise<void> {
  await db.transaction(async (tx) => {
    const task = await findTask(tx, userId, taskId, { forUpdate: true });
    const now = new Date();
    const ids = [task.id, ...(await subtreeIds(tx, task.id))];
    await tx.update(tasks).set({ deletedAt: now, updatedAt: now }).where(inArray(tasks.id, ids));
    await logEvent(tx, task.id, { userId, via: opts.via ?? 'web' }, 'deleted');
  });
}

/** Restaura la tarea y las descendientes que se borraron con ella. Si su padre sigue borrado, queda suelta. */
export function restoreTask(db: DB, userId: string, taskId: string, opts: ActorOpts = {}) {
  return db.transaction(async (tx) => {
    const task = await findTask(tx, userId, taskId, { forUpdate: true, includeDeleted: true });
    const now = new Date();
    const ids = [task.id, ...(task.deletedAt ? await subtreeIds(tx, task.id, task.deletedAt) : [])];
    await tx.update(tasks).set({ deletedAt: null, updatedAt: now }).where(inArray(tasks.id, ids));
    if (task.parentId) {
      const [parent] = await tx.select({ deletedAt: tasks.deletedAt }).from(tasks).where(eq(tasks.id, task.parentId));
      if (!parent || parent.deletedAt) await tx.update(tasks).set({ parentId: null }).where(eq(tasks.id, task.id));
    }
    await logEvent(tx, task.id, { userId, via: opts.via ?? 'web' }, 'restored');
    return getTask(tx, userId, task.id, { includeDeleted: true });
  });
}

// ---------- Jerarquía ----------

/** Pone (o quita, con null) el padre de una tarea: misma lista, sin ciclos y hasta 3 niveles. */
export async function setParent(
  db: DB, userId: string, taskRef: string, parentRef: string | null, opts: ActorOpts = {},
): Promise<TaskWithDetails> {
  return db.transaction(async (tx) => {
    const task = await findTask(tx, userId, taskRef, { forUpdate: true });
    const actor: Actor = { userId, via: opts.via ?? 'web' };
    if (parentRef === null) {
      if (task.parentId) {
        await tx.update(tasks).set({ parentId: null, updatedAt: new Date() }).where(eq(tasks.id, task.id));
        await logEvent(tx, task.id, actor, 'parent', { from: task.parentId, to: null });
      }
      return getTask(tx, userId, task.id);
    }
    const parent = await findTask(tx, userId, parentRef);
    if (parent.id === task.id) throw new ValidationError('Una tarea no puede ser hija de sí misma');
    if (parent.listId !== task.listId) throw new ValidationError('La tarea padre tiene que estar en la misma lista');
    if ((await subtreeIds(tx, task.id)).includes(parent.id)) {
      throw new ValidationError('No se puede: el padre elegido es descendiente de esta tarea');
    }
    if ((await depthOf(tx, parent.id)) + (await heightOf(tx, task.id)) > MAX_DEPTH) throw new ValidationError(DEPTH_MSG);
    await tx.update(tasks).set({ parentId: parent.id, updatedAt: new Date() }).where(eq(tasks.id, task.id));
    await logEvent(tx, task.id, actor, 'parent', { from: task.parentId, to: parent.id });
    await logEvent(tx, parent.id, actor, 'child_added', { childId: task.id, title: task.title });
    return getTask(tx, userId, task.id);
  });
}

/** Convierte un ítem del checklist en tarea hija (con el mismo título y estado). */
export async function promoteSubtask(db: DB, userId: string, subtaskId: string, opts: ActorOpts = {}): Promise<TaskWithDetails> {
  return db.transaction(async (tx) => {
    const sub = await findSubtask(tx, userId, subtaskId);
    const child = await createTask(tx, userId, {
      title: sub.title, parentId: sub.taskId, state: sub.done ? 'done' : 'todo',
    }, opts);
    await tx.delete(subtasks).where(eq(subtasks.id, sub.id));
    return child;
  });
}

/** Hijas directas (no borradas) de una tarea, en orden. */
export async function listChildren(db: DB, userId: string, taskRef: string): Promise<TaskWithDetails[]> {
  const task = await findTask(db, userId, taskRef, { includeDeleted: true });
  const rows = await db.select().from(tasks)
    .where(and(eq(tasks.parentId, task.id), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.sortOrder), asc(tasks.number));
  return hydrate(db, userId, rows);
}

/** Todos los descendientes (no borrados) de varias tareas, hidratados. Para desplegar padres en las vistas. */
export async function listDescendants(db: DB, userId: string, ids: string[]): Promise<TaskWithDetails[]> {
  const nodes = await descendantsOf(db, ids);
  if (nodes.length === 0) return [];
  const rows = await db.select().from(tasks)
    .where(and(inArray(tasks.id, nodes.map((n) => n.id)), inArray(tasks.listId, accessibleListIds(db, userId))))
    .orderBy(asc(tasks.sortOrder), asc(tasks.number));
  return hydrate(db, userId, rows);
}

/** Cadena de ancestros (del más lejano al padre directo), para el breadcrumb. */
export async function ancestorsOf(db: DB, userId: string, taskRef: string): Promise<TaskRef[]> {
  const task = await findTask(db, userId, taskRef, { includeDeleted: true });
  const chain: TaskRef[] = [];
  let current = task.parentId;
  while (current && chain.length < MAX_DEPTH + 1) {
    const [row] = await db.select({ task: tasks, key: lists.key }).from(tasks)
      .innerJoin(lists, eq(lists.id, tasks.listId)).where(eq(tasks.id, current));
    if (!row) break;
    chain.unshift(refOf(row.task, row.key));
    current = row.task.parentId;
  }
  return chain;
}

// ---------- Vínculos ----------

export interface TaskLinks {
  /** Tareas que la bloquean (abiertas o no). */
  blockedBy: (TaskRef & { linkId: string })[];
  /** Tareas que esta bloquea. */
  blocks: (TaskRef & { linkId: string })[];
  relates: (TaskRef & { linkId: string })[];
  /** Esta es duplicada de… */
  duplicateOf: (TaskRef & { linkId: string })[];
  /** Duplicadas de esta. */
  duplicates: (TaskRef & { linkId: string })[];
  /** Surgió de… */
  spawnedFrom: (TaskRef & { linkId: string })[];
  /** Tareas que surgieron de esta. */
  spawned: (TaskRef & { linkId: string })[];
}

export async function getTaskLinks(db: DB, userId: string, taskRef: string): Promise<TaskLinks> {
  const task = await findTask(db, userId, taskRef, { includeDeleted: true });
  const accessible = accessibleListIds(db, userId);
  const out = await db.select({ link: taskLinks, task: tasks, key: lists.key }).from(taskLinks)
    .innerJoin(tasks, eq(tasks.id, taskLinks.toTaskId)).innerJoin(lists, eq(lists.id, tasks.listId))
    .where(and(eq(taskLinks.fromTaskId, task.id), isNull(tasks.deletedAt), inArray(tasks.listId, accessible)))
    .orderBy(asc(tasks.number));
  const inc = await db.select({ link: taskLinks, task: tasks, key: lists.key }).from(taskLinks)
    .innerJoin(tasks, eq(tasks.id, taskLinks.fromTaskId)).innerJoin(lists, eq(lists.id, tasks.listId))
    .where(and(eq(taskLinks.toTaskId, task.id), isNull(tasks.deletedAt), inArray(tasks.listId, accessible)))
    .orderBy(asc(tasks.number));
  const ref = (r: (typeof out)[number]) => ({ ...refOf(r.task, r.key), linkId: r.link.id });
  return {
    blocks: out.filter((r) => r.link.kind === 'blocks').map(ref),
    blockedBy: inc.filter((r) => r.link.kind === 'blocks').map(ref),
    relates: [...out, ...inc].filter((r) => r.link.kind === 'relates').map(ref),
    duplicateOf: out.filter((r) => r.link.kind === 'duplicates').map(ref),
    duplicates: inc.filter((r) => r.link.kind === 'duplicates').map(ref),
    spawnedFrom: out.filter((r) => r.link.kind === 'spawned_from').map(ref),
    spawned: inc.filter((r) => r.link.kind === 'spawned_from').map(ref),
  };
}

export type LinkInputKind = 'blocks' | 'blocked_by' | 'relates' | 'duplicates' | 'spawned_from';

/**
 * Vincula dos tareas (ids o IDs cortos). `blocked_by` se guarda como `to blocks from`. No admite ciclos de bloqueo.
 * Marcar una tarea como duplicada la cancela.
 */
export async function linkTasks(
  db: DB, userId: string, fromRef: string, toRef: string, kind: LinkInputKind, opts: ActorOpts = {},
): Promise<TaskLinks> {
  if (!['blocks', 'blocked_by', 'relates', 'duplicates', 'spawned_from'].includes(kind)) {
    throw new ValidationError('Tipo de vínculo inválido: usá blocks, blocked_by, relates, duplicates o spawned_from');
  }
  const result = await db.transaction(async (tx) => {
    const a = await findTask(tx, userId, fromRef);
    const b = await findTask(tx, userId, toRef);
    if (a.id === b.id) throw new ValidationError('Una tarea no se puede vincular consigo misma');
    const [from, to] = kind === 'blocked_by' ? [b, a] : [a, b];
    const stored = kind === 'blocked_by' ? 'blocks' : kind;
    if (stored === 'blocks' && (await blocksPath(tx, to.id, from.id))) {
      throw new ValidationError('Eso crearía un ciclo: la otra tarea ya depende de esta');
    }
    const existing = await tx.select({ id: taskLinks.id }).from(taskLinks).where(or(
      and(eq(taskLinks.fromTaskId, from.id), eq(taskLinks.toTaskId, to.id), eq(taskLinks.kind, stored)),
      stored === 'relates' ? and(eq(taskLinks.fromTaskId, to.id), eq(taskLinks.toTaskId, from.id), eq(taskLinks.kind, 'relates')) : sql`false`,
    ));
    const actor: Actor = { userId, via: opts.via ?? 'web' };
    if (existing.length === 0) {
      await tx.insert(taskLinks).values({ fromTaskId: from.id, toTaskId: to.id, kind: stored, createdBy: userId });
      await logEvent(tx, from.id, actor, 'link', { kind: stored, other: to.id, title: to.title });
      await logEvent(tx, to.id, actor, 'link', { kind: stored, other: from.id, title: from.title, incoming: true });
    }
    if (stored === 'duplicates' && from.status === 'pending') {
      await tx.update(tasks).set({ state: 'canceled', status: 'completed', completedAt: new Date(), updatedAt: new Date() })
        .where(eq(tasks.id, from.id));
      await logEvent(tx, from.id, actor, 'state', { from: from.state, to: 'canceled', reason: 'duplicate' });
    }
    return a.id;
  });
  return getTaskLinks(db, userId, result);
}

/** ¿Hay un camino de bloqueos de `start` a `target`? (para no crear ciclos) */
async function blocksPath(db: DB, start: string, target: string): Promise<boolean> {
  const result = await db.execute(sql`
    with recursive p as (
      select to_task_id as id, 1 as depth from task_links where from_task_id = ${start}::uuid and kind = 'blocks'
      union
      select l.to_task_id, p.depth + 1 from task_links l join p on l.from_task_id = p.id where l.kind = 'blocks' and p.depth < 50
    )
    select 1 from p where id = ${target}::uuid limit 1`);
  const rows = Array.isArray(result) ? result : (result as { rows: unknown[] }).rows;
  return start === target || rows.length > 0;
}

/** Borra un vínculo por su id (si el usuario accede a alguna de las dos tareas). */
export async function unlinkTasks(db: DB, userId: string, linkId: string, opts: ActorOpts = {}): Promise<void> {
  if (!isUuid(linkId)) throw new NotFoundError('El vínculo');
  await db.transaction(async (tx) => {
    const [link] = await tx.select().from(taskLinks).where(eq(taskLinks.id, linkId));
    if (!link) throw new NotFoundError('El vínculo');
    const from = await findTask(tx, userId, link.fromTaskId, { includeDeleted: true }).catch(() => null);
    if (!from) throw new NotFoundError('El vínculo');
    await tx.delete(taskLinks).where(eq(taskLinks.id, link.id));
    await logEvent(tx, from.id, { userId, via: opts.via ?? 'web' }, 'unlink', { kind: link.kind, other: link.toTaskId });
  });
}

// ---------- Comentarios ----------

/** Agrega un comentario a la actividad. Las @menciones (por nombre o email) avisan en Novedades. */
export async function addComment(
  db: DB, userId: string, taskRef: string, text: string, opts: ActorOpts = {},
): Promise<void> {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) throw new ValidationError('El comentario no puede estar vacío');
  if (clean.length > 5000) throw new ValidationError('El comentario no puede superar los 5000 caracteres');
  await db.transaction(async (tx) => {
    const task = await findTask(tx, userId, taskRef);
    const actor: Actor = { userId, via: opts.via ?? 'web' };
    await logEvent(tx, task.id, actor, 'comment', { text: clean });
    const mentions = [...clean.matchAll(/@([\p{L}\p{N}._+-]+(?:@[\w.-]+)?)/gu)].map((m) => m[1].toLowerCase());
    if (mentions.length === 0) return;
    const people = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users)
      .where(inArray(users.id, sql`(select user_id from lists where id = ${task.listId} union select user_id from list_members where list_id = ${task.listId})`));
    for (const p of people) {
      const first = p.name.split(/\s+/)[0]?.toLowerCase();
      if (mentions.some((m) => m === p.email.toLowerCase() || (first && m === first))) {
        await addNotice(tx, p.id, actor, 'mention', task.id, { title: task.title, text: clean.slice(0, 200) });
      }
    }
  });
}

// ---------- Subtareas individuales ----------

/** Subtarea de una tarea (no borrada) a la que el usuario accede, o NotFoundError. */
async function findSubtask(db: DB, userId: string, subtaskId: string): Promise<Subtask> {
  if (!isUuid(subtaskId)) throw new NotFoundError('La subtarea');
  const [row] = await db
    .select({ subtask: subtasks })
    .from(subtasks)
    .innerJoin(tasks, eq(tasks.id, subtasks.taskId))
    .where(and(
      eq(subtasks.id, subtaskId),
      inArray(tasks.listId, accessibleListIds(db, userId)),
      isNull(tasks.deletedAt),
    ));
  if (!row) throw new NotFoundError('La subtarea');
  return row.subtask;
}

async function touchTask(db: DB, taskId: string): Promise<void> {
  await db.update(tasks).set({ updatedAt: new Date() }).where(eq(tasks.id, taskId));
}

/** Agrega una subtarea al final de la tarea. */
export async function addSubtask(db: DB, userId: string, taskId: string, title: string): Promise<TaskWithDetails> {
  const clean = cleanTitle(title);
  return db.transaction(async (tx) => {
    const task = await findTask(tx, userId, taskId, { forUpdate: true });
    const [{ max, count }] = await tx
      .select({
        max: sql<number>`coalesce(max(${subtasks.sortOrder}), -1)`,
        count: sql<number>`count(*)`,
      })
      .from(subtasks)
      .where(eq(subtasks.taskId, task.id));
    if (Number(count) >= MAX_SUBTASKS) throw new ValidationError(SUBTASKS_LIMIT_MSG);
    await tx.insert(subtasks).values({ taskId: task.id, title: clean, sortOrder: Number(max) + 1 });
    await touchTask(tx, task.id);
    return getTask(tx, userId, task.id);
  });
}

export async function updateSubtask(
  db: DB, userId: string, subtaskId: string, input: { title?: string; done?: boolean },
): Promise<TaskWithDetails> {
  const patch: Partial<typeof subtasks.$inferInsert> = {};
  if (input.title !== undefined) patch.title = cleanTitle(input.title);
  if (input.done !== undefined) patch.done = checkDone(input.done);
  return db.transaction(async (tx) => {
    const subtask = await findSubtask(tx, userId, subtaskId);
    if (Object.keys(patch).length) await tx.update(subtasks).set(patch).where(eq(subtasks.id, subtask.id));
    await touchTask(tx, subtask.taskId);
    return getTask(tx, userId, subtask.taskId);
  });
}

export function setSubtaskDone(db: DB, userId: string, subtaskId: string, done: boolean) {
  return updateSubtask(db, userId, subtaskId, { done });
}

export async function deleteSubtask(db: DB, userId: string, subtaskId: string): Promise<TaskWithDetails> {
  return db.transaction(async (tx) => {
    const subtask = await findSubtask(tx, userId, subtaskId);
    await tx.delete(subtasks).where(eq(subtasks.id, subtask.id));
    await touchTask(tx, subtask.taskId);
    return getTask(tx, userId, subtask.taskId);
  });
}

// ---------- Consultas ----------

export type TaskView = 'inbox' | 'today' | 'next7' | 'assigned' | 'completed' | 'trash';

export interface ListTasksFilter {
  view?: TaskView;
  listId?: string;
  tag?: string;
  includeCompleted?: boolean;
  /** Máximo de resultados (1 a 500, por defecto 100). */
  limit?: number;
  /** Cuántos resultados saltear (por defecto 0). */
  offset?: number;
  /** Para tests: momento que se toma como "ahora". */
  now?: Date;
  /** Solo estos estados del flujo. */
  states?: TaskState[];
  /** 'me' = asignadas a mí, 'none' = sin asignar, o el id de una persona. */
  assignee?: string;
  /** Listas para arrancar: abiertas y sin bloqueos pendientes. */
  ready?: boolean;
  /** Solo las bloqueadas (con algún bloqueo abierto). */
  blocked?: boolean;
  /** Prioridad mínima (1, 3 o 5). */
  minPriority?: number;
  /** Rango de fechas (inclusive). 'none' en dueBefore = sin fecha. */
  dueAfter?: string;
  dueBefore?: string;
  noDue?: boolean;
  milestoneId?: string;
  /** Solo las de primer nivel (sin padre). */
  topLevel?: boolean;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

/** Condiciones de `listTasks` y `countTasks` para un filtro (sin orden ni paginado). */
async function filterConditions(db: DB, userId: string, filter: ListTasksFilter): Promise<SQL[]> {
  const { view } = filter;
  const conditions: SQL[] = [inArray(tasks.listId, accessibleListIds(db, userId))];

  conditions.push(view === 'trash' ? isNotNull(tasks.deletedAt) : isNull(tasks.deletedAt));
  if (view === 'completed') conditions.push(eq(tasks.status, 'completed'));
  else if (view !== 'trash' && !filter.includeCompleted) conditions.push(eq(tasks.status, 'pending'));

  if (view === 'inbox') conditions.push(eq(tasks.listId, (await getInbox(db, userId)).id));
  if (view === 'assigned') conditions.push(eq(tasks.assigneeId, userId));
  if (view === 'today' || view === 'next7') {
    const user = await getUser(db, userId);
    const today = todayIn(user.timezone, filter.now);
    const until = view === 'today' ? today : addDays(today, 6);
    // Las vencidas solo cuentan si siguen pendientes; las completadas, solo de hoy en adelante.
    conditions.push(
      or(
        and(
          isNotNull(tasks.dueDate),
          lte(tasks.dueDate, until),
          or(eq(tasks.status, 'pending'), gte(tasks.dueDate, today))!,
        ),
        // Las que se agregaron al plan de hoy, aunque no tengan fecha.
        view === 'today' ? and(eq(tasks.plannedFor, today), eq(tasks.status, 'pending')) : sql`false`,
      )!,
      // De las listas compartidas conmigo, solo las asignadas a mí.
      or(inArray(tasks.listId, ownedListIds(db, userId)), eq(tasks.assigneeId, userId))!,
    );
  }
  if (filter.states?.length) {
    if (!filter.states.every(isTaskState)) throw new ValidationError('Estado inválido');
    conditions.push(inArray(tasks.state, filter.states));
  }
  if (filter.assignee) {
    if (filter.assignee === 'none') conditions.push(isNull(tasks.assigneeId));
    else conditions.push(eq(tasks.assigneeId, filter.assignee === 'me' ? userId : filter.assignee));
  }
  const openBlock = sql`exists (select 1 from ${taskLinks} l join ${tasks} b on b.id = l.from_task_id
    where l.to_task_id = ${tasks.id} and l.kind = 'blocks' and b.status = 'pending' and b.deleted_at is null)`;
  if (filter.ready) conditions.push(eq(tasks.status, 'pending'), sql`not ${openBlock}`);
  if (filter.blocked) conditions.push(openBlock);
  if (filter.minPriority) conditions.push(gte(tasks.priority, filter.minPriority));
  if (filter.dueAfter) conditions.push(gte(tasks.dueDate, filter.dueAfter));
  if (filter.dueBefore) conditions.push(lte(tasks.dueDate, filter.dueBefore));
  if (filter.noDue) conditions.push(isNull(tasks.dueDate));
  if (filter.milestoneId) conditions.push(eq(tasks.milestoneId, filter.milestoneId));
  if (filter.topLevel) conditions.push(isNull(tasks.parentId));
  if (filter.listId) conditions.push(eq(tasks.listId, (await getList(db, userId, filter.listId)).id));
  if (filter.tag) {
    const name = normalizeTagName(filter.tag);
    conditions.push(
      inArray(
        tasks.id,
        db
          .select({ id: taskTags.taskId })
          .from(taskTags)
          .innerJoin(tags, eq(tags.id, taskTags.tagId))
          .where(and(eq(tags.userId, userId), eq(tags.name, name))),
      ),
    );
  }
  return conditions;
}

/**
 * Lista tareas de las listas a las que el usuario accede (propias y compartidas con él).
 * "today" y "next7" incluyen vencidas pendientes (como TickTick), se calculan en la zona horaria
 * del usuario y, de las listas compartidas con él, solo traen las asignadas a él.
 * "assigned" trae las asignadas a él en cualquier lista accesible. "inbox" es solo su Bandeja.
 */
export async function listTasks(db: DB, userId: string, filter: ListTasksFilter = {}): Promise<TaskWithDetails[]> {
  const { view } = filter;
  const limit = filter.limit ?? DEFAULT_LIMIT;
  const offset = filter.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new ValidationError(`El límite debe ser un entero entre 1 y ${MAX_LIMIT}`);
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new ValidationError('El desplazamiento debe ser un entero mayor o igual a 0');
  }
  const conditions = await filterConditions(db, userId, filter);

  const order =
    view === 'completed' ? [desc(tasks.completedAt), asc(tasks.id)]
    : view === 'trash' ? [desc(tasks.deletedAt), asc(tasks.id)]
    : [
        sql`${tasks.dueDate} asc nulls last`,
        sql`${tasks.dueTime} asc nulls last`,
        desc(tasks.priority),
        asc(tasks.sortOrder),
        asc(tasks.createdAt),
        asc(tasks.id),
      ];

  const rows = await db.select().from(tasks).where(and(...conditions)).orderBy(...order).limit(limit).offset(offset);
  return hydrate(db, userId, rows);
}

/** Cuántas tareas devolvería `listTasks` con este filtro, sin límite. Para los contadores de la barra lateral. */
export async function countTasks(
  db: DB, userId: string, filter: Omit<ListTasksFilter, 'limit' | 'offset'> = {},
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(tasks)
    .where(and(...(await filterConditions(db, userId, filter))));
  return Number(row.n);
}

/** Tareas abiertas (de primer nivel) por lista, para los contadores de la barra lateral. Una sola consulta. */
export async function countOpenByList(db: DB, userId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ listId: tasks.listId, n: sql<number>`count(*)` })
    .from(tasks)
    .where(and(
      inArray(tasks.listId, accessibleListIds(db, userId)), isNull(tasks.deletedAt), eq(tasks.status, 'pending'), isNull(tasks.parentId),
    ))
    .groupBy(tasks.listId);
  return Object.fromEntries(rows.map((r) => [r.listId, Number(r.n)]));
}

export async function searchTasks(
  db: DB, userId: string, query: string, opts: { includeCompleted?: boolean } = {},
): Promise<TaskWithDetails[]> {
  const q = query.trim();
  if (!q) throw new ValidationError('La búsqueda no puede estar vacía');
  if (q.length > 200) throw new ValidationError('La búsqueda no puede superar los 200 caracteres');
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  // Un ID corto (TRAB-42) o su número también encuentran la tarea.
  const byId = await findByShortId(db, userId, q, false);
  const conditions: SQL[] = [
    inArray(tasks.listId, accessibleListIds(db, userId)),
    isNull(tasks.deletedAt),
    or(ilike(tasks.title, pattern), ilike(tasks.description, pattern), byId ? eq(tasks.id, byId) : sql`false`)!,
  ];
  if (!opts.includeCompleted) conditions.push(eq(tasks.status, 'pending'));
  const rows = await db.select().from(tasks).where(and(...conditions)).orderBy(desc(tasks.updatedAt)).limit(50);
  return hydrate(db, userId, rows);
}

/**
 * Vacía la papelera del usuario: borra para siempre las tareas borradas de sus listas. Las de listas
 * compartidas con él no se tocan (son del dueño; se purgan solas a los 30 días). Devuelve cuántas borró y
 * cuántas siguen en su papelera por ser de listas de otras personas.
 */
export async function emptyTrash(db: DB, userId: string): Promise<{ deleted: number; remaining: number }> {
  const deleted = await db
    .delete(tasks)
    .where(and(isNotNull(tasks.deletedAt), inArray(tasks.listId, ownedListIds(db, userId))))
    .returning({ id: tasks.id });
  return { deleted: deleted.length, remaining: await countTasks(db, userId, { view: 'trash' }) };
}

/**
 * Borra definitivamente las tareas que llevan más de `days` días en la papelera. Devuelve cuántas.
 *
 * ATENCIÓN: opera sobre las tareas de TODOS los usuarios. Es solo para el job diario de mantenimiento:
 * nunca se debe exponer a los usuarios ni por MCP.
 */
export async function purgeTrash(db: DB, now: Date = new Date(), days = 30): Promise<number> {
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const deleted = await db
    .delete(tasks)
    .where(and(isNotNull(tasks.deletedAt), lt(tasks.deletedAt, cutoff)))
    .returning({ id: tasks.id });
  return deleted.length;
}
