'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { addDays } from '@/core/dates';
import { saveMilestoneAction } from '@/app/app/actions';
import { EmptyLine } from '../empty-state';
import { useToast } from '../toast';

export interface PlanRow {
  id: string; shortId: string; title: string; start: string; end: string;
  done: number; total: number; blocked: boolean; who: string | null;
}
export interface PlanMilestone { id: string; name: string; dueDate: string }

const DAY = 864e5;
const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Semana ISO (S50). */
function isoWeek(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - firstThursday.getTime()) / DAY - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

function NewMilestone({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        start(async () => {
          const r = await saveMilestoneAction({ name, dueDate: date || null });
          if (!r.ok) { toast({ tone: 'error', message: r.error }); return; }
          toast({ tone: 'ai', message: `Hito «${name.trim()}» creado` });
          onClose();
          router.refresh();
        });
      }}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      className="animate-pop-in absolute left-3 top-[calc(100%+6px)] z-30 flex w-[320px] flex-col gap-2 border border-fg bg-surface p-3 shadow-[5px_5px_0_var(--shadow-color)]"
    >
      <input
        ref={input} value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre del hito" placeholder="Canary en prod"
        className="h-9 border-b border-line bg-transparent text-[14px] outline-none placeholder:text-muted focus:border-fg"
      />
      <div className="flex items-center gap-2">
        <input
          type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Fecha del hito"
          className="h-8 flex-1 rounded-full border border-line bg-transparent px-3 font-mono text-[11px] outline-none focus:border-fg"
        />
        <button type="submit" disabled={pending || !name.trim()} className="patio-btn patio-btn-solid h-8 px-3.5 text-[10px] disabled:opacity-40">
          Crear
        </button>
      </div>
    </form>
  );
}

/**
 * Plan en 4 semanas: una fila por tarea con pasos, barra de su inicio a su fecha rellena según los pasos hechos,
 * hitos arriba como rombos neón y la línea neón de hoy.
 */
