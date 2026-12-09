'use client';

import { Flag, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import type { TaskState } from '@/core/events';
import { formatChipDate } from '@/lib/format';
import { deleteMilestoneAction, saveMilestoneAction } from '@/app/app/actions';
import { EmptyState } from '../empty-state';
import { StateIcon } from '../issues/status';
import { useToast } from '../toast';
import { field } from '../ui';

interface MilestoneCard {
  id: string; name: string; dueDate: string | null; description: string; total: number; done: number; progress: number;
  tasks: { id: string; shortId: string; title: string; state: TaskState; dueDate: string | null }[];
}

function MilestoneForm({ initial, onDone }: { initial?: MilestoneCard; onDone: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [name, setName] = useState(initial?.name ?? '');
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveMilestoneAction({ id: initial?.id, name, dueDate: dueDate || null });
          if (r.ok) { onDone(); setName(''); setDueDate(''); } else toast({ tone: 'error', message: r.error });
        });
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <label className="flex min-w-[200px] flex-1 flex-col gap-1">
        <span className="patio-meta text-muted">Nombre del hito</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required className={`${field} h-9 bg-surface`} placeholder="Lanzamiento web" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="patio-meta text-muted">Fecha</span>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={`${field} h-9 bg-surface`} />
      </label>
      <button type="submit" disabled={pending || !name.trim()} className="h-9 rounded-full bg-fg px-4 font-mono text-[10px] font-bold uppercase tracking-[.12em] text-bg hover:bg-neon hover:text-ink disabled:opacity-40">
        {initial ? 'Guardar' : 'Crear hito'}
      </button>
    </form>
  );
}

export function MilestoneBoard({ milestones, today }: { milestones: MilestoneCard[]; today: string }) {
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [, start] = useTransition();
  return (
    <div className="flex flex-col gap-6">
      <div className="patio-ficha p-4"><MilestoneForm onDone={() => toast({ tone: 'ai', message: 'Hito creado' })} /></div>
      {milestones.length === 0 && (
        <EmptyState icon={Flag} title="Sin hitos" body="Creá uno y asignale tareas desde su ficha (propiedad «Hito»)." />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {milestones.map((m) => {
          const late = m.dueDate && m.dueDate < today && m.progress < 100;
          return (
            <article key={m.id} className="patio-card flex flex-col gap-3 p-4">
              {editing === m.id ? (
                <MilestoneForm initial={m} onDone={() => setEditing(null)} />
              ) : (
                <header className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-[22px] font-bold uppercase leading-none">{m.name}</h2>
                    <p className={`patio-meta mt-1.5 ${late ? 'font-bold text-danger' : 'text-muted'}`}>
                      {m.dueDate ? `[ ${formatChipDate(m.dueDate, today)} ]` : '[ sin fecha ]'}{late ? ' · atrasado' : ''}
                    </p>
                  </div>
                  {m.progress === 100 && m.total > 0 && <span className="patio-stamp h-14 w-14 -rotate-12 text-st-rev">Listo</span>}
                  <button type="button" onClick={() => setEditing(m.id)} aria-label={`Editar ${m.name}`} className="grid h-8 w-8 place-items-center text-muted hover:text-fg"><Pencil size={14} aria-hidden="true" /></button>
                  <button
                    type="button" aria-label={`Borrar ${m.name}`}
                    onClick={() => start(async () => { const r = await deleteMilestoneAction(m.id); if (!r.ok) toast({ tone: 'error', message: r.error }); })}
                    className="grid h-8 w-8 place-items-center text-muted hover:text-danger"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </header>
              )}
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="patio-meta text-muted">{m.done} de {m.total} hechas</span>
                  <span className="font-display text-[28px] font-extrabold leading-none">{m.progress}%</span>
                </div>
                <div className="mt-1.5 h-2.5 border border-fg" role="progressbar" aria-label={`Progreso de ${m.name}`} aria-valuenow={m.progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-done" style={{ width: `${m.progress}%` }} />
                </div>
              </div>
              {m.tasks.length > 0 && (
                <ul className="flex flex-col">
                  {m.tasks.map((t) => (
                    <li key={t.id}>
                      <Link href={`/app/t/${t.id}`} className="flex items-center gap-2 border-b border-line-soft py-1.5 text-[13px] hover:bg-hover">
                        <StateIcon state={t.state} size={13} />
                        <span className={`min-w-0 flex-1 truncate ${t.state === 'done' || t.state === 'canceled' ? 'text-muted line-through' : ''}`}>{t.title}</span>
                        <span className="patio-id text-muted">{t.shortId}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
