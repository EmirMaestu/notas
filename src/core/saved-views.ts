import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { inboxNotices, milestones, savedViews, taskTemplates, tasks, users, type TemplateItem } from '@/db/schema';
import type { DB } from '@/db/types';
import { NotFoundError, ValidationError, isUuid } from './errors';
import { TASK_STATES, type TaskState } from './events';
import { createTask, getTask, listDescendants, type ListTasksFilter } from './tasks';

// ---------- Vistas guardadas ----------

/** Filtros que se pueden guardar (subconjunto serializable de ListTasksFilter). */
export type SavedFilters = {
  states?: TaskState[];
  assignee?: 'me' | 'none';
  listId?: string;
  tag?: string;
  ready?: boolean;
  blocked?: boolean;
  minPriority?: number;
  due?: 'overdue' | 'today' | 'week' | 'none';
};

export type SavedView = typeof savedViews.$inferSelect & { filters: SavedFilters };

function cleanFilters(input: unknown): SavedFilters {
  if (typeof input !== 'object' || input === null) throw new ValidationError('Filtros inválidos');
  const f = input as Record<string, unknown>;
  const out: SavedFilters = {};
  if (f.states !== undefined) {
    if (!Array.isArray(f.states) || !f.states.every((s) => (TASK_STATES as readonly unknown[]).includes(s))) {
      throw new ValidationError('Estado inválido en los filtros');
    }
    if (f.states.length) out.states = f.states as TaskState[];
  }
  if (f.assignee === 'me' || f.assignee === 'none') out.assignee = f.assignee;
  if (typeof f.listId === 'string' && isUuid(f.listId)) out.listId = f.listId;
  if (typeof f.tag === 'string' && f.tag.trim()) out.tag = f.tag.trim().replace(/^#/, '').toLowerCase().slice(0, 50);
  if (f.ready === true) out.ready = true;
  if (f.blocked === true) out.blocked = true;
  if (f.minPriority === 1 || f.minPriority === 3 || f.minPriority === 5) out.minPriority = f.minPriority;
  if (f.due === 'overdue' || f.due === 'today' || f.due === 'week' || f.due === 'none') out.due = f.due;
  return out;
}

function cleanName(name: unknown, what = 'El nombre'): string {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean) throw new ValidationError(`${what} no puede estar vacío`);
  if (clean.length > 100) throw new ValidationError(`${what} no puede superar los 100 caracteres`);
  return clean;
}

export async function listSavedViews(db: DB, userId: string): Promise<SavedView[]> {
  return db.select().from(savedViews).where(eq(savedViews.userId, userId))
    .orderBy(asc(savedViews.sortOrder), asc(savedViews.createdAt)) as Promise<SavedView[]>;
}

export async function getSavedView(db: DB, userId: string, id: string): Promise<SavedView> {
  if (!isUuid(id)) throw new NotFoundError('La vista');
  const [row] = await db.select().from(savedViews).where(and(eq(savedViews.id, id), eq(savedViews.userId, userId)));
  if (!row) throw new NotFoundError('La vista');
  return row as SavedView;
}

export async function createSavedView(
  db: DB, userId: string, input: { name: string; filters: SavedFilters; pinned?: boolean },
): Promise<SavedView> {
  const [row] = await db.insert(savedViews)
    .values({ userId, name: cleanName(input.name), filters: cleanFilters(input.filters), pinned: input.pinned ?? true })
    .returning();
  return row as SavedView;
}

export async function updateSavedView(
  db: DB, userId: string, id: string, input: { name?: string; filters?: SavedFilters; pinned?: boolean },
): Promise<void> {
  const view = await getSavedView(db, userId, id);
  const patch: Partial<typeof savedViews.$inferInsert> = {};
  if (input.name !== undefined) patch.name = cleanName(input.name);
  if (input.filters !== undefined) patch.filters = cleanFilters(input.filters);
  if (input.pinned !== undefined) patch.pinned = Boolean(input.pinned);
  if (Object.keys(patch).length) await db.update(savedViews).set(patch).where(eq(savedViews.id, view.id));
}

