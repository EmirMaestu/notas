import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { DB } from '@/db/types';
import { inboxNotices } from '@/db/schema';
import { ValidationError } from '@/core/errors';
import { eventsFor } from '@/core/events';
import { createList, deleteList, getInbox, updateList } from '@/core/lists';
import { addListMember } from '@/core/members';
import {
  addComment, addSubtask, completeTask, createTask, deleteTask, getTask, getTaskLinks, linkTasks, listDescendants, listTasks,
  moveTask, nextOccurrence, promoteSubtask, restoreTask, searchTasks, setParent, setTaskState, unlinkTasks,
} from '@/core/tasks';
import type { PublicUser as User } from '@/core/users';
import { createTestDb, createTestUser } from '../helpers/db';

let db: DB;
let user: User;
beforeEach(async () => {
  db = await createTestDb();
  user = await createTestUser(db);
});

describe('IDs cortos', () => {
  it('cada lista numera sus tareas con su clave', async () => {
    const trab = await createList(db, user.id, { name: 'Trabajo' });
    expect(trab.key).toBe('TRAB');
    const a = await createTask(db, user.id, { title: 'A', listId: trab.id });
    const b = await createTask(db, user.id, { title: 'B', listId: trab.id });
    const c = await createTask(db, user.id, { title: 'C' });
    expect([a.shortId, b.shortId, c.shortId]).toEqual(['TRAB-1', 'TRAB-2', 'BAND-1']);
    expect((await getTask(db, user.id, 'trab-2')).id).toBe(b.id);
    expect((await searchTasks(db, user.id, 'TRAB-1')).map((t) => t.id)).toEqual([a.id]);
  });

  it('la clave se puede cambiar y se valida', async () => {
    const list = await createList(db, user.id, { name: 'Facultad' });
    expect(list.key).toBe('FACU');
    await updateList(db, user.id, list.id, { key: 'fac' });
    const t = await createTask(db, user.id, { title: 'TP', listId: list.id });
    expect(t.shortId).toBe('FAC-1');
    await expect(updateList(db, user.id, list.id, { key: 'demasiado-larga' })).rejects.toThrow(ValidationError);
  });

  it('al mover, la tarea toma un número de la lista destino', async () => {
    const casa = await createList(db, user.id, { name: 'Casa' });
    const t = await createTask(db, user.id, { title: 'X' });
    const moved = await moveTask(db, user.id, t.id, casa.id);
    expect(moved.shortId).toBe('CASA-1');
  });

  it('al borrar una lista, sus tareas reciben números nuevos en la Bandeja', async () => {
    await createTask(db, user.id, { title: 'En bandeja' });
    const casa = await createList(db, user.id, { name: 'Casa' });
    const t = await createTask(db, user.id, { title: 'X', listId: casa.id });
    await deleteList(db, user.id, casa.id);
    const back = await restoreTask(db, user.id, t.id);
    expect(back.listId).toBe((await getInbox(db, user.id)).id);
    expect(back.shortId).toBe('BAND-2');
  });
});

