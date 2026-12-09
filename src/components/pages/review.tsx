'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { addDays } from '@/core/dates';
import { planTodayAction, setTaskStateAction, updateTaskAction } from '@/app/app/actions';
import { EmptyLine } from '../empty-state';
import { PriorityGlyph } from '../issues/status';
import { useToast } from '../toast';

export interface ReviewTask {
  id: string; shortId: string; title: string; dueDate: string | null; priority: number; list: string; waitingOn: string[];
}
export interface ReviewStep { key: string; label: string; heading: string; tasks: ReviewTask[] }

const SHOWN = 7;
const ACT = 'patio-btn h-7 px-3 text-[9.5px]';
const two = (n: number) => String(n).padStart(2, '0');

/** Los 5 pasos arriba: los anteriores y los vacíos con ✓, el actual en neón (se desliza), los que faltan con su número. */
export function ReviewTabs({ steps, current }: { steps: ReviewStep[]; current: number }) {
  const all = [...steps.map((s) => ({ label: s.label, count: s.tasks.length })), { label: 'Cierre', count: -1 }];
  return (
    <nav aria-label="Pasos de la revisión" className="relative isolate grid grid-cols-5 border border-fg">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 -z-10 w-1/5 bg-neon transition-transform duration-[450ms] ease-[cubic-bezier(.76,0,.24,1)]"
        style={{ transform: `translateX(${(current - 1) * 100}%)` }}
      />
      {all.map((s, i) => {
        const n = i + 1;
        const on = n === current;
        const checked = !on && (n < current || s.count === 0);
        return (
          <Link
            key={s.label} href={`/app/review?s=${n}`} scroll={false} aria-current={on ? 'step' : undefined}
            className={`meta-10 flex h-[33px] min-w-0 items-center gap-1.5 truncate border-l border-line px-3 font-bold transition-colors duration-200 first:border-l-0 max-sm:px-2 ${on ? 'text-ink' : checked ? 'text-muted hover:text-fg' : 'text-fg hover:bg-hover'}`}
          >
            {checked ? <span aria-label="Revisado">✓</span> : <span>{two(n)}</span>}
            <span className={`truncate ${on ? '' : 'max-sm:hidden'}`}>{s.label}</span>
            {on && s.count > 0 && <span className="max-sm:hidden">· {s.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

function Row({ task, today, index, onDone }: { task: ReviewTask; today: string; index: number; onDone: (id: string, msg: string) => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [gone, setGone] = useState(false);
  const run = (msg: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setGone(true);
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, error: 'No se pudo guardar' }));
      if (r.ok) onDone(task.id, msg);
      else { setGone(false); toast({ tone: 'error', message: (r as { error?: string }).error ?? 'No se pudo guardar' }); }
    });
  };
  const late = task.dueDate && task.dueDate < today;
  return (
    <li
      className={`stagger grid transition-[grid-template-rows,opacity] duration-[380ms] ease-[cubic-bezier(.76,0,.24,1)] ${gone ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'}`}
      style={{ '--i': index } as React.CSSProperties}
    >
      <div className="min-h-0 overflow-hidden" inert={gone}>
        <div className="group flex min-h-[46px] items-center gap-3 border-b border-line px-2.5 py-1.5 transition-colors hover:bg-hover max-sm:flex-wrap">
          <Link href={`/app/t/${task.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="truncate text-[14px]">{task.title}</span>
            {task.waitingOn.length > 0 && (
              <span className="meta-10 shrink-0 border border-dashed border-danger px-1.5 py-0.5 font-bold text-danger">Espera a {task.waitingOn.join(', ')}</span>
            )}
          </Link>
          <span className="w-[110px] shrink-0 truncate text-[12px] text-muted max-sm:w-auto">
            {late ? <span className="meta-10 font-bold text-danger">{task.dueDate!.slice(8, 10)}/{task.dueDate!.slice(5, 7)}</span> : task.list}
          </span>
          <span className="w-6 shrink-0 text-center"><PriorityGlyph priority={task.priority} /></span>
          <span className="flex shrink-0 gap-1.5">
            <button
              type="button" disabled={pending} className={ACT} aria-label={`Pasar «${task.title}» a hoy`}
              onClick={() => run('A hoy', () => planTodayAction(task.id, true))}
            >
              Hoy
            </button>
            <button
              type="button" disabled={pending} className={ACT} aria-label={`Mover «${task.title}» una semana`}
              onClick={() => run('+1 semana', () => updateTaskAction(task.id, { dueDate: addDays(task.dueDate && task.dueDate > today ? task.dueDate : today, 7) }))}
            >
              +1 sem
            </button>
            <button
              type="button" disabled={pending} className={`${ACT} patio-btn-solid`} aria-label={`Marcar «${task.title}» como hecha`}
              onClick={() => run('Hecha', () => setTaskStateAction(task.id, 'done'))}
            >
              Hecha
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}

/** Un paso: título, filas con acciones rápidas (Hoy, +1 sem, Hecha), «▾ N más» y el botón al siguiente paso. */
export function ReviewSteps({ step, today, next }: { step: ReviewStep; today: string; next: { href: string; label: string } }) {
  const toast = useToast();
  const [handled, setHandled] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const left = step.tasks.filter((t) => !handled.has(t.id));
  const visible = all ? step.tasks : step.tasks.slice(0, SHOWN + handled.size);
  const hidden = step.tasks.length - visible.length;
  const finished = left.length === 0;
  return (
    <section aria-labelledby="paso" className="mt-8">
      <h2 id="paso" className="overflow-hidden border-b border-fg pb-2.5">
        <span className="block animate-title font-display text-[24px] font-bold uppercase leading-none">{step.heading}</span>
      </h2>
      {finished ? (
        <EmptyLine className="mt-4">Paso listo · seguí con {next.label.toLowerCase()}</EmptyLine>
      ) : (
        <ul>
          {visible.map((t, i) => (
            <Row
              key={t.id} task={t} today={today} index={i}
              onDone={(id, msg) => { setHandled((h) => new Set(h).add(id)); toast({ tone: 'ai', message: `${t.shortId} · ${msg}` }); }}
            />
          ))}
        </ul>
      )}
      <div className="mt-5 flex items-center justify-between gap-4">
        {hidden > 0 && !finished ? (
          <button type="button" onClick={() => setAll(true)} className="meta-10 flex items-center gap-1.5 text-muted transition-colors hover:text-fg">
            <span aria-hidden="true">▾</span>{hidden} más
          </button>
        ) : <span />}
        <Link
          href={next.href} scroll={false}
          className={`patio-btn h-10 px-6 text-[11px] ${finished ? 'patio-btn-neon animate-pop-in' : 'patio-btn-solid'}`}
        >
          Siguiente: {next.label} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}

/** Cierre: un ticket kraft con la semana (el momento de papelería del flujo) y los hitos que vienen. */
export function ReviewClose({
  week, today, city, doneWeek, milestones, left,
}: {
  week: number; today: string; city: string; doneWeek: number;
  milestones: { id: string; name: string; dueDate: string; progress: number }[];
  left: { overdue: number; blocked: number; active: number; undated: number };
}) {
  const cells: [string, number, boolean][] = [
    ['Vencidas', left.overdue, left.overdue > 0], ['Bloqueadas', left.blocked, false],
    ['En curso', left.active, false], ['Sin fecha', left.undated, false],
  ];
  return (
    <section aria-labelledby="paso" className="mt-8 flex flex-col gap-8">
      <h2 id="paso" className="overflow-hidden border-b border-fg pb-2.5">
        <span className="block animate-title font-display text-[24px] font-bold uppercase leading-none">Cierre: así queda la semana</span>
      </h2>

      <div className="flex flex-wrap items-start gap-8">
        <div className="animate-pop-in relative w-full max-w-[380px]" style={{ animationDelay: '120ms' }}>
        <div
          className="relative -rotate-1 bg-[#E9E2C8] text-ink"
          style={{ maskImage: 'radial-gradient(circle 6px at 50% 100%, transparent 98%, #000) 0 0 / 16px 100% repeat-x' }}
        >
          <div className="flex items-center justify-between border-b border-dashed border-ink/30 px-5 py-3 font-mono text-[10px] font-bold uppercase tracking-[.14em]">
            <span>Patio · Notas</span><span>Semana {week}</span>
          </div>
          <div className="px-5 pb-6 pt-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[.14em] text-[#245535]">Hechas en 7 días</p>
            <p className="font-display text-[88px] font-extrabold leading-[.8] text-[#245535]">{two(doneWeek)}</p>
            <dl className="mt-5 grid grid-cols-4 border-t border-ink/25 pt-3">
              {cells.map(([label, n, bad], i) => (
                <div key={label} className="stagger flex flex-col gap-1" style={{ '--i': i + 3 } as React.CSSProperties}>
                  <dt className="font-mono text-[8.5px] font-bold uppercase tracking-[.1em] text-ink/60">{label}</dt>
                  <dd className="flex">
                    <span className={`grid h-8 w-8 place-items-center rounded-full font-mono text-[13px] font-bold ${bad ? 'border-2 border-[#C8381F] text-[#C8381F]' : ''}`}>{n}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 font-mono text-[9px] uppercase tracking-[.12em] text-ink/60">{city} · {today.slice(8, 10)}/{today.slice(5, 7)}/{today.slice(0, 4)}</p>
          </div>
        </div>
          <span
            aria-hidden="true"
            className="animate-stamp absolute -bottom-3 -right-4 border-2 border-[#245535] bg-[#FFFEF8] px-2.5 py-1 font-display text-[18px] font-bold uppercase leading-none text-[#245535]"
            style={{ animationDelay: '650ms' }}
          >
            Revisada
          </span>
        </div>

        <div className="flex min-w-[240px] flex-1 flex-col gap-3">
          <h3 className="meta-10 font-bold">[ Hitos de las próximas 2 semanas ]</h3>
          {milestones.length === 0 ? <EmptyLine>Nada a la vista</EmptyLine> : (
            <ul className="border-t border-line">
              {milestones.map((m, i) => (
                <li key={m.id} className="stagger flex h-11 items-center gap-3 border-b border-line px-1" style={{ '--i': i + 2 } as React.CSSProperties}>
                  <span aria-hidden="true" className="h-[10px] w-[10px] shrink-0 rotate-45 bg-neon" />
                  <Link href="/app/milestones" className="link-wipe min-w-0 flex-1 truncate text-[14px]">{m.name}</Link>
                  <span className={`meta-10 ${m.dueDate < today ? 'font-bold text-danger' : 'text-muted'}`}>{m.dueDate.slice(8, 10)}/{m.dueDate.slice(5, 7)}</span>
                  <span className="meta-10 w-10 text-right">{m.progress}%</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/app/today" className="patio-btn patio-btn-solid mt-4 h-10 self-end px-6 text-[11px]">
            Listo · volver a Hoy <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
