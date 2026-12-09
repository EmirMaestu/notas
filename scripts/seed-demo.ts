/**
 * Datos de muestra para desarrollo (no usar contra producción): un usuario demo con listas, carpetas,
 * hijas, checklist, bloqueos, hitos y una lista compartida.
 *
 *   PGLITE_DIR=.data/demo npx tsx scripts/seed-demo.ts
 *
 * Entra con demo@notas.local / demo-demo-demo.
 */
import { getDb } from '@/db';
import { addDays, todayIn } from '@/core/dates';
import { createFolder, createList } from '@/core/lists';
import { addListMember } from '@/core/members';
import { createMilestone } from '@/core/saved-views';
import { createTask, linkTasks, setTaskState, completeTask } from '@/core/tasks';
import { createUser } from '@/core/users';

async function main(): Promise<void> {
  if (process.env.DATABASE_URL) throw new Error('seed-demo solo corre contra PGlite local');
  const db = await getDb();
  const tz = 'America/Argentina/Buenos_Aires';
  const me = await createUser(db, { email: 'demo@notas.local', password: 'demo-demo-demo', name: 'Emir', timezone: tz });
  const juan = await createUser(db, { email: 'juanpi@notas.local', password: 'demo-demo-demo', name: 'Juanpi', timezone: tz });
  const today = todayIn(tz);
  const d = (n: number) => addDays(today, n);

  const fEmir = await createFolder(db, me.id, { name: 'Emir' });
  const fWork = await createFolder(db, me.id, { name: 'Work' });
  const fIo = await createFolder(db, me.id, { name: 'IO' });
  await createList(db, me.id, { name: 'Casa', folderId: fEmir.id, color: '#FAB700', key: 'CASA', statesEnabled: false });
  const masc = await createList(db, me.id, { name: 'Mas connect', folderId: fWork.id, color: '#FAB700', key: 'MASC' });
  const general = await createList(db, me.id, { name: 'General', folderId: fIo.id, color: '#5B8DEF', key: 'GENE' });
  const impe = await createList(db, me.id, { name: 'Impersonation', folderId: fIo.id, key: 'IMPE' });
  const login = await createList(db, me.id, { name: 'Login', folderId: fIo.id, key: 'LOGI' });
  const shared = await createList(db, me.id, { name: 'Juanpi y Emir', color: '#2F7F8A', key: 'JUAN' });
  await createList(db, me.id, { name: 'Ideas-Charlas', key: 'IDEA' });
  await addListMember(db, me.id, shared.id, juan.email);

  const m1 = await createMilestone(db, me.id, { name: 'Canary en prod', dueDate: d(9) });
  await createMilestone(db, me.id, { name: 'Demo', dueDate: d(21) });

  const mr = await createTask(db, me.id, {
    listId: impe.id, title: 'Revisar y mergear MR !68 del menú de usuario en auth-ui (Canary)', priority: 3, dueDate: d(12),
    tags: ['claude', 'mr'], milestoneId: m1.id, createdVia: 'mcp:Claude',
    description: 'MR abierto el 19/11: https://gitlab.com/shelbyville/core/auth-ui/-/merge_requests/68\nRama 0076759/user-menu-component → main, dos commits.',
    subtasks: [
      { title: 'Backend real, falta: la renovación de sesión' }, { title: 'Más adelante: hosts con más de 200 accesos' },
      { title: 'Probar en Canary', done: true }, { title: 'Revisar estilos', done: true }, { title: 'Pedir review', done: true },
    ],
  });
  await setTaskState(db, me.id, mr.id, 'in_progress');
  const child = await createTask(db, me.id, { parentId: mr.id, title: 'Repetir la consulta con una Impersonation', priority: 3 });
  await setTaskState(db, me.id, child.id, 'in_progress');
  const c2 = await createTask(db, me.id, { parentId: mr.id, title: 'Corregir renovación de token' });
  await completeTask(db, me.id, c2.id);

  await createTask(db, me.id, { listId: impe.id, title: 'Conectar el menú de usuario de auth-ui en el navbar de Canary', priority: 3, dueDate: today, tags: ['claude', 'todo'] });
  await createTask(db, me.id, { listId: impe.id, title: 'Definir Mis productos en el menú de usuario', priority: 3, dueDate: today, tags: ['claude', 'pregunta'] });
  await createTask(db, me.id, { listId: impe.id, title: 'Definir qué pasa después de Start Session, Salir y Cerrar', priority: 3, tags: ['claude', 'pregunta'] });
  await createTask(db, me.id, { listId: impe.id, title: 'Arreglar tests que fallan en main de auth-ui', priority: 3, tags: ['bug'] });
  await createTask(db, me.id, { listId: impe.id, title: 'Investigar por qué brandine canary en modo dev se cuelga', priority: 3, tags: ['bug'] });
  await createTask(db, me.id, { listId: impe.id, title: 'Decidir si se retoma el layout de Impersonation en Admin', priority: 1 });
  const ask = await createTask(db, me.id, { listId: login.id, title: 'Meet con backend: llevar las preguntas y anotar acuerdos', priority: 5, dueDate: d(-1) });
  const b1 = await createTask(db, me.id, { listId: impe.id, title: 'Preguntar a backend por cuentas con consultas cifradas', priority: 3 });
  await linkTasks(db, me.id, ask.id, b1.id, 'blocks');
  const done1 = await createTask(db, me.id, { listId: impe.id, title: 'Subir al MR !68 la corrección que restaura la renovación' });
  await completeTask(db, me.id, done1.id);
  await createTask(db, me.id, { listId: (await createList(db, me.id, { name: 'Super', key: 'SUPE', statesEnabled: false })).id, title: 'Comprar café', dueDate: d(2) });
  await createTask(db, me.id, { listId: general.id, title: 'Fecha Almac. en Detalle: usar _lastUpdate', priority: 3, dueDate: d(-2) });
  await createTask(db, me.id, { listId: shared.id, title: 'Organización Proyectos', priority: 5, dueDate: today, tags: ['pulsar'] });
  const comp = await createTask(db, me.id, { listId: shared.id, title: 'Comenzar a desarrollar componentes en la librería', priority: 5, assigneeId: juan.id, dueDate: d(12) });
  await setTaskState(db, me.id, comp.id, 'in_progress');
  for (const title of ['Botón', 'Campo de texto', 'Selector de fecha']) await createTask(db, me.id, { parentId: comp.id, title });
  const prep = await createTask(db, me.id, {
    listId: login.id, title: 'Login: preguntas a backend', priority: 3, dueDate: d(16),
    subtasks: Array.from({ length: 10 }, (_, i) => ({ title: `Pregunta ${i + 1}` })),
  });
  await linkTasks(db, me.id, ask.id, prep.id, 'blocks');
  const backend = await createTask(db, me.id, { listId: masc.id, title: 'Backend: exponer la hora del servidor', priority: 1 });
  const unit = await createTask(db, me.id, { listId: masc.id, title: 'Estado de la unidad: calcular contra la hora actual', priority: 3, dueDate: today });
  await linkTasks(db, me.id, backend.id, unit.id, 'blocks');
  await createTask(db, me.id, { listId: masc.id, title: 'Revisar textos del onboarding', priority: 3, dueDate: d(-3) });
  await createTask(db, me.id, { title: 'Llamar al plomero', dueDate: d(1) });
  await createTask(db, me.id, { title: 'Leer el paper de CRDTs' });
  console.log('Listo: demo@notas.local / demo-demo-demo');
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
