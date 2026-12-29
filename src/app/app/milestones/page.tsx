import { todayIn } from '@/core/dates';
import { listMilestones } from '@/core/saved-views';
import { listTasks } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { PageFrame } from '@/components/pages/page-frame';
import { MilestoneBoard, NewMilestoneButton } from '@/components/pages/milestone-board';

export default async function MilestonesPage() {
  const user = await requireUser();
  const db = await getDb();
  const milestones = await listMilestones(db, user.id);
  const withTasks = await Promise.all(milestones.map(async (m) => ({
    ...m,
    tasks: (await listTasks(db, user.id, { milestoneId: m.id, includeCompleted: true, limit: 60 }))
      .map((t) => ({ id: t.id, shortId: t.shortId, title: t.title, state: t.state, dueDate: t.dueDate })),
  })));
  const today = todayIn(user.timezone);
  const late = milestones.filter((m) => m.dueDate && m.dueDate < today && m.progress < 100).length;
  return (
    <PageFrame
      title="Hitos" meta="Entregas con fecha que juntan tareas de cualquier lista"
      actions={<NewMilestoneButton />}
      stats={late ? [{ label: late === 1 ? '1 atrasado' : `${late} atrasados`, late: true }] : []}
    >
      <MilestoneBoard milestones={withTasks} today={today} />
    </PageFrame>
  );
}
