import { and, asc, eq, inArray } from 'drizzle-orm';
import { inboxNotices, taskEvents, users } from '@/db/schema';
import type { DB } from '@/db/types';

/** Estados del flujo de una tarea. `done` y `canceled` la cierran (status = completed). */
export const TASK_STATES = ['todo', 'in_progress', 'in_review', 'done', 'canceled'] as const;
export type TaskState = (typeof TASK_STATES)[number];

export const STATE_LABELS: Record<TaskState, string> = {
  todo: 'Por hacer', in_progress: 'En curso', in_review: 'En revisión', done: 'Hecha', canceled: 'Cancelada',
};

export function isClosedState(state: TaskState): boolean {
  return state === 'done' || state === 'canceled';
}

export function isTaskState(value: unknown): value is TaskState {
  return typeof value === 'string' && (TASK_STATES as readonly string[]).includes(value);
}

/** Tipos de vínculo (dirigidos: `from` → `to`). */
export const LINK_KINDS = ['blocks', 'relates', 'duplicates', 'spawned_from'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

/** Tamaños estimados y su peso en el progreso del padre. */
export const ESTIMATES = ['XS', 'S', 'M', 'L', 'XL'] as const;
export type Estimate = (typeof ESTIMATES)[number];
export const ESTIMATE_WEIGHT: Record<Estimate, number> = { XS: 1, S: 2, M: 3, L: 5, XL: 8 };

/** Quién hizo un cambio: la persona y por dónde ('web' o 'mcp:<cliente>'). */
export interface Actor {
  userId: string;
  via?: string | null;
}

export type TaskEvent = typeof taskEvents.$inferSelect & { actorName: string | null; actorEmail: string | null };

/** Registra un evento en la actividad de la tarea. */
export async function logEvent(
  db: DB, taskId: string, actor: Actor, kind: string, payload: Record<string, unknown> = {},
): Promise<void> {
  await db.insert(taskEvents).values({ taskId, actorId: actor.userId, via: actor.via ?? 'web', kind, payload });
}

/** Actividad de varias tareas (más vieja primero), con el nombre de quien la hizo. */
export async function eventsFor(db: DB, taskIds: string[]): Promise<TaskEvent[]> {
  if (taskIds.length === 0) return [];
  const rows = await db
    .select({ event: taskEvents, actorName: users.name, actorEmail: users.email })
    .from(taskEvents)
    .leftJoin(users, eq(users.id, taskEvents.actorId))
    .where(inArray(taskEvents.taskId, taskIds))
    .orderBy(asc(taskEvents.createdAt), asc(taskEvents.id));
  return rows.map((r) => ({ ...r.event, actorName: r.actorName, actorEmail: r.actorEmail }));
}

/** Nombre visible del cliente de IA en `via` ('mcp:Claude' → 'Claude'), o null si fue la web. */
export function aiClientOf(via: string | null | undefined): string | null {
  return via?.startsWith('mcp:') ? via.slice(4) || 'IA' : null;
}

/** Deja un aviso en Novedades de `userId` (nunca a quien hizo el cambio por la web). */
export async function addNotice(
  db: DB, userId: string, actor: Actor, kind: string, taskId: string | null, payload: Record<string, unknown> = {},
): Promise<void> {
  if (userId === actor.userId && !aiClientOf(actor.via)) return;
  await db.insert(inboxNotices).values({ userId, actorId: actor.userId, via: actor.via ?? 'web', kind, taskId, payload });
}

export async function markNoticesRead(db: DB, userId: string, ids?: string[]): Promise<void> {
  const cond = [eq(inboxNotices.userId, userId)];
  if (ids) cond.push(inArray(inboxNotices.id, ids));
  await db.update(inboxNotices).set({ readAt: new Date() }).where(and(...cond));
}
