'use client';

import { ArrowUpRight, ChevronDown, Plus, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import type { Subtask, TaskWithDetails } from '@/core/tasks';
import type { ActionResult } from '@/lib/action-result';
import { useSyncedField } from '@/lib/synced-field';
import {
  addSubtaskAction, breakdownAction, createChildrenAction, deleteSubtaskAction, promoteSubtaskAction, setTaskStateAction,
  updateSubtaskAction,
} from '@/app/app/actions';
import { splitLeadingEmoji } from '@/lib/emoji';
import { EmojiText, ICONS } from './icons';
import { ProgressBar, StateGlyph, glyphOf } from './issues/status';
import { useToast } from './toast';
import { button, iconButton } from './ui';
import { SAVE_ERROR, useWorkspace } from './workspace-context';

type Run = (fn: () => Promise<ActionResult<unknown>>, onFail?: () => void, onOk?: (data: unknown) => void) => void;

const ROW = 'group relative flex min-h-11 items-center gap-3 rounded-field px-3 text-body-lg transition-colors hover:bg-hover has-[input:focus-visible]:bg-hover';
const CHECK = "relative grid h-5 w-5 shrink-0 place-items-center rounded-full before:absolute before:-inset-3 before:content-['']";

/** Paso de checklist: círculo, título editable y, al pasar, el botón que lo convierte en tarea. */
function ChecklistStep({ subtask, index, run }: { subtask: Subtask; index: number; run: Run }) {
  const { value: title, setValue: setTitle, baseline } = useSyncedField(subtask.title);
  const lead = splitLeadingEmoji(title);
  const LeadIcon = lead.icon && ICONS[lead.icon];
  const [done, setDone] = useState(subtask.done);
  const [pop, setPop] = useState(false);
  useEffect(() => setDone(subtask.done), [subtask.done]);

  function saveTitle() {
    const clean = title.trim();
    if (!clean || (!lead.rest.trim() && splitLeadingEmoji(baseline.current).rest)) { setTitle(baseline.current); return; }
    setTitle(clean);
    if (clean === baseline.current) return;
    const previous = baseline.current;
    baseline.current = clean;
    run(() => updateSubtaskAction(subtask.id, { title: clean }), () => { baseline.current = previous; setTitle(previous); });
  }

  return (
    <li className={ROW}>
      <button
        type="button" role="checkbox" aria-checked={done} aria-label={`Completar subtarea "${subtask.title}"`}
        onClick={() => {
          const next = !done;
          setDone(next);
          setPop(true);
          run(() => updateSubtaskAction(subtask.id, { done: next }), () => setDone(subtask.done));
        }}
        className={CHECK}
      >
        <span className={pop ? 'glyph-pop' : ''}><StateGlyph glyph={done ? 'done' : 'todo'} size={20} /></span>
      </button>
      {LeadIcon && <LeadIcon size={18} aria-hidden="true" className="shrink-0 text-soft" />}
      <input
        value={lead.rest} onChange={(e) => setTitle(lead.prefix + e.target.value)} aria-label={`Editar subtarea ${index + 1}`}
        onBlur={saveTitle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Backspace' && lead.prefix && e.currentTarget.selectionEnd === 0) { e.preventDefault(); setTitle(lead.rest); }
        }}
        data-done={done || undefined}
        className={`min-w-0 flex-1 truncate bg-transparent text-body-lg outline-none focus-visible:outline-none ${done ? 'text-muted line-through' : ''}`}
      />
      <button
        type="button" onClick={() => run(() => promoteSubtaskAction(subtask.id))} aria-label={`Convertir "${subtask.title}" en tarea hija`}
        title="Convertir en tarea (con fecha y estado propios)" className={iconButton('sm', 'reveal')}
      >
        <ArrowUpRight size={18} aria-hidden="true" />
      </button>
      <button
        type="button" onClick={() => run(() => deleteSubtaskAction(subtask.id))} aria-label={`Borrar subtarea "${subtask.title}"`} title="Borrar paso"
        className={iconButton('sm', 'reveal -ml-2 -mr-1.5')}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </li>
  );
}

