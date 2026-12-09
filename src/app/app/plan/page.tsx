import { addDays, dayOfWeek, todayIn } from '@/core/dates';
import { listMilestones } from '@/core/saved-views';
import { listTasks } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { getLists } from '@/lib/data';
import { localDate, stepsOf } from '@/lib/format';
import { PageFrame } from '@/components/pages/page-frame';
import { PlanGrid, type PlanRow } from '@/components/pages/plan';
import { WeekCalendar } from '@/components/pages/week-calendar';

const WEEKS = 4;
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Plan: línea de tiempo (4 semanas), calendario (semana) e hitos en una sola vista, con el mismo ancho que el resto. */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ m?: string; w?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const week = sp.m === 'semana';
  const offset = Math.max(-52, Math.min(52, Number.parseInt(sp.w ?? '0', 10) || 0));
  const today = todayIn(user.timezone);
  const monday = addDays(today, -((dayOfWeek(today) + 6) % 7));
  const modes = [
    { key: 'semana', label: 'Semana', href: '/app/plan?m=semana' },
    { key: '4s', label: '4 semanas', href: '/app/plan' },
  ];

  if (week) {
    const from = addDays(monday, offset * 7);
    const to = addDays(from, 6);
    const [tasks, lists] = await Promise.all([
      listTasks(db, user.id, { dueAfter: from, dueBefore: to, includeCompleted: true, limit: 400 }),
      getLists(user.id),
    ]);
    const colors = new Map(lists.map((l) => [l.id, l.color]));
    const pending = tasks.filter((t) => t.status === 'pending').length;
    return (
      <PageFrame title="Plan" meta={`${dm(from)} → ${dm(to)}`} stats={[{ label: `${pending} pendiente${pending === 1 ? '' : 's'}` }]} modes={modes} mode="semana">
        <WeekCalendar
          monday={from} today={today} offset={offset}
          tasks={tasks.map((t) => ({
            id: t.id, shortId: t.shortId, title: t.title, dueDate: t.dueDate!, dueTime: t.dueTime, done: t.status === 'completed',
            priority: t.priority, color: colors.get(t.listId) ?? null, parent: t.childCount > 0, progress: t.progress,
          }))}
        />
      </PageFrame>
    );
  }

  const start = addDays(monday, offset * 7);
  const end = addDays(start, WEEKS * 7 - 1);
  const [tasks, milestones] = await Promise.all([listTasks(db, user.id, { limit: 500 }), listMilestones(db, user.id)]);
  const rows: PlanRow[] = tasks
    .map((t) => ({ t, steps: stepsOf(t) }))
    .filter(({ t, steps }) => steps.total > 0 && !t.parentId)
    .map(({ t, steps }) => {
      const begin = t.plannedFor ?? localDate(t.createdAt, user.timezone);
      const finish = t.dueDate ?? t.childLatestDue ?? addDays(begin, 13);
      const other = t.assignee && t.assignee.id !== user.id ? t.assignee.name || t.assignee.email.split('@')[0] : null;
      return {
        id: t.id, shortId: t.shortId, title: t.title, start: begin < finish ? begin : finish, end: finish,
        done: steps.done, total: steps.total, blocked: t.blockedBy.length > 0, who: other,
      };
    })
    .filter((r) => r.end >= start && r.start <= end)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const dated = milestones.filter((m) => m.dueDate).map((m) => ({ id: m.id, name: m.name, dueDate: m.dueDate! }));
  const visible = dated.filter((m) => m.dueDate >= start && m.dueDate <= end).length;
  return (
    <PageFrame
      title="Plan" meta={`${dm(start)} → ${dm(end)}`} modes={modes} mode="4s"
      stats={[
        { label: `${rows.length} tarea${rows.length === 1 ? '' : 's'} con pasos` },
        { label: `${visible} hito${visible === 1 ? '' : 's'}` },
      ]}
    >
      <PlanGrid start={start} weeks={WEEKS} today={today} offset={offset} rows={rows} milestones={dated} />
    </PageFrame>
  );
}
