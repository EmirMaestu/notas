'use client';

import { ArrowRight, Lock, Plus, Sparkles, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { TaskEvent, TaskState } from '@/core/events';
import type { TaskLinks, TaskRef, TaskWithDetails } from '@/core/tasks';
import type { ActionResult } from '@/lib/action-result';
import { formatAgo, formatChipDate } from '@/lib/format';
import {
  addCommentAction, breakdownAction, createChildrenAction, linkTasksAction, quickAddAction, setTaskStateAction,
  templateFromTaskAction, undoEventAction, unlinkTasksAction,
} from '@/app/app/actions';
import { Avatar } from '../avatar';
import { useToast } from '../toast';
import { SAVE_ERROR } from '../workspace-context';
import { SegmentedBar, STATE_LABEL, StateIcon } from './status';

/** Título de sección de la ficha: mono, mayúsculas, con dato a la derecha. */
export function FichaHeading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h3 className="flex items-baseline gap-3 border-b border-fg pb-1.5">
      <span className="font-display text-[15px] font-bold uppercase leading-none tracking-[.02em]">{children}</span>
      {aside && <span className="patio-meta ml-auto text-muted">{aside}</span>}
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

// ---------- Estado ----------

const STATES: TaskState[] = ['todo', 'in_progress', 'in_review', 'done', 'canceled'];

export function StatePill({ task }: { task: TaskWithDetails }) {
  const { run, pending } = useRun();
  const [local, setLocal] = useState<TaskState | null>(null);
  const state = local ?? task.state;
  const inferred = task.childCount > 0;
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <label className="relative inline-flex h-8 items-center gap-2 rounded-full border border-fg bg-surface pl-2.5 pr-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-fg">
        <StateIcon state={state} size={14} />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[.12em]">{STATE_LABEL[state]}</span>
        <select
          aria-label="Estado" value={state} disabled={pending}
          onChange={(e) => {
            const next = e.target.value as TaskState;
            setLocal(next);
            run(() => setTaskStateAction(task.id, next), () => setLocal(null));
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {STATES.map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
        </select>
      </label>
      {inferred && <span className="patio-meta text-muted">Inferido de sus hijas</span>}
      {task.blockedBy.length > 0 && task.status === 'pending' && (
        <span className="patio-meta flex items-center gap-1 text-danger"><Lock size={11} aria-hidden="true" />Bloqueada</span>
      )}
    </div>
  );
}

// ---------- Hijas ----------

function ChildRow({ task, all, level, today }: { task: TaskWithDetails; all: TaskWithDetails[]; level: number; today: string }) {
  const pathname = usePathname();
  const { run } = useRun();
  const [done, setDone] = useState<boolean | null>(null);
  const isDone = done ?? task.status === 'completed';
  const kids = all.filter((t) => t.parentId === task.id);
  const blocked = !isDone && task.blockedBy.length > 0;
  return (
    <>
      <li className="flex min-h-9 items-center gap-2.5 border-b border-line-soft py-1" style={{ paddingLeft: level * 22 }}>
        <button
          type="button" role="checkbox" aria-checked={isDone}
          aria-label={isDone ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`}
          onClick={() => { const next = !isDone; setDone(next); run(() => setTaskStateAction(task.id, next ? 'done' : 'todo'), () => setDone(null)); }}
          className="grid h-5 w-5 place-items-center"
        >
          <StateIcon state={isDone ? 'done' : task.state === 'done' ? 'todo' : task.state} size={15} />
        </button>
        <Link href={`${pathname}?t=${task.id}`} scroll={false} className="flex min-w-0 flex-1 items-center gap-2 hover:underline">
          <span className={`truncate text-[13.5px] ${isDone ? 'text-muted line-through' : ''} ${kids.length ? 'font-semibold' : ''}`}>{task.title}</span>
          {blocked && <Lock size={12} aria-label="Bloqueada" className="shrink-0 text-muted" />}
        </Link>
        {task.dueDate && <span className={`patio-id shrink-0 ${!isDone && task.dueDate < today ? 'font-bold text-danger' : 'text-muted'}`}>{formatChipDate(task.dueDate, today)}</span>}
        {task.assignee && <Avatar person={task.assignee} size={18} />}
        <span className="patio-id w-[70px] shrink-0 text-right text-muted">{task.shortId}</span>
      </li>
      {kids.map((k) => <ChildRow key={k.id} task={k} all={all} level={level + 1} today={today} />)}
    </>
  );
}

export function ChildrenPanel({ task, descendants, today }: { task: TaskWithDetails; descendants: TaskWithDetails[]; today: string }) {
  const { run, pending, toast } = useRun();
  const [text, setText] = useState('');
  const [proposal, setProposal] = useState<{ source: 'ia' | 'texto'; titles: string[]; picked: Set<number> } | null>(null);
  const direct = descendants.filter((t) => t.parentId === task.id);
  const done = direct.filter((t) => t.state === 'done').length;
  const counted = direct.filter((t) => t.state !== 'canceled').length;

  function add(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    run(() => quickAddAction(value, { parentId: task.id }));
  }

  function breakdown() {
    run(() => breakdownAction(task.id), (data) => {
      const p = data as { source: 'ia' | 'texto'; titles: string[] };
      if (p.titles.length === 0) {
        toast({ tone: 'error', duration: 9000, message: `No encontré pasos para proponer. Escribí una lista en la descripción, o pedile a Claude por el conector: «desglosá ${task.shortId}».` });
        return;
      }
      setProposal({ ...p, picked: new Set(p.titles.map((_, i) => i)) });
    });
  }

  return (
    <section className="flex flex-col gap-2.5">
      <FichaHeading aside={counted ? `${done} de ${counted} hechas · ${task.progress ?? 0} %` : undefined}>Hijas</FichaHeading>
      {counted > 0 && (
        <>
          <SegmentedBar stats={task.childStats} />
          <p className="patio-meta flex flex-wrap gap-x-3 gap-y-1 text-muted">
            <span className="flex items-center gap-1"><span className="h-2 w-2 bg-done" />{task.childStats.done} hechas</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 bg-amber" />{task.childStats.active} en curso</span>
            <span className="flex items-center gap-1"><span className="patio-hatch h-2 w-2" />{task.childStats.blocked} bloqueadas</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 border border-line" />{task.childStats.todo} por hacer</span>
          </p>
        </>
      )}
      {direct.length > 0 && (
        <ul>{direct.map((c) => <ChildRow key={c.id} task={c} all={descendants} level={0} today={today} />)}</ul>
      )}
      <form onSubmit={add} className="flex items-center gap-2 border-b border-dashed border-line py-1">
        <Plus size={15} aria-hidden="true" className="text-muted" />
        <input
          value={text} onChange={(e) => setText(e.target.value)} aria-label="Agregar una hija" placeholder="Agregá una hija… (admite fecha, !alta, #etiqueta)"
          className="min-w-0 flex-1 bg-transparent py-1.5 text-[13.5px] outline-none placeholder:text-muted"
        />
      </form>
      {proposal ? (
        <div className="patio-card flex flex-col gap-2 p-3">
          <p className="patio-meta flex items-center gap-1.5">
            <Sparkles size={11} aria-hidden="true" />
            {proposal.source === 'ia' ? 'Propuesta de Claude' : 'Propuesta desde la descripción'}
          </p>
          <ul className="flex flex-col gap-1">
            {proposal.titles.map((t, i) => (
              <li key={t}>
                <label className="flex items-start gap-2 text-[13.5px]">
                  <input
                    type="checkbox" checked={proposal.picked.has(i)} className="mt-1 accent-[var(--fg)]"
                    onChange={() => setProposal((p) => {
                      if (!p) return p;
                      const picked = new Set(p.picked);
                      if (picked.has(i)) picked.delete(i);
                      else picked.add(i);
                      return { ...p, picked };
                    })}
                  />
                  {t}
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button" disabled={pending || proposal.picked.size === 0}
              onClick={() => {
                const titles = proposal.titles.filter((_, i) => proposal.picked.has(i));
                run(() => createChildrenAction(task.id, titles), () => { setProposal(null); toast({ tone: 'ai', message: `${titles.length} hijas creadas` }); });
              }}
              className="inline-flex h-8 items-center rounded-full bg-fg px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] text-bg hover:bg-neon hover:text-ink disabled:opacity-50"
            >
              Crear {proposal.picked.size} hijas
            </button>
            <button type="button" onClick={() => setProposal(null)} className="inline-flex h-8 items-center rounded-full border border-fg px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] hover:bg-hover">
              Descartar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button" onClick={breakdown} disabled={pending}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-neon px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] text-ink shadow-[2px_2px_0_var(--shadow-color)] disabled:opacity-50"
          >
            <Sparkles size={12} aria-hidden="true" />{pending ? 'Pensando…' : 'Desglosar con IA'}
          </button>
          {direct.length > 0 && (
            <button
              type="button" disabled={pending}
              onClick={() => run(() => templateFromTaskAction(task.id), () => toast({ tone: 'ai', message: 'Guardada como plantilla' }))}
              className="inline-flex h-8 items-center rounded-full border border-fg px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] hover:bg-hover"
            >
              Guardar como plantilla
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- Dependencias y vínculos ----------

const LINK_LABEL: Record<string, string> = {
  blocks: 'Bloquea a', blocked_by: 'Bloqueada por', relates: 'Relacionada con', duplicates: 'Duplicada de', spawned_from: 'Se desprende de',
};

function RefChip({ r, onRemove }: { r: TaskRef & { linkId: string }; onRemove?: () => void }) {
  const pathname = usePathname();
  const closed = r.status === 'completed';
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 border border-fg bg-surface py-1 pl-2 pr-1 text-[12.5px]">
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

export function LinksPanel({ task, links }: { task: TaskWithDetails; links: TaskLinks }) {
  const { run, pending, toast } = useRun();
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
    <section className="flex flex-col gap-2.5">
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
          value={ref} onChange={(e) => setRef(e.target.value)} aria-label="ID de la otra tarea" placeholder="TRAB-42"
          className="h-8 min-w-0 flex-1 border-b border-line bg-transparent font-mono text-[12px] uppercase outline-none placeholder:normal-case placeholder:text-muted focus:border-fg"
        />
        <button type="submit" disabled={pending || !ref.trim()} className="inline-flex h-8 items-center rounded-full bg-fg px-3 font-mono text-[10px] font-bold uppercase tracking-[.12em] text-bg disabled:opacity-40">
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
      <FichaHeading aside={`${events.length} eventos`}>Actividad</FichaHeading>
      <form onSubmit={send} className="flex flex-col gap-2">
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Comentario"
          placeholder="Comentá o mencioná con @"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }}
          className="resize-none border border-fg bg-surface px-3 py-2 text-[13.5px] outline-none placeholder:text-muted focus-visible:shadow-[3px_3px_0_var(--shadow-color)]"
        />
        <button type="submit" disabled={pending || !text.trim()} className="self-end rounded-full bg-fg px-4 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[.14em] text-bg hover:bg-neon hover:text-ink disabled:opacity-40">
          Enviar
        </button>
      </form>
      <ol className="flex flex-col gap-3">
        {shown.map((e) => {
          const ai = e.via?.startsWith('mcp:') ? e.via.slice(4) || 'IA' : null;
          const who = ai ?? (e.actorName || e.actorEmail || 'Alguien');
          const when = formatAgo(new Date(e.createdAt), new Date(now), timezone);
          const undoable = ai && (e.kind === 'created' || (e.kind === 'state' && !(e.payload as { inferred?: boolean }).inferred));
          return (
            <li key={e.id} className="flex gap-2.5">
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