describe('estados', () => {
  it('done y canceled cierran la tarea; el resto la abre', async () => {
    const t = await createTask(db, user.id, { title: 'X' });
    expect(t.state).toBe('todo');
    expect((await setTaskState(db, user.id, t.id, 'in_review')).status).toBe('pending');
    const done = await setTaskState(db, user.id, t.id, 'canceled');
    expect(done).toMatchObject({ status: 'completed', state: 'canceled' });
    expect(done.completedAt).not.toBeNull();
    expect((await setTaskState(db, user.id, t.id, 'todo')).completedAt).toBeNull();
    await expect(setTaskState(db, user.id, t.id, 'otro' as never)).rejects.toThrow(ValidationError);
  });

  it('completeTask deja el estado en done y registra la actividad', async () => {
    const t = await createTask(db, user.id, { title: 'X' });
    await completeTask(db, user.id, t.id, { via: 'mcp:Claude' });
    const events = await eventsFor(db, [t.id]);
    expect(events.map((e) => e.kind)).toEqual(['created', 'state']);
    expect(events[1]).toMatchObject({ via: 'mcp:Claude', payload: { from: 'todo', to: 'done' } });
  });

  it('una tarea repetitiva crea la próxima al completarse', async () => {
    const t = await createTask(db, user.id, { title: 'Regar', dueDate: '2026-12-09', recurrence: 'weekly', tags: ['casa'] });
    await completeTask(db, user.id, t.id);
    const pending = await listTasks(db, user.id, { view: 'inbox' });
    expect(pending.map((p) => [p.title, p.dueDate, p.tags])).toEqual([['Regar', '2026-12-16', ['casa']]]);
  });

  it('nextOccurrence', () => {
    expect(nextOccurrence('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(nextOccurrence('2026-12-11', 'weekdays')).toBe('2026-12-14');
    expect(nextOccurrence('2026-12-09', 'daily:3')).toBe('2026-12-12');
  });
});

describe('jerarquía y progreso', () => {
  it('el padre muestra el progreso de sus hijas y sube por la cadena', async () => {
    const list = await createList(db, user.id, { name: 'Trabajo' });
    const parent = await createTask(db, user.id, { title: 'Lanzamiento', listId: list.id });
    const a = await createTask(db, user.id, { title: 'A', parentId: parent.id });
    const b = await createTask(db, user.id, { title: 'B', parentId: parent.shortId });
    const b1 = await createTask(db, user.id, { title: 'B1', parentId: b.id });
    await createTask(db, user.id, { title: 'B2', parentId: b.id });
    expect(b.listId).toBe(list.id);
    await completeTask(db, user.id, a.id);
    await completeTask(db, user.id, b1.id);
    const p = await getTask(db, user.id, parent.id);
    expect(p.progress).toBe(75);
    expect(p.childCount).toBe(2);
    // B pasó sola a «En curso» al completarse B1.
    expect(p.childStats).toMatchObject({ done: 1, active: 1, todo: 0 });
    // Al arrancar una hija, el padre en «Por hacer» pasa a «En curso».
    expect(p.state).toBe('in_progress');
  });

  it('pondera por tamaño si las hijas tienen estimación', async () => {
    const parent = await createTask(db, user.id, { title: 'P' });
    const big = await createTask(db, user.id, { title: 'Grande', parentId: parent.id, estimate: 'XL' });
    await createTask(db, user.id, { title: 'Chica', parentId: parent.id, estimate: 'XS' });
    await completeTask(db, user.id, big.id);
    expect((await getTask(db, user.id, parent.id)).progress).toBe(89);
  });

  it('hasta 3 niveles, sin ciclos y en la misma lista', async () => {
    const a = await createTask(db, user.id, { title: 'A' });
    const b = await createTask(db, user.id, { title: 'B', parentId: a.id });
    const c = await createTask(db, user.id, { title: 'C', parentId: b.id });
    await expect(createTask(db, user.id, { title: 'D', parentId: c.id })).rejects.toThrow('3 niveles');
    await expect(setParent(db, user.id, a.id, c.id)).rejects.toThrow(ValidationError);
    const other = await createList(db, user.id, { name: 'Otra' });
    const x = await createTask(db, user.id, { title: 'X', listId: other.id });
    await expect(setParent(db, user.id, x.id, a.id)).rejects.toThrow('misma lista');
    const y = await createTask(db, user.id, { title: 'Y' });
    expect((await setParent(db, user.id, y.id, a.id)).parentId).toBe(a.id);
    expect((await setParent(db, user.id, y.id, null)).parentId).toBeNull();
  });

  it('borrar y restaurar al padre arrastra a sus hijas; mover también', async () => {
    const p = await createTask(db, user.id, { title: 'P' });
    const k = await createTask(db, user.id, { title: 'K', parentId: p.id });
    await deleteTask(db, user.id, p.id);
    expect(await listTasks(db, user.id, { view: 'trash' })).toHaveLength(2);
    await restoreTask(db, user.id, p.id);
    expect((await getTask(db, user.id, k.id)).parentId).toBe(p.id);
    const list = await createList(db, user.id, { name: 'Casa' });
    await moveTask(db, user.id, p.id, list.id);
    expect((await getTask(db, user.id, k.id)).listId).toBe(list.id);
    expect((await listDescendants(db, user.id, [p.id])).map((t) => t.title)).toEqual(['K']);
  });

  it('un ítem del checklist se convierte en hija', async () => {
    const t = await addSubtask(db, user.id, (await createTask(db, user.id, { title: 'P' })).id, 'Ítem');
    const child = await promoteSubtask(db, user.id, t.subtasks[0].id);
    expect(child.parentId).toBe(t.id);
    expect((await getTask(db, user.id, t.id)).subtasks).toEqual([]);
  });
});

describe('vínculos', () => {
  it('bloquea / bloqueada por, listas para arrancar y aviso al destrabarse', async () => {
    const other = await createTestUser(db, 'sofia@example.com');
    const list = await createList(db, user.id, { name: 'Trabajo' });
    await addListMember(db, user.id, list.id, other.email);
    const hosting = await createTask(db, user.id, { title: 'Hosting', listId: list.id });
    const dominio = await createTask(db, user.id, { title: 'Dominio', listId: list.id, assigneeId: other.id });
    await linkTasks(db, user.id, dominio.shortId, hosting.shortId, 'blocked_by');
    expect((await getTask(db, user.id, dominio.id)).blockedBy.map((b) => b.shortId)).toEqual(['TRAB-1']);
    expect((await listTasks(db, user.id, { listId: list.id, ready: true })).map((t) => t.title)).toEqual(['Hosting']);
    expect((await listTasks(db, user.id, { listId: list.id, blocked: true })).map((t) => t.title)).toEqual(['Dominio']);
    await expect(linkTasks(db, user.id, dominio.id, hosting.id, 'blocks')).rejects.toThrow('ciclo');
    await completeTask(db, user.id, hosting.id);
    expect((await getTask(db, user.id, dominio.id)).blockedBy).toEqual([]);
    const notices = await db.select().from(inboxNotices).where(eq(inboxNotices.userId, other.id));
    expect(notices.map((n) => n.kind)).toEqual(['assigned', 'unblocked']);
  });

  it('relacionada, duplicada (cancela) y se desprende de; se pueden quitar', async () => {
    const a = await createTask(db, user.id, { title: 'A' });
    const b = await createTask(db, user.id, { title: 'B' });
    const c = await createTask(db, user.id, { title: 'C' });
    await linkTasks(db, user.id, a.id, b.id, 'relates');
    await linkTasks(db, user.id, b.id, a.id, 'relates'); // no duplica
    const links = await linkTasks(db, user.id, c.id, a.id, 'duplicates');
    expect(links.duplicateOf.map((l) => l.id)).toEqual([a.id]);
    expect((await getTask(db, user.id, c.id)).state).toBe('canceled');
    const aLinks = await getTaskLinks(db, user.id, a.id);
    expect(aLinks.relates).toHaveLength(1);
    expect(aLinks.duplicates.map((l) => l.id)).toEqual([c.id]);
    await unlinkTasks(db, user.id, aLinks.relates[0].linkId);
    expect((await getTaskLinks(db, user.id, a.id)).relates).toEqual([]);
    await expect(linkTasks(db, user.id, a.id, a.id, 'relates')).rejects.toThrow(ValidationError);
  });
});

describe('comentarios', () => {
  it('quedan en la actividad y las menciones avisan', async () => {
    const other = await createTestUser(db, 'sofia@example.com');
    const list = await createList(db, user.id, { name: 'Trabajo' });
    await addListMember(db, user.id, list.id, other.email);
    const t = await createTask(db, user.id, { title: 'Textos', listId: list.id });
    await addComment(db, user.id, t.id, '¿Lo ves @sofia@example.com?');
    const events = await eventsFor(db, [t.id]);
    expect(events.at(-1)).toMatchObject({ kind: 'comment', payload: { text: '¿Lo ves @sofia@example.com?' }, actorName: 'Emir' });
    const notices = await db.select().from(inboxNotices).where(eq(inboxNotices.userId, other.id));
    expect(notices.map((n) => n.kind)).toEqual(['mention']);
    await expect(addComment(db, user.id, t.id, '  ')).rejects.toThrow(ValidationError);
  });
});

describe('plan de hoy', () => {
  it('Hoy incluye las agregadas al plan aunque no tengan fecha', async () => {
    const { updateTask } = await import('@/core/tasks');
    const t = await createTask(db, user.id, { title: 'Sin fecha' });
    const now = new Date('2026-12-09T15:00:00Z');
    expect(await listTasks(db, user.id, { view: 'today', now })).toEqual([]);
    await updateTask(db, user.id, t.id, { plannedFor: '2026-12-09' });
    expect((await listTasks(db, user.id, { view: 'today', now })).map((x) => x.id)).toEqual([t.id]);
  });
});
