import { addDays, dayOfWeek, todayIn } from '@/core/dates';
import { listTasks } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { getLists } from '@/lib/data';
import { PageFrame } from '@/components/pages/page-frame';
import { WeekCalendar } from '@/components/pages/week-calendar';

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const user = await requireUser();
  const offset = Math.max(-52, Math.min(52, Number.parseInt((await searchParams).w ?? '0', 10) || 0));
  const today = todayIn(user.timezone);
  const monday = addDays(today, -((dayOfWeek(today) + 6) % 7) + offset * 7);
  const sunday = addDays(monday, 6);
  const [tasks, lists] = await Promise.all([
    listTasks(await getDb(), user.id, { dueAfter: monday, dueBefore: sunday, includeCompleted: true, limit: 400 }),
    getLists(user.id),
  ]);
  const colors = new Map(lists.map((l) => [l.id, l.color]));
  const fmt = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return (
    <PageFrame title="Calendario" meta={`Semana ${fmt(monday)} → ${fmt(sunday)}`} stats={[{ label: `${tasks.filter((t) => t.status === 'pending').length} pendientes` }]} wide>
      <WeekCalendar
        monday={monday} today={today} offset={offset}
        tasks={tasks.map((t) => ({
          id: t.id, shortId: t.shortId, title: t.title, dueDate: t.dueDate!, dueTime: t.dueTime, done: t.status === 'completed',
          priority: t.priority, color: colors.get(t.listId) ?? null, parent: t.childCount > 0, progress: t.progress,
        }))}
      />
    </PageFrame>
  );
}