/** Paso que ya es tarea: su estado (cambiable con un clic) y su clave. */
function ChildStep({ task, run }: { task: TaskWithDetails; run: Run }) {
  const { taskHref } = useWorkspace();
  const [local, setLocal] = useState<boolean | null>(null);
  const [pop, setPop] = useState(false);
  const done = local ?? task.status === 'completed';
  const glyph = done ? 'done' : glyphOf({ ...task, state: task.state === 'done' ? 'todo' : task.state });
  return (
    <li className={ROW}>
      <button
        type="button" role="checkbox" aria-checked={done}
        aria-label={done ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`}
        onClick={() => {
          const next = !done;
          setLocal(next);
          setPop(true);
          run(() => setTaskStateAction(task.id, next ? 'done' : 'todo'), () => setLocal(null));
        }}
        className={CHECK}
      >
        <span className={pop ? 'glyph-pop' : ''}><StateGlyph glyph={glyph} size={20} /></span>
      </button>
      <Link
        href={taskHref(task.id)} scroll={false}
        className={`flex min-w-0 flex-1 self-stretch items-center ${done ? 'text-muted line-through' : ''}`}
      >
        <span className="truncate"><EmojiText>{task.title}</EmojiText></span>
      </Link>
      <span className="shrink-0 text-caption text-muted">{task.shortId}</span>
    </li>
  );
}

/**
 * «Pasos»: una sola lista con el checklist y las hijas. Todo empieza como paso; si necesita fecha, estado o
 * responsable, «Hacer tarea» le da clave y se abre como tarea. Las hechas se pliegan al final.
 */
export function Steps({ task, descendants, onError }: { task: TaskWithDetails; descendants: TaskWithDetails[]; onError: (e: string | null) => void }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [newTitle, setNewTitle] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [proposal, setProposal] = useState<{ source: 'ia' | 'texto'; titles: string[]; picked: Set<number> } | null>(null);

  const run: Run = (fn, onFail, onOk) => startTransition(async () => {
    try {
      const result = await fn();
      onError(result.ok ? null : result.error);
      if (result.ok) onOk?.(result.data);
      else onFail?.();
    } catch {
      onError(SAVE_ERROR);
      onFail?.();
    }
  });

  const children = descendants.filter((t) => t.parentId === task.id && t.state !== 'canceled');
  const openSubs = task.subtasks.filter((s) => !s.done);
  const doneSubs = task.subtasks.filter((s) => s.done);
  const openKids = children.filter((t) => t.status !== 'completed');
  const doneKids = children.filter((t) => t.status === 'completed');
  const total = task.subtasks.length + children.length;
  const doneCount = doneSubs.length + doneKids.length;

  function breakdown() {
    run(() => breakdownAction(task.id), undefined, (data) => {
      const p = data as { source: 'ia' | 'texto'; titles: string[] };
      if (p.titles.length === 0) {
        toast({ tone: 'error', duration: 9000, message: `No encontré pasos para proponer. Escribí una lista en la descripción, o pedile a Claude por el conector: «desglosá ${task.shortId}».` });
        return;
      }
      setProposal({ ...p, picked: new Set(p.titles.map((_, i) => i)) });
    });
  }

  return (
    <section aria-label="Pasos" className="flex flex-col border-t border-line pt-5">
      <div className="flex min-h-9 items-center gap-2">
        <h3 className="text-heading">Pasos</h3>
        {total > 0 && <span className="text-body text-muted">{doneCount} de {total}</span>}
        <button type="button" onClick={breakdown} disabled={pending} className={button('neutral', 'sm', 'ml-auto')}>
          <Sparkles size={16} aria-hidden="true" />
          {pending && !proposal ? 'Un momento…' : 'Desglosar con IA'}
        </button>
      </div>
      {total > 0 && <ProgressBar value={(doneCount / total) * 100} label="Pasos hechos" className="mt-3" />}

      {proposal && (
        <div className="mt-4 rounded-card bg-sunken flex animate-rise flex-col gap-3 p-4">
          <p className="text-label">{proposal.source === 'ia' ? 'Propuesta de Claude' : 'Propuesta a partir de la descripción'}</p>
          <ul className="flex flex-col">
            {proposal.titles.map((t, i) => (
              <li key={t}>
                <label className="flex min-h-10 items-center gap-3 text-body-lg">
                  <input
                    type="checkbox" checked={proposal.picked.has(i)} className="pui-check"
                    onChange={() => setProposal((p) => {
                      if (!p) return p;
                      const picked = new Set(p.picked);
                      if (picked.has(i)) picked.delete(i);
                      else picked.add(i);
                      return { ...p, picked };
                    })}
                  />
                  <span><EmojiText>{t}</EmojiText></span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button" disabled={pending || proposal.picked.size === 0}
              onClick={() => {
                const titles = proposal.titles.filter((_, i) => proposal.picked.has(i));
                const word = titles.length === 1 ? 'paso creado' : 'pasos creados';
                run(() => createChildrenAction(task.id, titles), undefined, () => { setProposal(null); toast({ tone: 'ok', message: `${titles.length} ${word}` }); });
              }}
              className={button('primary', 'md')}
            >
              Crear {proposal.picked.size} {proposal.picked.size === 1 ? 'paso' : 'pasos'}
            </button>
            <button type="button" onClick={() => setProposal(null)} className={button('outline')}>Descartar</button>
          </div>
        </div>
      )}

      <ul className="-mx-3 mt-2 flex flex-col">
        {openKids.map((k) => <ChildStep key={k.id} task={k} run={run} />)}
        {openSubs.map((s) => <ChecklistStep key={s.id} subtask={s} index={task.subtasks.indexOf(s)} run={run} />)}
      </ul>

      <form
        className="-mx-3 flex min-h-11 items-center gap-3 rounded-field px-3 transition-colors focus-within:bg-hover hover:bg-hover"
        onSubmit={(e) => {
          e.preventDefault();
          const title = newTitle.trim();
          if (!title) return;
          setNewTitle('');
          // Si falla, se devuelve el texto salvo que ya haya empezado a escribir otra cosa.
          run(() => addSubtaskAction(task.id, title), () => setNewTitle((current) => current || title));
        }}
      >
        <Plus size={20} aria-hidden="true" className="shrink-0 text-accent" />
        <input
          value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Agregar paso" aria-label="Nueva subtarea" enterKeyHint="done"
          className="min-w-0 flex-1 self-stretch bg-transparent text-body-lg outline-none focus-visible:outline-none"
        />
      </form>

      {doneCount > 0 && (
        <>
          <button
            type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}
            className="-mx-3 flex min-h-11 items-center gap-3 rounded-field px-3 text-left text-body font-medium text-soft transition-colors hover:bg-hover"
          >
            <ChevronDown aria-hidden="true" className="pui-caret pui-caret--down size-5" />
            {doneCount} {doneCount === 1 ? 'hecho' : 'hechos'}
          </button>
          {showDone && (
            <ul className="-mx-3 animate-fade-in">
              {doneKids.map((k) => <ChildStep key={k.id} task={k} run={run} />)}
              {doneSubs.map((s) => <ChecklistStep key={s.id} subtask={s} index={task.subtasks.indexOf(s)} run={run} />)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
