'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { ListWithRole } from '@/core/lists';
import type { TaskWithDetails } from '@/core/tasks';
import { stepsOf } from '@/lib/format';
import { setTaskStateAction } from '@/app/app/actions';
import { ProgressBar } from './issues/status';
import { useToast } from './toast';
import { SAVE_ERROR } from './workspace-context';

/** «Ahora»: la tarea en curso más importante, como ficha de papel con sticker. «Hecha» le pone un sello. */
export function NowCard({ task, lists, selected }: { task: TaskWithDetails; lists: ListWithRole[]; today: string; selected: boolean }) {
  const pathname = usePathname();
  const toast = useToast();
  const [stamped, setStamped] = useState(false);
  const [pending, start] = useTransition();
  const list = lists.find((l) => l.id === task.listId);
  const steps = stepsOf(task);
  const pct = steps.total ? (steps.done / steps.total) * 100 : 0;

  function finish() {
    setStamped(true);
    start(async () => {
      let error: string | null = null;
      try {
        const result = await setTaskStateAction(task.id, 'done');
        if (!result.ok) error = result.error;
      } catch {
        error = SAVE_ERROR;
      }
      if (error) {
        setStamped(false);
        toast({ tone: 'error', message: error });
      } else {
        toast({ tone: 'trash', message: `${task.shortId} hecha`, action: { label: 'Deshacer', onClick: () => void setTaskStateAction(task.id, task.state) } });
      }
    });
  }

  return (
    <section
      aria-label="Ahora"
      className={`relative mt-[22px] flex animate-rise items-center gap-4 border border-fg bg-surface px-4 py-3.5 shadow-[3px_3px_0_var(--shadow-color)] transition-[transform,box-shadow,opacity] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-translate-y-0.5 hover:shadow-[5px_5px_0_var(--shadow-color)] max-md:flex-col max-md:items-start max-md:gap-2 ${selected ? 'outline-2 outline-offset-2 outline-fg' : ''} ${stamped && !pending ? 'opacity-60' : ''}`}
    >
      <span className="shrink-0 animate-sticker bg-neon px-[7px] py-[5px] font-mono text-[10px] font-bold leading-none tracking-[.1em] text-ink [--tilt:-4deg] [animation-delay:240ms]">
        AHORA
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={`${pathname}?t=${task.id}`} scroll={false} data-task-link={task.id}
          className="link-wipe block font-display text-[20px] font-bold uppercase leading-[1.05] max-md:text-[17px]"
        >
          {task.title}
        </Link>
        <div className="meta-10 mt-2 flex items-center gap-2.5 text-muted">
          {list && <span className="truncate">{list.isInbox ? 'Bandeja' : list.name}</span>}
          {steps.total > 0 && <span className="shrink-0">Pasos {steps.done}/{steps.total}</span>}
          {steps.total > 0 && <ProgressBar value={pct} tone="prog" className="max-w-[220px] flex-1" label="Pasos hechos" />}
        </div>
      </div>
      <button
        type="button" onClick={finish} disabled={pending || stamped}
        className="patio-btn patio-btn-ghost h-[30px] shrink-0 px-3.5 hover:!bg-neon hover:!text-ink hover:!border-neon max-md:hidden"
      >
        Hecha
      </button>
      {stamped && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-6 top-1/2 -mt-6 grid h-12 animate-stamp place-items-center rounded-full border-2 border-dashed border-done px-4 font-mono text-[12px] font-bold tracking-[.14em] text-done"
        >
          HECHA
        </span>
      )}
    </section>
  );
}
