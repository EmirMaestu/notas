'use client';

import { KeyRound } from 'lucide-react';
import { useState, useTransition } from 'react';
import { firstChar } from '@/lib/initials';
import { createApiTokenAction, revokeApiTokenAction, revokeOAuthConnectionAction } from '@/app/app/actions';
import { ConfirmDialog } from './confirm-dialog';
import { useToast } from './toast';
import { field } from './ui';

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

const CARD = 'border-t border-line';
const ROW = 'stagger flex items-center gap-3 border-b border-line-soft py-2.5';
const DANGER_LINK = 'meta-10 shrink-0 rounded-full px-2.5 py-1.5 font-bold text-danger transition-colors duration-150 hover:bg-hover disabled:opacity-50';
const CODE = 'flex h-10 min-w-0 flex-1 items-center truncate border border-line bg-surface px-3.5 font-mono';

function CopyButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button" aria-label={label} title={label}
      className={`patio-btn ${primary ? 'patio-btn-neon' : ''} h-10 shrink-0 px-4`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      <span key={String(copied)} className="animate-pop-in">{copied ? 'Copiado' : 'Copiar'}</span>
    </button>
  );
}

/** «Apps conectadas  VER ▸»: un renglón que despliega su contenido con cortina. */
function Fold({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col">
      <button
        type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="group flex min-h-[34px] items-center justify-between gap-3 text-left text-[15px]"
      >
        <span>{title}{count > 0 && <span className="meta-10 ml-2 text-muted">{count}</span>}</span>
        <span className="meta-10 flex items-center gap-1.5 text-muted transition-colors group-hover:text-fg">
          {open ? 'Ocultar' : 'Ver'}
          <span aria-hidden="true" className={`inline-block transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${open ? 'rotate-90' : ''}`}>▸</span>
        </span>
      </button>
      <div className={`grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(.76,0,.24,1)] ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div className="flex flex-col gap-2.5 pb-3 pt-1">{children}</div>
        </div>
      </div>
    </div>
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
        setError(result.ok ? null : result.error);
      } catch {
        toast({ tone: 'error', message: target.kind === 'token' ? 'No se pudo revocar el token. Probá de nuevo.' : 'No se pudo desconectar la app. Probá de nuevo.' });
      } finally {
        setConfirm(null);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <code aria-label="URL del servidor MCP" className={`${CODE} text-[13px]`}>{mcpUrl.replace(/^https?:\/\//, '')}</code>
        <CopyButton text={mcpUrl} label="Copiar URL del servidor MCP" />
      </div>
      <p className="mb-1 text-[13px] text-pretty text-muted">Pegala en Claude, ChatGPT u otra IA con MCP: te va a pedir que inicies sesión y autorices el acceso.</p>

      <Fold title="Apps conectadas" count={connections.length}>
        {connections.length === 0 ? (
          <p className="meta-10 text-muted">Ninguna app conectada con OAuth</p>
        ) : (
          <ul className={CARD}>
            {connections.map((c, i) => (
              <li key={c.clientId} className={ROW} style={{ '--i': i } as React.CSSProperties}>
                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center bg-neon font-display text-[14px] font-bold text-ink">
                  {firstChar(c.clientName.trim()).toUpperCase() || '?'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{c.clientName}</p>
                  <p className="meta-10 truncate text-muted">{c.detail}</p>
                </div>
                <button
                  type="button" disabled={pending} onClick={() => setConfirm({ kind: 'connection', row: c })}
                  aria-label={`Desconectar ${c.clientName}`} className={DANGER_LINK}
                >
                  Desconectar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Fold>

      <Fold title="Tokens personales" count={tokens.length}>
        <p className="text-[13px] text-pretty text-muted">
          Para apps sin OAuth (Cursor, n8n, scripts). Se mandan como{' '}
          <code className="font-mono text-[12px]">Authorization: Bearer …</code>
        </p>
        <form onSubmit={create} className="flex gap-2">
          <input
            value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre del token"
            placeholder="Nombre del token, p. ej. Cursor" maxLength={100}
            className={`${field} h-10 min-w-0 flex-1 bg-surface`}
          />
          <button type="submit" disabled={pending || !name.trim()} className="patio-btn patio-btn-solid h-10 shrink-0 px-4">
            Crear token
          </button>
        </form>
        {newToken && (
          <div role="status" className="animate-pop-in relative flex flex-col gap-2.5 border border-fg bg-surface p-3.5 shadow-[4px_4px_0_var(--neon)]">
            <p className="flex items-center gap-2 font-semibold">
              <KeyRound size={15} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
              Copiá el token ahora: no se va a volver a mostrar.
            </p>
            <div className="flex gap-2">
              <code aria-label="Token nuevo" className={`${CODE} text-[12.5px]`}>{newToken}</code>
              <CopyButton text={newToken} label="Copiar token" primary />
            </div>
            <button type="button" onClick={() => setNewToken(null)} className="link-wipe self-start text-[13px] font-semibold">
              Listo, ya lo guardé
            </button>
          </div>
        )}
        {tokens.length === 0 ? (
          <p className="meta-10 text-muted">No tenés tokens activos</p>
        ) : (
          <ul className={CARD}>
            {tokens.map((t, i) => (
              <li key={t.id} className={ROW} style={{ '--i': i } as React.CSSProperties}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">
                    {t.name}
                    <code className="ml-1.5 font-mono text-[12px] font-normal text-muted">{t.prefix}…</code>
                  </p>
                  <p className="meta-10 truncate text-muted">{t.detail}</p>
                </div>
                <button
                  type="button" disabled={pending} onClick={() => setConfirm({ kind: 'token', row: t })}
                  aria-label={`Revocar token ${t.name}`} className={DANGER_LINK}
                >
                  Revocar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Fold>

      {error && <p role="alert" className="text-[13px] font-medium text-danger">{error}</p>}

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
