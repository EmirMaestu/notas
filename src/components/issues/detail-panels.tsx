'use client';

import { ArrowRight, Sparkles, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { TaskEvent, TaskState } from '@/core/events';
import type { TaskLinks, TaskRef, TaskWithDetails } from '@/core/tasks';
import type { ActionResult } from '@/lib/action-result';
import { formatAgo } from '@/lib/format';
import {
  addCommentAction, linkTasksAction, undoEventAction, unlinkTasksAction,
} from '@/app/app/actions';
import { Avatar } from '../avatar';
import { useToast } from '../toast';
import { SAVE_ERROR } from '../workspace-context';
import { STATE_LABEL, StateIcon } from './status';

/** Título de sección de la ficha: mono, mayúsculas, con dato a la derecha. */
export function FichaHeading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h3 className="flex items-baseline gap-3">
      <span className="font-mono text-[11px] font-bold uppercase tracking-[.12em]">{children}</span>
      {aside && <span className="meta-10 ml-auto text-muted">{aside}</span>}
    </h3>
  );
}

function useRun() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown>>, ok?: (data: unknown) => void) => start(async () => {
    try {
      const result = await fn();
      if (result.ok) ok?.(result.data);
      else toast({ tone: 'error', message: result.error });
    } catch {
      toast({ tone: 'error', message: SAVE_ERROR });
    }
  });
  return { run, pending, toast };
}

// ---------- Dependencias y vínculos ----------

const LINK_LABEL: Record<string, string> = {
  blocks: 'Bloquea a', blocked_by: 'Bloqueada por', relates: 'Relacionada con', duplicates: 'Duplicada de', spawned_from: 'Se desprende de',
};

