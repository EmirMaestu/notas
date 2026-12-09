import { addDays, todayIn } from '@/core/dates';
import { listMilestones } from '@/core/saved-views';
import { listTasks, type TaskWithDetails } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { getLists } from '@/lib/data';
import { PageFrame } from '@/components/pages/page-frame';
import { ReviewClose, ReviewSteps, ReviewTabs, type ReviewStep, type ReviewTask } from '@/components/pages/review';

/** Semana ISO del día (para «[ semana 50 ]»). */
function isoWeek(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}

/**
 * Revisión semanal: un paso por pantalla (vencidas, bloqueadas, en curso, importantes sin fecha y cierre).
 * Los pasos vacíos se marcan solos y no ocupan lugar.
 */
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const today = todayIn(user.timezone);
  const weekAgo = Date.now() - 7 * 864e5;
  const [overdue, blocked, active, undated, done, milestones, lists] = await Promise.all([
    listTasks(db, user.id, { dueBefore: addDays(today, -1), limit: 200 }),
    listTasks(db, user.id, { blocked: true, limit: 200 }),
    listTasks(db, user.id, { states: ['in_progress', 'in_review'], limit: 200 }),
    listTasks(db, user.id, { noDue: true, minPriority: 3, limit: 200 }),
    listTasks(db, user.id, { view: 'completed', limit: 300 }),
    listMilestones(db, user.id),
    getLists(user.id),
  ]);
  const listName = new Map(lists.map((l) => [l.id, l.name]));
  const pick = (t: TaskWithDetails): ReviewTask => ({
    id: t.id, shortId: t.shortId, title: t.title, dueDate: t.dueDate, priority: t.priority,
    list: listName.get(t.listId) ?? '', waitingOn: t.blockedBy.map((b) => b.shortId),
  });
  const byPriority = (a: TaskWithDetails, b: TaskWithDetails) => b.priority - a.priority || a.title.localeCompare(b.title);

  const steps: ReviewStep[] = [
    { key: 'vencidas', label: 'Vencidas', heading: 'Vencidas: reprogramalas o cerralas', tasks: overdue.map(pick) },
    { key: 'bloqueadas', label: 'Bloqueadas', heading: 'Bloqueadas: ¿sigue en pie lo que esperan?', tasks: blocked.sort(byPriority).map(pick) },
    { key: 'en-curso', label: 'En curso', heading: 'En curso: ¿avanzaron esta semana?', tasks: active.sort(byPriority).map(pick) },
    { key: 'sin-fecha', label: 'Sin fecha', heading: 'Importantes sin fecha: dales un día', tasks: undated.sort(byPriority).map(pick) },
  ];
  const firstPending = steps.findIndex((s) => s.tasks.length > 0);
  const requested = Number.parseInt((await searchParams).s ?? '', 10);
  const current = requested >= 1 && requested <= 5 ? requested : firstPending === -1 ? 5 : firstPending + 1;
  const doneWeek = done.filter((t) => t.completedAt && t.completedAt.getTime() >= weekAgo).length;
  const soon = milestones
    .filter((m) => m.dueDate && m.dueDate <= addDays(today, 14) && m.progress < 100)
    .map((m) => ({ id: m.id, name: m.name, dueDate: m.dueDate!, progress: m.progress }));

  // El siguiente paso con algo para revisar (los vacíos se saltean).
  const nextIndex = steps.findIndex((s, i) => i + 1 > current && s.tasks.length > 0);
  const next = nextIndex === -1 ? 5 : nextIndex + 1;
  const step = current <= 4 ? steps[current - 1] : null;

  return (
    <PageFrame
      title="Revisión" meta={`semana ${isoWeek(today)}`}
      stats={[{ label: `paso ${current} de 5` }, { label: `${doneWeek} hecha${doneWeek === 1 ? '' : 's'} en 7 días` }]}
    >
      <ReviewTabs steps={steps} current={current} />
      {step ? (
        <ReviewSteps
          key={step.key} step={step} today={today}
          next={{ href: `/app/review?s=${next}`, label: next === 5 ? 'Cierre' : steps[next - 1].label }}
        />
      ) : (
        <ReviewClose
          week={isoWeek(today)} today={today} city={(user.timezone.split('/').pop() ?? '').replace(/_/g, ' ')} doneWeek={doneWeek} milestones={soon}
          left={{ overdue: overdue.length, blocked: blocked.length, active: active.length, undated: undated.length }}
        />
      )}
    </PageFrame>
  );
}
