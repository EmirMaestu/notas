'use client';

import { ArrowRight, Check, CornerDownRight, Flag, Hash, LayoutTemplate, Link2, ListFilter, ListPlus, Moon, Plus, Search } from 'lucide-react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import type { TaskState } from '@/core/events';
import {
  linkTasksAction, searchTasksAction, setParentAction, setTaskStateAction, templateFromTaskAction, toggleTaskAction,
} from '@/app/app/actions';
import { setThemeAction } from '@/app/theme-actions';
import { EmojiText, ListMark } from './icons';
import { useShell } from './app-shell';
import { STATE_LABEL, StateIcon } from './issues/status';
import { trapTab } from './modal';
import { MAIN_NAV, MORE_NAV } from './nav';
import { useToast } from './toast';
import { button } from './ui';
import { SAVE_ERROR } from './workspace-context';

export interface PaletteList {
  id: string;
  name: string;
  key: string;
  color: string | null;
  icon: string | null;
  isInbox: boolean;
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

/** Adónde se puede ir: con `true` aparece sin escribir nada; el resto, al buscar. */
const GO_TO: [string, string, keyof Pick<PaletteExtras, 'assigned' | 'notices'> | null, boolean][] = [
  ['/app/assigned', 'Asignadas a mí', 'assigned', true], ['/app/completed', 'Completadas', null, true],
  ['/app/notices', 'Novedades', 'notices', true], ['#views', 'Vistas guardadas', null, true],
  ['/app/next7', 'Próximos 7 días', null, false],
  ['/app/milestones', 'Hitos', null, false], ['/app/templates', 'Plantillas', null, false],
  ['/app/trash', 'Papelera', null, true], ['/app/settings', 'Configuración', null, true],
  ['/app/inbox', 'Bandeja', null, false], ['/app/today', 'Hoy', null, false], ['/app/plan', 'Plan', null, false],
  ['/app/review', 'Revisión', null, false], ['/app/calendar', 'Calendario (Plan · semana)', null, false],
  ['/app/timeline', 'Línea de tiempo (Plan)', null, false],
];

const NAV_ICON = new Map([...MAIN_NAV, ...MORE_NAV].map((e) => [e.href, e.icon]));

function toggleTheme(): 'light' | 'dark' {
  const root = document.documentElement;
  const dark = root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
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
  const { openQuickAdd } = useShell();
  const selectedTask = params.get('t');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<Mode>({ kind: 'root' });
  const [found, setFound] = useState<Found[]>([]);
  const [active, setActive] = useState(0);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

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
        else toast({ tone: 'ok', message: success });
      } catch {
        toast({ tone: 'error', message: SAVE_ERROR });
      }
    });
  }

  const items = useMemo<Item[]>(() => {
    const q = normalize(query.trim());
    const match = (s: string) => !q || normalize(s).includes(q);
    const out: Item[] = [];
    if (mode.kind === 'views') {
      for (const v of extras.views) {
        if (match(v.name)) out.push({ id: `view-${v.id}`, group: 'Vistas guardadas', label: v.name, icon: <ListFilter size={18} />, run: () => { onClose(); router.push(`/app/views/${v.id}`); } });
      }
      if (match('Nueva vista guardada')) {
        out.push({ id: 'new-view', group: 'Vistas guardadas', label: 'Nueva vista guardada', icon: <Plus size={18} />, run: () => { onClose(); router.push('/app/views/new'); } });
      }
      return out;
    }
    if (mode.kind !== 'root') {
      for (const t of found.filter((f) => f.id !== selectedTask)) {
        out.push({
          id: `pick-${t.id}`, group: mode.kind === 'parent' ? 'Elegí la tarea que la contiene' : 'Elegí la tarea', label: t.title, hint: t.shortId,
          icon: <StateIcon state={t.state} size={18} />,
          run: () => {
            if (!selectedTask) return;
            if (mode.kind === 'parent') act(() => setParentAction(selectedTask, t.id), `Ahora es un paso de ${t.shortId}`);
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
            id: `state-${s}`, group: 'Tarea abierta', label, icon: <StateIcon state={s} size={18} />,
            run: () => act(() => setTaskStateAction(selectedTask, s), `Estado: ${STATE_LABEL[s]}`),
          });
        }
      }
      const extra: [string, Mode, string][] = [
        ['Vincular: bloquea a…', { kind: 'link', linkKind: 'blocks' }, 'link-blocks'],
        ['Vincular: bloqueada por…', { kind: 'link', linkKind: 'blocked_by' }, 'link-blocked'],
        ['Vincular: relacionada con…', { kind: 'link', linkKind: 'relates' }, 'link-rel'],
        ['Convertir en paso de…', { kind: 'parent' }, 'parent'],
      ];
      for (const [label, next, id] of extra) {
        if (match(label) || match('vincular')) {
          out.push({
            id, group: 'Tarea abierta', label, icon: id === 'parent' ? <CornerDownRight size={18} /> : <Link2 size={18} />,
            run: () => { setMode(next); setQuery(''); setActive(0); inputRef.current?.focus(); },
          });
        }
      }
      if (match('Guardar como plantilla') || match('plantilla')) {
        out.push({
          id: 'template', group: 'Tarea abierta', label: 'Guardar como plantilla', icon: <LayoutTemplate size={18} />,
          run: () => act(() => templateFromTaskAction(selectedTask), 'Guardada como plantilla'),
        });
      }
      if (match('completar')) {
        out.push({
          id: 'complete', group: 'Tarea abierta', label: 'Completar', icon: <StateIcon state="done" size={18} />,
          run: () => act(() => toggleTaskAction(selectedTask, true), 'Tarea completada'),
        });
      }
    }
    for (const t of found) {
      out.push({
        id: `task-${t.id}`, group: 'Tareas', label: t.title, hint: t.shortId, icon: <StateIcon state={t.state} size={18} />,
        run: () => { onClose(); router.push(`${pathname.startsWith('/app/') ? pathname : '/app/today'}?t=${t.id}`, { scroll: false }); },
      });
    }
    for (const [href, label, count, always] of GO_TO) {
      if (q ? match(label) : always) {
        const n = count ? extras[count] : 0;
        const run = href === '#views'
          ? () => { setMode({ kind: 'views' }); setQuery(''); setActive(0); inputRef.current?.focus(); }
          : () => { onClose(); router.push(href); };
        const Icon = NAV_ICON.get(href) ?? (href === '#views' ? ListFilter : ArrowRight);
        out.push({ id: href, group: 'Ir a', label, icon: <Icon size={18} />, hint: n ? String(n) : href === '#views' && extras.views.length ? String(extras.views.length) : undefined, run });
      }
    }
    for (const v of extras.views) {
      if (q ? match(v.name) || match('vista') : false) {
        out.push({ id: `view-${v.id}`, group: 'Vistas guardadas', label: v.name, icon: <ListFilter size={18} />, run: () => { onClose(); router.push(`/app/views/${v.id}`); } });
      }
    }
    const actions: [string, string, string | undefined, React.ReactNode, () => void][] = [
      ['new-task', 'Nueva tarea', 'N', <Plus key="i" size={18} />, () => { onClose(); openQuickAdd(); }],
      ['new-list', 'Nueva lista', undefined, <ListPlus key="i" size={18} />, () => { onClose(); window.dispatchEvent(new Event('notas:new-list')); }],
      ['new-milestone', 'Nuevo hito', undefined, <Flag key="i" size={18} />, () => { onClose(); router.push('/app/milestones'); }],
      ['new-view', 'Nueva vista guardada', undefined, <ListFilter key="i" size={18} />, () => { onClose(); router.push('/app/views/new'); }],
      ['theme', 'Cambiar tema', undefined, <Moon key="i" size={18} />, () => {
        const next = toggleTheme();
        onClose();
        toast({ tone: 'ok', message: next === 'dark' ? 'Tema oscuro' : 'Tema claro' });
      }],
    ];
    for (const [id, label, hint, icon, run] of actions) {
      if (!q && id === 'new-view') continue; // aparece al buscar y dentro de «Vistas guardadas»
      if (match(label) || (q && match('crear'))) out.push({ id, group: 'Acciones', label, hint, icon, run });
    }
    for (const l of q ? lists : []) {
      if (match(l.name) || match(l.key)) {
        out.push({
          id: `list-${l.id}`, group: 'Listas', label: l.name, hint: l.key,
          icon: <ListMark icon={l.icon} color={l.color} size={18} />,
          run: () => { onClose(); router.push(`/app/list/${l.id}`); },
        });
      }
    }
    if (q) {
      for (const tag of extras.tags) {
        if (match(tag) || match(`#${tag}`)) {
          out.push({ id: `tag-${tag}`, group: 'Etiquetas', label: tag, icon: <Hash size={18} />, run: () => { onClose(); router.push(`/app/tag/${encodeURIComponent(tag)}`); } });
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

  // Al cerrar, el foco vuelve a donde estaba (salvo que la acción lo haya llevado a otro lado).
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      setTimeout(() => { if (opener?.isConnected && document.activeElement === document.body) opener.focus(); }, 0);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    // En un botón (Cerrar, una etiqueta), Enter lo aprieta a él.
    else if (e.key === 'Enter' && e.target === inputRef.current) { e.preventDefault(); items[active]?.run(); }
    else if (e.key === 'Tab') trapTab(e, e.currentTarget as HTMLElement);
    else if (e.key === 'Escape') {
      e.preventDefault();
      if (mode.kind !== 'root') setMode({ kind: 'root' });
      else onClose();
    }
  }

  const groups: { name: string; items: { item: (typeof items)[number]; i: number }[] }[] = [];
  items.forEach((item, i) => {
    if (groups[groups.length - 1]?.name !== item.group) groups.push({ name: item.group, items: [] });
    groups[groups.length - 1].items.push({ item, i });
  });
  const showTags = !query.trim() && mode.kind === 'root' && extras.tags.length > 0;
  return createPortal(
    <div className="layer">
      <div className="pui-scrim" onMouseDown={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Buscar" onKeyDown={onKeyDown} className="pui-modal pui-modal--full pui-modal--cmd">
        <div className="pui-cmd__input">
          <Search aria-hidden="true" />
          {mode.kind !== 'root' && mode.kind !== 'views' && <span className="pui-badge pui-badge--ok">{mode.kind === 'parent' ? 'Paso de' : 'Vincular'}</span>}
          <input
            ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar comandos o tareas"
            role="combobox" aria-expanded={items.length > 0} aria-controls={items.length > 0 ? 'palette-list' : undefined} aria-activedescendant={items[active] ? `pal-${active}` : undefined}
            placeholder={mode.kind === 'root' ? 'Tareas, listas o acciones' : mode.kind === 'views' ? 'Buscar en tus vistas guardadas' : 'Buscar la tarea por título o ID'}
            autoComplete="off"
          />
          <button type="button" onClick={onClose} className={button('neutral', 'sm')}>Cerrar</button>
        </div>
        <div ref={listRef} className="pui-cmd__list relative">
          {items.length === 0 && (
            <p role="status" className="px-4 py-10 text-center text-body text-muted">
              {query.trim().length < 2 ? 'Escribí al menos 2 letras para buscar tareas.' : `No encontré nada con «${query.trim()}».`}
            </p>
          )}
          {items.length > 0 && (
            <div id="palette-list" role="listbox" aria-label="Resultados">
              {groups.map((g) => (
                <div key={g.name} role="group" aria-label={g.name}>
                  <div aria-hidden="true" className="pui-menu__label">{g.name}</div>
                  {g.items.map(({ item, i }) => (
                    <div
                      key={item.id} id={`pal-${i}`} data-idx={i} role="option" aria-selected={i === active} data-active={i === active}
                      onMouseMove={() => { if (i !== active) setActive(i); }} onClick={() => item.run()}
                      className="pui-option font-normal! text-fg! after:hidden!"
                    >
                      <span aria-hidden="true" className="menu-icon">{item.icon ?? <Check size={18} />}</span>
                      <span className="pui-option__body truncate"><EmojiText>{item.label}</EmojiText></span>
                      {item.hint && <span className="pui-option__end">{item.hint}</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {showTags && (
            <div role="group" aria-label="Etiquetas">
              <div aria-hidden="true" className="pui-menu__label mb-1">Etiquetas</div>
              <div className="flex flex-wrap gap-2 px-3 pb-3">
                {extras.tags.map((tag) => (
                  <button key={tag} type="button" onClick={() => { onClose(); router.push(`/app/tag/${encodeURIComponent(tag)}`); }} className="pui-chip">
                    #{tag}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
