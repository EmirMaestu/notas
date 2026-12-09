'use client';

import { Lock } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { addDays } from '@/core/dates';
import type { TaskState } from '@/core/events';
import { formatChipDate } from '@/lib/format';
import { planTodayAction, setTaskStateAction, updateTaskAction } from '@/app/app/actions';
import { PriorityGlyph, StateIcon } from '../issues/status';
import { useToast } from '../toast';

export interface ReviewTask {
  id: string; shortId: string; title: string; dueDate: string | null; state: TaskState; priority: number;
  blockedBy: string[]; progress: number | null;
}

const ACT = 'inline-flex h-7 items-center rounded-full border border-fg px-2.5 font-mono text-[9.5px] font-bold uppercase tracking-[.1em] hover:bg-hover disabled:opacity-40';

function Row({ task, today }: { task: ReviewTask; today: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [gone, setGone] = useState<string | null>(null);
  const run = (label: string, fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => {
    const r = await fn().catch(() => ({ ok: false, error: 'No se pudo guardar' }));
    if (r.ok) setGone(label);
    else toast({ tone: 'error', message: (r as { error?: string }).error ?? 'Error' });
  });
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-2 py-2">
      <StateIcon state={task.state} size={14} />
      <Link href={`/app/t/${task.id}`} className={`min-w-0 flex-1 truncate text-[14px] hover:underline ${gone ? 'text-muted line-through' : ''}`}>{task.title}</Link>
      {task.blockedBy.length > 0 && <span className="flex items-center gap-1 text-[12px] text-muted"><Lock size={11} aria-hidden="true" />{task.blockedBy.join(', ')}</span>}
      {task.progress !== null && <span className="patio-id text-muted">{task.progress}%</span>}
      <PriorityGlyph priority={task.priority} />
      {task.dueDate && <span className={`patio-id ${task.dueDate < today ? 'font-bold text-danger' : 'text-muted'}`}>{formatChipDate(task.dueDate, today)}</span>}
      <span className="patio-id w-[70px] text-right text-muted">{task.shortId}</span>
      {gone ? <span className="patio-meta text-st-rev">[ {gone} ]</span> : (
        <span className="flex gap-1.5">
          <button type="button" disabled={pending} className={ACT} onClick={() => run('A hoy', () => planTodayAction(task.id, true))}>Hoy</button>
          <button type="button" disabled={pending} className={ACT} onClick={() => run('+1 semana', () => updateTaskAction(task.id, { dueDate: addDays(task.dueDate && task.dueDate > today ? task.dueDate : today, 7) }))}>+1 sem</button>
          <button type="button" disabled={pending} className={`${ACT} bg-fg text-bg hover:bg-neon hover:text-ink`} onClick={() => run('Hecha', () => setTaskStateAction(task.id, 'done'))}>Hecha</button>
        </span>
      )}
    </li>
  );
}

export function ReviewSection({
  index, title, hint, tasks, today, late,
}: { index: number; title: string; hint: string; tasks: ReviewTask[]; today: string; late?: boolean }) {
  return (
    <section aria-label={title}>
      <h2 className="flex items-baseline gap-3 px-1 pb-2">
        <span className="patio-id text-muted">{String(index).padStart(2, '0')}</span>
        <span className={`font-display text-[18px] font-bold uppercase leading-none ${late && tasks.length ? 'text-danger' : ''}`}>{title}</span>
        <span className="patio-meta text-muted">{tasks.length}</span>
        <span className="patio-meta ml-auto hidden text-muted sm:inline">{hint}</span>
      </h2>
      {tasks.length === 0 ? <p className="patio-meta border border-dashed border-line px-4 py-5 text-center text-muted">Todo en orden ✓</p> : (
        <ul className="border-t border-line">{tasks.map((t) => <Row key={t.id} task={t} today={today} />)}</ul>
      )}
    </section>
  );
}
