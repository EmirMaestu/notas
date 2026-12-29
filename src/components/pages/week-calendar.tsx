'use client';

import Link from 'next/link';
import { useState } from 'react';
import { addDays } from '@/core/dates';
import { formatRange } from '@/lib/format';
import { updateTaskAction } from '@/app/app/actions';
import { EmojiText } from '../icons';
import { PriorityFlag } from '../issues/status';
import { useToast } from '../toast';
import { SAVE_ERROR } from '../workspace-context';
import { PeriodNav } from './page-frame';

interface CalTask {
  id: string; shortId: string; title: string; dueDate: string; dueTime: string | null; done: boolean; priority: number;
  color: string | null; parent: boolean; progress: number | null;
}

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const LONG = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DRAG = 'application/x-notas-cal';

/** La semana: siete columnas en escritorio (arrastrar una tarea a otro día le cambia la fecha) y agenda por día en celular. */
export function WeekCalendar({ monday, today, offset, tasks }: { monday: string; today: string; offset: number; tasks: CalTask[] }) {
  const toast = useToast();
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [over, setOver] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const dateOf = (t: CalTask) => moved[t.id] ?? t.dueDate;
  const itemsOf = (day: string) => tasks.filter((t) => dateOf(t) === day).sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));

  async function move(id: string, day: string) {
    const task = tasks.find((t) => t.id === id);
    if (!task || dateOf(task) === day) return;
    setMoved((m) => ({ ...m, [id]: day }));
    const r = await updateTaskAction(id, { dueDate: day }).catch(() => null);
    if (!r?.ok) {
      setMoved((m) => { const n = { ...m }; delete n[id]; return n; });
      toast({ tone: 'error', message: r?.error ?? SAVE_ERROR });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodNav
          label={formatRange(monday, addDays(monday, 6), today)} prev={`/app/plan?m=semana&w=${offset - 1}`} next={`/app/plan?m=semana&w=${offset + 1}`}
          prevLabel="Semana anterior" nextLabel="Semana siguiente" home={offset !== 0 ? { href: '/app/plan?m=semana', label: 'Esta semana' } : undefined}
        />
        <p className="text-body text-muted max-lg:hidden">Arrastrá una tarea a otro día para cambiarle la fecha.</p>
      </div>

      {/* Celular y tablet: agenda, un día debajo del otro. */}
      <div className="flex flex-col gap-5 lg:hidden">
        {days.map((day, i) => {
          const items = itemsOf(day);
          const isToday = day === today;
          return (
            <section key={day} aria-label={`${LONG[i]} ${Number(day.slice(8, 10))}`}>
              <h2 className={`flex items-center gap-2 text-body-lg font-semibold ${items.length === 0 && !isToday ? 'text-muted' : ''}`}>
                {LONG[i]} {Number(day.slice(8, 10))}
                {isToday && <span className="pui-badge pui-badge--ink pui-badge--sm">Hoy</span>}
              </h2>
              {items.length === 0 ? <p className="mt-0.5 text-body text-muted">Sin tareas</p> : (
                <ul className="-mx-3 mt-0.5">
                  {items.map((t) => (
                    <li key={t.id}>
                      <Link href={`/app/t/${t.id}`} className="row">
                        <span aria-hidden="true" className="pui-swatch" style={{ backgroundColor: t.color ?? undefined }} />
                        <span className={`min-w-0 flex-1 text-body-lg font-medium ${t.done ? 'text-muted line-through' : ''}`}><EmojiText>{t.title}</EmojiText></span>
                        <PriorityFlag priority={t.priority} />
                        {t.dueTime && <span className="shrink-0 text-body text-muted">{t.dueTime}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* Escritorio: siete columnas. */}
      <div className="grid grid-cols-7 gap-2 max-lg:hidden">
        {days.map((day, i) => {
          const isToday = day === today;
          return (
            <section
              key={day} aria-label={`${LONG[i]} ${Number(day.slice(8, 10))}`}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(day); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData(DRAG); if (id) { e.preventDefault(); void move(id, day); } }}
              className={`flex min-h-[26rem] min-w-0 flex-col rounded-card p-1.5 transition-colors ${over === day ? 'bg-tint outline-2 -outline-offset-2 outline-accent' : 'bg-sunken'}`}
            >
              <h2 className="flex items-center gap-1.5 px-1.5 pb-2 pt-1 text-body text-soft">
                {DAYS[i]}
                <span className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-label ${isToday ? 'bg-strong text-strong-fg' : 'text-fg'}`}>{Number(day.slice(8, 10))}</span>
                {isToday && <span className="sr-only">Hoy</span>}
              </h2>
              <div className="flex flex-col gap-1.5">
                {itemsOf(day).map((t, n) => (
                  <Link
                    key={t.id} href={`/app/t/${t.id}`} draggable title={t.title}
                    onDragStart={(e) => { e.dataTransfer.setData(DRAG, t.id); e.dataTransfer.effectAllowed = 'move'; }}
                    className={`board-card stagger p-2! text-body ${t.done ? 'text-muted' : ''}`} style={{ '--i': n + i } as React.CSSProperties}
                  >
                    <span className={`line-clamp-4 font-medium [overflow-wrap:anywhere] ${t.done ? 'line-through' : ''}`}><EmojiText>{t.title}</EmojiText></span>
                    <span className="mt-1.5 flex min-h-4 items-center gap-1.5 text-tiny text-muted">
                      <span aria-hidden="true" className="pui-swatch size-2!" style={{ backgroundColor: t.color ?? undefined }} />
                      {t.dueTime && <span>{t.dueTime}</span>}
                      <span className="ml-auto"><PriorityFlag priority={t.priority} size={13} /></span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
