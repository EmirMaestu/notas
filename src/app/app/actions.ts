'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { createApiToken, revokeApiToken } from '@/core/api-tokens';
import { todayIn } from '@/core/dates';
import { ValidationError } from '@/core/errors';
import { createFolder, createList, deleteFolder, deleteList, renameFolder, updateList, type UpdateListInput } from '@/core/lists';
import { addListMember, getListMembers, leaveList, removeListMember } from '@/core/members';
import { updateNotificationPrefs, type NotificationPrefs } from '@/core/notification-prefs';
import { sendTestNotification } from '@/core/notifications';
import { revokeOAuthConnection } from '@/core/oauth';
import { countPushSubscriptions, deletePushSubscription, hasPushSubscription, savePushSubscription } from '@/core/push-subscriptions';
import { parseQuickAdd } from '@/core/quick-add';
import { aiClientOf, markNoticesRead, type TaskState } from '@/core/events';
import {
  addComment, addSubtask, completeTask, createTask, deleteSubtask, deleteTask, emptyTrash, getTask, linkTasks, listDescendants, moveTask,
  promoteSubtask, restoreTask, searchTasks, setParent, setTaskState, uncompleteTask, unlinkTasks, updateSubtask, updateTask,
  type LinkInputKind, type TaskView, type UpdateTaskInput,
} from '@/core/tasks';
import { inboxNotices, taskEvents, type TemplateItem } from '@/db/schema';
import { proposeBreakdown } from '@/core/breakdown';
import {
  createMilestone, createSavedView, createTemplate, deleteMilestone, deleteSavedView, deleteTemplate, instantiateTemplate,
  templateFromTask, updateMilestone, updateSavedView, type SavedFilters,
} from '@/core/saved-views';
import { and, eq } from 'drizzle-orm';
import { updateUserTimezone, type PublicUser } from '@/core/users';
import { getDb } from '@/db';
import type { DB } from '@/db/types';
import { runAction, type ActionResult } from '@/lib/action-result';
import { requireUser } from '@/lib/auth';
import { shareLimiter } from '@/lib/limits';
import { assignmentChanged, notifyAssignmentSafely } from '@/lib/notify';
import { getPushSender } from '@/lib/push';
import { createRateLimiter } from '@/lib/rate-limit';

async function act<T>(fn: (db: DB, user: PublicUser) => Promise<T>): Promise<ActionResult<T>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await fn(await getDb(), user);
    revalidatePath('/app', 'layout');
    return result;
  });
}

export interface QuickAddContext {
  view?: TaskView;
  listId?: string;
  tag?: string;
  /** Agregar como hija de esta tarea (desde el detalle). */
  parentId?: string;
}

/** Crea una tarea desde el campo rápido, completando con el contexto de la vista actual. */
export async function quickAddAction(text: string, context: QuickAddContext) {
  return act(async (db, user) => {
    const today = todayIn(user.timezone);
    const parsed = parseQuickAdd(String(text), today);
    const defaultDue = context.view === 'today' || context.view === 'next7' ? today : null;
    const tags = context.tag ? [...new Set([...parsed.tags, context.tag])] : parsed.tags;
    const task = await createTask(db, user.id, {
      title: parsed.title,
      listId: context.listId,
      dueDate: parsed.dueDate ?? defaultDue ?? (parsed.recurrence ? today : null),
      priority: parsed.priority,
      tags,
      createdVia: 'web',
      parentId: parsed.parent ?? context.parentId ?? undefined,
      recurrence: parsed.recurrence,
    });
    // Los vínculos se crean después: si una referencia no existe, la tarea queda creada y se avisa.
    const failed: string[] = [];
    for (const ref of parsed.blocks) await linkTasks(db, user.id, task.id, ref, 'blocks').catch(() => failed.push(ref));
    for (const ref of parsed.blockedBy) await linkTasks(db, user.id, task.id, ref, 'blocked_by').catch(() => failed.push(ref));
    return { id: task.id, shortId: task.shortId, failedLinks: failed };
  });
}

export async function updateTaskAction(taskId: string, input: UpdateTaskInput) {
  // Solo los campos editables: el resto (listId, status, externalId...) no se acepta del cliente.
  return act(async (db, user) => {
    const {
      title, description, dueDate, dueTime, priority, tags, subtasks, assigneeId, reminder, estimate, recurrence, milestoneId,
      plannedFor,
    } = input;
    const before = assigneeId !== undefined ? (await getTask(db, user.id, taskId)).assigneeId : null;
    const task = await updateTask(db, user.id, taskId, {
      title, description, dueDate, dueTime, priority, tags, subtasks, assigneeId, reminder, estimate, recurrence, milestoneId,
      plannedFor,
    });
    if (assigneeId !== undefined && assignmentChanged(before, task.assigneeId, user.id)) {
      // Después de responder: el push no demora la interfaz.
      after(() => notifyAssignmentSafely(db, user.id, task.id));
    }
  });
}

