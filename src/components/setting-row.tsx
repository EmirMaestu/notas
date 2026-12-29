'use client';

import { useId } from 'react';
import { openShortcuts } from './app-shell';
import { button } from './ui';

export type SaveMessage = { ok: boolean; text: string } | null;

/** Fila de Ajustes: qué es a la izquierda y el control a la derecha (abajo, si no entra). */
export function SettingRow({ label, hint, children, group = false, stack = true }: {
  label: string; hint?: string; children: React.ReactNode;
  /** El control son varios botones: la fila los agrupa con su nombre. */
  group?: boolean;
  /** En el celular, el control pasa abajo y ocupa el ancho (no para interruptores). */
  stack?: boolean;
}) {
  const id = useId();
  return (
    <div
      role={group ? 'group' : undefined} aria-labelledby={group ? id : undefined}
      className={`flex min-h-16 gap-x-6 gap-y-2 py-3 ${stack ? 'items-center max-sm:flex-col max-sm:items-stretch' : 'items-center'} justify-between`}
    >
      <div className="min-w-0 flex-1">
        <p id={id} className="text-body-lg font-medium">{label}</p>
        {hint && <p className="text-body text-pretty text-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Aviso de guardado: sin mensaje no ocupa lugar, pero sigue ahí para los lectores de pantalla. */
export function SaveStatus({ pending, message, busyText = 'Guardando…' }: { pending: boolean; message: SaveMessage; busyText?: string }) {
  return (
    <p role="status" className={`text-body ${pending || message ? 'py-2' : 'sr-only'} ${message?.ok === false ? 'font-medium text-danger' : 'text-muted'}`}>
      {pending ? busyText : message?.text}
    </p>
  );
}

export function ShortcutsRow() {
  return (
    <div className="hidden lg:block">
      <SettingRow label="Atajos de teclado" hint="También se abren con la tecla ?">
        <button type="button" onClick={openShortcuts} className={button('neutral', 'sm')}>Ver atajos</button>
      </SettingRow>
    </div>
  );
}
