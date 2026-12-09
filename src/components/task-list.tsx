'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Folder, ListWithRole } from '@/core/lists';
import type { TaskWithDetails } from '@/core/tasks';
import { listDisplayName } from '@/lib/list-groups';
import { createdViaClient } from '@/lib/format';
import { DRAG_TYPE, TaskItem, type TaskItemVariant } from './task-item';
import { useToast } from './toast';
import { useWorkspace } from './workspace-context';

export interface TaskSection {
  key: string;
  label: string;
  /** Texto mono a la derecha del título («3 TAREAS · 5 HIJAS»). */
  meta?: string;
  /** Pista a la derecha («ARRASTRÁ AL PLAN»). */
  hint?: string;
  tasks: TaskWithDetails[];
  late?: boolean;
  /** Motivo por tarea (sugeridas, vencidas). */
  reasons?: Map<string, { label: string; late?: boolean }>;
  /** Soltar una fila acá. */
  onDropTask?: (taskId: string) => void;
  dropLabel?: string;
  /** Sin numerar ni título (lista simple). */
  bare?: boolean;
}

const OPEN_KEY = 'notas:abiertas';

function readOpen(): Set<string> | null {
  try {
    const raw = sessionStorage.getItem(OPEN_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

export function TaskList({
  sections, childTasks, selectedId, today, now, timezone, lists, folders, showListName, variant, empty,
}: {
  sections: TaskSection[]; childTasks: TaskWithDetails[]; selectedId?: string; today: string; now: string; timezone: string;
  lists: ListWithRole[]; folders: Folder[]; showListName: boolean; variant: TaskItemVariant; empty: React.ReactNode;
}) {
  const all = sections.flatMap((s) => s.tasks);
  // Ids ya vistos: las tareas que aparecen después (otra pestaña, la IA, «Deshacer») entran con fundido.
  const [initial] = useState(() => new Set([...all, ...childTasks].map((t) => t.id)));
  const seen = useRef(initial);
  const toast = useToast();
  const { openTask } = useWorkspace();

  // Padres desplegados: por defecto los que ya arrancaron (algo hecho, no todo).
  const [open, setOpen] = useState<Set<string>>(() => new Set(
    all.filter((t) => t.childCount > 0 && (t.progress ?? 0) > 0 && (t.progress ?? 0) < 100).map((t) => t.id),
  ));
  useEffect(() => {
    const saved = readOpen();
    if (saved) setOpen(saved);
  }, []);
  const toggleOpen = useCallback((id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify([...next])); } catch { /* modo privado */ }
    return next;
  }), []);

  useEffect(() => {
    const fresh = [...all, ...childTasks].filter((t) => !seen.current.has(t.id));
    for (const t of fresh) seen.current.add(t.id);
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

  if (sections.every((s) => s.tasks.length === 0 && !s.onDropTask)) return <>{empty}</>;

  const listInfo = new Map(lists.map((l) => [l.id, l]));
  const foldersById = new Map(folders.map((f) => [f.id, f]));
  // Hijas por padre (de lo que vino desplegado y de lo que está a la vista).
  const byParent = new Map<string, TaskWithDetails[]>();
  for (const t of [...childTasks, ...all]) {
    if (!t.parentId) continue;
    const arr = byParent.get(t.parentId) ?? [];
    if (!arr.some((x) => x.id === t.id)) arr.push(t);
    byParent.set(t.parentId, arr);
  }
  for (const arr of byParent.values()) {
    arr.sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || a.sortOrder - b.sortOrder || a.number - b.number);
  }

  function rows(task: TaskWithDetails, level: number, reasons: TaskSection['reasons'], parentDue: string | null): React.ReactNode[] {
    const info = listInfo.get(task.listId);
    const kids = byParent.get(task.id) ?? [];
    const isOpen = open.has(task.id);
    const out: React.ReactNode[] = [
      <TaskItem
        key={task.id} task={task} selected={task.id === selectedId} today={today} now={now} timezone={timezone}
        variant={variant} isNew={!seen.current.has(task.id)} level={level} parentDue={parentDue}
        open={isOpen} onToggleOpen={task.childCount > 0 && kids.length > 0 ? () => toggleOpen(task.id) : undefined}
        reason={reasons?.get(task.id)}
        list={showListName && info && level === 0 ? { name: listDisplayName(info, foldersById), color: info.color } : undefined}
      />,
    ];
    if (isOpen && level < 3) for (const kid of kids) out.push(...rows(kid, level + 1, reasons, task.dueDate));
    return out;
  }

  let n = 0;
  return (
    <div className="flex flex-col gap-11">
      {sections.map((section) => {
        // Las que tienen a su padre en la misma vista se muestran debajo de él.
        const own = new Set(section.tasks.map((t) => t.id));
        const roots = section.tasks.filter((t) => !t.parentId || !own.has(t.parentId));
        if (roots.length === 0 && !section.onDropTask) return null;
        n += 1;
        const kids = section.tasks.reduce((acc, t) => acc + t.childCount, 0);
        return (
          <Section key={section.key} section={section} index={n} count={roots.length} kids={kids}>
            {roots.length > 0 ? (
              <ul className="flex flex-col border-t border-line">
                {roots.map((task) => rows(task, 0, section.reasons, null))}
              </ul>
            ) : (
              <p className="patio-meta border border-dashed border-line px-4 py-8 text-center text-muted">{section.dropLabel ?? 'Soltá una tarea acá'}</p>
            )}
          </Section>
        );
      })}
    </div>
  );
}

function Section({
  section, index, count, kids, children,
}: { section: TaskSection; index: number; count: number; kids: number; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const meta = section.meta ?? `${count} ${count === 1 ? 'tarea' : 'tareas'}${kids ? ` · ${kids} ${kids === 1 ? 'hija' : 'hijas'}` : ''}`;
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
        <h2 className="flex items-baseline gap-3.5 px-1 pb-3.5">
          <span className="patio-id text-muted">{String(index).padStart(2, '0')}</span>
          <span className={`font-display text-[24px] font-bold uppercase leading-none tracking-[.01em] ${section.late ? 'text-danger' : ''}`}>
            {section.label}
          </span>
          <span className="patio-meta text-muted">{meta}</span>
          {section.hint && <span className="patio-meta ml-auto hidden text-muted sm:inline">{section.hint}</span>}
        </h2>
      )}
      {children}
    </section>
  );
}
