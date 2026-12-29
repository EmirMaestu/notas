'use client';

import { Calendar, CalendarPlus, ChevronDown, Flag, Inbox } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { addDays, dayOfWeek, isValidIsoDate } from '@/core/dates';
import { formatChipDate } from '@/lib/format';
import { ListMark } from './icons';
import type { QuickAddTarget } from './app-shell';
import type { PaletteList } from './command-palette';
import { PRIORITY } from './issues/status';
import { Modal } from './modal';
import { DetectedChips, QuickAddInput, hasExtras, useQuickAdd, withoutToken } from './quick-add';
import { useToast } from './toast';
import { button } from './ui';

const PRIORITY_WORD: Record<number, string> = { 5: '!alta', 3: '!media', 1: '!baja' };

/** dd/mm/aaaa: el formato que entiende el agregado rápido. */
const asToken = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * «Agregar tarea» desde cualquier pantalla: hoja en celular, diálogo en escritorio. Los botones de fecha y prioridad
 * escriben en el mismo texto, así que se puede tipear todo («Pagar luz mañana !alta») o tocar.
 */
export function QuickAddDialog({ target, lists, today, onClose }: {
  target: QuickAddTarget; lists: PaletteList[]; today: string; onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const inbox = lists.find((l) => l.isInbox);
  const [listId, setListId] = useState(target.context.listId ?? '');
  const { view, tag } = target.context;
  // Elegir otra lista no cambia el resto del contexto (la etiqueta o la fecha de la vista).
  const { text, setText, pending, preview, submit } = useQuickAdd({ view, tag, listId: listId || undefined }, today);
  const list = lists.find((l) => l.id === listId) ?? inbox;
  const root = useRef<HTMLFormElement>(null);
  const focusInput = () => root.current?.querySelector<HTMLInputElement>('input[aria-label="Nueva tarea"]')?.focus();
  useEffect(focusInput, []);

  const due = preview?.dueDate ?? (view === 'today' || view === 'next7' ? today : null);
  const monday = addDays(today, ((1 - dayOfWeek(today) + 7) % 7) || 7);
  const quickDates: [string, string][] = [['Hoy', today], ['Mañana', addDays(today, 1)], ['Lunes', monday]];

  function setDate(iso: string) {
    const rest = withoutToken(text, today, (p) => p.dueDate !== null);
    const word = quickDates.find(([, d]) => d === iso)?.[0].toLowerCase() ?? asToken(iso);
    setText(preview?.dueDate === iso ? rest : `${rest} ${word}`.trim());
    focusInput();
  }
  function setPriority(p: number) {
    const rest = withoutToken(text, today, (piece) => piece.priority > 0);
    setText(preview?.priority === p ? rest : `${rest} ${PRIORITY_WORD[p]}`.trim());
    focusInput();
  }
  function add(keepOpen: boolean) {
    if (!preview?.title) return focusInput();
    submit((task) => toast({
      tone: 'ok', message: `«${task.title}» agregada en ${list?.name ?? 'Bandeja'}`,
      action: { label: 'Ver', onClick: () => router.push(`/app/t/${task.id}`) },
    }));
    if (keepOpen) focusInput();
    else onClose();
  }

  const other = due && !quickDates.some(([, d]) => d === due) ? due : null;
  return (
    <Modal
      title="Agregar tarea" onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={() => add(true)} disabled={pending || !preview?.title} className={button('outline')}>
            Agregar y seguir
          </button>
          <button type="button" onClick={() => add(false)} disabled={pending || !preview?.title} className={button('primary')}>
            Agregar
          </button>
        </>
      )}
    >
      <form ref={root} onSubmit={(e) => { e.preventDefault(); add(false); }} className="flex flex-col gap-5">
        <div className="pui-group h-14 px-3.5">
          <QuickAddInput text={text} onChange={setText} today={today} placeholder="Pagar la luz mañana !alta #casa" autoFocus className="text-body-lg" />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-label">Fecha</legend>
          <div className="flex flex-wrap gap-2">
            {quickDates.map(([label, iso]) => (
              <button key={label} type="button" aria-pressed={due === iso} onClick={() => setDate(iso)} className="pui-chip">
                <Calendar size={16} aria-hidden="true" />{label}
              </button>
            ))}
            <span className="pui-chip" data-on={other ? true : undefined}>
              <CalendarPlus size={16} aria-hidden="true" />
              <span aria-hidden="true">{other ? formatChipDate(other, today) : 'Otra fecha'}</span>
              <input
                type="date" aria-label="Otra fecha" value={other ?? ''} className="overlay-control"
                onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* ya abierto */ } }}
                onChange={(e) => { if (isValidIsoDate(e.target.value)) setDate(e.target.value); }}
              />
            </span>
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-label">Prioridad</legend>
          <div className="flex flex-wrap gap-2">
            {[5, 3, 1].map((p) => (
              <button key={p} type="button" aria-pressed={preview?.priority === p} onClick={() => setPriority(p)} className="pui-chip">
                <Flag size={16} fill="currentColor" style={{ color: preview?.priority === p ? undefined : PRIORITY[p].color }} aria-hidden="true" />
                {PRIORITY[p].label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-label">Lista</legend>
          <span className="pui-chip self-start">
            {list?.icon || list?.color ? <ListMark icon={list.icon} color={list.color} /> : <Inbox size={16} aria-hidden="true" />}
            <span aria-hidden="true" className="max-w-[220px] truncate">{list?.name ?? 'Bandeja'}</span>
            <ChevronDown size={16} aria-hidden="true" />
            <select aria-label="Lista" value={listId} onChange={(e) => setListId(e.target.value)} className="overlay-control">
              {lists.map((l) => <option key={l.id} value={l.isInbox ? '' : l.id}>{l.name}</option>)}
            </select>
          </span>
        </fieldset>
        {preview && hasExtras(preview) && (
          <div className="flex animate-fade-in flex-wrap gap-1.5" aria-live="polite"><DetectedChips preview={preview} today={today} only="extras" /></div>
        )}
        <button type="submit" hidden>Agregar</button>
      </form>
    </Modal>
  );
}
