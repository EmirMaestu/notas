'use client';

import { Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import type { Subtask, TaskWithDetails } from '@/core/tasks';
import type { ActionResult } from '@/lib/action-result';
import { useSyncedField } from '@/lib/synced-field';
import {
  addSubtaskAction, breakdownAction, createChildrenAction, deleteSubtaskAction, promoteSubtaskAction, setTaskStateAction,
  updateSubtaskAction,
} from '@/app/app/actions';
import { ProgressBar, StateGlyph, glyphOf } from './issues/status';
import { useToast } from './toast';
import { SAVE_ERROR } from './workspace-context';

type Run = (fn: () => Promise<ActionResult<unknown>>, onFail?: () => void, onOk?: (data: unknown) => void) => void;

const ROW = 'group/step flex min-h-[34px] items-center gap-2.5 border-b border-line-soft text-[13px] leading-[1.2] max-md:min-h-12 max-md:text-[14px]';

/** Paso de checklist: círculo, título editable y, al pasar, «Hacer tarea» (lo convierte en tarea hija con clave). */
function ChecklistStep({ subtask, index, run, enter }: { subtask: Subtask; index: number; run: Run; enter: number }) {
  const { value: title, setValue: setTitle, baseline } = useSyncedField(subtask.title);
  const [done, setDone] = useState(subtask.done);
  const [pop, setPop] = useState(0);
  useEffect(() => setDone(subtask.done), [subtask.done]);

  function saveTitle() {
    const clean = title.trim();
    if (!clean) { setTitle(baseline.current); return; }
    setTitle(clean);
    if (clean === baseline.current) return;
    const previous = baseline.current;
    baseline.current = clean;
    run(() => updateSubtaskAction(subtask.id, { title: clean }), () => { baseline.current = previous; setTitle(previous); });
  }

  return (
    <li className={`${ROW} stagger`} style={{ '--i': enter } as React.CSSProperties}>
      <button
        type="button" role="checkbox" aria-checked={done} aria-label={`Completar subtarea "${subtask.title}"`}
        onClick={() => {
          const next = !done;
          setDone(next);
          setPop((p) => p + 1);
          run(() => updateSubtaskAction(subtask.id, { done: next }), () => setDone(subtask.done));
        }}
        className="relative grid h-4 w-4 shrink-0 place-items-center before:absolute before:-inset-2 before:content-[''] max-md:h-5 max-md:w-5"
      >
        <span key={pop} className={pop ? 'animate-pop' : ''}><StateGlyph glyph={done ? 'done' : 'todo'} size={14} /></span>
      </button>
      <input
        value={title} onChange={(e) => setTitle(e.target.value)} aria-label={`Editar subtarea ${index + 1}`}
        onBlur={saveTitle} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        data-done={done || undefined}
        className={`min-w-0 flex-1 truncate bg-transparent outline-none focus-visible:outline-none ${done ? 'text-muted line-through' : ''}`}
      />
      <button
        type="button" onClick={() => run(() => promoteSubtaskAction(subtask.id))} aria-label={`Convertir "${subtask.title}" en tarea hija`}
        title="Le da clave, estado y fecha"
        className="patio-btn patio-btn-ghost shrink-0 px-[7px] py-1 text-[9px] tracking-[.1em] opacity-0 transition-opacity group-hover/step:opacity-100 group-focus-within/step:opacity-100 focus-visible:opacity-100 max-md:hidden"
      >
        ↗ Hacer tarea
      </button>
      <button
        type="button" onClick={() => run(() => deleteSubtaskAction(subtask.id))} aria-label={`Borrar subtarea "${subtask.title}"`}
        className="grid h-6 w-6 shrink-0 place-items-center text-muted opacity-0 transition-opacity hover:text-danger group-hover/step:opacity-100 group-focus-within/step:opacity-100 focus-visible:opacity-100 max-md:opacity-60"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </li>
  );
}

/** Paso que ya es tarea: su estado (cambiable con un clic) y su clave. */
function ChildStep({ task, run, enter }: { task: TaskWithDetails; run: Run; enter: number }) {
  const pathname = usePathname();
  const [local, setLocal] = useState<boolean | null>(null);
  const [pop, setPop] = useState(0);
  const done = local ?? task.status === 'completed';
  const glyph = done ? 'done' : glyphOf({ ...task, state: task.state === 'done' ? 'todo' : task.state });
  return (
    <li className={`${ROW} stagger`} style={{ '--i': enter } as React.CSSProperties}>
      <button
        type="button" role="checkbox" aria-checked={done}
        aria-label={done ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`}
        onClick={() => {
          const next = !done;
          setLocal(next);
          setPop((p) => p + 1);
          run(() => setTaskStateAction(task.id, next ? 'done' : 'todo'), () => setLocal(null));
        }}
        className="relative grid h-4 w-4 shrink-0 place-items-center before:absolute before:-inset-2 before:content-[''] max-md:h-5 max-md:w-5"
      >
        <span key={pop} className={pop ? 'animate-pop' : ''}><StateGlyph glyph={glyph} size={14} /></span>
      </button>
      <Link
        href={`${pathname}?t=${task.id}`} scroll={false}
        className={`link-wipe min-w-0 flex-1 truncate ${done ? 'text-muted line-through' : ''}`}
      >
        {task.title}
      </Link>
      <span className="shrink-0 font-mono text-[10px] font-medium text-muted">{task.shortId}</span>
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
  const doneTotal = doneSubs.length + doneKids.length;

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

  let enter = 0;
  return (
    <section aria-label="Pasos" className="flex flex-col border-t border-line pt-3.5">
      <div className="flex items-center gap-2.5 pb-1">
        <h3 className="font-display text-[16px] font-bold uppercase leading-none">Pasos</h3>
        {total > 0 && <span className="font-mono text-[10px] font-medium text-muted">{doneCount}/{total}</span>}
        <span className="flex-1">{total > 0 && <ProgressBar value={(doneCount / total) * 100} label="Pasos hechos" />}</span>
        <button type="button" onClick={breakdown} disabled={pending} className="patio-btn patio-btn-ghost shrink-0 gap-1 px-[9px] py-[5px] text-[9px] tracking-[.1em]">
          {pending && !proposal ? 'Pensando…' : 'Desglosar con IA'}
        </button>
      </div>

      {proposal && (
        <div className="my-2 flex animate-pop-in flex-col gap-2 border border-fg bg-bg p-3 shadow-[3px_3px_0_var(--shadow-color)]">
          <p className="meta-10 flex items-center gap-1.5">
            <Sparkles size={11} aria-hidden="true" />
            {proposal.source === 'ia' ? 'Propuesta de Claude' : 'Propuesta desde la descripción'}
          </p>
          <ul className="flex flex-col gap-1">
            {proposal.titles.map((t, i) => (
              <li key={t} className="stagger" style={{ '--i': i } as React.CSSProperties}>
                <label className="flex items-start gap-2 text-[13px]">
                  <input
                    type="checkbox" checked={proposal.picked.has(i)} className="mt-0.5 accent-[var(--fg)]"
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
                run(() => createChildrenAction(task.id, titles), undefined, () => { setProposal(null); toast({ tone: 'ai', message: `${titles.length} pasos creados` }); });
              }}
              className="patio-btn patio-btn-solid h-8 px-3.5"
            >
              Crear {proposal.picked.size} pasos
            </button>
            <button type="button" onClick={() => setProposal(null)} className="patio-btn patio-btn-ghost h-8 px-3.5">Descartar</button>
          </div>
        </div>
      )}

      <ul className="flex flex-col">
        {openKids.map((k) => <ChildStep key={k.id} task={k} run={run} enter={enter++} />)}
        {openSubs.map((s) => <ChecklistStep key={s.id} subtask={s} index={task.subtasks.indexOf(s)} run={run} enter={enter++} />)}
      </ul>

      <div className="flex min-h-[34px] items-center gap-2.5 text-[13px] text-muted max-md:min-h-12">
        <form
          className="flex min-w-0 flex-1 items-center gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const title = newTitle.trim();
            if (!title) return;
            setNewTitle('');
            // Si falla, se devuelve el texto salvo que ya haya empezado a escribir otra cosa.
            run(() => addSubtaskAction(task.id, title), () => setNewTitle((current) => current || title));
          }}
        >
          <span aria-hidden="true" className="w-4 text-center font-mono text-[14px]">+</span>
          <input
            value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Agregar paso" aria-label="Nueva subtarea"
            className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-muted focus-visible:outline-none"
          />
        </form>
        {doneTotal > 0 && (
          <button
            type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}
            className="meta-10 shrink-0 transition-colors hover:text-fg"
          >
            <span aria-hidden="true" className={`mr-1 inline-block transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${showDone ? 'rotate-90' : ''}`}>▸</span>
            {doneTotal} {doneTotal === 1 ? 'hecho' : 'hechos'}
          </button>
        )}
      </div>

      <div className={`grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(.76,0,.24,1)] ${showDone ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`} inert={!showDone}>
        <ul className="min-h-0 overflow-hidden">
          {showDone && doneKids.map((k, i) => <ChildStep key={k.id} task={k} run={run} enter={i} />)}
          {showDone && doneSubs.map((s, i) => <ChecklistStep key={s.id} subtask={s} index={task.subtasks.indexOf(s)} run={run} enter={doneKids.length + i} />)}
        </ul>
      </div>

    </section>
  );
}
