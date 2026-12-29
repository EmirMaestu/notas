'use client';

import { Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { TaskEvent, TaskState } from '@/core/events';
import type { TaskLinks, TaskRef, TaskWithDetails } from '@/core/tasks';
import type { ActionResult } from '@/lib/action-result';
import { formatAgo } from '@/lib/format';
import {
  addCommentAction, linkTasksAction, undoEventAction, unlinkTasksAction,
} from '@/app/app/actions';
import { EmojiText } from '../icons';
import { Avatar } from '../avatar';
import { useToast } from '../toast';
import { button, field, iconButton, selectField } from '../ui';
import { SAVE_ERROR, useWorkspace } from '../workspace-context';
import { STATE_LABEL, StateIcon } from './status';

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

function LinkedTask({ r, onRemove }: { r: TaskRef & { linkId: string }; onRemove: () => void }) {
  const { taskHref } = useWorkspace();
  const closed = r.status === 'completed';
  return (
    <li className="group flex min-h-11 items-center gap-3 rounded-field px-3 transition-colors hover:bg-hover">
      <StateIcon state={r.state} size={18} label={STATE_LABEL[r.state]} />
      <Link href={taskHref(r.id)} scroll={false} className={`flex min-w-0 flex-1 items-center self-stretch text-body-lg ${closed ? 'text-muted line-through' : ''}`}>
        <span className="truncate"><EmojiText>{r.title}</EmojiText></span>
      </Link>
      <span className="shrink-0 text-caption text-muted">{r.shortId}</span>
      <button type="button" onClick={onRemove} aria-label={`Quitar vínculo con ${r.shortId}`} title="Quitar vínculo" className={iconButton('sm', 'reveal -mr-1.5')}>
        <X size={18} aria-hidden="true" />
      </button>
    </li>
  );
}

export function LinksPanel({ task, links, focusInput }: { task: TaskWithDetails; links: TaskLinks; focusInput?: boolean }) {
  const { run, pending, toast } = useRun();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusInput) input.current?.focus(); }, [focusInput]);
  const [kind, setKind] = useState<'blocks' | 'blocked_by' | 'relates' | 'duplicates' | 'spawned_from'>('blocked_by');
  const [ref, setRef] = useState('');
  const remove = (id: string) => run(() => unlinkTasksAction(id));
  const groups: [string, (TaskRef & { linkId: string })[]][] = [
    ['Espera a', links.blockedBy], ['Bloquea a', links.blocks], ['Relacionadas', links.relates], ['Duplicada de', links.duplicateOf], ['Duplicadas', links.duplicates],
    ['Se desprende de', links.spawnedFrom], ['Desprendidas', links.spawned],
  ];

  function add(e: React.FormEvent) {
    e.preventDefault();
    const value = ref.trim();
    if (!value) return;
    run(() => linkTasksAction(task.id, value, kind), () => { setRef(''); toast({ tone: 'ok', message: `${LINK_LABEL[kind]} ${value.toUpperCase()}` }); });
  }

  return (
    <section aria-label="Dependencias" className="flex flex-col gap-3 border-t border-line pt-5">
      <h3 className="text-heading">Dependencias</h3>
      {groups.filter(([, rs]) => rs.length).map(([label, rs]) => (
        <div key={label}>
          <h4 className="text-caption font-semibold text-muted">{label}</h4>
          <ul className="-mx-3">{rs.map((r) => <LinkedTask key={r.linkId} r={r} onRemove={() => remove(r.linkId)} />)}</ul>
        </div>
      ))}
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <select aria-label="Tipo de vínculo" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={`${selectField} pui-input--sm w-auto! flex-1 basis-40`}>
          {Object.entries(LINK_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input
          ref={input} value={ref} onChange={(e) => setRef(e.target.value)} aria-label="ID de la otra tarea" placeholder="ID, por ejemplo TRAB-42"
          autoCapitalize="characters" autoComplete="off" className={`${field} pui-input--sm w-auto! min-w-0 flex-1 basis-40`}
        />
        <button type="submit" disabled={pending || !ref.trim()} className={button('secondary', 'md')}>Vincular</button>
      </form>
    </section>
  );
}

// ---------- Actividad ----------

function describe(e: TaskEvent): string {
  const p = e.payload as Record<string, unknown>;
  switch (e.kind) {
    case 'created': return p.recurringFrom ? 'creó la siguiente repetición' : 'creó la tarea';
    case 'child_added': return `agregó el paso «${String(p.title ?? '')}»`;
    case 'state': return p.inferred ? `pasó a ${STATE_LABEL[p.to as TaskState] ?? p.to} por el avance de sus pasos`
      : p.reason === 'duplicate' ? 'la marcó como duplicada (cancelada)'
      : `la pasó de ${STATE_LABEL[p.from as TaskState] ?? p.from} a ${STATE_LABEL[p.to as TaskState] ?? p.to}`;
    case 'assigned': return p.to ? 'la asignó' : 'le sacó la asignación';
    case 'edited': {
      const fields = (p.fields as string[] | undefined) ?? [];
      const names: Record<string, string> = { title: 'el título', description: 'la descripción', dueDate: 'la fecha', dueTime: 'la hora', priority: 'la prioridad', estimate: 'el tamaño', recurrence: 'la repetición', milestoneId: 'el hito' };
      return `cambió ${fields.map((f) => names[f] ?? f).join(', ')}`;
    }
    case 'moved': return 'la movió de lista';
    case 'deleted': return 'la mandó a la papelera';
    case 'restored': return 'la restauró';
    case 'parent': return p.to ? 'la convirtió en paso de otra' : 'la separó de su tarea';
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
    <div className="flex flex-col gap-5">
      <form onSubmit={send} className="flex flex-col gap-2">
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Comentario" placeholder="Escribir un comentario"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }} className={`${field} min-h-20! resize-none`}
        />
        <button type="submit" disabled={pending || !text.trim()} className={button('secondary', 'md', 'self-end')}>Comentar</button>
      </form>
      <ol className="flex flex-col gap-4">
        {shown.map((e) => {
          const ai = e.via?.startsWith('mcp:') ? e.via.slice(4) || 'IA' : null;
          const who = ai ?? (e.actorName || e.actorEmail || 'Alguien');
          const when = formatAgo(new Date(e.createdAt), new Date(now), timezone);
          const undoable = ai && (e.kind === 'created' || (e.kind === 'state' && !(e.payload as { inferred?: boolean }).inferred));
          return (
            <li key={e.id} className="flex gap-3">
              {ai ? (
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-tint text-tint-fg"><Sparkles size={16} /></span>
              ) : (
                <Avatar person={{ name: e.actorName ?? '', email: e.actorEmail ?? '' }} size={32} />
              )}
              <div className="min-w-0 flex-1 text-body text-soft">
                {e.kind === 'comment' ? (
                  <>
                    <p><b className="font-semibold text-fg">{who}</b> <span className="text-caption text-muted">{when}</span></p>
                    <p className="mt-1 rounded-card bg-sunken whitespace-pre-wrap px-4 py-3 text-fg [overflow-wrap:anywhere]">{String((e.payload as { text?: string }).text ?? '')}</p>
                  </>
                ) : (
                  <>
                    <p className="[overflow-wrap:anywhere]"><b className="font-semibold text-fg">{who}</b> {describe(e)}</p>
                    <p className="flex items-center gap-3 text-caption text-muted">
                      {when}
                      {undoable && (
                        <button type="button" disabled={pending} onClick={() => run(() => undoEventAction(e.id), () => toast({ tone: 'ok', message: 'Cambio deshecho' }))} className="pui-link">
                          Deshacer
                        </button>
                      )}
                    </p>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