export async function toggleTaskAction(taskId: string, completed: boolean) {
  return act(async (db, user) => {
    if (typeof completed !== 'boolean') throw new ValidationError('El estado de la tarea debe ser verdadero o falso');
    await (completed ? completeTask(db, user.id, taskId) : uncompleteTask(db, user.id, taskId));
  });
}

export async function moveTaskAction(taskId: string, listId: string) {
  return act(async (db, user) => { await moveTask(db, user.id, taskId, listId); });
}

export async function deleteTaskAction(taskId: string) {
  return act((db, user) => deleteTask(db, user.id, taskId));
}

export async function restoreTaskAction(taskId: string) {
  return act(async (db, user) => { await restoreTask(db, user.id, taskId); });
}

/** Vacía la papelera (solo tareas de listas propias). Devuelve cuántas se borraron. */
export async function emptyTrashAction() {
  return act(async (db, user) => emptyTrash(db, user.id));
}

export async function addSubtaskAction(taskId: string, title: string) {
  return act(async (db, user) => { await addSubtask(db, user.id, taskId, title); });
}

export async function updateSubtaskAction(subtaskId: string, input: { title?: string; done?: boolean }) {
  return act(async (db, user) => { await updateSubtask(db, user.id, subtaskId, input); });
}

export async function deleteSubtaskAction(subtaskId: string) {
  return act(async (db, user) => { await deleteSubtask(db, user.id, subtaskId); });
}

export async function createListAction(input: {
  name: string; color: string | null; icon?: string | null; folderId: string | null; key?: string; statesEnabled?: boolean;
}) {
  return act(async (db, user) => {
    const list = await createList(db, user.id, {
      name: input.name, color: input.color, icon: input.icon, folderId: input.folderId, key: input.key, statesEnabled: input.statesEnabled,
    });
    return { id: list.id };
  });
}

export async function updateListAction(listId: string, input: UpdateListInput) {
  return act(async (db, user) => {
    const { name, color, icon, folderId, sortOrder, key, statesEnabled } = input;
    await updateList(db, user.id, listId, { name, color, icon, folderId, sortOrder, key, statesEnabled });
  });
}

export async function deleteListAction(listId: string) {
  return act((db, user) => deleteList(db, user.id, listId));
}

/** Solo lectura: no revalida (lo llama el diálogo de lista al abrirse). */
export async function getListMembersAction(listId: string) {
  return runAction(async () => {
    const user = await requireUser();
    return getListMembers(await getDb(), user.id, String(listId));
  });
}

// Frena el sondeo de qué emails tienen cuenta (limitador compartido con la herramienta share_list de MCP).

export async function addListMemberAction(listId: string, email: string) {
  return act(async (db, user) => {
    if (!shareLimiter.check(user.id)) {
      throw new ValidationError('Agregaste demasiados miembros seguidos. Probá más tarde.');
    }
    return addListMember(db, user.id, String(listId), String(email));
  });
}

export async function removeListMemberAction(listId: string, memberId: string) {
  return act((db, user) => removeListMember(db, user.id, String(listId), String(memberId)));
}

export async function leaveListAction(listId: string) {
  return act((db, user) => leaveList(db, user.id, String(listId)));
}

export async function createFolderAction(name: string) {
  return act(async (db, user) => {
    const folder = await createFolder(db, user.id, { name });
    return { id: folder.id };
  });
}

export async function renameFolderAction(folderId: string, name: string, icon?: string | null) {
  return act(async (db, user) => { await renameFolder(db, user.id, folderId, name, icon); });
}

export async function deleteFolderAction(folderId: string) {
  return act((db, user) => deleteFolder(db, user.id, folderId));
}

export async function updateTimezoneAction(timezone: string) {
  return act(async (db, user) => { await updateUserTimezone(db, user.id, timezone); });
}

// Crear tokens es raro: 10 por hora y usuario alcanza y frena abusos con una sesión robada.
const createTokenLimiter = createRateLimiter({ max: 10, windowMs: 60 * 60 * 1000 });

