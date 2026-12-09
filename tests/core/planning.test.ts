import { beforeEach, describe, expect, it } from 'vitest';
import type { DB } from '@/db/types';
import { breakdownFromText } from '@/core/breakdown';
import { createList } from '@/core/lists';
import {
  createMilestone, createSavedView, getSavedView, instantiateTemplate, listMilestones, listTemplates, templateFromTask, toTaskFilter,
} from '@/core/saved-views';
import { createTask, listDescendants, listTasks, setTaskState, updateTask } from '@/core/tasks';
import { addDays } from '@/core/dates';
import type { PublicUser as User } from '@/core/users';
import { parseOutline } from '@/lib/outline';
import { createTestDb, createTestUser } from '../helpers/db';

let db: DB;
let user: User;
beforeEach(async () => {
  db = await createTestDb();
  user = await createTestUser(db);
});

describe('desglosar desde el texto', () => {
  it('toma viñetas, numeradas y pasos pendientes del checklist, sin repetir', () => {
    const titles = breakdownFromText({
      description: 'Plan:\n- Diseñar la home\n2. Escribir **copy**\n- [ ] Publicar\ntexto suelto\n- Diseñar la home',
      subtasks: [
        { id: 'a', taskId: 't', title: 'Avisar al cliente', done: false, position: 0 } as never,
        { id: 'b', taskId: 't', title: 'Ya hecho', done: true, position: 1 } as never,
      ],
    });
    expect(titles).toEqual(['Diseñar la home', 'Escribir copy', 'Publicar', 'Avisar al cliente']);
  });
});

describe('plantillas', () => {
  it('parseOutline arma hijas y nietas por sangría', () => {
    expect(parseOutline('Copy\nDiseño\n  Hero\n\t- Precios\n- Publicar')).toEqual([
      { title: 'Copy' }, { title: 'Diseño', children: [{ title: 'Hero' }, { title: 'Precios' }] }, { title: 'Publicar' },
    ]);
  });

  it('se guarda desde una tarea y se vuelve a usar con el mismo árbol', async () => {
    const list = await createList(db, user.id, { name: 'Trabajo' });
    const parent = await createTask(db, user.id, { title: 'Lanzamiento', listId: list.id });
    const a = await createTask(db, user.id, { title: 'Diseño', parentId: parent.id });
    await createTask(db, user.id, { title: 'Hero', parentId: a.id });
    await createTask(db, user.id, { title: 'Publicar', parentId: parent.id });
    const template = await templateFromTask(db, user.id, parent.shortId);
    expect(template.items).toEqual([{ title: 'Diseño', children: [{ title: 'Hero' }] }, { title: 'Publicar' }]);
    expect(await listTemplates(db, user.id)).toHaveLength(1);

    const id = await instantiateTemplate(db, user.id, template.id, { title: 'Lanzamiento app', listId: list.id });
    const tree = await listDescendants(db, user.id, [id]);
    expect(tree.map((t) => t.title).sort()).toEqual(['Diseño', 'Hero', 'Publicar']);
    expect(tree.every((t) => t.listId === list.id)).toBe(true);
  });
});

describe('vistas guardadas', () => {
  it('traduce filtros y suma las completadas si se piden estados cerrados', async () => {
    const view = await createSavedView(db, user.id, { name: 'Hechas', filters: { states: ['done'], due: 'week' } });
    const saved = await getSavedView(db, user.id, view.id);
    const filter = toTaskFilter(saved.filters, '2026-12-09', addDays);
    expect(filter).toMatchObject({ states: ['done'], includeCompleted: true, dueBefore: '2026-12-15' });
    const t = await createTask(db, user.id, { title: 'X', dueDate: '2026-12-10' });
    await setTaskState(db, user.id, t.id, 'done');
    expect((await listTasks(db, user.id, filter)).map((x) => x.id)).toEqual([t.id]);
  });
});

describe('hitos', () => {
  it('calculan el progreso con las tareas asignadas (sin contar canceladas)', async () => {
    const m = await createMilestone(db, user.id, { name: 'Beta', dueDate: '2026-12-20' });
    const a = await createTask(db, user.id, { title: 'A', milestoneId: m.id });
    const b = await createTask(db, user.id, { title: 'B' });
    await updateTask(db, user.id, b.id, { milestoneId: m.id });
    const c = await createTask(db, user.id, { title: 'C', milestoneId: m.id });
    await setTaskState(db, user.id, a.id, 'done');
    await setTaskState(db, user.id, c.id, 'canceled');
    const [row] = await listMilestones(db, user.id);
    expect(row).toMatchObject({ total: 2, done: 1, progress: 50 });
  });
});
