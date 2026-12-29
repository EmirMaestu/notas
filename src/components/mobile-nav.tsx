'use client';

import { Menu, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useShell } from './app-shell';
import { MAIN_NAV, isActive } from './nav';

/** Barra inferior del celular: las tres vistas de todos los días, el botón de agregar y el menú con el resto. */
export function MobileNav({ onAdd }: { onAdd: () => void }) {
  const pathname = usePathname();
  const { drawerOpen, openDrawer, closeDrawer } = useShell();
  // Con una tarea abierta el detalle usa toda la pantalla.
  if (useSearchParams().has('t')) return null;
  const [today, inbox, plan] = MAIN_NAV;
  const tab = (entry: (typeof MAIN_NAV)[number]) => {
    const active = isActive(entry, pathname) && !drawerOpen;
    return (
      <Link href={entry.href} aria-current={active ? 'page' : undefined} className="pui-tab">
        <span className="pui-tab__icon"><entry.icon aria-hidden="true" /></span>
        <span className="pui-tab__label">{entry.label}</span>
      </Link>
    );
  };
  return (
    <nav aria-label="Navegación" className="pui-tabbar relative! z-40! shrink-0 lg:hidden">
      {tab(today)}
      {tab(inbox)}
      <button type="button" onClick={onAdd} aria-label="Agregar tarea" className="pui-tab pui-tab--add">
        <span className="pui-tab__icon"><Plus aria-hidden="true" /></span>
      </button>
      {tab(plan)}
      <button
        type="button" onClick={drawerOpen ? closeDrawer : openDrawer} aria-expanded={drawerOpen} aria-controls="app-drawer"
        className="pui-tab" data-active={drawerOpen}
      >
        <span className="pui-tab__icon"><Menu aria-hidden="true" /></span>
        <span className="pui-tab__label">Menú</span>
      </button>
    </nav>
  );
}
