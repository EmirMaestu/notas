'use client';

import {
  CalendarDays, ChartNoAxesGantt, ChevronDown, Folder as FolderIcon, ListRestart, Milestone, Pencil, Pin, Plus, Settings,
  Trash2, Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Folder, ListOwner, ListWithRole } from '@/core/lists';
import type { Tag } from '@/core/tags';
import type { PublicUser } from '@/core/users';
import { deleteFolderAction, renameFolderAction } from '@/app/app/actions';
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
  next7: number;
  assigned: number;
  notices: number;
}

export interface PinnedView {
  id: string;
  name: string;
  count: number;
}

interface SmartView {
  href: string;
  label: string;
  count?: keyof SidebarCounts;
}

const SMART_VIEWS: SmartView[] = [
  { href: '/app/inbox', label: 'Bandeja', count: 'inbox' },
  { href: '/app/today', label: 'Hoy', count: 'today' },
  { href: '/app/next7', label: 'Próximos 7 días', count: 'next7' },
  { href: '/app/assigned', label: 'Asignadas a mí', count: 'assigned' },
  { href: '/app/notices', label: 'Novedades', count: 'notices' },
  { href: '/app/completed', label: 'Completadas' },
];

const PLAN_VIEWS = [
  { href: '/app/timeline', label: 'Línea de tiempo', icon: ChartNoAxesGantt },
  { href: '/app/calendar', label: 'Calendario', icon: CalendarDays },
  { href: '/app/milestones', label: 'Hitos', icon: Milestone },
  { href: '/app/review', label: 'Revisión semanal', icon: ListRestart },
];

/** Rótulo de sección en mono, entre corchetes. */
const SECTION = 'patio-meta px-4 pb-2 pt-4 text-side-muted';
const REVEAL = 'md:opacity-0 md:focus-visible:opacity-100 md:group-focus-within:opacity-100 md:group-hover:opacity-100';

// Una URL mal formada (p. ej. /app/tag/%ZZ) no debe romper la barra lateral.
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Fila de la barra: el activo es un bloque neón con texto tinta. */
function navClass(active: boolean, mono = false): string {
  const base = 'flex items-center gap-2.5 px-4 transition-colors duration-120';
  const size = mono ? 'h-11 font-mono text-[12px] font-medium uppercase tracking-[.1em]' : 'h-9 text-[14.5px]';
  return `${base} ${size} ${active ? 'bg-neon font-bold text-ink' : 'text-cream hover:bg-[rgba(244,243,235,.08)]'}`;
}

function ListLink({
  list, pathname, owner, onEdit,
}: { list: ListWithRole; pathname: string; owner?: ListOwner; onEdit: () => void }) {
  const href = `/app/list/${list.id}`;
  const active = pathname === href;
  const isOwner = list.role === 'owner';
  return (
    <li className="group relative">
      <Link href={href} aria-current={active ? 'page' : undefined} className={navClass(active)}>
        <span
          aria-hidden="true" className="mx-[5px] h-2 w-2 shrink-0"
          style={{ backgroundColor: list.color ?? 'var(--side-muted)', outline: active ? '1px solid var(--ink)' : 'none' }}
        />
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate">{list.name}</span>
          {isOwner && list.shared && (
            <>
              <Users size={12} className={`shrink-0 ${active ? '' : 'text-side-muted'}`} aria-hidden="true" />
              <span className="sr-only">(compartida)</span>
            </>
          )}
        </span>
        {/* El dueño y la clave no entran al nombre accesible del link (e2e y lectores: "Compras"). */}
        {!isOwner && owner && <Avatar person={owner} size={18} />}
        <span aria-hidden="true" className="font-mono text-[11px] font-medium tracking-[.08em] opacity-70">{list.key}</span>
      </Link>
      <button
        type="button" onClick={onEdit} aria-label={isOwner ? `Editar ${list.name}` : `Miembros de ${list.name}`}
        className={`absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center bg-ink text-side-muted hover:text-cream ${REVEAL}`}
      >
        {isOwner ? <Pencil size={13} aria-hidden="true" /> : <Users size={13} aria-hidden="true" />}
      </button>
    </li>
  );
}

