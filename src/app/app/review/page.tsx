import Link from 'next/link';
import { addDays, todayIn } from '@/core/dates';
import { listMilestones } from '@/core/saved-views';
import { listTasks, type TaskWithDetails } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { PageFrame } from '@/components/pages/page-frame';
import { ReviewSection, type ReviewTask } from '@/components/pages/review';

const pick = (t: TaskWithDetails): ReviewTask => ({
  id: t.id, shortId: t.shortId, title: t.title, dueDate: t.dueDate, state: t.state, priority: t.priority,
  blockedBy: t.blockedBy.map((b) => b.shortId), progress: t.childCount ? t.progress : null,
});

/** Revisión semanal: lo vencido, lo trabado, lo que está en curso, lo importante sin fecha y los hitos cercanos. */
export default async function ReviewPage() {
  const user = await requireUser();
  const db = await getDb();
  const today = todayIn(user.timezone);
  const weekAgo = Date.now() - 7 * 864e5;
  const [overdue, blocked, active, undated, done, milestones] = await Promise.all([
    listTasks(db, user.id, { dueBefore: addDays(today, -1), limit: 100 }),
    listTasks(db, user.id, { blocked: true, limit: 100 }),
    listTasks(db, user.id, { states: ['in_progress', 'in_review'], limit: 100 }),
    listTasks(db, user.id, { noDue: true, minPriority: 3, limit: 100 }),
    listTasks(db, user.id, { view: 'completed', limit: 300 }),
    listMilestones(db, user.id),
  ]);
  const doneWeek = done.filter((t) => t.completedAt && t.completedAt.getTime() >= weekAgo).length;
  const soon = milestones.filter((m) => m.dueDate && m.dueDate <= addDays(today, 14) && m.progress < 100);
  return (
    <PageFrame
      title="Revisión" meta="Semanal · cerrá la semana en 10 minutos"
      stats={[{ label: `${doneWeek} hechas en 7 días` }, ...(overdue.length ? [{ label: `${overdue.length} vencidas`, late: true }] : []), { label: `${blocked.length} bloqueadas` }]}
    >
      <div className="flex flex-col gap-8">
        <ReviewSection index={1} title="Vencidas" hint="Reprogramá, pasalas a hoy o completalas" tasks={overdue.map(pick)} today={today} late />
        <ReviewSection index={2} title="Bloqueadas" hint="¿Sigue en pie lo que esperan?" tasks={blocked.map(pick)} today={today} />
        <ReviewSection index={3} title="En curso" hint="¿Avanzaron esta semana?" tasks={active.map(pick)} today={today} />
        <ReviewSection index={4} title="Importantes sin fecha" hint="Dales un día" tasks={undated.map(pick)} today={today} />
        <section>
          <h2 className="flex items-baseline gap-3 px-1 pb-2">
            <span className="patio-id text-muted">05</span>
            <span className="font-display text-[18px] font-bold uppercase leading-none">Hitos de las próximas 2 semanas</span>
          </h2>
          {soon.length === 0 ? <p className="patio-meta border border-dashed border-line px-4 py-5 text-center text-muted">Nada a la vista</p> : (
            <ul className="flex flex-col border-t border-line">
              {soon.map((m) => (
                <li key={m.id} className="flex items-center gap-3 border-b border-line px-2 py-2.5">
                  <span className="h-2.5 w-2.5 rotate-45 border border-fg bg-amber" aria-hidden="true" />
                  <Link href="/app/milestones" className="min-w-0 flex-1 truncate font-semibold hover:underline">{m.name}</Link>
                  <span className={`patio-id ${m.dueDate! < today ? 'font-bold text-danger' : 'text-muted'}`}>{m.dueDate!.slice(8, 10)}/{m.dueDate!.slice(5, 7)}</span>
                  <span className="patio-id w-12 text-right">{m.progress}%</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageFrame>
  );
}
