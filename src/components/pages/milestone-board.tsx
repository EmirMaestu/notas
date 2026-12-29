'use client';

import { Ellipsis, Goal, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import type { TaskState } from '@/core/events';
import { formatChipDate } from '@/lib/format';
import { deleteMilestoneAction } from '@/app/app/actions';
import { EmojiText } from '../icons';
import { ConfirmDialog } from '../confirm-dialog';
import { EmptyState } from '../empty-state';
import { ProgressBar, StateIcon } from '../issues/status';
import { Menu } from '../menu';
import { useToast } from '../toast';
import { button, iconButton } from '../ui';
import { SAVE_ERROR } from '../workspace-context';
import { MilestoneDialog } from './milestone-dialog';

interface MilestoneCard {
  id: string; name: string; dueDate: string | null; description: string; total: number; done: number; progress: number;
  tasks: { id: string; shortId: string; title: string; state: TaskState; dueDate: string | null }[];
}

/** «Nuevo hito» del encabezado. */
export function NewMilestoneButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={button('primary')}>
        <Plus aria-hidden="true" />
        Nuevo hito
      </button>
      {open && <MilestoneDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function MilestoneBoard({ milestones, today }: { milestones: MilestoneCard[]; today: string }) {
  const toast = useToast();
  const [editing, setEditing] = useState<MilestoneCard | null>(null);
  const [deleting, setDeleting] = useState<MilestoneCard | null>(null);
  const [pending, start] = useTransition();

  function remove() {
    if (!deleting) return;
    start(async () => {
      const r = await deleteMilestoneAction(deleting.id).catch(() => null);
      setDeleting(null);
      toast(r?.ok ? { tone: 'ok', message: 'Hito borrado' } : { tone: 'error', message: r?.error ?? SAVE_ERROR });
    });
  }

  if (milestones.length === 0) {
    return (
      <EmptyState icon={<Goal />} title="Todavía no hay hitos">
        Un hito es una entrega con fecha, por ejemplo «Lanzamiento de la web». Creá uno y asignale tareas desde su detalle, en «Más detalles».
      </EmptyState>
    );
  }
  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {milestones.map((m) => {
          const late = m.dueDate !== null && m.dueDate < today && m.progress < 100;
          const ready = m.progress === 100 && m.total > 0;
          return (
            <article key={m.id} className="pui-card">
              <header className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-heading [overflow-wrap:anywhere]"><EmojiText>{m.name}</EmojiText></h2>
                  <p className={`mt-0.5 text-body ${late ? 'font-semibold text-danger' : 'text-muted'}`}>
                    {m.dueDate ? formatChipDate(m.dueDate, today) : 'Sin fecha'}{late ? ', atrasado' : ''}
                  </p>
                </div>
                {ready && <span className="pui-badge pui-badge--ok">Listo</span>}
                <Menu
                  label={`Opciones de ${m.name}`} title={m.name} align="end"
                  items={() => [
                    { key: 'edit', label: 'Editar', icon: <Pencil size={18} />, onSelect: () => setEditing(m) },
                    { key: 'delete', label: 'Borrar hito', icon: <Trash2 size={18} />, danger: true, separator: true, onSelect: () => setDeleting(m) },
                  ]}
                  trigger={(props) => (
                    <button {...props} type="button" aria-label={`Opciones de ${m.name}`} className={iconButton('sm', '-mr-1.5 -mt-0.5')}><Ellipsis aria-hidden="true" /></button>
                  )}
                />
              </header>
              <div className="mt-4 flex items-center justify-between gap-3 text-body">
                <span className="text-soft">{m.total === 0 ? 'Sin tareas asignadas' : `${m.done} de ${m.total} ${m.total === 1 ? 'hecha' : 'hechas'}`}</span>
                {m.total > 0 && <span className="font-semibold">{m.progress}%</span>}
              </div>
              {m.total > 0 && <ProgressBar value={m.progress} label={`Progreso de ${m.name}`} className="mt-2" />}
              {m.tasks.length > 0 && (
                <ul className="-mx-2 mt-3">
                  {m.tasks.map((t) => (
                    <li key={t.id}>
                      <Link href={`/app/t/${t.id}`} className="flex min-h-10 items-center gap-3 rounded-field px-2 text-body transition-colors hover:bg-hover">
                        <StateIcon state={t.state} size={18} />
                        <span className={`min-w-0 flex-1 truncate ${t.state === 'done' || t.state === 'canceled' ? 'text-muted line-through' : ''}`}><EmojiText>{t.title}</EmojiText></span>
                        <span className="shrink-0 text-tiny text-muted">{t.shortId}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
      {editing && <MilestoneDialog milestone={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`¿Borrar «${deleting.name}»?`} body="Sus tareas no se borran: quedan sin hito." confirmLabel="Borrar hito"
          pending={pending} onCancel={() => setDeleting(null)} onConfirm={remove}
        />
      )}
    </>
  );
}
