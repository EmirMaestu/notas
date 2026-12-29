'use client';

import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import type { AuthState } from '@/app/(auth)/actions';
import { BrandMark } from './brand';
import { button, field, fieldLabel, iconButton } from './ui';

type Action = (prev: AuthState, form: FormData) => Promise<AuthState>;

/** El mensaje que devuelve loginAction con credenciales incorrectas: marca los dos campos. */
const CREDENTIALS_ERROR = 'Email o contraseña incorrectos';

/** Logo «G» oficial: Google pide no cambiarle los colores. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" className="shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function LoginForm({ action, next, patioEnabled, googleEnabled, initialError }: {
  action: Action; next?: string; patioEnabled: boolean; googleEnabled: boolean; initialError?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [visible, setVisible] = useState(false);
  const error = state?.error ?? initialError;
  const badCredentials = state?.error === CREDENTIALS_ERROR;
  const EyeIcon = visible ? EyeOff : Eye;

  return (
    <div className="pui-auth__form animate-rise">
      <div className="flex flex-col items-start gap-3">
        <BrandMark size={56} />
        <h1 className="pui-title pui-title--screen">Entrá a Notas</h1>
        <p className="text-body-lg text-soft">
          {patioEnabled ? 'Con tu cuenta Patio, la misma de todas las apps. Si es tu primera vez, se crea sola.' : googleEnabled ? 'Si es tu primera vez, tu cuenta se crea sola al entrar con Google.' : 'Usá tu email y tu contraseña.'}
        </p>
      </div>
      {error && (
        <div role="alert" className="pui-alert pui-alert--danger">
          <CircleAlert aria-hidden="true" />
          <div className="pui-alert__body">{error}</div>
        </div>
      )}
      {patioEnabled && (
        <>
          {/* <a> y no <Link>: es una ruta del servidor que redirige a la cuenta Patio, no se puede precargar. */}
          <a href={`/auth/patio${next ? `?next=${encodeURIComponent(next)}` : ''}`} className={button('primary', 'lg', 'pui-btn--block')}>
            Entrar con Patio
          </a>
          <div className="pui-auth__or">o con tu contraseña de Notas</div>
        </>
      )}
      {/* Con Patio encendido, a Google se entra desde ahí: así todas las cuentas quedan unidas. */}
      {googleEnabled && !patioEnabled && (
        <>
          {/* <a> y no <Link>: es una ruta del servidor que redirige a Google, no se puede precargar. */}
          <a href={`/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`} className={button('outline', 'lg', 'pui-btn--block')}>
            <GoogleLogo />
            Continuar con Google
          </a>
          <div className="pui-auth__or">o con tu contraseña</div>
        </>
      )}
      <form action={formAction} className="pui-form">
        {next && <input type="hidden" name="next" value={next} />}
        <label className={fieldLabel}>
          Email
          <input
            name="email" type="email" required autoComplete="username" defaultValue={state?.values?.email} placeholder="nombre@correo.com"
            autoCapitalize="none" spellCheck={false} aria-invalid={badCredentials || undefined} className={field}
          />
        </label>
        <div className={fieldLabel}>
          <label htmlFor="clave">Contraseña</label>
          <div className="pui-group">
            <input
              id="clave" name="password" type={visible ? 'text' : 'password'} required autoComplete="current-password"
              autoCapitalize="none" spellCheck={false} aria-invalid={badCredentials || undefined} className={field}
            />
            <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} className={iconButton()}>
              <EyeIcon aria-hidden="true" />
            </button>
          </div>
        </div>
        <button type="submit" disabled={pending} aria-busy={pending} className={button(patioEnabled ? 'outline' : 'primary', 'lg', `pui-btn--block ${pending ? 'pui-btn--busy' : ''}`)}>
          Entrar
        </button>
      </form>
      <p className="text-center text-body">
        <Link href="/privacidad" className="pui-link pui-link--quiet">Política de privacidad</Link>
      </p>
    </div>
  );
}
