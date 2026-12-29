'use client';

import { Calendar, CornerDownRight, Flag, Hash, Lock, LockOpen, Plus, Repeat } from 'lucide-react';
import { useMemo, useRef, useState, useTransition } from 'react';
import { parseQuickAdd, quickAddHighlights, type QuickAddResult, type TextRange } from '@/core/quick-add';
import { formatChipDate } from '@/lib/format';
import { quickAddAction, type QuickAddContext } from '@/app/app/actions';
import { ListMark } from './icons';
import type { QuickAddTarget } from './app-shell';
import { PRIORITY } from './issues/status';
import { useToast } from './toast';
import { button } from './ui';
import { SAVE_ERROR } from './workspace-context';

const RECURRENCE_LABEL: Record<string, string> = {
  daily: 'Cada día', weekly: 'Cada semana', monthly: 'Cada mes', yearly: 'Cada año', weekdays: 'Días hábiles',
};

function recurrenceLabel(value: string): string {
  const [unit, n] = value.split(':');
  if (!n) return RECURRENCE_LABEL[unit] ?? value;
  const word = { daily: 'días', weekly: 'semanas', monthly: 'meses', yearly: 'años' }[unit] ?? unit;
  return `Cada ${n} ${word}`;
}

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

/** Saca del texto los tramos reconocidos que cumplen `drop` (por ejemplo, la fecha) para poner otro en su lugar. */
export function withoutToken(text: string, today: string, drop: (piece: QuickAddResult) => boolean): string {
  let out = text;
  for (const r of quickAddHighlights(text, today).reverse()) {
    if (drop(parseQuickAdd(text.slice(r.start, r.end), today))) out = `${out.slice(0, r.start)} ${out.slice(r.end)}`;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Estado y envío del agregado rápido, compartido por el campo de la vista y el diálogo. */
export function useQuickAdd(context: QuickAddContext, today: string) {
  const [text, setText] = useState('');
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const preview = useMemo(() => (text.trim() ? parseQuickAdd(text, today) : null), [text, today]);

  function submit(onCreated?: (task: { id: string; shortId: string; title: string }) => void) {
    const submitted = text;
    if (pending || !submitted.trim()) return;
    setText('');
    startTransition(async () => {
      let error: string | null = null;
      try {
        const result = await quickAddAction(submitted, context);
        if (!result.ok) error = result.error;
        else {
          onCreated?.({ ...result.data, title: parseQuickAdd(submitted, today).title });
          if (result.data.failedLinks.length) {
            toast({ tone: 'error', message: `Se creó ${result.data.shortId}, pero no encontré ${result.data.failedLinks.join(', ')} para vincular` });
          }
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
  return { text, setText, pending, preview, submit };
}

/** Campo con lo reconocido (fecha, prioridad, etiquetas) resaltado mientras se escribe. */
export function QuickAddInput({
  id, text, onChange, today, placeholder, autoFocus, className = '',
}: {
  id?: string; text: string; onChange: (text: string) => void; today: string; placeholder: string; autoFocus?: boolean; className?: string;
}) {
  const mirror = useRef<HTMLDivElement>(null);
  const parts = useMemo(() => segments(text, quickAddHighlights(text, today)), [text, today]);
  return (
    <div className={`relative min-w-0 flex-1 self-stretch ${className}`}>
      {/* Capa espejo: el mismo texto con lo detectado resaltado, detrás del input transparente. */}
      <div ref={mirror} aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre text-fg">
        <span>{parts.map((p, i) => <span key={i} className={p.hit ? 'token' : undefined}>{p.text}</span>)}</span>
      </div>
      <input
        id={id} value={text} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus}
        onScroll={(e) => { if (mirror.current) mirror.current.scrollLeft = e.currentTarget.scrollLeft; }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && text) {
            e.preventDefault(); // no cierra lo que está atrás: solo limpia
            e.stopPropagation();
            onChange('');
          }
        }}
        aria-label="Nueva tarea" placeholder={placeholder} autoComplete="off" enterKeyHint="done"
        className="relative h-full w-full bg-transparent text-transparent caret-fg outline-none placeholder:text-muted focus-visible:outline-none"
      />
    </div>
  );
}

/** Lo que se entendió del texto, en chips. `date` y `priority` se omiten donde ya hay botones para elegirlos. */
export function DetectedChips({ preview, today, only }: { preview: QuickAddResult; today: string; only?: 'extras' }) {
  const p = PRIORITY[preview.priority];
  return (
    <>
      {!only && preview.dueDate && (
        <span className="pui-chip pui-chip--soft"><Calendar size={14} aria-hidden="true" />{formatChipDate(preview.dueDate, today)}</span>
      )}
      {!only && p && (
        <span className="pui-chip pui-chip--soft">
          <Flag size={14} fill="currentColor" style={{ color: p.color }} aria-hidden="true" />
          <span className="sr-only">Prioridad </span>{p.label}
        </span>
      )}
      {preview.tags.map((t) => <span key={t} className="pui-chip pui-chip--soft"><Hash size={14} aria-hidden="true" />{t}</span>)}
      {preview.recurrence && (
        <span className="pui-chip pui-chip--soft"><Repeat size={14} aria-hidden="true" />{recurrenceLabel(preview.recurrence)}</span>
      )}
      {preview.parent && (
        <span className="pui-chip pui-chip--soft"><CornerDownRight size={14} aria-hidden="true" />Paso de {preview.parent}</span>
      )}
      {preview.blocks.map((ref) => (
        <span key={`b-${ref}`} className="pui-chip pui-chip--soft"><Lock size={14} aria-hidden="true" />Bloquea {ref}</span>
      ))}
      {preview.blockedBy.map((ref) => (
        <span key={`bb-${ref}`} className="pui-chip pui-chip--soft"><LockOpen size={14} aria-hidden="true" />Después de {ref}</span>
      ))}
    </>
  );
}

export function hasExtras(p: QuickAddResult): boolean {
  return p.tags.length > 0 || p.parent !== null || p.blocks.length > 0 || p.blockedBy.length > 0 || p.recurrence !== null;
}

/** Campo de agregado rápido arriba de la lista (escritorio). */
export function QuickAdd({ target, today, placeholder }: { target: QuickAddTarget; today: string; placeholder: string }) {
  const { text, setText, pending, preview, submit } = useQuickAdd(target.context, today);
  const detected = preview !== null && (preview.dueDate !== null || preview.priority > 0 || hasExtras(preview));
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="quick-add">
      <div className="flex h-13 items-center gap-3 pl-4 pr-2">
        <Plus size={20} aria-hidden="true" className="shrink-0 text-accent" />
        <QuickAddInput id="quick-add-input" text={text} onChange={setText} today={today} placeholder={placeholder} className="text-body-lg" />
        {text ? (
          <button type="submit" disabled={pending} className={button('primary', 'sm')}>Agregar</button>
        ) : pending ? (
          <span role="status" className="shrink-0 pr-2 text-caption text-muted">Guardando…</span>
        ) : (
          <kbd className="pui-kbd mr-2">N</kbd>
        )}
      </div>
      {detected && preview && (
        <div className="flex animate-fade-in flex-wrap items-center gap-1.5 px-4 pb-3" aria-live="polite">
          <DetectedChips preview={preview} today={today} />
          <span className="pui-chip pui-chip--soft">
            <ListMark icon={target.destination.icon} color={target.destination.color} size={14} />
            <span className="sr-only">Va a </span>
            {preview.parent ? 'La lista de esa tarea' : target.destination.name}
          </span>
        </div>
      )}
    </form>
  );
}
