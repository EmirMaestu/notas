'use client';

import { Calendar, CornerDownRight, Lock, LockOpen, Repeat } from 'lucide-react';
import { useMemo, useRef, useState, useTransition } from 'react';
import { parseQuickAdd, quickAddHighlights, type TextRange } from '@/core/quick-add';
import { formatChipDate } from '@/lib/format';
import { quickAddAction, type QuickAddContext } from '@/app/app/actions';
import { useToast } from './toast';
import { SAVE_ERROR } from './workspace-context';

const PRIORITY: Record<number, { label: string; glyph: string; color: string }> = {
  1: { label: 'Baja', glyph: '!', color: 'var(--p-low)' },
  3: { label: 'Media', glyph: '!!', color: 'var(--p-med)' },
  5: { label: 'Alta', glyph: '!!!', color: 'var(--p-high)' },
};

const RECURRENCE_LABEL: Record<string, string> = {
  daily: 'Cada día', weekly: 'Cada semana', monthly: 'Cada mes', yearly: 'Cada año', weekdays: 'Días hábiles',
};

function recurrenceLabel(value: string): string {
  const [unit, n] = value.split(':');
  if (!n) return RECURRENCE_LABEL[unit] ?? value;
  const word = { daily: 'días', weekly: 'semanas', monthly: 'meses', yearly: 'años' }[unit] ?? unit;
  return `Cada ${n} ${word}`;
}

const CHIP = 'stagger inline-flex items-center gap-[5px] rounded-full border border-fg px-[9px] py-1 text-[12px] leading-[1.3]';

/** Parte el texto en tramos normales y resaltados. */
function segments(text: string, ranges: TextRange[]): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) out.push({ text: text.slice(pos, r.start), hit: false });
    out.push({ text: text.slice(r.start, r.end), hit: true });
    pos = r.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hit: false });
  return out;
}

