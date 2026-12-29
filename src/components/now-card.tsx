'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import type { ListWithRole } from '@/core/lists';
import type { TaskWithDetails } from '@/core/tasks';
import { stepsOf } from '@/lib/format';
import { setTaskStateAction } from '@/app/app/actions';
import { EmojiText, ListMark } from './icons';
import { ProgressBar } from './issues/status';
import { useToast } from './toast';
import { button } from './ui';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

/** «Ahora»: la tarea en curso más importante, en la tarjeta verde. */
export function NowCard({ task, lists, selected }: { task: TaskWithDetails; lists: ListWithRole[]; selected: boolean }) {
  const { taskHref } = useWorkspace();
  const toast = useToast();
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const list = lists.find((l) => l.id === task.listId);
  const steps = stepsOf(task);
  const pct = steps.total ? (steps.done / steps.total) * 100 : 0;

  function change(state: TaskWithDetails['state'], ok?: () => void) {
    start(async () => {
      let error: string | null = null;
      try {
        const result = await setTaskStateAction(task.id, state);
        if (!result.ok) error = result.error;
      } catch {
        error = SAVE_ERROR;
      }
      if (error) {
        setDone(false);
        toast({ tone: 'error', message: error });
      } else ok?.();
    });
  }
  function finish() {
    setDone(true);
    change('done', () => toast({
      tone: 'ok', message: `«${task.title}» hecha`, action: { label: 'Deshacer', onClick: () => change(task.state) },
    }));
  }

  return (
    <section aria-label="Ahora" className={`pui-card pui-card--forest pui-card--lg mt-6 animate-rise ${selected ? 'outline-2 outline-offset-2 outline-accent' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-label text-accent">Ahora</p>
          <Link
            href={taskHref(task.id)} scroll={false} data-task-link={task.id}
            className={`mt-1 block text-title text-balance outline-none [overflow-wrap:anywhere] before:absolute before:inset-0 before:rounded-[inherit] before:content-[''] focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-accent ${done ? 'line-through opacity-70' : ''}`}
          >
            <EmojiText>{task.title}</EmojiText>
          </Link>
          {list && <p className="mt-1 text-body text-soft">{list.icon && <ListMark icon={list.icon} className="mr-1.5 inline align-[-.15em]" />}{list.isInbox ? 'Bandeja' : list.name}</p>}
        </div>
        <button type="button" onClick={finish} disabled={pending || done} className={button('primary', 'md', 'relative')}>
          <Check aria-hidden="true" />
          Marcar hecha
        </button>
      </div>
      {steps.total > 0 && (
        <div className="mt-4 flex items-center gap-3 text-caption text-soft">
          <ProgressBar value={pct} className="flex-1" label="Pasos hechos" />
          <span className="shrink-0">{steps.done} de {steps.total} pasos</span>
        </div>
      )}
    </section>
  );
}