export async function deleteSavedView(db: DB, userId: string, id: string): Promise<void> {
  const view = await getSavedView(db, userId, id);
  await db.delete(savedViews).where(eq(savedViews.id, view.id));
}

/** Traduce los filtros guardados al filtro de listTasks (las fechas, relativas a `today`). */
export function toTaskFilter(f: SavedFilters, today: string, addDays: (d: string, n: number) => string): ListTasksFilter {
  const out: ListTasksFilter = {
    states: f.states, assignee: f.assignee, listId: f.listId, tag: f.tag, ready: f.ready, blocked: f.blocked,
    minPriority: f.minPriority, limit: 200,
    includeCompleted: f.states?.some((s) => s === 'done' || s === 'canceled') || undefined,
  };
  if (f.due === 'overdue') out.dueBefore = addDays(today, -1);
  if (f.due === 'today') out.dueBefore = today;
  if (f.due === 'week') out.dueBefore = addDays(today, 6);
  if (f.due === 'none') out.noDue = true;
  return out;
}

// ---------- Novedades ----------

export type Notice = typeof inboxNotices.$inferSelect & { actorName: string | null; actorEmail: string | null };

export async function listNotices(db: DB, userId: string, limit = 100): Promise<Notice[]> {
  const rows = await db.select({ n: inboxNotices, actorName: users.name, actorEmail: users.email }).from(inboxNotices)
    .leftJoin(users, eq(users.id, inboxNotices.actorId))
    .where(eq(inboxNotices.userId, userId))
    .orderBy(desc(inboxNotices.createdAt)).limit(limit);
  return rows.map((r) => ({ ...r.n, actorName: r.actorName, actorEmail: r.actorEmail }));
}

export async function countUnreadNotices(db: DB, userId: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(inboxNotices)
    .where(and(eq(inboxNotices.userId, userId), isNull(inboxNotices.readAt)));
  return Number(row.n);
}

// ---------- Hitos ----------

export type Milestone = typeof milestones.$inferSelect;
export type MilestoneWithProgress = Milestone & { total: number; done: number; progress: number };

export async function listMilestones(db: DB, userId: string): Promise<MilestoneWithProgress[]> {
  const rows = await db.select().from(milestones).where(eq(milestones.userId, userId))
    .orderBy(sql`${milestones.dueDate} asc nulls last`, asc(milestones.createdAt));
  const counts = await db.select({
    id: tasks.milestoneId, total: sql<number>`count(*)`, done: sql<number>`count(*) filter (where ${tasks.state} = 'done')`,
  }).from(tasks).where(and(isNull(tasks.deletedAt), sql`${tasks.milestoneId} is not null`, sql`${tasks.state} <> 'canceled'`))
    .groupBy(tasks.milestoneId);
  return rows.map((m) => {
    const c = counts.find((x) => x.id === m.id);
    const total = Number(c?.total ?? 0);
    const done = Number(c?.done ?? 0);
    return { ...m, total, done, progress: total ? Math.round((done / total) * 100) : 0 };
  });
}

export async function getMilestone(db: DB, userId: string, id: string): Promise<Milestone> {
  if (!isUuid(id)) throw new NotFoundError('El hito');
  const [row] = await db.select().from(milestones).where(and(eq(milestones.id, id), eq(milestones.userId, userId)));
  if (!row) throw new NotFoundError('El hito');
  return row;
}

export async function createMilestone(
  db: DB, userId: string, input: { name: string; dueDate?: string | null; description?: string },
): Promise<Milestone> {
  const dueDate = input.dueDate || null;
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new ValidationError('Fecha inválida (formato YYYY-MM-DD)');
  const [row] = await db.insert(milestones)
    .values({ userId, name: cleanName(input.name), dueDate, description: String(input.description ?? '').slice(0, 2000) })
    .returning();
  return row;
}

