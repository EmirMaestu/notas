'use client';

import { Check, ChevronDown, Copy, KeyRound } from 'lucide-react';
import { useState, useTransition } from 'react';
import { firstChar } from '@/lib/initials';
import { createApiTokenAction, revokeApiTokenAction, revokeOAuthConnectionAction } from '@/app/app/actions';
import { ConfirmDialog } from './confirm-dialog';
import { EmptyNote } from './empty-state';
import { useToast } from './toast';
import { button, field, hintText } from './ui';

/** El servidor arma `detail` en la zona del usuario: así no hay diferencias de fechas al hidratar. */
export interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  detail: string;
}

export interface ConnectionRow {
  clientId: string;
  clientName: string;
  detail: string;
}

type Pending = { kind: 'token'; row: TokenRow } | { kind: 'connection'; row: ConnectionRow };

function CopyField({ text, shown, name, label }: { text: string; shown: string; name: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  return (
    <div className="pui-copy">
      <code aria-label={name} title={shown} className="pui-copy__text">{shown}</code>
      <button
        type="button" aria-label={label} className={button('neutral', 'sm', 'min-w-24')}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            toast({ tone: 'error', message: 'No se pudo copiar. Seleccioná el texto y copialo a mano.' });
          }
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
      </button>
    </div>
  );
}

/** «Apps conectadas»: una fila que despliega su contenido. */
function Fold({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="-mx-3 flex min-h-16 w-[calc(100%+1.5rem)] items-center gap-3 rounded-card px-3 text-left text-body-lg font-medium transition-colors hover:bg-hover"
      >
        <span className="flex-1">{title}</span>
        {count > 0 && <span className="text-body text-muted">{count}</span>}
        <ChevronDown size={20} aria-hidden="true" className={`text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div className="flex flex-col gap-4 pb-5 pt-1">{children}</div>
        </div>
      </div>
    </div>
  );
}

function AccessRow({ name, detail, extra, children }: { name: string; detail: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex min-h-16 items-center gap-3 py-2.5">
      <span aria-hidden="true" className="pui-avatar" style={{ '--_s': '40px' } as React.CSSProperties}>{firstChar(name.trim()).toUpperCase() || '?'}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-lg font-medium">{name}{extra}</p>
        <p className="text-body text-pretty text-muted">{detail}</p>
      </div>
      {children}
    </li>
  );
}

/** Sección "Conexión con IA" de Configuración: URL del MCP, apps conectadas por OAuth y tokens personales. */
export function AiConnection({ mcpUrl, tokens, connections }: {
  mcpUrl: string;
  tokens: TokenRow[];
  connections: ConnectionRow[];
}) {
  const [name, setName] = useState('');
  const [newToken, setNewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Pending | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function create(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const result = await createApiTokenAction(name);
        if (result.ok) {
          setNewToken(result.data.token);
          setName('');
          setError(null);
        } else {
          setError(result.error);
        }
      } catch {
        toast({ tone: 'error', message: 'No se pudo crear el token. Probá de nuevo.' });
      }
    });
  }

  function revoke() {
    const target = confirm;
    if (!target) return;
    startTransition(async () => {
      try {
        const result = target.kind === 'token'
          ? await revokeApiTokenAction(target.row.id)
          : await revokeOAuthConnectionAction(target.row.clientId);
        if (result.ok) toast({ tone: 'ok', message: target.kind === 'token' ? 'Token revocado' : `${target.row.clientName} ya no tiene acceso` });
        else toast({ tone: 'error', message: result.error });
      } catch {
        toast({ tone: 'error', message: target.kind === 'token' ? 'No se pudo revocar el token. Probá de nuevo.' : 'No se pudo desconectar la app. Probá de nuevo.' });
      } finally {
        setConfirm(null);
      }
    });
  }

  return (
    <div className="divide-y divide-line">
      <div className="pb-5 pt-2">
        <CopyField text={mcpUrl} shown={mcpUrl.replace(/^https?:\/\//, '')} name="URL del servidor MCP" label="Copiar URL del servidor MCP" />
        <p className={`${hintText} mt-2`}>Pegala en la IA como conector o servidor MCP. Te va a pedir que entres y autorices el acceso.</p>
      </div>

      <Fold title="Apps conectadas" count={connections.length}>
        {connections.length === 0 ? <EmptyNote>Todavía no conectaste ninguna app.</EmptyNote> : (
          <ul className="divide-y divide-line">
            {connections.map((c) => (
              <AccessRow key={c.clientId} name={c.clientName} detail={c.detail}>
                <button
                  type="button" disabled={pending} onClick={() => setConfirm({ kind: 'connection', row: c })}
                  aria-label={`Desconectar ${c.clientName}`} className={button('danger-soft', 'sm')}
                >
                  Desconectar
                </button>
              </AccessRow>
            ))}
          </ul>
        )}
      </Fold>

      <Fold title="Tokens personales" count={tokens.length}>
        <p className="text-body text-pretty text-soft">
          Para apps que no abren la pantalla de permiso, como Cursor, n8n o un script tuyo. Se mandan en el encabezado{' '}
          <code className="font-mono text-tiny [overflow-wrap:anywhere]">Authorization: Bearer</code>.
        </p>
        <form onSubmit={create} className="flex gap-2 max-sm:flex-col">
          <input
            value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre del token"
            placeholder="Nombre, por ejemplo Cursor" maxLength={100} className={`${field} min-w-0 flex-1`}
          />
          <button type="submit" disabled={pending || !name.trim()} className={button('secondary', 'lg', 'shrink-0')}>Crear token</button>
        </form>
        {error && <p role="alert" className="pui-field__error">{error}</p>}
        {newToken && (
          <div role="status" className="pui-card animate-rise flex flex-col gap-3">
            <p className="flex items-start gap-2 text-body-lg font-semibold">
              <KeyRound size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-accent" />
              Copiá el token ahora: no se vuelve a mostrar.
            </p>
            <CopyField text={newToken} shown={newToken} name="Token nuevo" label="Copiar token" />
            <button type="button" onClick={() => setNewToken(null)} className={button('ghost', 'sm', 'self-start')}>Ya lo guardé</button>
          </div>
        )}
        {tokens.length > 0 && (
          <ul className="divide-y divide-line">
            {tokens.map((t) => (
              <AccessRow
                key={t.id} name={t.name} detail={t.detail}
                extra={<code className="ml-2 font-mono text-tiny font-normal text-muted">{t.prefix}…</code>}
              >
                <button
                  type="button" disabled={pending} onClick={() => setConfirm({ kind: 'token', row: t })}
                  aria-label={`Revocar token ${t.name}`} className={button('danger-soft', 'sm')}
                >
                  Revocar
                </button>
              </AccessRow>
            ))}
          </ul>
        )}
      </Fold>

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'token' ? `¿Revocar «${confirm.row.name}»?` : `¿Desconectar ${confirm.row.clientName}?`}
          body={confirm.kind === 'token'
            ? 'Lo que use este token deja de tener acceso al instante.'
            : 'La app va a tener que pedir acceso de nuevo.'}
          confirmLabel={confirm.kind === 'token' ? 'Revocar' : 'Desconectar'}
          pending={pending} onCancel={() => setConfirm(null)} onConfirm={revoke}
        />
      )}
    </div>
  );
}
