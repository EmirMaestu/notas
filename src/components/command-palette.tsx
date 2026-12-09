'use client';

import { CornerDownRight, Link2 } from 'lucide-react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import type { TaskState } from '@/core/events';
import {
  linkTasksAction, searchTasksAction, setParentAction, setTaskStateAction, templateFromTaskAction, toggleTaskAction,
} from '@/app/app/actions';
import { setThemeAction } from '@/app/theme-actions';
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

export interface PaletteExtras {
  tags: string[];
  views: { id: string; name: string }[];
  assigned: number;
  notices: number;
}

interface Found {
  id: string;
  shortId: string;
  title: string;
  state: TaskState;
}

/** Lo que salió de la barra lateral vive acá. Las cuatro vistas aparecen al buscar. */
const GO_TO: [string, string, keyof Pick<PaletteExtras, 'assigned' | 'notices'> | null, boolean][] = [
  ['/app/assigned', 'Asignadas a mí', 'assigned', true], ['/app/completed', 'Completadas', null, true],
  ['/app/notices', 'Novedades', 'notices', true], ['#views', 'Vistas guardadas', null, true],
  ['/app/next7', 'Próximos 7 días', null, false],
  ['/app/milestones', 'Hitos', null, false], ['/app/templates', 'Plantillas', null, false],
  ['/app/trash', 'Papelera', null, true], ['/app/settings', 'Ajustes', null, true],
  ['/app/inbox', 'Bandeja', null, false], ['/app/today', 'Hoy', null, false], ['/app/plan', 'Plan', null, false],
  ['/app/review', 'Revisión', null, false], ['/app/calendar', 'Calendario (Plan · semana)', null, false],
  ['/app/timeline', 'Línea de tiempo (Plan)', null, false],
];

function toggleTheme(): 'light' | 'dark' {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  const next = dark ? 'light' : 'dark';
  root.dataset.theme = next;
  void setThemeAction(next);
  return next;
}