/** Crea un token personal; el token en claro se devuelve solo esta vez. */
export async function createApiTokenAction(name: string) {
  return act(async (db, user) => {
    if (!createTokenLimiter.check(user.id)) throw new ValidationError('Creaste demasiados tokens seguidos. Probá más tarde.');
    const { token } = await createApiToken(db, user.id, String(name));
    return { token };
  });
}

export async function revokeApiTokenAction(tokenId: string) {
  return act((db, user) => revokeApiToken(db, user.id, String(tokenId)));
}

export async function revokeOAuthConnectionAction(clientId: string) {
  return act((db, user) => revokeOAuthConnection(db, user.id, String(clientId)));
}

// ---------- Notificaciones ----------

const PUSH_OFF = 'Las notificaciones no están configuradas en este servidor (faltan las claves VAPID).';
const subscribeLimiter = createRateLimiter({ max: 20, windowMs: 60 * 60 * 1000 });
const testPushLimiter = createRateLimiter({ max: 5, windowMs: 60 * 1000 });

/** Datos de `PushSubscription.toJSON()` más el user agent. Se validan en el núcleo. */
export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}

/** Guarda la suscripción de este dispositivo. Devuelve en cuántos dispositivos quedan activadas. */
export async function savePushSubscriptionAction(input: PushSubscriptionPayload) {
  return act(async (db, user) => {
    if (!getPushSender()) throw new ValidationError(PUSH_OFF);
    if (!subscribeLimiter.check(user.id)) throw new ValidationError('Demasiados intentos seguidos. Probá más tarde.');
    await savePushSubscription(db, user.id, input);
    return { devices: await countPushSubscriptions(db, user.id) };
  });
}

export async function deletePushSubscriptionAction(endpoint: string) {
  return act(async (db, user) => {
    await deletePushSubscription(db, user.id, endpoint);
    return { devices: await countPushSubscriptions(db, user.id) };
  });
}

/** ¿La suscripción de este navegador es de la cuenta actual? (otra cuenta pudo dejarla en un dispositivo compartido) */
export async function checkPushSubscriptionAction(endpoint: string) {
  return runAction(async () => {
    const user = await requireUser();
    return hasPushSubscription(await getDb(), user.id, endpoint);
  });
}

export async function sendTestNotificationAction() {
  return act(async (db, user) => {
    const send = getPushSender();
    if (!send) throw new ValidationError(PUSH_OFF);
    if (!testPushLimiter.check(user.id)) throw new ValidationError('Esperá un momento antes de mandar otra prueba.');
    const report = await sendTestNotification(db, user.id, send, new Date());
    if (report.sent === 0) {
      throw new ValidationError('No llegó a ningún dispositivo. Desactivá y volvé a activar las notificaciones en este dispositivo.');
    }
    return { sent: report.sent };
  });
}

export async function updateNotificationPrefsAction(input: Partial<NotificationPrefs>) {
  return act((db, user) => updateNotificationPrefs(db, user.id, input));
}

// ---------- Issues ----------

export async function setTaskStateAction(taskId: string, state: TaskState) {
  return act(async (db, user) => { await setTaskState(db, user.id, String(taskId), state); });
}

export async function setParentAction(taskId: string, parentRef: string | null) {
  return act(async (db, user) => { await setParent(db, user.id, String(taskId), parentRef === null ? null : String(parentRef)); });
}

export async function linkTasksAction(taskId: string, otherRef: string, kind: LinkInputKind) {
  return act(async (db, user) => { await linkTasks(db, user.id, String(taskId), String(otherRef), kind); });
}

export async function unlinkTasksAction(linkId: string) {
  return act((db, user) => unlinkTasks(db, user.id, String(linkId)));
}

export async function addCommentAction(taskId: string, text: string) {
  return act((db, user) => addComment(db, user.id, String(taskId), String(text)));
}

export async function promoteSubtaskAction(subtaskId: string) {
  return act(async (db, user) => { await promoteSubtask(db, user.id, String(subtaskId)); });
}

/** Agrega (o saca) una tarea del plan de hoy. */
export async function planTodayAction(taskId: string, planned: boolean) {
  return act(async (db, user) => {
    await updateTask(db, user.id, String(taskId), { plannedFor: planned ? todayIn(user.timezone) : null });
  });
}

/** Búsqueda para la paleta de comandos (título, descripción o ID corto). Solo lectura. */
export async function searchTasksAction(query: string) {
  return runAction(async () => {
    const user = await requireUser();
    const q = String(query).trim();
    if (!q) return [];
    const found = await searchTasks(await getDb(), user.id, q.slice(0, 200), { includeCompleted: true });
    return found.slice(0, 12).map((t) => ({ id: t.id, shortId: t.shortId, title: t.title, state: t.state, listId: t.listId }));
  });
}

