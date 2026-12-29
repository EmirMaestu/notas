'use client';

import { CalendarRange, Flag, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { addDays } from '@/core/dates';
import { formatDayMonth, formatRange } from '@/lib/format';
import { EmojiText } from '../icons';
import { EmptyState } from '../empty-state';
import { ProgressBar } from '../issues/status';
import { button } from '../ui';
import { MilestoneDialog } from './milestone-dialog';
import { PeriodNav } from './page-frame';

export interface PlanRow {
  id: string; shortId: string; title: string; start: string; end: string;
  done: number; total: number; blocked: boolean; who: string | null;
}
export interface PlanMilestone { id: string; name: string; dueDate: string }

const DAY = 864e5;
const NAME_COL = 240;
const LANE = 32;
const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** Ubica cada hito en el primer renglón donde su nombre no pisa al anterior (ancho estimado sobre el mínimo del gráfico). */
function placeMilestones(items: { m: PlanMilestone; at: number }[]) {
  const lanes: number[] = [];
  return items.map(({ m, at }) => {
    const width = ((m.name.length * 7.5 + 76) / 560) * 100;
    const flip = at + width > 100;
    const from = flip ? at - width : at;
    let lane = lanes.findIndex((end) => from >= end);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = flip ? at + 2 : at + width;
    return { m, at, flip, lane };
  });
}

/**
 * Plan en 4 semanas: una fila por tarea con pasos, con una barra de su inicio a su fecha que se llena con lo hecho.
 * Los hitos van arriba y una línea marca hoy. En celular, lo mismo en lista.
 */
export function PlanGrid({
  start, weeks, today, offset, rows, milestones,
}: { start: string; weeks: number; today: string; offset: number; rows: PlanRow[]; milestones: PlanMilestone[] }) {
  const [adding, setAdding] = useState(false);
  const days = weeks * 7;
  const end = addDays(start, days - 1);
  const pct = (iso: string) => (diff(start, iso) / days) * 100;
  const inRange = (iso: string) => iso >= start && iso <= end;
  const visible = milestones.filter((m) => inRange(m.dueDate)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const placed = placeMilestones(visible.map((m) => ({ m, at: pct(m.dueDate) + 50 / days })));
  const laneCount = Math.max(1, ...placed.map((p) => p.lane + 1));
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDays(start, i * 7));
  const columns = { gridTemplateColumns: `${NAME_COL}px minmax(0,1fr)` };
  const status = (r: PlanRow) => (r.blocked ? 'Bloqueada' : r.who);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodNav
          label={formatRange(start, end, today)} prev={`/app/plan?w=${offset - 1}`} next={`/app/plan?w=${offset + 1}`}
          prevLabel="Una semana antes" nextLabel="Una semana después" home={offset !== 0 ? { href: '/app/plan', label: 'Volver a hoy' } : undefined}
        />
        <button type="button" onClick={() => setAdding(true)} className={button('secondary', 'md', 'max-sm:size-11 max-sm:p-0!')}>
          <Plus aria-hidden="true" />
          <span className="max-sm:sr-only">Nuevo hito</span>
        </button>
      </div>

      {rows.length === 0 && visible.length === 0 ? (
        <EmptyState icon={<CalendarRange />} title="Nada en estas semanas">
          Acá aparecen las tareas que tienen pasos, desde que empiezan hasta su fecha, y tus hitos.
        </EmptyState>
      ) : (
        <>
          {/* Celular: hitos y tareas en lista, con las fechas escritas. */}
          <div className="flex flex-col gap-6 sm:hidden">
            {visible.length > 0 && (
              <section>
                <h2 className="mb-1 text-heading">Hitos</h2>
                <ul className="-mx-3">
                  {visible.map((m) => (
                    <li key={m.id}>
                      <Link href="/app/milestones" className="row">
                        <Flag size={20} aria-hidden="true" className="shrink-0 text-accent" />
                        <span className="min-w-0 flex-1 text-body-lg font-medium">{m.name}</span>
                        <span className="shrink-0 text-body text-muted">{formatDayMonth(m.dueDate)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {rows.length > 0 && (
              <section>
                <h2 className="mb-1 text-heading">Tareas con pasos</h2>
                <ul className="-mx-3">
                  {rows.map((r) => (
                    <li key={r.id}>
                      <Link href={`/app/t/${r.id}`} className="row flex-col! items-stretch! gap-2! py-3!">
                        <span className="text-body-lg font-medium"><EmojiText>{r.title}</EmojiText></span>
                        <ProgressBar value={r.total ? (r.done / r.total) * 100 : 0} />
                        <span className="flex flex-wrap justify-between gap-x-3 text-body text-muted">
                          <span>{formatRange(r.start, r.end, today)}</span>
                          <span>
                            {r.done} de {r.total} pasos
                            {status(r) && <span className={r.blocked ? 'font-semibold text-danger' : ''}> · {status(r)}</span>}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Desde tablet: línea de tiempo. */}
          <div className="overflow-x-auto rounded-card border border-line bg-surface max-sm:hidden" role="region" aria-label="Línea de tiempo" tabIndex={0}>
            <div className="relative min-w-[800px]">
              <div className="grid h-12 border-b border-line bg-sunken" style={columns}>
                <span className="flex items-center px-4 text-label text-soft">Tarea</span>
                <div className="grid" style={{ gridTemplateColumns: `repeat(${weeks},1fr)` }}>
                  {weekStarts.map((w) => {
                    const current = today >= w && today <= addDays(w, 6);
                    return (
                      <span key={w} className={`flex items-center border-l border-line px-3 text-body ${current ? 'font-semibold text-fg' : 'text-soft'}`}>
                        {formatRange(w, addDays(w, 6), w)}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="grid border-b border-line" style={columns}>
                <span className="flex items-center px-4 text-label text-soft">Hitos</span>
                <div className="relative" style={{ height: laneCount * LANE + 16 }}>
                  {placed.length === 0 && <span className="absolute inset-0 flex items-center px-3 text-body text-muted">Ninguno en estas semanas</span>}
                  {placed.map(({ m, at, flip, lane }) => (
                    <Link
                      key={m.id} href="/app/milestones"
                      className={`absolute flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-1 text-body hover:underline ${flip ? 'flex-row-reverse' : ''}`}
                      style={{ left: `${at}%`, top: 8 + lane * LANE, transform: flip ? 'translateX(calc(-100% + 14px))' : 'translateX(-14px)' }}
                    >
                      <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-strong text-strong-fg"><Flag size={11} strokeWidth={2.6} /></span>
                      <span className="font-semibold">{m.name}</span>
                      <span className="text-muted">{formatDayMonth(m.dueDate)}</span>
                    </Link>
                  ))}
                </div>
              </div>

              {rows.length === 0 && <p className="px-4 py-6 text-body text-muted">No hay tareas con pasos en estas semanas.</p>}
              {rows.map((r, i) => {
                const left = clamp(pct(r.start));
                const width = Math.max(2, clamp(pct(addDays(r.end, 1))) - left);
                const progress = r.total ? (r.done / r.total) * 100 : 0;
                return (
                  <div key={r.id} className="group relative grid min-h-16 border-b border-line transition-colors last:border-b-0 hover:bg-hover" style={columns}>
                    <Link href={`/app/t/${r.id}`} className="flex min-w-0 flex-col justify-center px-4 py-2 after:absolute after:inset-0 after:content-['']">
                      <span className="truncate text-body-lg font-medium"><EmojiText>{r.title}</EmojiText></span>
                      <span className="truncate text-body text-muted">
                        {r.done} de {r.total} pasos
                        {status(r) && <span className={r.blocked ? 'font-semibold text-danger' : ''}> · {status(r)}</span>}
                        <span className="sr-only">, {formatRange(r.start, r.end, today)}</span>
                      </span>
                    </Link>
                    <div aria-hidden="true" className="relative">
                      <span
                        title={formatRange(r.start, r.end, today)}
                        className={`stagger absolute top-1/2 -mt-2.5 h-5 overflow-hidden rounded-full ${r.blocked ? 'bg-danger-bg' : 'bg-tint'}`}
                        style={{ left: `${left}%`, width: `${width}%`, '--i': i } as React.CSSProperties}
                      >
                        {progress > 0 && <span className={`absolute inset-y-0 left-0 rounded-full ${r.blocked ? 'bg-danger' : 'bg-strong'}`} style={{ width: `${progress}%` }} />}
                      </span>
                    </div>
                  </div>
                );
              })}

              {inRange(today) && (
                <span
                  aria-hidden="true" className="pointer-events-none absolute bottom-0 top-12 w-0.5 -translate-x-1/2 bg-accent"
                  style={{ left: `calc(${NAME_COL}px + (100% - ${NAME_COL}px) * ${(pct(today) + 50 / days) / 100})` }}
                >
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-strong px-2 text-tiny font-semibold text-strong-fg">Hoy</span>
                </span>
              )}
            </div>
          </div>
        </>
      )}
      {adding && <MilestoneDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