export async function updateMilestone(
  db: DB, userId: string, id: string, input: { name?: string; dueDate?: string | null; description?: string },
): Promise<void> {
  const m = await getMilestone(db, userId, id);
  const patch: Partial<typeof milestones.$inferInsert> = {};
  if (input.name !== undefined) patch.name = cleanName(input.name);
  if (input.dueDate !== undefined) {
    if (input.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) throw new ValidationError('Fecha inválida (formato YYYY-MM-DD)');
    patch.dueDate = input.dueDate || null;
  }
  if (input.description !== undefined) patch.description = String(input.description).slice(0, 2000);
  if (Object.keys(patch).length) await db.update(milestones).set(patch).where(eq(milestones.id, m.id));
}

export async function deleteMilestone(db: DB, userId: string, id: string): Promise<void> {
  const m = await getMilestone(db, userId, id);
  await db.delete(milestones).where(eq(milestones.id, m.id));
}

// ---------- Plantillas ----------

export type Template = typeof taskTemplates.$inferSelect;

function cleanItems(items: unknown, depth = 1): TemplateItem[] {
  if (!Array.isArray(items)) throw new ValidationError('Los ítems de la plantilla deben ser una lista');
  if (items.length > 50) throw new ValidationError('Una plantilla admite hasta 50 ítems por nivel');
  return items.map((it) => {
    const title = cleanName((it as TemplateItem)?.title, 'El título');
    const children = (it as TemplateItem)?.children;
    return depth < 2 && Array.isArray(children) && children.length ? { title, children: cleanItems(children, depth + 1) } : { title };
  });
}

export async function listTemplates(db: DB, userId: string): Promise<Template[]> {
  return db.select().from(taskTemplates).where(eq(taskTemplates.userId, userId)).orderBy(asc(taskTemplates.name));
}

export async function getTemplate(db: DB, userId: string, id: string): Promise<Template> {
  if (!isUuid(id)) throw new NotFoundError('La plantilla');
  const [row] = await db.select().from(taskTemplates).where(and(eq(taskTemplates.id, id), eq(taskTemplates.userId, userId)));
  if (!row) throw new NotFoundError('La plantilla');
  return row;
}

export async function createTemplate(db: DB, userId: string, input: { name: string; items: TemplateItem[] }): Promise<Template> {
  const [row] = await db.insert(taskTemplates)
    .values({ userId, name: cleanName(input.name), items: cleanItems(input.items) }).returning();
  return row;
}

export async function deleteTemplate(db: DB, userId: string, id: string): Promise<void> {
  const t = await getTemplate(db, userId, id);
  await db.delete(taskTemplates).where(eq(taskTemplates.id, t.id));
}

/** Crea un padre con las hijas de la plantilla (y sus nietas). Devuelve el id del padre. */
export async function instantiateTemplate(
  db: DB, userId: string, templateId: string,
  input: { title?: string; listId?: string; dueDate?: string | null }, opts: { via?: string | null } = {},
): Promise<string> {
  const template = await getTemplate(db, userId, templateId);
  const parent = await createTask(db, userId, {
    title: input.title?.trim() || template.name, listId: input.listId, dueDate: input.dueDate ?? null,
  }, opts);
  async function addChildren(parentId: string, items: TemplateItem[]) {
    for (const item of items) {
      const child = await createTask(db, userId, { title: item.title, parentId }, opts);
      if (item.children?.length) await addChildren(child.id, item.children);
    }
  }
  await addChildren(parent.id, template.items);
  return parent.id;
}

/** Guarda el árbol de hijas de una tarea como plantilla. */
export async function templateFromTask(db: DB, userId: string, taskRef: string, name?: string): Promise<Template> {
  const task = await getTask(db, userId, taskRef);
  const all = await listDescendants(db, userId, [task.id]);
  const build = (pid: string, depth: number): TemplateItem[] => all.filter((t) => t.parentId === pid)
    .map((t) => {
      const children = depth < 2 ? build(t.id, depth + 1) : [];
      return children.length ? { title: t.title, children } : { title: t.title };
    });
  const items = build(task.id, 1);
  if (items.length === 0) throw new ValidationError('La tarea no tiene hijas para guardar como plantilla');
  return createTemplate(db, userId, { name: name?.trim() || task.title, items });
}
