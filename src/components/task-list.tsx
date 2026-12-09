'use client';

import { useEffect, useRef, useState } from 'react';
import type { Folder, ListWithRole } from '@/core/lists';
import type { TaskWithDetails } from '@/core/tasks';
import { listDisplayName } from '@/lib/list-groups';
import { createdViaClient } from '@/lib/format';
import { DRAG_TYPE, TaskItem, type RowMeta, type TaskItemVariant } from './task-item';
import { useToast } from './toast';
import { useWorkspace } from './workspace-context';

export interface TaskSection {
  key: string;
  label: string;
  /** Pista a la derecha del título («Quedaron sin cerrar»). */
  hint?: string;
  tasks: TaskWithDetails[];
  /** Plegada al entrar (Hechas): se despliega con ▸. */
  folded?: boolean;
  /** Título en rojo (vencidas). */
  late?: boolean;
  /** Soltar una fila acá. */
  onDropTask?: (taskId: string) => void;
  /** Sin título (lista simple). */
  bare?: boolean;
}

export function TaskList({
  sections, selectedId, today, now, timezone, lists, folders, metaKind, variant, empty, compact, currentUserId,
}: {
  sections: TaskSection[]; selectedId?: string; today: string; now: string; timezone: string;
  lists: ListWithRole[]; folders: Folder[];
  /** Columna de 128 px: la lista (vistas mixtas), los pasos (dentro de una lista) o nada. */
  metaKind: 'list' | 'steps' | 'none';
  variant: TaskItemVariant; empty: React.ReactNode; compact: boolean; currentUserId: string;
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
  const foldersById = new Map(folders.map((f) => [f.id, f]));
  const metaFor = (t: TaskWithDetails): RowMeta => {
    if (metaKind === 'steps') return { kind: 'steps' };
    if (metaKind === 'none') return { kind: 'none' };
    const info = listInfo.get(t.listId);
    return info ? { kind: 'list', name: info.isInbox ? 'Bandeja' : listDisplayName(info, foldersById).split(' › ').at(-1)!, color: info.color } : { kind: 'none' };
  };

  let n = 0;
  return (
    <div className="flex flex-col gap-[22px]">
      {sections.map((section) => {
        if (section.tasks.length === 0) return null;
        return (
          <Section key={section.key} section={section}>
            {section.tasks.map((task) => (
              <TaskItem
                key={task.id} task={task} selected={task.id === selectedId} today={today} now={now} timezone={timezone}
                variant={variant} meta={metaFor(task)} index={n++} compact={compact} currentUserId={currentUserId}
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
  const count = section.tasks.length;
  const head = (
    <>
      <span className={`font-display text-[18px] font-bold uppercase leading-none ${section.late ? 'text-danger' : ''}`}>
        {section.folded && <span aria-hidden="true" className={`mr-1 inline-block transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${open ? 'rotate-90' : ''}`}>▸</span>}
        {section.label}
      </span>
      <span className="meta-10 text-muted">{count}</span>
      {section.hint && <span className="meta-10 ml-auto hidden text-muted sm:inline">{section.hint}</span>}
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
      className={over ? 'outline-2 outline-offset-4 outline-dashed outline-fg' : undefined}
    >
      {!section.bare && (
        section.folded ? (
          <h2>
            <button
              type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
              className={`flex w-full items-baseline gap-2.5 border-b pb-2 text-left transition-colors duration-200 ${open ? 'border-fg' : 'border-line text-muted hover:text-fg'}`}
            >
              {head}
            </button>
          </h2>
        ) : (
          <h2 className="flex items-baseline gap-2.5 border-b border-fg pb-2">{head}</h2>
        )
      )}
      <div
        className={`grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(.76,0,.24,1)] ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        inert={!open}
      >
        <ul className={`flex min-h-0 flex-col overflow-hidden ${section.bare ? 'border-t border-line' : ''}`}>{children}</ul>
      </div>
    </section>
  );
}
