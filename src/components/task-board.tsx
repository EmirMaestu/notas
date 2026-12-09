'use client';

import { Lock, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { TaskState } from '@/core/events';
import type { TaskWithDetails } from '@/core/tasks';
import { createdViaClient, formatChipDate } from '@/lib/format';
import { setTaskStateAction } from '@/app/app/actions';
import { Avatar } from './avatar';
import { PriorityGlyph, ProgressRing, STATE_LABEL, StateIcon } from './issues/status';
import { DRAG_TYPE } from './task-item';
import { useToast } from './toast';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

const COLUMNS: TaskState[] = ['todo', 'in_progress', 'in_review', 'done'];

/** Tablero por estado: arrastrar una tarjeta a otra columna cambia su estado. */
export function TaskBoard({ tasks, selectedId, today }: { tasks: TaskWithDetails[]; selectedId?: string; today: string }) {
  const toast = useToast();
  const pathname = usePathname();
  const { flashIds } = useWorkspace();
  const [local, setLocal] = useState<Record<string, TaskState>>({});
  const [over, setOver] = useState<TaskState | null>(null);

  const stateOf = (t: TaskWithDetails): TaskState => local[t.id] ?? (t.state === 'canceled' ? 'done' : t.state);

  async function move(id: string, state: TaskState) {
    const task = tasks.find((t) => t.id === id);
    if (!task || stateOf(task) === state) return;
    setLocal((prev) => ({ ...prev, [id]: state }));
    let error: string | null = null;
    try {
      const result = await setTaskStateAction(id, state);
      if (!result.ok) error = result.error;
    } catch {
      error = SAVE_ERROR;
    }
    if (error) {
      setLocal((prev) => { const next = { ...prev }; delete next[id]; return next; });
      toast({ tone: 'error', message: error });
    } else {
      toast({ tone: 'trash', message: `${task.shortId} → ${STATE_LABEL[state]}`, action: { label: 'Deshacer', onClick: () => void setTaskStateAction(id, task.state) } });
    }
  }

  return (
    <div className="grid min-h-[60vh] grid-cols-[repeat(4,minmax(220px,1fr))] gap-3 overflow-x-auto pb-4">
      {COLUMNS.map((col, i) => {
        const items = tasks.filter((t) => stateOf(t) === col);
        return (
          <section
            key={col} aria-label={STATE_LABEL[col]}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setOver(col); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={(e) => {
              setOver(null);
              const id = e.dataTransfer.getData(DRAG_TYPE);
              if (id) { e.preventDefault(); void move(id, col); }
            }}
            className={`flex flex-col gap-2 border border-line bg-ficha/40 p-2 ${over === col ? 'outline-2 outline-dashed outline-fg' : ''}`}
          >
            <h2 className="flex items-center gap-2 px-1 pb-1 pt-0.5">
              <span className="patio-id text-muted">{String(i + 1).padStart(2, '0')}</span>
              <StateIcon state={col} size={13} />
              <span className="font-display text-[15px] font-bold uppercase leading-none">{STATE_LABEL[col]}</span>
              <span className="patio-meta ml-auto text-muted">{items.length}</span>
            </h2>
            {items.map((t) => {
              const ai = createdViaClient(t.createdVia);
              const overdue = t.status === 'pending' && t.dueDate && t.dueDate < today;
              return (
                <Link
                  key={t.id} href={`${pathname}?m=board&t=${t.id}`} scroll={false} draggable data-task-link={t.id}
                  onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, t.id); e.dataTransfer.effectAllowed = 'move'; }}
                  className={`patio-card flex flex-col gap-2 p-2.5 transition-transform duration-120 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-fg ${t.id === selectedId ? 'bg-selected' : ''} ${flashIds.has(t.id) ? 'animate-destello' : ''}`}
                >
                  <span className="flex items-center gap-2">
                    <span className="patio-id text-muted">[ {t.shortId} ]</span>
                    {ai && <span className="flex items-center gap-[3px] bg-neon px-[5px] py-[3px] font-mono text-[9px] font-bold leading-none text-ink"><Sparkles size={9} aria-hidden="true" />IA</span>}
                    <span className="ml-auto"><PriorityGlyph priority={t.priority} /></span>
                  </span>
                  <span className={`text-[14px] leading-snug ${t.childCount ? 'font-semibold' : ''} ${t.status === 'completed' ? 'text-muted line-through' : ''}`}>{t.title}</span>
                  {t.blockedBy.length > 0 && t.status === 'pending' && (
                    <span className="flex items-center gap-1 text-[12px] text-muted"><Lock size={12} aria-hidden="true" />Esperando a {t.blockedBy.map((b) => b.shortId).join(', ')}</span>
                  )}
                  {(t.childCount > 0 || t.dueDate || t.assignee) && (
                    <span className="flex items-center gap-2">
                      {t.childCount > 0 && (
                        <span className="patio-id flex items-center gap-1.5 text-muted"><ProgressRing pct={t.progress ?? 0} size={14} />{t.progress ?? 0} %</span>
                      )}
                      {t.dueDate && <span className={`patio-id ${overdue ? 'font-bold text-danger' : 'text-muted'}`}>{formatChipDate(t.dueDate, today)}</span>}
                      {t.assignee && <span className="ml-auto"><Avatar person={t.assignee} size={20} /></span>}
                    </span>
                  )}
                </Link>
              );
            })}
            {items.length === 0 && <p className="patio-meta px-1 py-6 text-center text-muted">Soltá acá</p>}
          </section>
        );
      })}
    </div>
  );
}
