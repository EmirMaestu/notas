'use client';

import Link from 'next/link';
import { useState } from 'react';
import { addDays } from '@/core/dates';
import { updateTaskAction } from '@/app/app/actions';
import { PriorityGlyph } from '../issues/status';
import { useToast } from '../toast';

interface CalTask {
  id: string; shortId: string; title: string; dueDate: string; dueTime: string | null; done: boolean; priority: number;
  color: string | null; parent: boolean; progress: number | null;
}

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DRAG = 'application/x-notas-cal';

/** Semana en 7 columnas; arrastrar una tarea a otro día le cambia la fecha. */
export function WeekCalendar({ monday, today, offset, tasks }: { monday: string; today: string; offset: number; tasks: CalTask[] }) {
  const toast = useToast();
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [over, setOver] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const dateOf = (t: CalTask) => moved[t.id] ?? t.dueDate;

  async function move(id: string, day: string) {
    const task = tasks.find((t) => t.id === id);
    if (!task || dateOf(task) === day) return;
    setMoved((m) => ({ ...m, [id]: day }));
    const r = await updateTaskAction(id, { dueDate: day }).catch(() => null);
    if (!r?.ok) {
      setMoved((m) => { const n = { ...m }; delete n[id]; return n; });
      toast({ tone: 'error', message: r && !r.ok ? r.error : 'No se pudo mover' });
    }
  }

  const nav = 'grid h-6 w-6 place-items-center rounded-full font-mono text-[12px] text-muted transition-colors hover:bg-hover hover:text-fg';
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <div className="grid min-w-[640px] grid-cols-7 border border-fg">
          {days.map((day, i) => {
            const items = tasks.filter((t) => dateOf(t) === day).sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
            const isToday = day === today;
            return (
              <section
                key={day} aria-label={`${DAYS[i]} ${day.slice(8, 10)}`}
                onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(day); } }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData(DRAG); if (id) { e.preventDefault(); void move(id, day); } }}
                className={`relative flex min-h-[360px] flex-col border-l border-line first:border-l-0 transition-colors ${isToday ? 'bg-hover' : ''} ${over === day ? 'bg-hover outline-2 -outline-offset-4 outline-dashed outline-fg' : ''}`}
              >
                {isToday && <span aria-hidden="true" className="plan-today absolute inset-y-0 left-0 w-0.5 bg-neon" />}
                <h2 className="flex h-[31px] items-center justify-between border-b border-fg px-2.5">
                  <span className="meta-10 font-bold">{DAYS[i]}</span>
                  <span className={`font-display text-[18px] font-bold leading-none ${isToday ? 'bg-neon px-1 text-ink' : ''}`}>{day.slice(8, 10)}</span>
                </h2>
                <div className="flex flex-col">
                  {items.map((t, n) => (
                    <Link
                      key={t.id} href={`/app/t/${t.id}`} draggable
                      onDragStart={(e) => e.dataTransfer.setData(DRAG, t.id)}
                      className={`stagger flex flex-col gap-1 border-b border-line-soft px-2.5 py-2 text-[12.5px] leading-snug transition-colors hover:bg-hover ${t.done ? 'text-muted' : ''}`}
                      style={{ '--i': n + i } as React.CSSProperties}
                    >
                      <span className="flex items-start gap-1.5">
                        <span aria-hidden="true" className="mt-[5px] h-[7px] w-[7px] shrink-0" style={{ background: t.color ?? 'var(--muted)' }} />
                        <span className={`min-w-0 ${t.done ? 'line-through' : ''}`}>{t.title}</span>
                      </span>
                      <span className="meta-10 flex items-center gap-1.5 pl-[13px] text-muted">
                        {t.dueTime && <span>{t.dueTime}</span>}
                        <span>{t.shortId}</span>
                        <span className="ml-auto"><PriorityGlyph priority={t.priority} /></span>
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <nav aria-label="Semanas" className="flex items-center gap-1">
        <Link href={`/app/plan?m=semana&w=${offset - 1}`} aria-label="Semana anterior" className={nav}>‹</Link>
        {offset !== 0 && <Link href="/app/plan?m=semana" className="meta-10 px-1.5 text-muted hover:text-fg">Esta semana</Link>}
        <Link href={`/app/plan?m=semana&w=${offset + 1}`} aria-label="Semana siguiente" className={nav}>›</Link>
        <span className="meta-10 ml-3 text-muted">Arrastrá una tarea a otro día para cambiarle la fecha.</span>
      </nav>
    </div>
  );
}