function RefChip({ r, onRemove }: { r: TaskRef & { linkId: string }; onRemove?: () => void }) {
  const pathname = usePathname();
  const closed = r.status === 'completed';
  return (
    <span className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface pl-2.5 pr-1 text-[12.5px] transition-colors hover:border-fg">
      <StateIcon state={r.state} size={11} />
      <Link href={`${pathname}?t=${r.id}`} scroll={false} className="flex min-w-0 items-center gap-1.5 hover:underline">
        <span className="patio-id shrink-0 text-muted">{r.shortId}</span>
        <span className={`truncate ${closed ? 'text-muted line-through' : ''}`}>{r.title}</span>
      </Link>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Quitar vínculo con ${r.shortId}`} className="grid h-5 w-5 place-items-center text-muted hover:text-fg">
          <X size={12} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

export function LinksPanel({ task, links, focusInput }: { task: TaskWithDetails; links: TaskLinks; focusInput?: boolean }) {
  const { run, pending, toast } = useRun();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusInput) input.current?.focus(); }, [focusInput]);
  const [kind, setKind] = useState<'blocks' | 'blocked_by' | 'relates' | 'duplicates' | 'spawned_from'>('blocked_by');
  const [ref, setRef] = useState('');
  const remove = (id: string) => run(() => unlinkTasksAction(id));
  const hasDeps = links.blockedBy.length > 0 || links.blocks.length > 0;
  const others: [string, (TaskRef & { linkId: string })[]][] = [
    ['Relacionadas', links.relates], ['Duplicada de', links.duplicateOf], ['Duplicadas', links.duplicates],
    ['Se desprende de', links.spawnedFrom], ['Desprendidas', links.spawned],
  ];

  function add(e: React.FormEvent) {
    e.preventDefault();
    const value = ref.trim();
    if (!value) return;
    run(() => linkTasksAction(task.id, value, kind), () => { setRef(''); toast({ tone: 'ai', message: `${LINK_LABEL[kind]} ${value.toUpperCase()}` }); });
  }

  return (
    <section className="animate-rise flex flex-col gap-2.5">
      <FichaHeading aside={task.blockedBy.length ? `${task.blockedBy.length} bloqueo${task.blockedBy.length === 1 ? '' : 's'} abierto${task.blockedBy.length === 1 ? '' : 's'}` : undefined}>Dependencias</FichaHeading>
      {hasDeps && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2" aria-label="Mapa de dependencias">
          <div className="flex min-w-0 flex-col gap-1.5">
            {links.blockedBy.length ? links.blockedBy.map((r) => <RefChip key={r.linkId} r={r} onRemove={() => remove(r.linkId)} />)
              : <span className="patio-meta text-muted">Nada la bloquea</span>}
          </div>
          <div className="flex flex-col items-center gap-1 text-muted">
            <ArrowRight size={14} aria-hidden="true" />
            <span className="whitespace-nowrap bg-fg px-2 py-1 font-mono text-[10px] font-bold text-bg">{task.shortId}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            {links.blocks.length ? links.blocks.map((r) => <RefChip key={r.linkId} r={r} onRemove={() => remove(r.linkId)} />)
              : <span className="patio-meta text-muted">No bloquea a nadie</span>}
          </div>
        </div>
      )}
      {others.filter(([, rs]) => rs.length).map(([label, rs]) => (
        <div key={label} className="flex flex-col gap-1.5">
          <span className="patio-meta text-muted">{label}</span>
          <div className="flex flex-wrap gap-1.5">{rs.map((r) => <RefChip key={r.linkId} r={r} onRemove={() => remove(r.linkId)} />)}</div>
        </div>
      ))}
      <form onSubmit={add} className="flex items-center gap-2">
        <select
          aria-label="Tipo de vínculo" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}
          className="h-8 shrink-0 rounded-full border border-fg bg-surface px-2.5 font-mono text-[10px] font-bold uppercase tracking-[.08em]"
        >
          {Object.entries(LINK_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input
          ref={input} value={ref} onChange={(e) => setRef(e.target.value)} aria-label="ID de la otra tarea" placeholder="TRAB-42"
          className="h-8 min-w-0 flex-1 border-b border-line bg-transparent font-mono text-[12px] uppercase outline-none placeholder:normal-case placeholder:text-muted focus:border-fg"
        />
        <button type="submit" disabled={pending || !ref.trim()} className="patio-btn patio-btn-solid h-8 px-3.5 text-[10px] disabled:opacity-40">
          Vincular
        </button>
      </form>
    </section>
  );
}

// ---------- Actividad ----------

function describe(e: TaskEvent): string {
  const p = e.payload as Record<string, unknown>;
  switch (e.kind) {
    case 'created': return p.recurringFrom ? 'creó la siguiente repetición' : 'creó la tarea';
    case 'child_added': return `agregó la hija «${String(p.title ?? '')}»`;
    case 'state': return p.inferred ? `pasó a ${STATE_LABEL[p.to as TaskState] ?? p.to} (inferido de sus hijas)`
      : p.reason === 'duplicate' ? 'la marcó como duplicada (cancelada)'
      : `cambió el estado: ${STATE_LABEL[p.from as TaskState] ?? p.from} → ${STATE_LABEL[p.to as TaskState] ?? p.to}`;
    case 'assigned': return p.to ? 'la asignó' : 'le sacó la asignación';
    case 'edited': {
      const fields = (p.fields as string[] | undefined) ?? [];
      const names: Record<string, string> = { title: 'el título', description: 'la descripción', dueDate: 'la fecha', dueTime: 'la hora', priority: 'la prioridad', estimate: 'el tamaño', recurrence: 'la repetición', milestoneId: 'el hito' };
      return `cambió ${fields.map((f) => names[f] ?? f).join(', ')}`;
    }
    case 'moved': return 'la movió de lista';
    case 'deleted': return 'la mandó a la papelera';
    case 'restored': return 'la restauró';
    case 'parent': return p.to ? 'la convirtió en hija' : 'la sacó de su padre';
    case 'link': return `${p.incoming ? 'quedó vinculada' : 'la vinculó'} (${LINK_LABEL[String(p.kind)] ?? p.kind} «${String(p.title ?? '')}»)`;
    case 'unlink': return 'quitó un vínculo';
    default: return e.kind;
  }
}

export function ActivityPanel({ task, events, now, timezone }: { task: TaskWithDetails; events: TaskEvent[]; now: string; timezone: string }) {
  const { run, pending, toast } = useRun();
  const [text, setText] = useState('');
  const shown = [...events].reverse().slice(0, 40);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    run(() => addCommentAction(task.id, value), () => setText(''));
  }

  return (
    <section className="flex flex-col gap-3">
      <form onSubmit={send} className="flex flex-col gap-2">
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Comentario"
          placeholder="Comentá o mencioná con @"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }}
          className="resize-none border border-fg bg-surface px-3 py-2 text-[13.5px] outline-none placeholder:text-muted focus-visible:shadow-[3px_3px_0_var(--shadow-color)]"
        />
        <button type="submit" disabled={pending || !text.trim()} className="patio-btn patio-btn-solid h-8 self-end px-4 text-[10px] disabled:opacity-40">
          Enviar
        </button>
      </form>
      <ol className="flex flex-col gap-3">
        {shown.map((e, i) => {
          const ai = e.via?.startsWith('mcp:') ? e.via.slice(4) || 'IA' : null;
          const who = ai ?? (e.actorName || e.actorEmail || 'Alguien');
          const when = formatAgo(new Date(e.createdAt), new Date(now), timezone);
          const undoable = ai && (e.kind === 'created' || (e.kind === 'state' && !(e.payload as { inferred?: boolean }).inferred));
          return (
            <li key={e.id} className="stagger flex gap-2.5" style={{ '--i': i } as React.CSSProperties}>
              {ai ? (
                <span aria-hidden="true" className="grid h-[22px] w-[22px] shrink-0 place-items-center bg-neon text-ink"><Sparkles size={12} /></span>
              ) : (
                <Avatar person={{ name: e.actorName ?? '', email: e.actorEmail ?? '' }} size={22} />
              )}
              <div className="min-w-0 flex-1">
                {e.kind === 'comment' ? (
                  <>
                    <p className="text-[12.5px]"><b className="font-semibold">{who}</b> <span className="patio-id text-muted">{when}</span></p>
                    <p className="mt-1 whitespace-pre-wrap border border-line bg-surface px-3 py-2 text-[13.5px]">{String((e.payload as { text?: string }).text ?? '')}</p>
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted">
                    <b className="font-semibold text-fg">{who}</b> {describe(e)} <span className="patio-id">· {when}</span>
                    {undoable && (
                      <button
                        type="button" disabled={pending}
                        onClick={() => run(() => undoEventAction(e.id), () => toast({ tone: 'ai', message: 'Cambio deshecho' }))}
                        className="ml-2 inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-[.12em] text-fg underline-offset-2 hover:underline"
                      >
                        <Undo2 size={11} aria-hidden="true" />Deshacer
                      </button>
                    )}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
