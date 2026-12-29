'use client';

import { Bell, Search } from 'lucide-react';
import Link from 'next/link';
import { openCommandPalette, useShell } from './app-shell';
import { Avatar } from './avatar';
import { iconButton } from './ui';

/** Encabezado de celular (oculto desde lg): tu cuenta a la izquierda; buscar y novedades a la derecha. */
export function MobileHeader() {
  const { user, unread } = useShell();
  return (
    <header className="pui-topbar relative! z-20! shrink-0 pl-4! pr-2! lg:hidden">
      <Link href="/app/settings" aria-label="Tu cuenta" className="mr-auto rounded-full">
        <Avatar person={user} size={36} />
      </Link>
      <div className="pui-topbar__end">
        <button type="button" onClick={openCommandPalette} aria-label="Buscar" className={iconButton('md')}>
          <Search aria-hidden="true" />
        </button>
        <Link
          href="/app/notices" aria-label={unread > 0 ? `Novedades: ${unread} sin leer` : 'Novedades'}
          className={iconButton('md')}
        >
          <Bell aria-hidden="true" />
          {unread > 0 && <span aria-hidden="true" className="pui-dot" />}
        </Link>
      </div>
    </header>
  );
}
