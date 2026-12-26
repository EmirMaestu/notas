'use client';

import { Check, CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import type { AuthState } from '@/app/(auth)/actions';
import { btn, field } from './ui';

type Action = (prev: AuthState, form: FormData) => Promise<AuthState>;

/** El mensaje que devuelve loginAction con credenciales incorrectas: marca los dos campos. */
const CREDENTIALS_ERROR = 'Email o contraseña incorrectos';
const LABEL = 'flex flex-col gap-1.5 text-[13px] font-semibold';
const INPUT = `${field} h-[42px] bg-bg font-normal`;

/** Logo «G» oficial: Google pide no cambiarle los colores. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true" className="shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function LoginForm({ action, next, googleEnabled, initialError }: {
  action: Action; next?: string; googleEnabled: boolean; initialError?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const error = state?.error ?? initialError;
  const badCredentials = state?.error === CREDENTIALS_ERROR;

  return (
    <div className="flex w-full max-w-[400px] flex-col gap-5 rounded-dialog border border-line bg-surface p-8">
      <div className="flex items-center gap-[9px]">
        <span className="flex h-[26px] w-[26px] items-center justify-center rounded-nav bg-accent text-accent-fg">
          <Check size={15} strokeWidth={3.2} aria-hidden="true" />
        </span>
        <span className="text-[17px] font-extrabold tracking-[-0.02em]">Notas</span>
      </div>
      <div>
        <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em]">Ingresar</h1>
        <p className="mt-1 text-body-sm text-muted">
          {googleEnabled ? 'Si es tu primera vez, tu cuenta se crea sola al entrar con Google.' : 'Tus tareas, tuyas y de la IA.'}
        </p>
      </div>
      {error && (
        <div role="alert" className="flex items-center gap-[9px] rounded-input bg-danger-bg px-3 py-2.5 text-[13px] font-semibold text-danger">
          <CircleAlert size={15} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
          {error}
        </div>
      )}
      {googleEnabled && (
        <>
          {/* <a> y no <Link>: es una ruta del servidor que redirige a Google, no se puede precargar. */}
          <a href={`/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`} className={`${btn.secondary} h-[42px] text-body`}>
            <GoogleLogo />
            Continuar con Google
          </a>
          <div className="flex items-center gap-3 text-meta text-muted">
            <span className="h-px flex-1 bg-line" />o con tu contraseña<span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}
      <form action={formAction} className="flex flex-col gap-5">
        {next && <input type="hidden" name="next" value={next} />}
        <label className={LABEL}>
          Email
          <input
            name="email" type="email" required autoComplete="email" defaultValue={state?.values?.email}
            aria-invalid={badCredentials || undefined} className={INPUT}
          />
        </label>
        <label className={LABEL}>
          Contraseña
          <input
            name="password" type="password" required autoComplete="current-password"
            aria-invalid={badCredentials || undefined} className={`${INPUT} tracking-[.2em]`}
          />
        </label>
        <button
          type="submit" disabled={pending} aria-busy={pending}
          className="flex h-[42px] items-center justify-center rounded-input bg-accent text-body font-bold text-accent-fg transition-colors duration-120 hover:bg-accent-hover disabled:opacity-55"
        >
          Ingresar
        </button>
      </form>
      <p className="text-center text-meta text-muted">
        <Link href="/privacidad" className="underline underline-offset-2 hover:text-fg">Política de privacidad</Link>
      </p>
    </div>
  );
}