export function Sidebar({
  user, lists, folders, tags, owners, counts, pinned = [],
}: {
  user: PublicUser; lists: ListWithRole[]; folders: Folder[]; tags: Tag[];
  owners: Record<string, ListOwner>; counts: SidebarCounts; pinned?: PinnedView[];
}) {
  const pathname = usePathname();
  const toast = useToast();
  const [dialog, setDialog] = useState<{ list?: ListWithRole } | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<Folder | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [pending, startTransition] = useTransition();
  const ownLists = lists.filter((l) => !l.isInbox && l.role === 'owner');
  const sharedWithMe = lists.filter((l) => l.role === 'member');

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

  return (
    <nav
      className="relative flex h-full flex-col overflow-y-auto border-r border-side-line bg-sidebar text-cream" aria-label="Navegación principal"
    >
      <div className="grid h-14 shrink-0 grid-cols-[1fr_56px] border-b border-side-line">
        <Link href="/app/today" className="flex flex-col justify-center gap-[5px] bg-cream px-4 text-ink">
          <span className="font-display text-[24px] font-extrabold leading-[.8]">NOTAS</span>
          <span className="patio-meta text-[9px]">[ Patio Apps · 01 ]</span>
        </Link>
        <button
          type="button" onClick={openCommandPalette} title="Paleta de comandos (⌘K)" aria-label="Abrir paleta de comandos"
          className="grid place-items-center bg-neon font-mono text-[11px] font-semibold text-ink transition-[filter] duration-120 hover:brightness-95"
        >
          ⌘K
        </button>
      </div>

      <ul className="flex flex-col border-b border-side-line">
        {SMART_VIEWS.map(({ href, label, count }, i) => {
          const active = pathname === href;
          const n = count ? counts[count] : 0;
          return (
            <li key={href}>
              <Link
                href={href} aria-current={active ? 'page' : undefined} aria-describedby={n > 0 ? `count-${count}` : undefined}
                className={navClass(active, true)}
              >
                <span aria-hidden="true" className="w-[18px] opacity-70">{String(i + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {n > 0 && <span aria-hidden="true" className="tabular-nums">{n > 99 ? '99+' : n}</span>}
              </Link>
              {/* Descripción (no nombre): va FUERA del link para que el link se llame "Hoy" y el lector agregue "2 pendientes". */}
              {n > 0 && (
                <span id={`count-${count}`} className="sr-only">
                  {n} {count === 'notices' ? (n === 1 ? 'novedad sin leer' : 'novedades sin leer') : n === 1 ? 'pendiente' : 'pendientes'}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <h2 className={SECTION}>[ Planificar ]</h2>
      <ul className="flex flex-col">
        {PLAN_VIEWS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? 'page' : undefined} className={navClass(active)}>
                <Icon size={14} aria-hidden="true" className="w-[18px] shrink-0" />
                <span className="truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between pr-3">
        <h2 className={SECTION}>[ Vistas fijadas ]</h2>
        <Link
          href="/app/views/new" aria-label="Nueva vista guardada"
          className="mt-2 flex h-6 w-6 items-center justify-center text-side-muted transition-colors duration-120 hover:text-cream"
        >
          <Plus size={13} aria-hidden="true" />
        </Link>
      </div>
      <ul className="flex flex-col">
        {pinned.length === 0 && (
          <li className="px-4 pb-1 text-[13px] text-side-muted">Guardá filtros para tenerlos a mano.</li>
        )}
        {pinned.map((v) => {
          const href = `/app/views/${v.id}`;
          const active = pathname === href;
          return (
            <li key={v.id}>
              <Link href={href} aria-current={active ? 'page' : undefined} className={navClass(active)}>
                <Pin size={13} aria-hidden="true" className={`w-[18px] shrink-0 ${active ? '' : 'text-side-muted'}`} />
                <span className="min-w-0 flex-1 truncate">{v.name}</span>
                <span aria-hidden="true" className={`font-mono text-[12px] ${active ? '' : 'text-side-muted'}`}>{v.count}</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between pr-3">
        <h2 className={SECTION}>[ Listas ]</h2>
        <button
          type="button" onClick={() => setDialog({})} aria-label="Nueva lista"
          className="mt-2 flex h-6 w-6 items-center justify-center text-side-muted transition-colors duration-120 hover:text-cream"
        >
          <Plus size={13} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-col">
        {folders.map((folder) => {
          const inFolder = ownLists.filter((l) => l.folderId === folder.id);
          const isCollapsed = collapsed[folder.id];
          return (
            <div key={folder.id} className="flex flex-col">
              <div className="group flex h-[30px] items-center gap-1 pl-4 pr-2 text-side-muted transition-colors duration-120 hover:bg-[rgba(244,243,235,.08)]">
                <button
                  type="button" onClick={() => setCollapsed((c) => ({ ...c, [folder.id]: !c[folder.id] }))}
                  aria-expanded={!isCollapsed} className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left text-[14.5px]"
                >
                  <ChevronDown
                    size={13} strokeWidth={2.2} aria-hidden="true"
                    className={`shrink-0 transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`}
                  />
                  <FolderIcon size={13} aria-hidden="true" className="shrink-0" />
                  <span className="truncate text-cream">{folder.name}</span>
                </button>
                <button
                  type="button" onClick={() => renameFolder(folder)} aria-label={`Renombrar ${folder.name}`}
                  className={`flex h-6 w-6 items-center justify-center hover:text-cream ${REVEAL}`}
                >
                  <Pencil size={13} aria-hidden="true" />
                </button>
                <button
                  type="button" onClick={() => setFolderToDelete(folder)} aria-label={`Borrar ${folder.name}`}
                  className={`flex h-6 w-6 items-center justify-center hover:text-orange ${REVEAL}`}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
              {!isCollapsed && inFolder.length > 0 && (
                <ul className="flex flex-col pl-4">
                  {inFolder.map((l) => <ListLink key={l.id} list={l} pathname={pathname} onEdit={() => setDialog({ list: l })} />)}
                </ul>
              )}
            </div>
          );
        })}
        <ul className="flex flex-col">
          {ownLists.filter((l) => !l.folderId).map((l) => (
            <ListLink key={l.id} list={l} pathname={pathname} onEdit={() => setDialog({ list: l })} />
          ))}
        </ul>
      </div>

      {sharedWithMe.length > 0 && (
        <div id="sidebar-shared">
          <h2 className={SECTION}>[ Compartidas conmigo ]</h2>
          <ul className="flex flex-col">
            {sharedWithMe.map((l) => (
              <ListLink key={l.id} list={l} pathname={pathname} owner={owners[l.id]} onEdit={() => setDialog({ list: l })} />
            ))}
          </ul>
        </div>
      )}

      {tags.length > 0 && (
        <>
          <h2 className={SECTION}>[ Etiquetas ]</h2>
          <ul className="flex flex-wrap gap-1.5 px-4">
            {tags.map((t) => {
              const href = `/app/tag/${encodeURIComponent(t.name)}`;
              const active = pathname === href || safeDecode(pathname) === `/app/tag/${t.name}`;
              return (
                <li key={t.id}>
                  <Link
                    href={href} aria-current={active ? 'page' : undefined}
                    className={`inline-flex items-center rounded-full border px-2.5 py-[6px] font-mono text-[12px] font-medium transition-colors duration-120 ${active ? 'border-neon bg-neon text-ink' : 'border-side-line text-cream hover:border-side-muted'}`}
                  >
                    <span aria-hidden="true">#</span>{t.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="min-h-4 flex-1" />
      <div className="grid h-12 shrink-0 grid-cols-[1fr_44px_44px] items-center border-t border-side-line">
        <div className="flex min-w-0 items-center gap-2.5 px-4" title={user.email}>
          <Avatar person={user} size={24} />
          <span className="truncate text-[14.5px]">{name}</span>
        </div>
        <Link
          href="/app/trash" aria-label="Papelera" title="Papelera" aria-current={pathname === '/app/trash' ? 'page' : undefined}
          className={`grid h-full place-items-center border-l border-side-line transition-colors duration-120 ${pathname === '/app/trash' ? 'bg-neon text-ink' : 'text-side-muted hover:text-cream'}`}
        >
          <Trash2 size={15} aria-hidden="true" />
        </Link>
        <Link
          href="/app/settings" aria-label="Configuración" title="Configuración" aria-current={pathname === '/app/settings' ? 'page' : undefined}
          className={`grid h-full place-items-center border-l border-side-line transition-colors duration-120 ${pathname === '/app/settings' ? 'bg-neon text-ink' : 'text-side-muted hover:text-cream'}`}
        >
          <Settings size={15} aria-hidden="true" />
        </Link>
      </div>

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
