'use client';

import { ArrowRight, CornerDownRight, Link2, Search } from 'lucide-react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import type { TaskState } from '@/core/events';
import {
  linkTasksAction, searchTasksAction, setParentAction, setTaskStateAction, toggleTaskAction,
} from '@/app/app/actions';
import { STATE_LABEL, StateIcon } from './issues/status';
import { useToast } from './toast';

export interface PaletteList {
  id: string;
  name: string;
  key: string;
  color: string | null;
}

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  run: () => void;
}

interface Found {
  id: string;
  shortId: string;
  title: string;
  state: TaskState;
}

const VIEWS = [
  ['/app/inbox', 'Bandeja'], ['/app/today', 'Hoy'], ['/app/next7', 'Próximos 7 días'], ['/app/assigned', 'Asignadas a mí'],
  ['/app/notices', 'Novedades'], ['/app/completed', 'Completadas'], ['/app/timeline', 'Línea de tiempo'],
  ['/app/calendar', 'Calendario'], ['/app/milestones', 'Hitos'], ['/app/review', 'Revisión semanal'],
  ['/app/views/new', 'Nueva vista guardada'], ['/app/templates', 'Plantillas'], ['/app/trash', 'Papelera'],
  ['/app/settings', 'Configuración'],
] as const;

type Mode = { kind: 'root' } | { kind: 'link'; linkKind: 'blocks' | 'blocked_by' | 'relates' } | { kind: 'parent' };

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Paleta de comandos (Ctrl/⌘ K): buscar tareas por título o ID, saltar a vistas y listas, y acciones sobre la tarea abierta. */
export function CommandPalette({ lists, open, onClose }: { lists: PaletteList[]; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const selectedTask = params.get('t');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<Mode>({ kind: 'root' });
  const [found, setFound] = useState<Found[]>([]);
  const [active, setActive] = useState(0);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setMode({ kind: 'root' });
    setActive(0);
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  // Búsqueda de tareas en el servidor (con un respiro para no consultar en cada tecla).
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) { setFound([]); return; }
    const timer = setTimeout(async () => {
      try {
        const result = await searchTasksAction(q);
        if (result.ok) setFound(result.data);
      } catch {
        // Sin red: la paleta sigue sirviendo para navegar.
      }
    }, 140);
    return () => clearTimeout(timer);
  }, [query, open]);

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    onClose();
    startTransition(async () => {
      try {
        const result = await fn();
        if (!result.ok) toast({ tone: 'error', message: result.error ?? 'No se pudo.' });
        else toast({ tone: 'ai', message: success });
      } catch {
        toast({ tone: 'error', message: 'No se pudo guardar. Probá de nuevo.' });
      }
    });
  }

  const items = useMemo<Item[]>(() => {
    const q = normalize(query.trim());
    const match = (s: string) => !q || normalize(s).includes(q);
    const out: Item[] = [];
    if (mode.kind !== 'root') {
      for (const t of found.filter((f) => f.id !== selectedTask)) {
        out.push({
          id: `pick-${t.id}`, group: mode.kind === 'parent' ? 'Elegí el padre' : 'Elegí la tarea', label: t.title, hint: t.shortId,
          icon: <StateIcon state={t.state} size={14} />,
          run: () => {
            if (!selectedTask) return;
            if (mode.kind === 'parent') act(() => setParentAction(selectedTask, t.id), `Ahora es hija de ${t.shortId}`);
            else act(() => linkTasksAction(selectedTask, t.id, mode.linkKind), `Vinculada con ${t.shortId}`);
          },
        });
      }
      return out;
    }
    if (selectedTask) {
      for (const s of ['todo', 'in_progress', 'in_review', 'done', 'canceled'] as TaskState[]) {
        const label = `Cambiar estado: ${STATE_LABEL[s]}`;
        if (match(label) || match('estado')) {
          out.push({
            id: `state-${s}`, group: 'Tarea abierta', label, icon: <StateIcon state={s} size={14} />,
            run: () => act(() => setTaskStateAction(selectedTask, s), `Estado: ${STATE_LABEL[s]}`),
          });
        }
      }
      const extra: [string, Mode, string][] = [
        ['Vincular: bloquea a…', { kind: 'link', linkKind: 'blocks' }, 'link-blocks'],
        ['Vincular: bloqueada por…', { kind: 'link', linkKind: 'blocked_by' }, 'link-blocked'],
        ['Vincular: relacionada con…', { kind: 'link', linkKind: 'relates' }, 'link-rel'],
        ['Convertir en hija de…', { kind: 'parent' }, 'parent'],
      ];
      for (const [label, next, id] of extra) {
        if (match(label) || match('vincular')) {
          out.push({
            id, group: 'Tarea abierta', label, icon: id === 'parent' ? <CornerDownRight size={14} /> : <Link2 size={14} />,
            run: () => { setMode(next); setQuery(''); setActive(0); inputRef.current?.focus(); },
          });
        }
      }
      if (match('completar')) {
        out.push({
          id: 'complete', group: 'Tarea abierta', label: 'Completar', icon: <StateIcon state="done" size={14} />,
          run: () => act(() => toggleTaskAction(selectedTask, true), 'Tarea completada'),
        });
      }
    }
    for (const t of found) {
      out.push({
        id: `task-${t.id}`, group: 'Tareas', label: t.title, hint: t.shortId, icon: <StateIcon state={t.state} size={14} />,
        run: () => { onClose(); router.push(`${pathname.startsWith('/app/') ? pathname : '/app/today'}?t=${t.id}`, { scroll: false }); },
      });
    }
    for (const [href, label] of VIEWS) {
      if (match(label)) out.push({ id: href, group: 'Ir a', label, icon: <ArrowRight size={14} />, run: () => { onClose(); router.push(href); } });
    }
    for (const l of lists) {
      if (match(l.name) || match(l.key)) {
        out.push({
          id: `list-${l.id}`, group: 'Listas', label: l.name, hint: l.key,
          icon: <span className="h-2 w-2" style={{ backgroundColor: l.color ?? 'var(--muted)' }} />,
          run: () => { onClose(); router.push(`/app/list/${l.id}`); },
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, found, mode, selectedTask, lists, pathname]);

  useEffect(() => { setActive(0); }, [query, mode]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open || typeof document === 'undefined') return null;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); items[active]?.run(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      if (mode.kind !== 'root') setMode({ kind: 'root' });
      else onClose();
    }
  }

  let lastGroup = '';
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-scrim px-3 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Paleta de comandos" className="patio-card flex w-full max-w-[620px] flex-col overflow-hidden" onKeyDown={onKeyDown}>
        <div className="flex h-12 items-center gap-2.5 border-b border-line px-3.5">
          <Search size={16} aria-hidden="true" className="text-muted" />
          {mode.kind !== 'root' && (
            <span className="patio-meta shrink-0 bg-neon px-1.5 py-1 text-ink">{mode.kind === 'parent' ? 'Padre' : 'Vincular'}</span>
          )}
          <input
            ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar comandos o tareas"
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[active] ? `pal-${active}` : undefined}
            placeholder={mode.kind === 'root' ? 'Buscá tareas por título o ID (TRAB-42), vistas o acciones…' : 'Buscá la tarea por título o ID…'}
            className="min-w-0 flex-1 bg-transparent font-mono text-[14px] outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <kbd className="patio-meta border border-line px-1.5 py-1 text-muted">Esc</kbd>
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="relative max-h-[52vh] overflow-y-auto py-1">
          {items.length === 0 && (
            <li className="px-4 py-6 text-center text-[13px] text-muted">
              {query.trim().length < 2 ? 'Escribí al menos 2 letras para buscar tareas.' : 'Nada por acá.'}
            </li>
          )}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={item.id} role="presentation">
                {header && <div className="patio-meta px-4 pb-1.5 pt-3 text-muted">[ {header} ]</div>}
                <div
                  id={`pal-${i}`} data-idx={i} role="option" aria-selected={i === active}
                  onMouseEnter={() => setActive(i)} onClick={() => item.run()}
                  className={`flex h-10 cursor-pointer items-center gap-2.5 px-4 text-[14px] ${i === active ? 'bg-selected shadow-[inset_3px_0_0_var(--fg)]' : ''}`}
                >
                  <span className="flex w-4 justify-center text-muted">{item.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="patio-id text-muted">[ {item.hint} ]</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="patio-meta flex gap-4 border-t border-line px-4 py-2.5 text-muted">
          <span>↑↓ Mover</span><span>↵ Elegir</span><span>Esc Cerrar</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
