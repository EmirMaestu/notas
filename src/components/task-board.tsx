'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { TaskState } from '@/core/events';
import type { TaskWithDetails } from '@/core/tasks';
import { stepsOf } from '@/lib/format';
import { setTaskStateAction } from '@/app/app/actions';
import { Avatar } from './avatar';
import { GLYPH_LABEL, PriorityGlyph, glyphOf, type Glyph } from './issues/status';
import { DRAG_TYPE } from './task-item';
import { useToast } from './toast';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

const COLUMNS: { glyph: Glyph; label: string; state?: TaskState }[] = [
  { glyph: 'todo', label: 'Por hacer', state: 'todo' },
  { glyph: 'prog', label: 'En curso', state: 'in_progress' },
  { glyph: 'blocked', label: 'Bloqueada' },
  { glyph: 'done', label: 'Hecha', state: 'done' },
];

/** Tablero por estado (mismo encabezado y mismo control que la lista): arrastrar una tarjeta cambia su estado. */
export function TaskBoard({ tasks, selectedId }: { tasks: TaskWithDetails[]; selectedId?: string; today: string }) {
  const toast = useToast();
  const pathname = usePathname();
  const { flashIds } = useWorkspace();
  const [local, setLocal] = useState<Record<string, Glyph>>({});
  const [over, setOver] = useState<Glyph | null>(null);

  const glyphFor = (t: TaskWithDetails): Glyph => {
    const g = local[t.id] ?? glyphOf(t);
    return g === 'canceled' ? 'done' : g;
  };

  async function move(id: string, col: (typeof COLUMNS)[number]) {
    const task = tasks.find((t) => t.id === id);
    if (!task || glyphFor(task) === col.glyph) return;
    if (!col.state) {
      toast({ tone: 'ai', message: 'Una tarea queda bloqueada cuando espera a otra: vinculala desde su detalle (+ Más › Dependencias)' });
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
      setLocal((prev) => { const next = { ...prev }; delete next[id]; return next; });
      toast({ tone: 'error', message: error });
    } else {
      toast({ tone: 'trash', message: `${task.shortId} → ${col.label}`, action: { label: 'Deshacer', onClick: () => void setTaskStateAction(id, task.state) } });
    }
  }

  let n = 0;
  return (
    <div className="grid grid-cols-[repeat(4,minmax(200px,1fr))] gap-3.5 overflow-x-auto pb-4">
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
            className={`flex min-h-[50vh] flex-col transition-[outline-color] duration-200 ${over === col.glyph ? 'outline-2 outline-offset-4 outline-dashed outline-fg' : 'outline-transparent'}`}
          >
            <h2 className="flex items-baseline gap-2 border-b border-fg pb-2">
              <span className="font-display text-[16px] font-bold uppercase leading-none">{col.label}</span>
              <span className="meta-10 text-muted">{items.length}</span>
            </h2>
            <div className="mt-2.5 flex flex-col gap-2">
              {items.map((t) => {
                const g = glyphFor(t);
                const steps = stepsOf(t);
                const sub = [t.shortId, g === 'blocked' && t.blockedBy[0] ? `espera a ${t.blockedBy[0].shortId}` : steps.total ? `Pasos ${steps.done}/${steps.total}` : '']
                  .filter(Boolean).join(' · ');
                return (
                  <Link
                    key={t.id} href={`${pathname}?m=board&t=${t.id}`} scroll={false} draggable data-task-link={t.id}
                    onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, t.id); e.dataTransfer.effectAllowed = 'move'; }}
                    title={GLYPH_LABEL[g]}
                    className={`stagger block border bg-surface px-3 py-2.5 transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-translate-y-0.5 hover:-rotate-[.6deg] hover:border-fg hover:shadow-[3px_3px_0_var(--shadow-color)] focus-visible:outline-2 focus-visible:outline-fg ${t.id === selectedId ? 'border-fg shadow-[3px_3px_0_var(--shadow-color)]' : 'border-line'} ${flashIds.has(t.id) ? 'animate-destello' : ''}`}
                    style={{ '--i': n++ } as React.CSSProperties}
                  >
                    <span className={`block text-[13px] leading-[1.35] ${g === 'done' ? 'text-muted' : ''}`}><span data-done={g === 'done' || undefined} className="strike-wipe">{t.title}</span></span>
                    <span className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[10px] font-medium text-muted">
                      <span className="min-w-0 truncate">{sub}</span>
                      <span className="flex items-center gap-1.5">
                        {t.assignee && <Avatar person={t.assignee} size={18} />}
                        <PriorityGlyph priority={t.priority} />
                      </span>
                    </span>
                  </Link>
                );
              })}
              {items.length === 0 && <p className="meta-10 border border-dashed border-line px-2 py-6 text-center text-muted">Soltá acá</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