export async function markNoticesReadAction(ids?: string[]) {
  return act((db, user) => markNoticesRead(db, user.id, ids?.map(String)));
}

/**
 * Deshace una acción de la IA desde Novedades: si creó la tarea, la manda a la papelera; si le cambió el estado,
 * vuelve al anterior.
 */
export async function undoNoticeAction(noticeId: string) {
  return act(async (db, user) => {
    const [notice] = await db.select().from(inboxNotices)
      .where(and(eq(inboxNotices.id, String(noticeId)), eq(inboxNotices.userId, user.id)));
    if (!notice?.taskId || !aiClientOf(notice.via)) throw new ValidationError('Esta novedad no se puede deshacer');
    if (notice.kind === 'ai_created') await deleteTask(db, user.id, notice.taskId);
    else if (notice.kind === 'ai_state') {
      const from = notice.payload.from as TaskState;
      await setTaskState(db, user.id, notice.taskId, from);
    } else throw new ValidationError('Esta novedad no se puede deshacer');
    await db.update(inboxNotices).set({ readAt: new Date(), payload: { ...notice.payload, undone: true } })
      .where(eq(inboxNotices.id, notice.id));
  });
}

/** Deshace el último evento de IA de una tarea desde la actividad (mismo criterio que Novedades). */
export async function undoEventAction(eventId: string) {
  return act(async (db, user) => {
    const [event] = await db.select().from(taskEvents).where(eq(taskEvents.id, String(eventId)));
    if (!event || !aiClientOf(event.via)) throw new ValidationError('Este cambio no se puede deshacer');
    const task = await getTask(db, user.id, event.taskId);
    if (event.kind === 'created') await deleteTask(db, user.id, task.id);
    else if (event.kind === 'state') await setTaskState(db, user.id, task.id, event.payload.from as TaskState);
    else throw new ValidationError('Este cambio no se puede deshacer');
  });
}

// ---------- Desglosar, vistas guardadas, hitos y plantillas ----------

/** Propone hijas para una tarea (con Claude si el servidor tiene credenciales; si no, desde el texto). */
export async function breakdownAction(taskId: string) {
  return act(async (db, user) => {
    const task = await getTask(db, user.id, String(taskId));
    const siblings = (await listDescendants(db, user.id, [task.id])).filter((t) => t.parentId === task.id).map((t) => t.title);
    return proposeBreakdown(task, siblings);
  });
}

/** Crea varias hijas de una vez (las propuestas que se aceptaron). */
export async function createChildrenAction(taskId: string, titles: string[]) {
  return act(async (db, user) => {
    if (!Array.isArray(titles) || titles.length === 0 || titles.length > 20) throw new ValidationError('Elegí entre 1 y 20 hijas');
    for (const title of titles) await createTask(db, user.id, { title: String(title), parentId: String(taskId) }, { via: 'web' });
  });
}

export async function saveViewAction(input: { id?: string; name: string; filters: SavedFilters; pinned?: boolean }) {
  return act(async (db, user) => {
    if (input.id) {
      await updateSavedView(db, user.id, String(input.id), input);
      return { id: String(input.id) };
    }
    return { id: (await createSavedView(db, user.id, input)).id };
  });
}

export async function deleteViewAction(id: string) {
  return act(async (db, user) => { await deleteSavedView(db, user.id, String(id)); });
}

export async function saveMilestoneAction(input: { id?: string; name: string; dueDate?: string | null; description?: string }) {
  return act(async (db, user) => {
    if (input.id) {
      await updateMilestone(db, user.id, String(input.id), input);
      return { id: String(input.id) };
    }
    return { id: (await createMilestone(db, user.id, input)).id };
  });
}

export async function deleteMilestoneAction(id: string) {
  return act(async (db, user) => { await deleteMilestone(db, user.id, String(id)); });
}

export async function applyTemplateAction(templateId: string, input: { title?: string; listId?: string; dueDate?: string | null }) {
  return act(async (db, user) => ({ id: await instantiateTemplate(db, user.id, String(templateId), input, { via: 'web' }) }));
}

export async function saveTemplateAction(input: { name: string; items: TemplateItem[] }) {
  return act(async (db, user) => ({ id: (await createTemplate(db, user.id, input)).id }));
}

export async function templateFromTaskAction(taskId: string) {
  return act(async (db, user) => ({ id: (await templateFromTask(db, user.id, String(taskId))).id }));
}

export async function deleteTemplateAction(id: string) {
  return act(async (db, user) => { await deleteTemplate(db, user.id, String(id)); });
}
