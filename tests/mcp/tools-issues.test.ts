import { beforeEach, describe, expect, it } from 'vitest';
import { eventsFor } from '@/core/events';
import type { DB } from '@/db/types';
import type { ToolContext } from '@/mcp/tools';
import { createTestDb, createTestUser } from '../helpers/db';
import { callError, callOk } from '../helpers/mcp';

let db: DB;
let ctx: ToolContext;

beforeEach(async () => {
  db = await createTestDb();
  ctx = { db, userId: (await createTestUser(db)).id, client: 'Claude' };
});

describe('herramientas de issues', () => {
  it('crea hijas por ID corto, cambia estados, vincula y arma el árbol', async () => {
    const list = await callOk(ctx, 'create_list', { name: 'Trabajo' });
    const parent = await callOk(ctx, 'create_task', { title: 'Lanzamiento', list_id: list.id });
    expect(parent.short_id).toBe('TRAB-1');
    const a = await callOk(ctx, 'create_task', { title: 'Textos', parent: 'TRAB-1' });
    const b = await callOk(ctx, 'create_task', { title: 'Publicar', parent: parent.id, estimate: 'S' });
    expect(a).toMatchObject({ short_id: 'TRAB-2', parent_id: parent.id, list_id: list.id, state: 'todo' });
    await callOk(ctx, 'link_tasks', { task_id: 'TRAB-3', other: 'TRAB-2', kind: 'blocked_by' });
    expect((await callOk(ctx, 'get_task', { task_id: b.short_id })).blocked_by).toEqual(['TRAB-2']);
    expect(await callError(ctx, 'link_tasks', { task_id: 'TRAB-2', other: 'TRAB-3', kind: 'blocked_by' })).toContain('ciclo');
    expect(await callOk(ctx, 'set_status', { task_id: 'TRAB-2', state: 'in_review' })).toMatchObject({ state: 'in_review', status: 'pending' });
    await callOk(ctx, 'set_status', { task_id: 'TRAB-2', state: 'done' });
    const tree = await callOk(ctx, 'get_task_tree', { task_id: 'TRAB-1' });
    expect(tree.tree).toMatchObject({
      short_id: 'TRAB-1', state: 'in_progress', progress: 60, // ponderado: M (3) hecha, S (2) pendiente
      children: [{ short_id: 'TRAB-2', state: 'done' }, { short_id: 'TRAB-3', blocked_by: [] }],
    });
    await callOk(ctx, 'add_comment', { task_id: 'TRAB-1', text: 'Listo para publicar' });
    const events = await eventsFor(db, [parent.id]);
    expect(events.find((e) => e.kind === 'comment')).toMatchObject({ via: 'mcp:Claude' });
    expect(await callOk(ctx, 'set_parent', { task_id: 'TRAB-3', parent: null })).toMatchObject({ parent_id: null });
  });

  it('list_tasks filtra por estado, listas para arrancar y bloqueadas', async () => {
    await callOk(ctx, 'create_task', { title: 'A' });
    await callOk(ctx, 'create_task', { title: 'B', state: 'in_progress' });
    await callOk(ctx, 'link_tasks', { task_id: 'BAND-1', other: 'BAND-2', kind: 'blocked_by' });
    const titles = async (args: Record<string, unknown>) =>
      (await callOk(ctx, 'list_tasks', args)).tasks.map((t: { title: string }) => t.title);
    expect(await titles({ states: ['in_progress'] })).toEqual(['B']);
    expect(await titles({ ready: true })).toEqual(['B']);
    expect(await titles({ blocked: true })).toEqual(['A']);
  });
});
