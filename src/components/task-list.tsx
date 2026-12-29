'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ListWithRole } from '@/core/lists';
import type { TaskWithDetails } from '@/core/tasks';
import { createdViaClient } from '@/lib/format';
import { DRAG_TYPE, TaskItem, type TaskItemVariant } from './task-item';
import { useToast } from './toast';
import { useWorkspace } from './workspace-context';

export interface TaskSection {
  key: string;
  label: string;
  /** Pista a la derecha del título («Quedaron sin cerrar»). */
  hint?: string;
  tasks: TaskWithDetails[];
  /** Plegada al entrar (Hechas). */
  folded?: boolean;
  /** Título en rojo (vencidas). */
  late?: boolean;
  /** Soltar una fila acá. */
  onDropTask?: (taskId: string) => void;
  /** Sin título (lista simple). */
  bare?: boolean;
}

export function TaskList({
  sections, selectedId, today, now, timezone, lists, showList, variant, empty, currentUserId,
}: {
  sections: TaskSection[]; selectedId?: string; today: string; now: string; timezone: string;
  lists: ListWithRole[];
  /** Decir de qué lista es cada tarea (en las vistas que mezclan varias). */
  showList: boolean;
  variant: TaskItemVariant; empty: React.ReactNode; currentUserId: string;
}) {
  const all = sections.flatMap((s) => s.tasks);
  const seen = useRef<Set<string> | null>(null);
  seen.current ??= new Set(all.map((t) => t.id));
  const toast = useToast();
  const { openTask } = useWorkspace();

  useEffect(() => {
    const fresh = all.filter((t) => !seen.current!.has(t.id));
    for (const t of fresh) seen.current!.add(t.id);
    // Una IA acaba de crear algo y la pestaña está a la vista: se avisa (lo restaurado o viejo no cuenta).
    const byAi = fresh.filter(
      (t) => createdViaClient(t.createdVia) && Date.now() - new Date(t.createdAt).getTime() < 2 * 60_000,
    );
    if (byAi.length === 0 || document.visibilityState !== 'visible') return;
    const first = byAi[0];
    const client = createdViaClient(first.createdVia)!;
    toast(byAi.length === 1
      ? { tone: 'ai', message: `${client} creó «${first.title}»`, action: { label: 'Ver', onClick: () => openTask(first.id) } }
      : { tone: 'ai', message: `${client} creó ${byAi.length} tareas` });
  });

  if (sections.every((s) => s.tasks.length === 0)) return <>{empty}</>;

  const listInfo = new Map(lists.map((l) => [l.id, l]));
  let n = 0;
  return (
    <div className="flex flex-col gap-8">
      {sections.map((section) => {
        if (section.tasks.length === 0) return null;
        return (
          <Section key={section.key} section={section}>
            {section.tasks.map((task) => (
              <TaskItem
                key={task.id} task={task} selected={task.id === selectedId} today={today} now={now} timezone={timezone}
                variant={variant} list={showList ? listInfo.get(task.listId) : undefined} index={n++} currentUserId={currentUserId}
              />
            ))}
          </Section>
        );
      })}
    </div>
  );
}

function Section({ section, children }: { section: TaskSection; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(!section.folded);
  const head = (
    <>
      {section.folded && <ChevronRight aria-hidden="true" className="pui-caret -ml-0.5 text-muted" />}
      <span className={`text-heading ${section.late ? 'text-danger' : ''}`}>{section.label}</span>
      <span className="text-body text-muted">{section.tasks.length}</span>
      {section.hint && <span className="ml-auto hidden text-caption text-muted sm:inline">{section.hint}</span>}
    </>
  );
  return (
    <section
      aria-label={section.bare ? undefined : section.label}
      onDragOver={(e) => {
        if (!section.onDropTask || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id || !section.onDropTask) return;
        e.preventDefault();
        section.onDropTask(id);
      }}
      className={over ? 'rounded-card outline-2 outline-offset-4 outline-dashed outline-accent' : undefined}
    >
      {!section.bare && (section.folded ? (
        <h2>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-2 rounded-card px-3 text-left transition-colors hover:bg-hover">
            {head}
          </button>
        </h2>
      ) : (
        <h2 className="flex min-h-11 items-center gap-2 px-3">{head}</h2>
      ))}
      <div className="pui-fold" data-open={open} inert={!open}>
        <ul className="flex flex-col">{children}</ul>
      </div>
    </section>
  );
}
