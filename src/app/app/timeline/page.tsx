import { addDays, dayOfWeek, todayIn } from '@/core/dates';
import { listMilestones } from '@/core/saved-views';
import { listTasks } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { getLists } from '@/lib/data';
import { localDate } from '@/lib/format';
import { PageFrame } from '@/components/pages/page-frame';
import { Timeline } from '@/components/pages/timeline';

const WEEKS = 10;

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const offset = Math.max(-52, Math.min(52, Number.parseInt((await searchParams).w ?? '0', 10) || 0));
  const today = todayIn(user.timezone);
  const start = addDays(today, -((dayOfWeek(today) + 6) % 7) - 7 + offset * 7);
  const [tasks, milestones, lists] = await Promise.all([listTasks(db, user.id, { limit: 500 }), listMilestones(db, user.id), getLists(user.id)]);
  const parents = tasks.filter((t) => t.childCount > 0);
  const listInfo = new Map(lists.map((l) => [l.id, l]));
  const rows = parents.map((t) => {
    const begin = t.plannedFor ?? localDate(t.createdAt, user.timezone);
    const end = t.dueDate ?? t.childLatestDue ?? addDays(begin, 7);
    return {
      id: t.id, shortId: t.shortId, title: t.title, progress: t.progress ?? 0, start: begin < end ? begin : end, end,
      hasDue: Boolean(t.dueDate ?? t.childLatestDue), late: Boolean(t.dueDate && t.dueDate < today),
      blockedBy: t.blockedBy.map((b) => b.shortId), list: listInfo.get(t.listId)?.name ?? '', color: listInfo.get(t.listId)?.color ?? null,
      stats: t.childStats,
    };
  }).sort((a, b) => a.list.localeCompare(b.list) || a.start.localeCompare(b.start));
  return (
    <PageFrame
      title="Línea de tiempo" meta="Tareas padre por semana, con su progreso y los hitos"
      stats={[{ label: `${rows.length} con hijas` }, { label: `${milestones.length} hitos` }]} wide
    >
      <Timeline
        start={start} weeks={WEEKS} today={today} offset={offset} rows={rows}
        milestones={milestones.filter((m) => m.dueDate).map((m) => ({ id: m.id, name: m.name, dueDate: m.dueDate!, progress: m.progress }))}
      />
    </PageFrame>
  );
}
