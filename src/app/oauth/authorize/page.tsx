import { ArrowLeft, ArrowLeftRight, Check, CircleAlert, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { authorizationParamsFrom, isLoopbackRedirect, validateAuthorizationRequest } from '@/core/oauth';
import { getDb } from '@/db';
import { BrandMark } from '@/components/brand';
import { button } from '@/components/ui';
import { firstChar } from '@/lib/initials';
import { appUrl, mcpResourceUrl } from '@/lib/app-url';
import { getCurrentUser } from '@/lib/auth';
import { errorPageView, loginUrlFor } from '@/lib/oauth-consent';
import { approveAuthorizationAction, denyAuthorizationAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Autorizar acceso · Notas' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PERMISSIONS = [
  'Ver tus listas y tareas, incluidas las compartidas con vos',
  'Crear, modificar y completar listas y tareas, y compartir tus listas',
  'Borrar listas y mandar tareas a la papelera (podés restaurarlas durante 30 días)',
];

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="pui-auth__main min-h-dvh bg-bg">
      <div className="pui-auth__form max-w-[27.5rem]! animate-rise">{children}</div>
    </main>
  );
}

function InvalidRequest({ detail, back }: { detail: string; back?: { href: string; host: string } }) {
  return (
    <Shell>
      <div className="flex flex-col items-start gap-3">
        <span className="grid size-14 place-items-center rounded-full bg-danger-bg text-danger-fg"><CircleAlert size={28} aria-hidden="true" /></span>
        <h1 className="pui-title">Esta solicitud no es válida</h1>
        <p className="text-body-lg text-pretty text-soft">
          La aplicación mandó una solicitud que no podemos verificar. No se concedió ningún acceso a tu cuenta.
          {!back && ' Volvé a la aplicación que te trajo hasta acá y probá conectar de nuevo.'}
        </p>
      </div>
      <p role="alert" className="rounded-card bg-sunken px-4 py-3 font-mono text-body break-words text-soft">{detail}</p>
      {back && (
        <a href={back.href} className={button('secondary', 'lg', 'pui-btn--block')}>
          <ArrowLeft aria-hidden="true" />
          Volver a {back.host}
        </a>
      )}
    </Shell>
  );
}

export default async function AuthorizePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  // Un parámetro repetido llega como array: el core lo rechaza (RFC 6749 §3.1).
  const params = authorizationParamsFrom((name) => raw[name]);

  // Primero se valida la solicitud: un pedido inválido no obliga a iniciar sesión.
  const check = await validateAuthorizationRequest(await getDb(), params, { resource: mcpResourceUrl() });
  if (!check.ok && !check.redirect) {
    return <InvalidRequest detail={check.error} />;
  }
  if (!check.ok) {
    // Nunca se redirige sin que el usuario haga clic: si no, esta ruta sería un redirector abierto hacia
    // cualquier redirect_uri registrado (el registro es público).
    const view = errorPageView(check, appUrl());
    return <InvalidRequest detail={`${view.code} · ${view.message}`} back={{ href: view.href, host: view.host }} />;
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect(loginUrlFor({
      responseType: 'code', clientId: check.client.clientId, redirectUri: check.redirectUri,
      codeChallenge: check.codeChallenge, codeChallengeMethod: 'S256', state: check.state, resource: params.resource,
    }));
  }

  const host = new URL(check.redirectUri).host;
  const clientName = check.client.clientName;
  return (
    <Shell>
      <div className="flex flex-col items-start gap-4">
        <div className="flex items-center gap-2 text-muted" aria-hidden="true">
          <span className="pui-avatar pui-avatar--sq" style={{ '--_s': '56px' } as React.CSSProperties}>{firstChar(clientName.trim()).toUpperCase() || '?'}</span>
          <ArrowLeftRight size={20} />
          <BrandMark size={56} />
        </div>
        <h1 className="pui-title [overflow-wrap:anywhere]">{clientName} quiere acceder a tus tareas de Notas</h1>
      </div>
      <section aria-labelledby="permisos" className="pui-card">
        <h2 id="permisos" className="text-heading">Va a poder</h2>
        <ul className="mt-3 flex flex-col gap-3 text-body-lg">
          {PERMISSIONS.map((p) => (
            <li key={p} className="flex items-start gap-3">
              <Check size={20} strokeWidth={2.4} aria-hidden="true" className="mt-0.5 shrink-0 text-accent" />
              {p}
            </li>
          ))}
        </ul>
      </section>
      <dl className="flex flex-col divide-y divide-line text-body-lg">
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="shrink-0 text-muted">Cuenta</dt>
          <dd className="min-w-0 truncate font-medium">{user.email}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="shrink-0 text-muted">Al terminar vuelve a</dt>
          <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{host}</dd>
        </div>
      </dl>
      {isLoopbackRedirect(check.redirectUri) && (
        <div role="alert" className="pui-alert pui-alert--warn">
          <TriangleAlert aria-hidden="true" />
          <div className="pui-alert__body">
            Esta aplicación vuelve a un programa de tu propia computadora ({host}). Permití solo si la abriste vos recién.
          </div>
        </div>
      )}
      <form className="flex gap-3 *:[button]:flex-1">
        <input type="hidden" name="response_type" value="code" />
        <input type="hidden" name="client_id" value={check.client.clientId} />
        <input type="hidden" name="redirect_uri" value={check.redirectUri} />
        <input type="hidden" name="code_challenge" value={check.codeChallenge} />
        <input type="hidden" name="code_challenge_method" value="S256" />
        {check.state !== undefined && <input type="hidden" name="state" value={check.state} />}
        {params.resource !== undefined && <input type="hidden" name="resource" value={params.resource} />}
        <button type="submit" formAction={denyAuthorizationAction} className={button('outline', 'lg')}>Cancelar</button>
        <button type="submit" formAction={approveAuthorizationAction} className={button('primary', 'lg')}>Permitir</button>
      </form>
      <p className="text-center text-body text-pretty text-muted [overflow-wrap:anywhere]">
        Podés desconectar {clientName} cuando quieras desde Configuración.
      </p>
    </Shell>
  );
}
