'use client';

import { Pencil, Trash2, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import type { Folder, ListOwner, ListWithRole } from '@/core/lists';
import type { PublicUser } from '@/core/users';
import { deleteFolderAction, renameFolderAction } from '@/app/app/actions';
import { useShell } from './app-shell';
import { Avatar } from './avatar';
import { ConfirmDialog } from './confirm-dialog';
import { ListDialog } from './list-dialog';
import { useToast } from './toast';

/** La paleta vive en AppShell: se abre con un evento (la barra se renderiza en el servidor). */
export function openCommandPalette() {
  window.dispatchEvent(new Event('notas:command'));
}

export interface SidebarCounts {
  inbox: number;
  today: number;
  review: number;
}

/** Las cuatro vistas. El resto (Completadas, Novedades, Papelera, Asignadas…) vive en ⌘K. */
const VIEWS: { href: string; label: string; count?: keyof SidebarCounts; match?: string[] }[] = [
  { href: '/app/inbox', label: 'Bandeja', count: 'inbox' },
  { href: '/app/today', label: 'Hoy', count: 'today' },
  { href: '/app/plan', label: 'Plan', match: ['/app/timeline', '/app/calendar', '/app/milestones'] },
  { href: '/app/review', label: 'Revisión', count: 'review' },
];

const FOLDERS_KEY = 'notas:carpetas-plegadas';
const CREAM = 'text-cream';
const HOVER = 'hover:bg-[rgba(244,243,235,.07)]';
const REVEAL = 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100';

function countLabel(n: number): string {
  return n > 99 ? '99+' : String(n);
}

function ListRow({
  list, active, count, owner, nested, onEdit, index,
}: {
  list: ListWithRole; active: boolean; count: number; owner?: ListOwner; nested: boolean; onEdit: () => void; index: number;
}) {
  const href = `/app/list/${list.id}`;
  const isOwner = list.role === 'owner';
  return (
    <li className="group relative stagger" style={{ '--i': index } as React.CSSProperties}>
      <Link
        href={href} aria-current={active ? 'page' : undefined} data-nav={href}
        className={`flex h-[30px] items-center gap-2 pr-4 text-[13px] transition-colors duration-150 max-md:h-11 max-md:text-[14px] ${nested ? 'pl-[30px]' : 'pl-4'} ${active ? 'font-semibold text-ink' : `${CREAM} ${HOVER}`}`}
      >
        <span
          aria-hidden="true" className="h-2 w-2 shrink-0 transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] group-hover:rotate-45"
          style={{ backgroundColor: list.color ?? 'var(--side-muted)', outline: active ? '1px solid var(--ink)' : 'none' }}
        />
        <span className="min-w-0 flex-1 truncate">
          {list.name}
          {list.shared && <span aria-hidden="true"> ⚇</span>}
          {list.shared && <span className="sr-only"> (compartida)</span>}
        </span>
        {!isOwner && owner && <span aria-hidden="true"><Avatar person={owner} size={18} /></span>}
        <span aria-hidden="true" className="font-mono text-[10px] opacity-80 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
          {count > 0 ? countLabel(count) : ''}
        </span>
      </Link>
      <button
        type="button" onClick={onEdit} aria-label={isOwner ? `Editar ${list.name}` : `Miembros de ${list.name}`}
        className={`absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center transition-opacity duration-150 ${active ? 'text-ink' : 'text-side-muted hover:text-cream'} ${REVEAL}`}
      >
        {isOwner ? <Pencil size={12} aria-hidden="true" /> : <Users size={12} aria-hidden="true" />}
      </button>
    </li>
  );
}

export function Sidebar({
  user, lists, folders, owners, counts, listCounts,
}: {
  user: PublicUser; lists: ListWithRole[]; folders: Folder[]; owners: Record<string, ListOwner>;
  counts: SidebarCounts; listCounts: Record<string, number>;
}) {
  const { closeDrawer } = useShell();
  const pathname = usePathname();
  const toast = useToast();
  const [dialog, setDialog] = useState<{ list?: ListWithRole } | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<Folder | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [pending, startTransition] = useTransition();
  const navRef = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<{ y: number; h: number } | null>(null);
  const [indicatorReady, setIndicatorReady] = useState(false);

  // «Nueva lista» desde ⌘K.
  useEffect(() => {
    const onNew = () => setDialog({});
    window.addEventListener('notas:new-list', onNew);
    return () => window.removeEventListener('notas:new-list', onNew);
  }, []);

  const visible = lists.filter((l) => !l.isInbox);
  const known = new Set(folders.map((f) => f.id));
  const loose = visible.filter((l) => l.role === 'member' || !l.folderId || !known.has(l.folderId));
  const activeListId = pathname.startsWith('/app/list/') ? pathname.split('/')[3] : null;

  // Carpetas plegadas: lo que el usuario eligió (guardado); si no, abierta solo la que tiene la lista activa.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(FOLDERS_KEY);
      if (raw) { setCollapsed(JSON.parse(raw) as Record<string, boolean>); return; }
    } catch { /* modo privado */ }
    const activeFolder = visible.find((l) => l.id === activeListId)?.folderId;
    setCollapsed(Object.fromEntries(folders.map((f) => [f.id, folders.length > 2 && f.id !== activeFolder])));
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function toggleFolder(id: string) {
    setCollapsed((c) => {
      const next = { ...c, [id]: !c[id] };
      try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(next)); } catch { /* modo privado */ }
      return next;
    });
  }

  // El bloque neón del activo se desliza de un ítem al otro.
  const activeHref = VIEWS.find((v) => pathname === v.href || v.match?.includes(pathname))?.href
    ?? (activeListId ? `/app/list/${activeListId}` : null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const el = activeHref ? nav?.querySelector<HTMLElement>(`[data-nav="${activeHref}"]`) : null;
    if (!nav || !el || el.offsetParent === null) { setIndicator(null); return; }
    const measure = () => {
      const a = el.getBoundingClientRect();
      const b = nav.getBoundingClientRect();
      setIndicator({ y: a.top - b.top + nav.scrollTop, h: a.height });
    };
    measure();
    // Las carpetas se despliegan con transición: se vuelve a medir al terminar.
    const t = setTimeout(measure, 320);
    return () => clearTimeout(t);
  }, [activeHref, collapsed]);
  useEffect(() => {
    if (!indicator || indicatorReady) return;
    const id = requestAnimationFrame(() => setIndicatorReady(true));
    return () => cancelAnimationFrame(id);
  }, [indicator, indicatorReady]);

  function renameFolder(folder: Folder) {
    const name = prompt('Nuevo nombre de la carpeta', folder.name);
    if (name && name !== folder.name) {
      startTransition(async () => {
        try {
          const result = await renameFolderAction(folder.id, name);
          if (!result.ok) toast({ tone: 'error', message: result.error });
        } catch {
          toast({ tone: 'error', message: 'No se pudo renombrar la carpeta. Probá de nuevo.' });
        }
      });
    }
  }

  function removeFolder() {
    const folder = folderToDelete;
    if (!folder) return;
    startTransition(async () => {
      try {
        const result = await deleteFolderAction(folder.id);
        if (!result.ok) toast({ tone: 'error', message: result.error });
      } catch {
        toast({ tone: 'error', message: 'No se pudo borrar la carpeta. Probá de nuevo.' });
      } finally {
        setFolderToDelete(null);
      }
    });
  }

  const name = user.name || user.email;
  const settingsActive = pathname === '/app/settings';
  let row = 0;

  return (
    <nav
      ref={navRef}
      className="relative isolate flex h-full flex-col overflow-y-auto overscroll-contain border-r border-side-line bg-sidebar text-cream"
      aria-label="Navegación principal"
    >
      {indicator && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 -z-10 bg-neon ${indicatorReady ? 'transition-[transform,height] duration-[460ms] ease-[cubic-bezier(.3,1.2,.5,1)]' : ''}`}
          style={{ transform: `translateY(${indicator.y}px)`, height: indicator.h }}
        />
      )}
      <div className="flex h-12 shrink-0 items-stretch">
        <Link
          href="/app/today"
          className="group flex flex-1 flex-col justify-center gap-[3px] bg-cream px-3.5 text-ink"
        >
          <span className="font-display text-[18px] font-extrabold uppercase leading-none transition-[letter-spacing] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] group-hover:tracking-[.04em]">Notas</span>
          <span className="font-mono text-[8px] font-medium leading-none tracking-[.14em]">[ PATIO APPS · 01 ]</span>
        </Link>
        <button type="button" onClick={closeDrawer} aria-label="Cerrar menú" className="grid w-12 place-items-center bg-cream text-ink md:hidden">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <button
        type="button" onClick={openCommandPalette} aria-label="Buscar o ir a… (⌘K)"
        className="group mx-3 mb-2 mt-3 flex h-[34px] shrink-0 items-center justify-between border border-[rgba(244,243,235,.3)] px-2.5 text-left text-[12.5px] text-side-muted transition-colors duration-150 hover:border-cream hover:text-cream max-md:h-12 max-md:text-[14px]"
      >
        <span>Buscar o ir a…</span>
        <kbd className="bg-neon px-[5px] py-1 font-mono text-[10px] font-bold leading-none text-ink transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] group-hover:-rotate-6 max-md:hidden">⌘K</kbd>
      </button>

      <ul className="flex shrink-0 flex-col">
        {VIEWS.map(({ href, label, count, match }) => {
          const active = pathname === href || Boolean(match?.includes(pathname));
          const n = count ? counts[count] : 0;
          return (
            <li key={href}>
              <Link
                href={href} data-nav={href} aria-current={active ? 'page' : undefined}
                aria-describedby={n > 0 ? `count-${count}` : undefined}
                className={`flex h-9 items-center justify-between px-4 font-mono text-[11px] font-medium uppercase leading-none tracking-[.12em] transition-colors duration-150 max-md:h-12 max-md:text-[12px] ${active ? 'font-bold text-ink' : `${CREAM} ${HOVER}`}`}
              >
                <span>{label}</span>
                {n > 0 && <span aria-hidden="true" className="tabular-nums">{countLabel(n)}</span>}
              </Link>
              {n > 0 && (
                <span id={`count-${count}`} className="sr-only">
                  {n} {count === 'review' ? (n === 1 ? 'para revisar' : 'para revisar') : n === 1 ? 'pendiente' : 'pendientes'}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-3.5 flex shrink-0 items-center justify-between border-t border-side-line py-2 pl-4 pr-2">
        <h2 className="font-mono text-[10px] font-medium uppercase leading-none tracking-[.12em] text-side-muted">[ Listas ]</h2>
        <button
          type="button" onClick={() => setDialog({})} aria-label="Nueva lista"
          className="grid h-6 w-6 place-items-center font-mono text-[13px] text-side-muted transition-[color,transform] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:rotate-90 hover:text-neon"
        >
          +
        </button>
      </div>

      <div className="flex shrink-0 flex-col pb-3">
        {folders.map((folder) => {
          const inFolder = visible.filter((l) => l.role === 'owner' && l.folderId === folder.id);
          const isCollapsed = Boolean(collapsed[folder.id]);
          const total = inFolder.reduce((acc, l) => acc + (listCounts[l.id] ?? 0), 0);
          const hasActive = inFolder.some((l) => l.id === activeListId);
          return (
            <div key={folder.id} className="flex flex-col">
              <div className={`group relative flex h-[30px] items-center pr-2 text-side-muted transition-colors duration-150 max-md:h-11 ${HOVER}`}>
                <button
                  type="button" onClick={() => toggleFolder(folder.id)} aria-expanded={!isCollapsed}
                  className="flex min-w-0 flex-1 items-center gap-[5px] self-stretch pl-8 text-left text-[13px] font-semibold max-md:text-[14px]"
                >
                  <span aria-hidden="true" className={`inline-block text-[11px] leading-none transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${isCollapsed ? '' : 'rotate-90'}`}>▸</span>
                  <span className={`truncate ${hasActive && isCollapsed ? 'text-cream' : ''}`}>{folder.name}</span>
                </button>
                <span className="relative grid h-6 min-w-6 place-items-center">
                  <span aria-hidden="true" className="font-mono text-[10px] opacity-80 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
                    {total > 0 ? countLabel(total) : ''}
                  </span>
                </span>
                <span className="absolute right-2 flex">
                  <button
                    type="button" onClick={() => renameFolder(folder)} aria-label={`Renombrar ${folder.name}`}
                    className={`grid h-6 w-6 place-items-center hover:text-cream ${REVEAL}`}
                  >
                    <Pencil size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button" onClick={() => setFolderToDelete(folder)} aria-label={`Borrar ${folder.name}`}
                    className={`grid h-6 w-6 place-items-center hover:text-orange ${REVEAL}`}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </span>
              </div>
              <div
                className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.76,0,.24,1)] ${isCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}
                inert={isCollapsed}
              >
                {/* Se remonta al abrir: las listas vuelven a entrar escalonadas (y Chrome repinta el texto). */}
                <ul key={String(isCollapsed)} className="min-h-0 overflow-hidden">
                  {inFolder.map((l) => (
                    <ListRow
                      key={l.id} list={l} active={l.id === activeListId} count={listCounts[l.id] ?? 0} nested
                      onEdit={() => setDialog({ list: l })} index={row++}
                    />
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
        <ul id="sidebar-shared" className="flex flex-col">
          {loose.map((l) => (
            <ListRow
              key={l.id} list={l} active={l.id === activeListId} count={listCounts[l.id] ?? 0} owner={owners[l.id]} nested={false}
              onEdit={() => setDialog({ list: l })} index={row++}
            />
          ))}
        </ul>
      </div>

      <div className="min-h-2 flex-1" />
      <Link
        href="/app/settings" aria-current={settingsActive ? 'page' : undefined} title={user.email} aria-label="Configuración"
        className="group sticky bottom-0 flex h-[46px] shrink-0 items-center gap-2 border-t border-side-line bg-sidebar px-3.5 text-[13px] font-medium max-md:h-[52px]"
      >
        <Avatar person={user} size={22} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className={`font-mono text-[10px] font-medium uppercase tracking-[.12em] transition-colors duration-150 ${settingsActive ? 'text-neon' : 'text-side-muted group-hover:text-cream'}`}>
          Ajustes
        </span>
      </Link>

      {dialog && (
        <ListDialog
          list={dialog.list} folders={folders} owner={dialog.list ? owners[dialog.list.id] : undefined}
          currentUserId={user.id} onClose={() => setDialog(null)}
        />
      )}
      {folderToDelete && (
        <ConfirmDialog
          title={`¿Borrar la carpeta «${folderToDelete.name}»?`} body="Sus listas quedan sueltas: no se borran."
          confirmLabel="Borrar carpeta" pending={pending}
          onCancel={() => setFolderToDelete(null)} onConfirm={removeFolder}
        />
      )}
    </nav>
  );
}
