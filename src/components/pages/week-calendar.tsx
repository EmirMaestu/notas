'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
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

  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Semanas" className="flex items-center gap-2">
        <Link href={`/app/calendar?w=${offset - 1}`} aria-label="Semana anterior" className="grid h-8 w-8 place-items-center rounded-full border border-fg hover:bg-hover"><ChevronLeft size={15} aria-hidden="true" /></Link>
        <Link href="/app/calendar" className="inline-flex h-8 items-center rounded-full border border-fg px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] hover:bg-hover">Esta semana</Link>
        <Link href={`/app/calendar?w=${offset + 1}`} aria-label="Semana siguiente" className="grid h-8 w-8 place-items-center rounded-full border border-fg hover:bg-hover"><ChevronRight size={15} aria-hidden="true" /></Link>
      </nav>
      <div className="grid grid-cols-1 border-l border-t border-fg sm:grid-cols-7">
        {days.map((day, i) => {
          const items = tasks.filter((t) => dateOf(t) === day).sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
          const isToday = day === today;
          return (
            <section
              key={day} aria-label={`${DAYS[i]} ${day.slice(8, 10)}`}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(day); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData(DRAG); if (id) { e.preventDefault(); void move(id, day); } }}
              className={`flex min-h-[180px] flex-col gap-1.5 border-b border-r border-fg p-2 sm:min-h-[420px] ${isToday ? 'bg-ficha' : 'bg-surface'} ${over === day ? 'outline-2 -outline-offset-4 outline-dashed outline-fg' : ''}`}
            >
              <h2 className="flex items-baseline justify-between pb-1">
                <span className="patio-meta text-muted">{DAYS[i]}</span>
                <span className={`font-display text-[26px] font-extrabold leading-none ${isToday ? 'bg-neon px-1 text-ink' : ''}`}>{day.slice(8, 10)}</span>
              </h2>
              {items.map((t) => (
                <Link
                  key={t.id} href={`/app/t/${t.id}`} draggable
                  onDragStart={(e) => e.dataTransfer.setData(DRAG, t.id)}
                  className={`flex flex-col gap-1 border border-fg bg-bg px-2 py-1.5 text-[12.5px] leading-snug shadow-[2px_2px_0_var(--shadow-color)] hover:-translate-y-px ${t.done ? 'opacity-60' : ''}`}
                  style={{ borderLeft: `4px solid ${t.color ?? 'var(--fg)'}` }}
                >
                  <span className={`${t.parent ? 'font-semibold' : ''} ${t.done ? 'line-through' : ''}`}>{t.title}</span>
                  <span className="patio-id flex items-center gap-1.5 text-muted">
                    {t.dueTime && <span>{t.dueTime}</span>}
                    <span>{t.shortId}</span>
                    {t.parent && <span>{t.progress ?? 0}%</span>}
                    <span className="ml-auto"><PriorityGlyph priority={t.priority} /></span>
                  </span>
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
