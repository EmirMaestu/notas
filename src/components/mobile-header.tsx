'use client';

import Link from 'next/link';
import { useShell } from './app-shell';
import { Avatar } from './avatar';

/** Barra de celular (oculta desde md): ☰ NOTAS a la izquierda y, a la derecha, un control de la vista o tu cuenta. */
export function MobileHeader({ right }: { right?: React.ReactNode } = {}) {
  const { user, drawerOpen, openDrawer } = useShell();
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-2 md:hidden">
      <button
        type="button" onClick={openDrawer} aria-label="Abrir menú" aria-expanded={drawerOpen} aria-controls="app-drawer"
        className="flex h-11 items-center gap-2.5 px-2 font-mono text-[11px] font-bold uppercase tracking-[.12em]"
      >
        <span aria-hidden="true" className="text-[15px] leading-none">☰</span>Notas
      </button>
      {right ?? (
        <Link href="/app/settings" aria-label="Tu cuenta" className="grid h-11 w-11 place-items-center">
          <Avatar person={user} size={26} />
        </Link>
      )}
    </header>
  );
}
