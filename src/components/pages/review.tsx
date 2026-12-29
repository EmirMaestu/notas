'use client';

import { CalendarPlus, Check, ChevronDown, CircleCheck, Flag, Lock, Sun } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { addDays } from '@/core/dates';
import { formatDayMonth, formatDueLabel } from '@/lib/format';
import { planTodayAction, setTaskStateAction, updateTaskAction } from '@/app/app/actions';
import { EmojiText } from '../icons';
import { EmptyNote, EmptyState } from '../empty-state';
import { PriorityFlag, ProgressBar } from '../issues/status';
import { useToast } from '../toast';
import { button } from '../ui';
import { SAVE_ERROR } from '../workspace-context';

export interface ReviewTask {
  id: string; shortId: string; title: string; dueDate: string | null; priority: number; list: string; waitingOn: string[];
}
export interface ReviewStep { key: string; label: string; heading: string; hint: string; tasks: ReviewTask[] }

const SHOWN = 7;

/** Los 5 pasos arriba: lo ya recorrido y lo vacío, llenos; el actual, resaltado. Se puede saltar a cualquiera. */
export function ReviewTabs({ steps, current }: { steps: ReviewStep[]; current: number }) {
  const all = [...steps.map((s) => ({ label: s.label, count: s.tasks.length })), { label: 'Cierre', count: -1 }];
  return (
    <nav aria-label="Pasos de la revisión">
      <ol className="pui-steps gap-1.5! sm:gap-2!">
        {all.map((s, i) => {
          const n = i + 1;
          const on = n === current;
          const checked = !on && (n < current || s.count === 0);
          return (
            <li key={s.label} data-done={checked || undefined} aria-current={on ? 'step' : undefined} className="pt-0! max-sm:text-tiny!">
              <Link href={`/app/review?s=${n}`} scroll={false} className="flex min-h-10 items-center gap-1 rounded-field transition-colors hover:text-fg">
                {checked && <Check size={15} strokeWidth={2.6} aria-label="Listo:" className="shrink-0 max-sm:hidden" />}
                <span className="truncate">{s.label}</span>
                {!checked && s.count > 0 && <span className="font-normal max-sm:hidden">{s.count}</span>}
              </Link>
            </li>
          );
        })}
      </ol>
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
      const r = await fn().catch(() => ({ ok: false, error: SAVE_ERROR }));
      if (r.ok) onDone(task.id, msg);
      else { setGone(false); toast({ tone: 'error', message: (r as { error?: string }).error ?? SAVE_ERROR }); }
    });
  };
  const late = task.dueDate !== null && task.dueDate < today;
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-out ${gone ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'}`}
    >
      <div className={`min-h-0 ${gone ? 'overflow-hidden' : ''}`} inert={gone}>
        <div className="row stagger max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:py-3" style={{ '--i': index } as React.CSSProperties}>
          <Link href={`/app/t/${task.id}`} className="flex min-w-0 flex-1 items-start gap-3 rounded-field">
            <span className="min-w-0 flex-1">
              <span className="block text-body-lg font-medium sm:truncate"><EmojiText>{task.title}</EmojiText></span>
              <span className="flex flex-wrap items-center gap-x-3 text-body text-muted">
                {late && <span className="font-semibold text-danger">Venció {formatDueLabel(task.dueDate!, today).toLowerCase()}</span>}
                <span>{task.list}</span>
                {task.waitingOn.length > 0 && (
                  <span className="flex items-center gap-1 font-medium text-danger"><Lock size={13} aria-hidden="true" />Espera a {task.waitingOn.join(', ')}</span>
                )}
              </span>
            </span>
            <span className="mt-1"><PriorityFlag priority={task.priority} /></span>
          </Link>
          <span className="flex shrink-0 gap-2 max-sm:*:flex-1">
            <button
              type="button" disabled={pending} className={button('neutral', 'sm')} aria-label={`Hoy: «${task.title}»`}
              onClick={() => run('quedó para hoy', () => planTodayAction(task.id, true))}
            >
              <Sun aria-hidden="true" />
              Hoy
            </button>
            <button
              type="button" disabled={pending} className={button('neutral', 'sm')} aria-label={`1 semana más para «${task.title}»`}
              onClick={() => run('pasó una semana', () => updateTaskAction(task.id, { dueDate: addDays(task.dueDate && task.dueDate > today ? task.dueDate : today, 7) }))}
            >
              <CalendarPlus aria-hidden="true" />
              1 semana
            </button>
            <button
              type="button" disabled={pending} className={button('secondary', 'sm')} aria-label={`Hecha: «${task.title}»`}
              onClick={() => run('quedó hecha', () => setTaskStateAction(task.id, 'done'))}
            >
              <Check aria-hidden="true" />
              Hecha
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}

