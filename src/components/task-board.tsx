'use client';

import { ListChecks, Lock } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { TaskState } from '@/core/events';
import type { TaskWithDetails } from '@/core/tasks';
import { formatDueLabel, stepsOf } from '@/lib/format';
import { setTaskStateAction } from '@/app/app/actions';
import { EmojiText } from './icons';
import { Avatar } from './avatar';
import { PriorityFlag, StateGlyph, glyphOf, type Glyph } from './issues/status';
import { DRAG_TYPE } from './task-item';
import { useToast } from './toast';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

const COLUMNS: { glyph: Glyph; label: string; state?: TaskState }[] = [
  { glyph: 'todo', label: 'Por hacer', state: 'todo' },
  { glyph: 'prog', label: 'En curso', state: 'in_progress' },
  { glyph: 'blocked', label: 'Bloqueada' },
  { glyph: 'done', label: 'Hecha', state: 'done' },
];

/** Tablero por estado: arrastrar una tarjeta cambia su estado. */
export function TaskBoard({ tasks, selectedId, today }: { tasks: TaskWithDetails[]; selectedId?: string; today: string }) {
  const toast = useToast();
  const { flashIds, taskHref } = useWorkspace();
  const [local, setLocal] = useState<Record<string, Glyph>>({});
  const [over, setOver] = useState<Glyph | null>(null);

  const glyphFor = (t: TaskWithDetails): Glyph => {
    const g = local[t.id] ?? glyphOf(t);
    return g === 'canceled' ? 'done' : g;
  };
  const forget = (id: string) => setLocal((prev) => { const next = { ...prev }; delete next[id]; return next; });

  async function move(id: string, col: (typeof COLUMNS)[number]) {
    const task = tasks.find((t) => t.id === id);
    if (!task || glyphFor(task) === col.glyph) return;
    if (!col.state) {
      toast({ tone: 'error', message: 'Una tarea se bloquea cuando espera a otra. Abrila y elegí Más detalles › Dependencias.' });
      return;
    }
    const state = col.state;
    setLocal((prev) => ({ ...prev, [id]: col.glyph }));
    let error: string | null = null;
    try {
      const result = await setTaskStateAction(id, state);
      if (!result.ok) error = result.error;
    } catch {
      error = SAVE_ERROR;
    }
    if (error) {
      forget(id);
      toast({ tone: 'error', message: error });
    } else {
      toast({
        tone: 'ok', message: `«${task.title}» pasó a ${col.label}`,
        action: {
          label: 'Deshacer',
          onClick: () => {
            forget(id);
            void setTaskStateAction(id, task.state).then((r) => { if (!r.ok) toast({ tone: 'error', message: r.error }); }, () => toast({ tone: 'error', message: SAVE_ERROR }));
          },
        },
      });
    }
  }

  let n = 0;
  return (
    <div className="scroll-x -mx-4 grid snap-x snap-mandatory scroll-px-4 grid-cols-[repeat(4,minmax(264px,1fr))] gap-3 px-4 pb-4 lg:mx-0 lg:snap-none lg:grid-cols-[repeat(4,minmax(216px,1fr))] lg:px-0">
      {COLUMNS.map((col) => {
        const items = tasks.filter((t) => glyphFor(t) === col.glyph);
        return (
          <section
            key={col.glyph} aria-label={col.label}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setOver(col.glyph); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={(e) => {
              setOver(null);
              const id = e.dataTransfer.getData(DRAG_TYPE);
              if (id) { e.preventDefault(); void move(id, col); }
            }}
            className={`flex min-h-[50vh] snap-start flex-col rounded-card p-2 transition-colors duration-150 ${over === col.glyph ? 'bg-tint' : 'bg-sunken'}`}
          >
            <h2 className="flex min-h-10 items-center gap-2 px-2">
              <StateGlyph glyph={col.glyph} size={18} />
              <span className="text-label">{col.label}</span>
              <span className="ml-auto text-caption text-muted">{items.length}</span>
            </h2>
            <div className="mt-1 flex flex-col gap-2">
              {items.map((t) => {
                const g = glyphFor(t);
                const steps = stepsOf(t);
                const waiting = g === 'blocked' ? t.blockedBy[0] : undefined;
                const overdue = g !== 'done' && t.dueDate !== null && t.dueDate < today;
                return (
                  <Link
                    key={t.id} href={taskHref(t.id)} scroll={false} draggable data-task-link={t.id}
                    onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, t.id); e.dataTransfer.effectAllowed = 'move'; }}
                    className={`board-card stagger ${flashIds.has(t.id) ? 'row-flash' : ''}`} data-selected={t.id === selectedId || undefined}
                    style={{ '--i': n++ } as React.CSSProperties}
                  >
                    <span className={`block text-body-lg font-medium [overflow-wrap:anywhere] ${g === 'done' ? 'text-muted line-through' : ''}`}><EmojiText>{t.title}</EmojiText></span>
                    {waiting && (
                      <span className="mt-1.5 flex items-center gap-1 text-caption font-medium text-danger">
                        <Lock size={13} aria-hidden="true" className="shrink-0" /><span className="truncate">Espera a <EmojiText>{waiting.title}</EmojiText></span>
                      </span>
                    )}
                    <span className="mt-2.5 flex min-h-5 items-center gap-2.5 text-caption text-muted">
                      <span className="shrink-0">{t.shortId}</span>
                      {steps.total > 0 && <span className="flex items-center gap-1"><ListChecks size={14} aria-hidden="true" />{steps.done}/{steps.total}<span className="sr-only"> pasos</span></span>}
                      {t.dueDate && g !== 'done' && <span className={overdue ? 'font-semibold text-danger' : ''}>{formatDueLabel(t.dueDate, today)}</span>}
                      <span className="ml-auto flex items-center gap-2">
                        <PriorityFlag priority={t.priority} size={14} />
                        {t.assignee && <Avatar person={t.assignee} size={20} />}
                      </span>
                    </span>
                  </Link>
                );
              })}
              {items.length === 0 && <p className="px-2 py-6 text-center text-caption text-muted">{col.state ? 'Arrastrá una tarea acá' : 'Nada bloqueado'}</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