export function QuickAdd({
  context, today, placeholder, destination,
}: {
  context: QuickAddContext; today: string; placeholder: string;
  /** Lista donde va a caer la tarea (la de la vista o la Bandeja). */
  destination: { name: string; color: string | null };
}) {
  const [text, setText] = useState('');
  const [pending, startTransition] = useTransition();
  const mirrorRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const [sent, setSent] = useState(0);
  const preview = useMemo(() => (text.trim() ? parseQuickAdd(text, today) : null), [text, today]);
  const parts = useMemo(() => segments(text, quickAddHighlights(text, today)), [text, today]);
  const detected = preview !== null && (
    preview.dueDate !== null || preview.priority > 0 || preview.tags.length > 0 || preview.parent !== null
    || preview.blocks.length > 0 || preview.blockedBy.length > 0 || preview.recurrence !== null
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const submitted = text;
    if (!submitted.trim()) return;
    setText('');
    setSent((n) => n + 1);
    startTransition(async () => {
      let error: string | null = null;
      try {
        const result = await quickAddAction(submitted, context);
        if (!result.ok) error = result.error;
        else if (result.data.failedLinks.length) {
          toast({ tone: 'error', message: `Se creó ${result.data.shortId}, pero no encontré ${result.data.failedLinks.join(', ')} para vincular` });
        }
      } catch {
        error = SAVE_ERROR;
      }
      if (error !== null) {
        // Devuelve el texto para no perderlo, salvo que ya haya empezado a escribir otra cosa.
        setText((current) => current || submitted);
        toast({ tone: 'error', message: error });
      }
    });
  }

  const kbd = 'hidden shrink-0 border border-line px-[5px] py-[3px] font-mono text-[10px] font-medium leading-none text-muted md:inline-block';

  return (
    <form onSubmit={submit} className="flex flex-col-reverse md:flex-col">
      <div
        className="group/qa relative flex h-[46px] items-center gap-3 border border-fg bg-surface px-3.5 transition-shadow duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] focus-within:shadow-[3px_3px_0_var(--shadow-color)] max-md:h-14"
      >
        {sent > 0 && <span key={sent} aria-hidden="true" className="pointer-events-none absolute inset-0 animate-done-flash" />}
        <span aria-hidden="true" className="font-mono text-[15px] leading-none text-fg transition-transform duration-500 ease-[cubic-bezier(.3,1.4,.5,1)] group-focus-within/qa:rotate-90">+</span>
        <div className="relative min-w-0 flex-1 self-stretch">
          {/* Capa espejo: el mismo texto con lo detectado resaltado, detrás del input transparente. */}
          <div
            ref={mirrorRef} aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre font-mono text-[13px] text-fg"
          >
            <span>
              {parts.map((p, i) => <span key={i} className={p.hit ? 'bg-lime text-ink' : undefined}>{p.text}</span>)}
            </span>
          </div>
          <input
            id="quick-add-input" value={text} onChange={(e) => setText(e.target.value)}
            onScroll={(e) => { if (mirrorRef.current) mirrorRef.current.scrollLeft = e.currentTarget.scrollLeft; }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && text) {
                e.preventDefault(); // no cierra el detalle: solo limpia
                setText('');
              }
            }}
            aria-label="Nueva tarea" placeholder={placeholder}
            autoComplete="off" enterKeyHint="done"
            className="relative h-full w-full bg-transparent font-mono text-[13px] text-transparent caret-fg outline-none selection:bg-[color-mix(in_oklab,var(--accent)_22%,transparent)] placeholder:text-muted focus-visible:outline-none"
          />
        </div>
        {pending ? (
          <span className="meta-10 shrink-0 animate-fade-in text-muted">Guardando…</span>
        ) : text ? (
          <kbd className={`${kbd} animate-pop-in`}>↵</kbd>
        ) : (
          <kbd className={`${kbd} md:group-focus-within/qa:hidden`}>N</kbd>
        )}
      </div>
      {detected && preview && (
        <div className="flex animate-fade-in flex-wrap items-center gap-1.5 border border-t-0 border-dashed border-line bg-surface px-3.5 py-[9px] max-md:border-b-0 max-md:border-t" aria-live="polite">
          <span className="meta-10 mr-1 text-muted">[ Detectado ]</span>
          {preview.dueDate && (
            <span className={CHIP}>
              <Calendar size={12} aria-hidden="true" />
              {formatChipDate(preview.dueDate, today)}
            </span>
          )}
          {preview.priority > 0 && (
            <span className={CHIP}>
              <b className="font-mono text-[11px] font-bold" style={{ color: PRIORITY[preview.priority].color }} aria-hidden="true">
                {PRIORITY[preview.priority].glyph}
              </b>
              <span className="sr-only">Prioridad </span>{PRIORITY[preview.priority].label}
            </span>
          )}
          {preview.tags.map((t) => <span key={t} className={CHIP}>#{t}</span>)}
          {preview.parent && (
            <span className={CHIP}><CornerDownRight size={12} aria-hidden="true" />Hija de {preview.parent}</span>
          )}
          {preview.blocks.map((id) => (
            <span key={`b-${id}`} className={CHIP}><Lock size={12} aria-hidden="true" />Bloquea {id}</span>
          ))}
          {preview.blockedBy.map((id) => (
            <span key={`bb-${id}`} className={CHIP}><LockOpen size={12} aria-hidden="true" />Después de {id}</span>
          ))}
          {preview.recurrence && (
            <span className={CHIP}><Repeat size={12} aria-hidden="true" />{recurrenceLabel(preview.recurrence)}</span>
          )}
          <span className={`${CHIP} text-muted`}>
            <span aria-hidden="true" className="h-[7px] w-[7px]" style={{ backgroundColor: destination.color ?? 'var(--muted)' }} />
            <span className="sr-only">Va a </span>
            {preview.parent ? 'Lista del padre' : destination.name}
          </span>
        </div>
      )}
    </form>
  );
}