/** Un paso: qué mirar, filas con acciones rápidas y el botón al siguiente. */
export function ReviewSteps({ step, today, next }: { step: ReviewStep; today: string; next: { href: string; label: string } }) {
  const toast = useToast();
  const [handled, setHandled] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const left = step.tasks.filter((t) => !handled.has(t.id));
  const visible = all ? step.tasks : step.tasks.slice(0, SHOWN + handled.size);
  const hidden = step.tasks.length - visible.length;
  const finished = left.length === 0;
  const nextLink = (
    <Link href={next.href} scroll={false} className={button('primary', 'lg', 'max-sm:w-full')}>
      {next.label === 'Cierre' ? 'Ir al cierre' : `Seguir con ${next.label.toLowerCase()}`}
    </Link>
  );
  return (
    <section aria-labelledby="paso" className="mt-8">
      {finished ? (
        <>
          <h2 id="paso" className="sr-only">{step.heading}</h2>
          <EmptyState icon={<CircleCheck />} title="Este paso está listo" action={nextLink}>
            {step.tasks.length === 0 ? 'No había nada para revisar.' : 'Ya decidiste qué hacer con cada una.'}
          </EmptyState>
        </>
      ) : (
        <>
          <h2 id="paso" className="text-title">{step.heading}</h2>
          <p className="mt-1 text-body-lg text-soft">{step.hint}</p>
          <ul className="-mx-3 mt-4">
            {visible.map((t, i) => (
              <Row
                key={t.id} task={t} today={today} index={i}
                onDone={(id, msg) => { setHandled((h) => new Set(h).add(id)); toast({ tone: 'ok', message: `«${t.title}» ${msg}` }); }}
              />
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            {hidden > 0 ? (
              <button type="button" onClick={() => setAll(true)} className={button('ghost', 'md', 'max-sm:w-full')}>
                <ChevronDown aria-hidden="true" />
                Ver {hidden} más
              </button>
            ) : <span />}
            {nextLink}
          </div>
        </>
      )}
    </section>
  );
}

/** Cierre: cómo queda la semana y los hitos que vienen. */
export function ReviewClose({
  today, doneWeek, milestones, left,
}: {
  today: string; doneWeek: number;
  milestones: { id: string; name: string; dueDate: string; progress: number }[];
  left: { overdue: number; blocked: number; active: number; undated: number };
}) {
  const cells: [string, number, number][] = [
    ['Vencidas', left.overdue, 1], ['Bloqueadas', left.blocked, 2], ['En curso', left.active, 3], ['Importantes sin fecha', left.undated, 4],
  ];
  return (
    <section aria-labelledby="paso" className="mt-8 flex flex-col gap-8">
      <div className="pui-card pui-card--forest pui-card--lg animate-rise flex flex-wrap items-center gap-x-8 gap-y-5">
        <span aria-hidden="true" className="pui-done">
          <svg viewBox="0 0 24 24"><path d="M5 12.5l4.6 4.6L19 7.4" pathLength={1} /></svg>
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <h2 id="paso" className="text-title">Semana revisada</h2>
          <p className="mt-1 text-body-lg text-soft">
            {doneWeek === 0 ? 'Esta vez no cerraste tareas. La próxima arranca con todo ordenado.'
              : doneWeek === 1 ? 'Cerraste 1 tarea en los últimos 7 días.' : `Cerraste ${doneWeek} tareas en los últimos 7 días.`}
          </p>
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-heading">Lo que queda</h3>
        <div className="pui-stats sm:grid-cols-4!">
          {cells.map(([label, n, s]) => (
            <Link key={label} href={`/app/review?s=${s}`} scroll={false} className="pui-stat transition-colors hover:bg-fog">
              <span className="pui-stat__label">{label}</span>
              <span className={`pui-stat__value ${s === 1 && n > 0 ? 'text-danger' : ''}`}>{n}</span>
            </Link>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-1 text-heading">Hitos de las próximas 2 semanas</h3>
        {milestones.length === 0 ? <EmptyNote className="mt-2">No hay hitos cerca.</EmptyNote> : (
          <ul className="-mx-3">
            {milestones.map((m) => (
              <li key={m.id}>
                <Link href="/app/milestones" className="row">
                  <Flag size={20} aria-hidden="true" className="shrink-0 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-lg font-medium">{m.name}</span>
                    <span className={`text-body ${m.dueDate < today ? 'font-semibold text-danger' : 'text-muted'}`}>{formatDayMonth(m.dueDate)}{m.dueDate < today ? ', atrasado' : ''}</span>
                  </span>
                  <ProgressBar value={m.progress} className="w-20 sm:w-32" />
                  <span className="w-10 text-right text-body text-soft">{m.progress}%</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Link href="/app/today" className={button('primary', 'lg', 'self-end max-sm:w-full')}>Volver a Hoy</Link>
    </section>
  );
}
