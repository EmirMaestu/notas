import { ChevronLeft, ChevronRight, GanttChart, Lock } from 'lucide-react';
import Link from 'next/link';
import { addDays } from '@/core/dates';
import { EmptyState } from '../empty-state';

interface Row {
  id: string; shortId: string; title: string; progress: number; start: string; end: string; hasDue: boolean; late: boolean;
  blockedBy: string[]; list: string; color: string | null; stats: { done: number; active: number; blocked: number; todo: number };
}

const DAY = 864e5;
const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Roadmap: una fila por tarea padre, barra desde que arrancó hasta su fecha (o la de sus hijas), rellena según progreso. */
export function Timeline({
  start, weeks, today, offset, rows, milestones,
}: {
  start: string; weeks: number; today: string; offset: number; rows: Row[];
  milestones: { id: string; name: string; dueDate: string; progress: number }[];
}) {
  const days = weeks * 7;
  const pct = (iso: string) => Math.max(0, Math.min(100, (diff(start, iso) / days) * 100));
  const visibleMs = milestones.filter((m) => diff(start, m.dueDate) >= 0 && diff(start, m.dueDate) < days);
  const todayPct = pct(today);
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Semanas" className="flex items-center gap-2">
        <Link href={`/app/timeline?w=${offset - 4}`} aria-label="Antes" className="grid h-8 w-8 place-items-center rounded-full border border-fg hover:bg-hover"><ChevronLeft size={15} aria-hidden="true" /></Link>
        <Link href="/app/timeline" className="inline-flex h-8 items-center rounded-full border border-fg px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] hover:bg-hover">Hoy</Link>
        <Link href={`/app/timeline?w=${offset + 4}`} aria-label="Después" className="grid h-8 w-8 place-items-center rounded-full border border-fg hover:bg-hover"><ChevronRight size={15} aria-hidden="true" /></Link>
      </nav>
      {rows.length === 0 ? (
        <EmptyState icon={GanttChart} title="Nada que planificar" body="Las tareas con hijas aparecen acá como barras. Arrastrá una tarea sobre otra para hacerla hija." />
      ) : (
        <div className="overflow-x-auto border border-fg bg-surface">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[240px_1fr] border-b border-fg">
              <div className="patio-meta border-r border-fg px-3 py-2 text-muted">Tarea</div>
              <div className="relative grid" style={{ gridTemplateColumns: `repeat(${weeks},1fr)` }}>
                {Array.from({ length: weeks }, (_, i) => addDays(start, i * 7)).map((w) => (
                  <span key={w} className="patio-meta border-l border-line px-1.5 py-2 text-muted first:border-l-0">{w.slice(8, 10)}/{w.slice(5, 7)}</span>
                ))}
                {visibleMs.map((m) => (
                  <span key={m.id} title={`${m.name} · ${m.progress}%`} className="absolute -bottom-1.5 z-10 h-3 w-3 -translate-x-1/2 rotate-45 border border-fg bg-amber" style={{ left: `${pct(m.dueDate)}%` }} />
                ))}
              </div>
            </div>
            {rows.map((r, i) => {
              const showList = i === 0 || rows[i - 1].list !== r.list;
              const left = pct(r.start);
              const width = Math.max(1.2, pct(addDays(r.end, 1)) - left);
              return (
                <div key={r.id}>
                  {showList && <div className="patio-meta border-b border-line bg-ficha px-3 py-1.5 text-muted">{r.list}</div>}
                  <div className="grid grid-cols-[240px_1fr] border-b border-line-soft">
                    <Link href={`/app/t/${r.id}`} className="flex min-w-0 items-center gap-2 border-r border-fg px-3 py-2 hover:bg-hover">
                      <span className="patio-id shrink-0 text-muted">{r.shortId}</span>
                      <span className="truncate text-[13px] font-semibold">{r.title}</span>
                      {r.blockedBy.length > 0 && <Lock size={12} aria-label={`Esperando a ${r.blockedBy.join(', ')}`} className="shrink-0 text-muted" />}
                    </Link>
                    <div className="relative h-10" style={{ backgroundImage: `repeating-linear-gradient(90deg,var(--line-soft) 0 1px,transparent 1px ${100 / weeks}%)` }}>
                      {visibleMs.map((m) => <span key={m.id} aria-hidden="true" className="absolute inset-y-0 w-px bg-amber" style={{ left: `${pct(m.dueDate)}%` }} />)}
                      <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-danger" style={{ left: `${todayPct}%` }} />
                      <Link
                        href={`/app/t/${r.id}`}
                        title={`${r.title} · ${r.progress}% · ${r.start} → ${r.end}${r.blockedBy.length ? ` · espera a ${r.blockedBy.join(', ')}` : ''}`}
                        className={`absolute top-2 flex h-6 items-center overflow-hidden border border-fg bg-bg shadow-[2px_2px_0_var(--shadow-color)] ${r.hasDue ? '' : 'border-dashed'} ${r.late ? 'outline-2 outline-danger' : ''}`}
                        style={{ left: `${left}%`, width: `${width}%` }}
                      >
                        <span className="absolute inset-y-0 left-0 bg-done" style={{ width: `${r.progress}%` }} />
                        <span className="patio-id relative z-10 px-1.5 mix-blend-difference text-white">{r.progress}%</span>
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {visibleMs.length > 0 && (
        <p className="patio-meta flex flex-wrap gap-4 text-muted">
          {visibleMs.map((m) => <span key={m.id} className="flex items-center gap-1.5"><span className="h-2 w-2 rotate-45 border border-fg bg-amber" />{m.name} · {m.dueDate.slice(8, 10)}/{m.dueDate.slice(5, 7)} · {m.progress}%</span>)}
          <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-danger" />Hoy</span>
        </p>
      )}
    </div>
  );
}
