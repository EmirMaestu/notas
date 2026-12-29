'use client';

import { ChevronDown, ChevronRight, Ellipsis, ListFilter, Pencil, Plus, Search, Settings, Trash2, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import type { Folder, ListOwner, ListWithRole } from '@/core/lists';
import type { PublicUser } from '@/core/users';
import { deleteFolderAction } from '@/app/app/actions';
import { EmojiText, ListMark } from './icons';
import { openCommandPalette, useShell } from './app-shell';
import { Avatar } from './avatar';
import { BrandMark } from './brand';
import { ConfirmDialog } from './confirm-dialog';
import { FolderDialog } from './folder-dialog';
import { ListDialog } from './list-dialog';
import { Menu } from './menu';
import { MAIN_NAV, MORE_NAV, countLabel, isActive, type NavCounts, type NavEntry } from './nav';
import { useToast } from './toast';
import { iconButton } from './ui';

const FOLDERS_KEY = 'notas:carpetas-plegadas';
const MORE_KEY = 'notas:mas-abierto';

/** Lee o guarda en el navegador; en modo privado simplemente no recuerda. */
function readStored<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* modo privado */ }
}

function NavLink({ entry, pathname, count, className = '' }: { entry: NavEntry; pathname: string; count: number; className?: string }) {
  const active = isActive(entry, pathname);
  const id = `nav-${entry.href.split('/').pop()}`;
  return (
    <li className={className}>
      <Link href={entry.href} aria-current={active ? 'page' : undefined} aria-describedby={count > 0 ? id : undefined} className="pui-navitem">
        <entry.icon aria-hidden="true" />
        <span className="pui-navitem__label">{entry.label}</span>
        {count > 0 && (
          <span aria-hidden="true" className={entry.href === '/app/notices' ? 'pui-count bg-strong! text-strong-fg!' : 'pui-navitem__end'}>{countLabel(count)}</span>
        )}
      </Link>
      {count > 0 && <span id={id} className="sr-only">{count} {entry.unit?.[count === 1 ? 0 : 1]}</span>}
    </li>
  );
}

function ListRow({
  list, active, count, owner, nested, onEdit,
}: {
  list: ListWithRole; active: boolean; count: number; owner?: ListOwner; nested?: boolean; onEdit: () => void;
}) {
  const isOwner = list.role === 'owner';
  return (
    <li className="group relative">
      <Link
        href={`/app/list/${list.id}`} aria-current={active ? 'page' : undefined}
        className={`pui-navitem pui-navitem--sm ${nested ? 'pui-navitem--sub' : ''}`}
      >
        <span className="grid w-5.5 shrink-0 place-items-center"><ListMark icon={list.icon} color={list.color} size={22} badge /></span>
        <span className="pui-navitem__label">
          {list.name}
          {list.shared && <span className="sr-only"> (compartida)</span>}
        </span>
        {!isOwner && owner ? <span aria-hidden="true"><Avatar person={owner} size={20} /></span>
          : list.shared && <Users size={16} aria-hidden="true" className="size-4! text-muted" />}
        <span aria-hidden="true" className="pui-navitem__end transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0 pointer-coarse:mr-9 pointer-coarse:opacity-100!">
          {count > 0 ? countLabel(count) : ''}
        </span>
      </Link>
      <button
        type="button" onClick={onEdit} aria-label={isOwner ? `Editar ${list.name}` : `Miembros de ${list.name}`}
        className={iconButton('sm', 'reveal absolute right-1.5 top-1/2 -translate-y-1/2')}
      >
        {isOwner ? <Pencil size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}
      </button>
    </li>
  );
}

function SectionHead({ title, addLabel, onAdd, href }: { title: string; addLabel: string; onAdd?: () => void; href?: string }) {
  const add = <Plus size={18} aria-hidden="true" />;
  return (
    <div className="flex h-10 shrink-0 items-center justify-between pl-3 pr-1.5">
      <h2 className="text-label text-muted">{title}</h2>
      {href
        ? <Link href={href} aria-label={addLabel} title={addLabel} className={iconButton('sm')}>{add}</Link>
        : <button type="button" onClick={onAdd} aria-label={addLabel} title={addLabel} className={iconButton('sm')}>{add}</button>}
    </div>
  );
}