export function PlanGrid({
  start, weeks, today, offset, rows, milestones,
}: { start: string; weeks: number; today: string; offset: number; rows: PlanRow[]; milestones: PlanMilestone[] }) {
  const [adding, setAdding] = useState(false);
  const days = weeks * 7;
  const pct = (iso: string) => (diff(start, iso) / days) * 100;
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  const ms = milestones.filter((m) => diff(start, m.dueDate) >= 0 && diff(start, m.dueDate) < days);
  const todayIn = diff(start, today) >= 0 && diff(start, today) < days;
  const todayPct = (diff(start, today) + 0.5) / days * 100;
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDays(start, i * 7));
  const COLS = '220px minmax(0,1fr)';
  const nav = 'grid h-6 w-6 place-items-center rounded-full font-mono text-[12px] text-muted transition-colors hover:bg-hover hover:text-fg';

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <div className="relative min-w-[640px] border border-fg">
          {/* Cabecera de semanas */}
          <div className="grid h-[31px] border-b border-fg" style={{ gridTemplateColumns: COLS }}>
            <nav aria-label="Semanas" className="flex items-center gap-1 px-2">
              <Link href={`/app/plan?w=${offset - 1}`} aria-label="Semanas anteriores" className={nav}>‹</Link>
              {offset !== 0 && <Link href="/app/plan" className="patio-meta px-1.5 text-muted hover:text-fg">Hoy</Link>}
              <Link href={`/app/plan?w=${offset + 1}`} aria-label="Semanas siguientes" className={nav}>›</Link>
            </nav>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${weeks},1fr)` }}>
              {weekStarts.map((w) => {
                const current = diff(w, today) >= 0 && diff(w, today) < 7;
                return (
                  <span key={w} className={`meta-10 flex items-center border-l border-line px-3 font-bold ${current ? 'bg-hover text-fg' : 'text-fg'}`}>
                    S{String(isoWeek(w)).padStart(2, '0')} · {w.slice(8, 10)}–{addDays(w, 6).slice(8, 10)}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Hitos */}
          <div className="relative grid h-[45px] border-b border-line" style={{ gridTemplateColumns: COLS }}>
            <div className="meta-10 relative flex items-center gap-4 px-3 text-muted">
              <span>Hitos</span>
              <button type="button" onClick={() => setAdding((a) => !a)} aria-expanded={adding} className="link-wipe uppercase text-muted hover:text-fg">
                + Nuevo
              </button>
              {adding && <NewMilestone onClose={() => setAdding(false)} />}
            </div>
            <div className="relative">
              {ms.map((m, i) => {
                const left = pct(m.dueDate) + (100 / days) / 2;
                const right = left > 80;
                return (
                  <Link
                    key={m.id} href="/app/milestones" title={`${m.name} · ${dm(m.dueDate)}`}
                    className="meta-10 absolute top-1/2 font-bold text-fg hover:text-accent"
                    style={{ left: `${left}%`, transform: right ? 'translate(-100%,-50%)' : 'translate(-6px,-50%)' }}
                  >
                    <span
                      className="animate-pop-in flex items-center gap-1.5 whitespace-nowrap"
                      style={{ flexDirection: right ? 'row-reverse' : 'row', animationDelay: `${300 + i * 80}ms` }}
                    >
                      <span aria-hidden="true" className="h-[11px] w-[11px] shrink-0 rotate-45 bg-neon" />
                      <span>{m.name} · {dm(m.dueDate)}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Filas */}
          {rows.length === 0 ? (
            <div className="p-3"><EmptyLine>Sin barras · aparecen las tareas que tienen pasos</EmptyLine></div>
          ) : rows.map((r, i) => {
            const left = clamp(pct(r.start));
            const right = clamp(pct(addDays(r.end, 1)));
            const width = Math.max(1.5, right - left);
            const progress = r.total ? Math.round((r.done / r.total) * 100) : 0;
            return (
              <div key={r.id} className="group grid h-[52px] border-b border-line last:border-b-0" style={{ gridTemplateColumns: COLS }}>
                <Link href={`/app/t/${r.id}`} className="flex min-w-0 flex-col justify-center gap-0.5 px-3 transition-colors group-hover:bg-hover">
                  <span className="truncate text-[13px] font-medium">{r.title}</span>
                  <span className={`meta-10 truncate ${r.blocked ? 'text-danger' : 'text-muted'}`}>
                    {r.shortId.split('-')[0]} · {r.done}/{r.total}{r.blocked ? ' · Bloqueada' : r.who ? ` · ${r.who}` : ''}
                  </span>
                </Link>
                <div className="relative transition-colors group-hover:bg-hover">
                  <Link
                    href={`/app/t/${r.id}`}
                    aria-label={`${r.title}: ${r.done} de ${r.total} pasos, ${dm(r.start)} → ${dm(r.end)}${r.blocked ? ', bloqueada' : ''}`}
                    className={`plan-bar absolute top-4 h-5 border ${r.blocked ? 'border-danger patio-hatch-danger' : 'border-fg'}`}
                    style={{ left: `${left}%`, width: `${width}%`, animationDelay: `${120 + i * 60}ms` }}
                  >
                    {!r.blocked && (
                      <span aria-hidden="true" className="plan-fill absolute inset-y-0 left-0 bg-st-prog" style={{ width: `${progress}%`, animationDelay: `${420 + i * 60}ms` }} />
                    )}
                  </Link>
                </div>
              </div>
            );
          })}

          {/* Hoy */}
          {todayIn && (
            <span
              aria-hidden="true"
              className="plan-today pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-neon"
              style={{ left: `calc(220px + (100% - 220px) * ${todayPct / 100})` }}
            />
          )}
        </div>
      </div>
      <p className="meta-10 text-muted">La línea neón es hoy. «Semana» muestra los 7 días con las tareas de cada día (el calendario actual).</p>
    </div>
  );
}
