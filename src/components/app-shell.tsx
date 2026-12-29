'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PublicUser } from '@/core/users';
import type { QuickAddContext } from '@/app/app/actions';
import { useMediaQuery } from '@/lib/use-media-query';
import { AutoRefresh } from './auto-refresh';
import type { PaletteExtras, PaletteList } from './command-palette';
import { MobileNav } from './mobile-nav';
import { ToastProvider } from './toast';

/** ⌘K y los diálogos se cargan aparte (no pesan en la primera carga) y ⌘K se precarga cuando el navegador está libre. */
const loadPalette = () => import('./command-palette').then((m) => m.CommandPalette);
const CommandPalette = dynamic(loadPalette, { ssr: false });
const loadQuickAdd = () => import('./quick-add-dialog').then((m) => m.QuickAddDialog);
const QuickAddDialog = dynamic(loadQuickAdd, { ssr: false });
const ShortcutsDialog = dynamic(() => import('./shortcuts-dialog').then((m) => m.ShortcutsDialog), { ssr: false });

/** Dónde cae una tarea nueva según la vista que se está mirando. */
export interface QuickAddTarget {
  context: QuickAddContext;
  destination: { name: string; color: string | null; icon: string | null };
}

interface ShellContextValue {
  user: PublicUser;
  /** Novedades sin leer (campana del encabezado de celular). */
  unread: number;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  /** Abre el diálogo «Agregar tarea» con el destino de la vista actual. */
  openQuickAdd: () => void;
  setQuickAddTarget: (target: QuickAddTarget | null) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

/** Usuario actual, cajón de navegación y agregado rápido (para los encabezados de cada página). */
export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell solo funciona dentro de AppShell');
  return value;
}

/** Abren las piezas que viven acá desde cualquier lado, incluso lo que se renderiza en el servidor. */
export const openCommandPalette = () => window.dispatchEvent(new Event('notas:command'));
export const openShortcuts = () => window.dispatchEvent(new Event('notas:shortcuts'));

const INBOX: QuickAddTarget = { context: { view: 'inbox' }, destination: { name: 'Bandeja', color: null, icon: null } };

/** ¿El evento viene de un lugar donde se escribe? (ahí no se disparan los atajos de una letra). */
function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

/** Estructura de la app: barra lateral fija en escritorio; en celular, barra inferior y un cajón con todo lo demás. */
export function AppShell({
  user, today, unread, sidebar, lists = [], extras, children,
}: {
  user: PublicUser; today: string; unread: number; sidebar: React.ReactNode; lists?: PaletteList[]; extras: PaletteExtras;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [adding, setAdding] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [target, setQuickAddTarget] = useState<QuickAddTarget | null>(null);
  const paletteUsed = usePaletteWarmup(palette);
  // En el servidor y al hidratar se asume escritorio (como antes); después se corrige.
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const pathname = usePathname();
  const asideRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const openQuickAdd = useCallback(() => { setOpen(false); setAdding(true); }, []);

  // Atajos globales. Ctrl/⌘ K: buscar. N: tarea nueva (en el campo de la vista o, si no hay, en un diálogo). ?: ayuda.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setPalette((v) => !v);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target) || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        const inline = document.getElementById('quick-add-input');
        if (inline && inline.offsetParent !== null) inline.focus();
        else openQuickAdd();
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcuts(true);
      }
    };
    const onCommand = () => { setOpen(false); setPalette(true); };
    const onShortcuts = () => { setOpen(false); setShortcuts(true); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('notas:command', onCommand);
    window.addEventListener('notas:shortcuts', onShortcuts);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('notas:command', onCommand);
      window.removeEventListener('notas:shortcuts', onShortcuts);
    };
  }, [openQuickAdd]);

  useEffect(() => setOpen(false), [pathname]);

  const openDrawer = useCallback(() => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);
  const closeDrawer = useCallback(() => {
    setOpen(false);
    openerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    // El primero que se vea: el buscador de arriba solo está en escritorio.
    [...(asideRef.current?.querySelectorAll<HTMLElement>('button, a') ?? [])].find((el) => el.offsetParent !== null)?.focus();
    const onKey = (e: KeyboardEvent) => {
      // El diálogo abierto atiende su propio Escape.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      closeDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeDrawer]);

  const shell = useMemo(
    () => ({ user, unread, drawerOpen: open, openDrawer, closeDrawer, openQuickAdd, setQuickAddTarget }),
    [user, unread, open, openDrawer, closeDrawer, openQuickAdd],
  );

  return (
    <ShellContext.Provider value={shell}>
      <ToastProvider>
        <a href="#contenido" className="pui-skip">Ir al contenido</a>
        {/* relative: es el bloque contenedor de los position:absolute de adentro (los sr-only de cada fila), que si no
            se ubican contra el documento, lo estiran y hacen scrollear la página entera dejando un hueco abajo.
            overflow-clip (no hidden): el marco no es un contenedor de scroll, así que nada puede desplazarlo. */}
        <div className="relative flex h-dvh overflow-clip bg-bg max-lg:flex-col">
          <aside
            id="app-drawer" ref={asideRef} inert={!open && !isDesktop} data-open={open || undefined} className="pui-side drawer lg:flex lg:w-(--pui-side-w) lg:shrink-0"
            onClick={(e) => { if ((e.target as Element).closest('a')) setOpen(false); }}
          >
            {sidebar}
          </aside>
          {open && <div className="pui-scrim z-30! lg:hidden" onClick={closeDrawer} />}
          <main id="contenido" tabIndex={-1} className="min-h-0 min-w-0 flex-1 outline-none">{children}</main>
          <Suspense fallback={null}><MobileNav onAdd={openQuickAdd} /></Suspense>
        </div>
        <AutoRefresh />
        <Suspense fallback={null}>
          {paletteUsed && <CommandPalette lists={lists} extras={extras} open={palette} onClose={() => setPalette(false)} />}
        </Suspense>
        {adding && <QuickAddDialog target={target ?? INBOX} lists={lists} today={today} onClose={() => setAdding(false)} />}
        {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      </ToastProvider>
    </ShellContext.Provider>
  );
}

/** Precarga ⌘K y el agregado rápido en un momento libre; ⌘K se monta recién la primera vez que se abre. */
function usePaletteWarmup(open: boolean): boolean {
  const [used, setUsed] = useState(false);
  useEffect(() => { if (open) setUsed(true); }, [open]);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1200));
    idle(() => { void loadPalette(); void loadQuickAdd(); });
  }, []);
  return used || open;
}