export function Sidebar({
  user, lists, folders, owners, counts, listCounts, views,
}: {
  user: PublicUser; lists: ListWithRole[]; folders: Folder[]; owners: Record<string, ListOwner>;
  counts: NavCounts; listCounts: Record<string, number>; views: { id: string; name: string }[];
}) {
  const { closeDrawer } = useShell();
  const pathname = usePathname();
  const toast = useToast();
  const [dialog, setDialog] = useState<{ list?: ListWithRole } | null>(null);
  const [folderToRename, setFolderToRename] = useState<Folder | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<Folder | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const inMore = MORE_NAV.some((v) => isActive(v, pathname));
  const [moreOpen, setMoreOpen] = useState(inMore);
  const [pending, startTransition] = useTransition();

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

  // Lo que el usuario eligió (guardado); si no, con varias carpetas queda abierta solo la de la lista activa.
  useEffect(() => {
    if (readStored<boolean>(MORE_KEY)) setMoreOpen(true);
    const saved = readStored<Record<string, boolean>>(FOLDERS_KEY);
    if (saved) { setCollapsed(saved); return; }
    const activeFolder = visible.find((l) => l.id === activeListId)?.folderId;
    setCollapsed(Object.fromEntries(folders.map((f) => [f.id, folders.length > 2 && f.id !== activeFolder])));
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Si se llega a una de esas vistas por otro lado, el grupo se abre para mostrar dónde estás.
  useEffect(() => { if (inMore) setMoreOpen(true); }, [inMore]);

  function toggleFolder(id: string) {
    const next = { ...collapsed, [id]: !collapsed[id] };
    setCollapsed(next);
    store(FOLDERS_KEY, next);
  }
  function toggleMore() {
    setMoreOpen(!moreOpen);
    store(MORE_KEY, !moreOpen);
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

  const row = (l: ListWithRole, nested?: boolean) => (
    <ListRow
      key={l.id} list={l} active={l.id === activeListId} count={listCounts[l.id] ?? 0} owner={owners[l.id]} nested={nested}
      onEdit={() => setDialog({ list: l })}
    />
  );

  return (
    <nav className="flex min-h-0 flex-1 flex-col" aria-label="Navegación principal">
      <div className="flex shrink-0 items-center justify-between max-lg:h-16 max-lg:pl-5 max-lg:pr-3">
        <Link href="/app/today" aria-label="Notas, ir a Hoy" className="pui-brand max-lg:hidden">
          <BrandMark />
          <span className="pui-brand__name">Notas</span>
        </Link>
        <p className="text-title lg:hidden">Menú</p>
        <button type="button" onClick={closeDrawer} aria-label="Cerrar menú" className={iconButton('md', 'pui-iconbtn--neutral lg:hidden')}>
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="pui-side__scroll max-lg:mx-0!">
        <button type="button" onClick={openCommandPalette} aria-keyshortcuts="Meta+K Control+K" className="search-pill mb-3 mt-1 max-lg:hidden">
          <Search size={20} aria-hidden="true" />
          <span className="flex-1 text-left">Buscar</span>
          <kbd aria-hidden="true" className="pui-kbd">⌘K</kbd>
        </button>

        <ul className="pui-nav">
          {/* En celular, Hoy, Bandeja y Plan ya están en la barra de abajo. */}
          {MAIN_NAV.map((v, i) => (
            <NavLink key={v.href} entry={v} pathname={pathname} count={v.count ? counts[v.count] : 0} className={i < 3 ? 'max-lg:hidden' : ''} />
          ))}
          <li className="max-lg:hidden">
            <button type="button" onClick={toggleMore} aria-expanded={moreOpen} aria-controls="nav-mas" className="pui-navitem">
              <ChevronDown aria-hidden="true" className="pui-caret pui-caret--down size-5.5!" />
              <span className="pui-navitem__label">{moreOpen ? 'Menos' : 'Más'}</span>
            </button>
          </li>
        </ul>
        <div id="nav-mas" className="pui-fold fold-open-mobile" data-open={moreOpen}>
          <ul className="pui-nav min-h-0">
            {MORE_NAV.map((v) => <NavLink key={v.href} entry={v} pathname={pathname} count={v.count ? counts[v.count] : 0} />)}
          </ul>
        </div>

        <div className="mt-4">
          <SectionHead title="Listas" addLabel="Nueva lista" onAdd={() => setDialog({})} />
          {visible.length === 0 && (
            <p className="px-3 pb-2 text-caption text-pretty text-muted">Creá una lista por cada proyecto o tema.</p>
          )}
          {folders.map((folder) => {
            const inFolder = visible.filter((l) => l.role === 'owner' && l.folderId === folder.id);
            const isCollapsed = Boolean(collapsed[folder.id]);
            const total = inFolder.reduce((acc, l) => acc + (listCounts[l.id] ?? 0), 0);
            return (
              <div key={folder.id}>
                <div className="group relative">
                  <button type="button" onClick={() => toggleFolder(folder.id)} aria-expanded={!isCollapsed} className="pui-navitem pui-navitem--sm">
                    <ChevronRight aria-hidden="true" className="pui-caret mx-0.5 size-4.5! text-muted" />
                    {folder.icon && <ListMark icon={folder.icon} size={18} className="size-4.5!" />}
                    <span className="pui-navitem__label font-semibold">{folder.name}</span>
                    {isCollapsed && total > 0 && (
                      <span aria-hidden="true" className="pui-navitem__end transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0 pointer-coarse:mr-9 pointer-coarse:opacity-100!">{countLabel(total)}</span>
                    )}
                  </button>
                  <Menu
                    label={`Opciones de ${folder.name}`} title={folder.name} align="end"
                    items={() => [
                      { key: 'rename', label: 'Editar carpeta', icon: <Pencil size={18} />, onSelect: () => setFolderToRename(folder) },
                      { key: 'delete', label: 'Borrar carpeta', icon: <Trash2 size={18} />, danger: true, onSelect: () => setFolderToDelete(folder) },
                    ]}
                    trigger={(props) => (
                      <button {...props} type="button" aria-label={`Opciones de ${folder.name}`} className={iconButton('sm', 'reveal absolute right-1.5 top-1/2 -translate-y-1/2')}>
                        <Ellipsis size={18} aria-hidden="true" />
                      </button>
                    )}
                  />
                </div>
                <div className="pui-fold" data-open={!isCollapsed} inert={isCollapsed}>
                  <ul className="pui-nav min-h-0">{inFolder.map((l) => row(l, true))}</ul>
                </div>
              </div>
            );
          })}
          <ul className="pui-nav">{loose.map((l) => row(l))}</ul>
        </div>

        {views.length > 0 && (
          <div className="mt-4">
            <SectionHead title="Vistas guardadas" addLabel="Nueva vista" href="/app/views/new" />
            <ul className="pui-nav">
              {views.map((v) => (
                <li key={v.id}>
                  <Link href={`/app/views/${v.id}`} aria-current={pathname === `/app/views/${v.id}` ? 'page' : undefined} className="pui-navitem pui-navitem--sm">
                    <ListFilter aria-hidden="true" className="mx-0.5 size-4.5! text-muted" />
                    <span className="pui-navitem__label"><EmojiText>{v.name}</EmojiText></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="pui-side__foot max-lg:p-3">
        <Link
          href="/app/settings" aria-current={pathname === '/app/settings' ? 'page' : undefined} title={user.email}
          className="pui-navitem h-14 rounded-card!"
        >
          <Avatar person={user} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-label">{user.name || user.email}</span>
            <span className="block truncate text-caption font-normal text-muted">Configuración</span>
          </span>
          <Settings aria-hidden="true" className="size-5! text-muted" />
        </Link>
      </div>

      {dialog && (
        <ListDialog
          list={dialog.list} folders={folders} owner={dialog.list ? owners[dialog.list.id] : undefined}
          currentUserId={user.id} onClose={() => setDialog(null)}
        />
      )}
      {folderToRename && <FolderDialog folder={folderToRename} onClose={() => setFolderToRename(null)} />}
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