type Mode = { kind: 'root' } | { kind: 'views' } | { kind: 'link'; linkKind: 'blocks' | 'blocked_by' | 'relates' } | { kind: 'parent' };

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Paleta de comandos (Ctrl/⌘ K): buscar tareas por título o ID, saltar a vistas y listas, y acciones sobre la tarea abierta. */
export function CommandPalette({
  lists, extras, open, onClose,
}: { lists: PaletteList[]; extras: PaletteExtras; open: boolean; onClose: () => void }) {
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
    if (mode.kind === 'views') {
      for (const v of extras.views) {
        if (match(v.name)) out.push({ id: `view-${v.id}`, group: 'Vistas guardadas', label: v.name, run: () => { onClose(); router.push(`/app/views/${v.id}`); } });
      }
      if (match('Nueva vista guardada')) {
        out.push({ id: 'new-view', group: 'Vistas guardadas', label: '+ Nueva vista guardada', run: () => { onClose(); router.push('/app/views/new'); } });
      }
      return out;
    }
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
      if (match('Guardar como plantilla') || match('plantilla')) {
        out.push({
          id: 'template', group: 'Tarea abierta', label: 'Guardar como plantilla',
          run: () => act(() => templateFromTaskAction(selectedTask), 'Guardada como plantilla'),
        });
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
    for (const [href, label, count, always] of GO_TO) {
      if (q ? match(label) : always) {
        const n = count ? extras[count] : 0;
        const run = href === '#views'
          ? () => { setMode({ kind: 'views' }); setQuery(''); setActive(0); inputRef.current?.focus(); }
          : () => { onClose(); router.push(href); };
        out.push({ id: href, group: 'Ir a', label, hint: n ? String(n) : href === '#views' && extras.views.length ? String(extras.views.length) : undefined, run });
      }
    }
    for (const v of extras.views) {
      if (q ? match(v.name) || match('vista') : false) {
        out.push({ id: `view-${v.id}`, group: 'Vistas guardadas', label: v.name, run: () => { onClose(); router.push(`/app/views/${v.id}`); } });
      }
    }
    const actions: [string, string, string | undefined, () => void][] = [
      ['new-task', 'Nueva tarea', 'N', () => {
        onClose();
        const input = document.getElementById('quick-add-input');
        if (input) setTimeout(() => input.focus(), 0);
        else router.push('/app/inbox');
      }],
      ['new-list', 'Nueva lista', undefined, () => { onClose(); window.dispatchEvent(new Event('notas:new-list')); }],
      ['new-milestone', 'Nuevo hito', undefined, () => { onClose(); router.push('/app/milestones'); }],
      ['new-view', 'Nueva vista guardada', undefined, () => { onClose(); router.push('/app/views/new'); }],
      ['theme', 'Cambiar tema', undefined, () => {
        const next = toggleTheme();
        onClose();
        toast({ tone: 'ai', message: next === 'dark' ? 'Tema oscuro' : 'Tema claro' });
      }],
    ];
    for (const [id, label, hint, run] of actions) {
      if (!q && id === 'new-view') continue; // aparece al buscar y dentro de «Vistas guardadas»
      if (match(label) || (q && match('crear'))) out.push({ id, group: 'Acciones', label, hint, run });
    }
    for (const l of q ? lists : []) {
      if (match(l.name) || match(l.key)) {
        out.push({
          id: `list-${l.id}`, group: 'Listas', label: l.name, hint: l.key,
          icon: <span className="h-2 w-2" style={{ backgroundColor: l.color ?? 'var(--muted)' }} />,
          run: () => { onClose(); router.push(`/app/list/${l.id}`); },
        });
      }
    }
    if (q) {
      for (const tag of extras.tags) {
        if (match(tag) || match(`#${tag}`)) {
          out.push({ id: `tag-${tag}`, group: 'Etiquetas', label: `#${tag}`, run: () => { onClose(); router.push(`/app/tag/${encodeURIComponent(tag)}`); } });
        }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, found, mode, selectedTask, lists, pathname, extras]);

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
  const showTags = !query.trim() && mode.kind === 'root' && extras.tags.length > 0;
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex animate-fade-in items-start justify-center bg-scrim px-3 pt-[12vh]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog" aria-modal="true" aria-label="Paleta de comandos" onKeyDown={onKeyDown}
        className="flex w-full max-w-[600px] origin-top animate-pop-in flex-col overflow-hidden border border-fg bg-surface shadow-[5px_5px_0_var(--shadow-color)]"
      >
        <div className="flex h-[52px] shrink-0 items-center gap-3 border-b border-fg px-4">
          {mode.kind !== 'root' && (
            <span className="shrink-0 animate-sticker bg-neon px-1.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[.1em] text-ink">
              {mode.kind === 'parent' ? 'Padre' : 'Vincular'}
            </span>
          )}
          <input
            ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar comandos o tareas"
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[active] ? `pal-${active}` : undefined}
            placeholder={mode.kind === 'root' ? 'Buscar tareas, listas, #etiquetas o comandos…' : mode.kind === 'views' ? 'Filtrá tus vistas guardadas…' : 'Buscá la tarea por título o ID…'}
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <kbd className="border border-line px-[5px] py-[3px] font-mono text-[10px] font-medium text-muted">ESC</kbd>
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="relative max-h-[56vh] overflow-y-auto pb-1">
          {items.length === 0 && (
            <li className="meta-10 px-4 py-7 text-center text-muted">
              {query.trim().length < 2 ? 'Escribí al menos 2 letras para buscar tareas' : 'Nada por acá'}
            </li>
          )}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            const on = i === active;
            return (
              <li key={item.id} role="presentation" className="stagger" style={{ '--i': Math.min(i, 10) } as React.CSSProperties}>
                {header && <div className="meta-10 px-4 pb-1 pt-3 text-muted">[ {header} ]</div>}
                <div
                  id={`pal-${i}`} data-idx={i} role="option" aria-selected={on}
                  onMouseEnter={() => setActive(i)} onClick={() => item.run()}
                  className={`flex h-9 cursor-pointer items-center gap-2.5 px-4 text-[14px] transition-colors duration-100 ${on ? 'bg-neon text-ink' : ''}`}
                >
                  {item.icon && <span className={`flex w-4 justify-center ${on ? '' : 'text-muted'}`}>{item.icon}</span>}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="font-mono text-[10px] font-medium tracking-[.1em]">{item.hint}</span>}
                </div>
              </li>
            );
          })}
          {showTags && (
            <li role="presentation">
              <div className="meta-10 px-4 pb-1.5 pt-3 text-muted">[ Etiquetas ]</div>
              <div className="flex flex-wrap gap-1.5 px-4 pb-3 pt-1">
                {extras.tags.map((tag, i) => (
                  <button
                    key={tag} type="button" onClick={() => { onClose(); router.push(`/app/tag/${encodeURIComponent(tag)}`); }}
                    className="patio-btn patio-btn-ghost stagger px-[9px] py-1.5 font-mono text-[11px] font-medium normal-case tracking-normal"
                    style={{ '--i': i } as React.CSSProperties}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            </li>
          )}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
