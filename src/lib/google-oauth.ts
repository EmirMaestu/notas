import type { GoogleIdentity } from '@/core/users';
import { appUrl } from '@/lib/app-url';

/** Cookie de corta vida que ata la vuelta de Google al navegador que empezó el ingreso. */
export const GOOGLE_TX_COOKIE = 'notas_google';
export const GOOGLE_TX_PATH = '/auth/google';
export const GOOGLE_TX_MAX_AGE = 10 * 60;
/** Los navegadores descartan cookies de más de 4096 bytes (nombre y atributos incluidos). */
const MAX_TX_LENGTH = 3800;

const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  authUrl: string;
  tokenUrl: string;
}

/** Configuración del ingreso con Google, o null si faltan las variables. Se lee en cada llamada, como APP_URL. */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  // Solo para los e2e: un Google de mentira. En producción se ignora siempre.
  const fake = process.env.NODE_ENV === 'production' ? undefined : process.env.GOOGLE_OAUTH_FAKE_URL;
  return {
    clientId, clientSecret,
    authUrl: fake ? `${fake}/auth` : 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: fake ? `${fake}/token` : 'https://oauth2.googleapis.com/token',
  };
}

export function googleRedirectUri(): string {
  return `${appUrl()}/auth/google/callback`;
}

export interface GoogleTransaction {
  state: string;
  nonce: string;
  verifier: string;
  next?: string;
}

export function encodeTransaction(tx: GoogleTransaction): string {
  const encode = (value: GoogleTransaction) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const full = encode(tx);
  // Un destino larguísimo haría que el navegador descarte la cookie: se prefiere perder el destino y poder entrar.
  return full.length <= MAX_TX_LENGTH ? full : encode({ ...tx, next: undefined });
}

export function decodeTransaction(raw: string | undefined): GoogleTransaction | null {
  if (!raw) return null;
  try {
    const tx = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const valid = [tx.state, tx.nonce, tx.verifier].every((v) => typeof v === 'string' && v !== '');
    return valid ? tx : null;
  } catch {
    return null;
  }
}

export function googleAuthorizationUrl(
  config: GoogleConfig, opts: { redirectUri: string; state: string; nonce: string; codeChallenge: string },
): string {
  const query = new URLSearchParams({
    client_id: config.clientId, redirect_uri: opts.redirectUri, response_type: 'code', scope: 'openid email profile',
    state: opts.state, nonce: opts.nonce, code_challenge: opts.codeChallenge, code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return `${config.authUrl}?${query}`;
}

/**
 * Valida los claims del ID token. No se verifica la firma porque el token llega directo del endpoint de Google
 * por TLS (OpenID Connect Core §3.1.3.7, punto 6): nunca usar esto con un token que mande el navegador.
 */
export function identityFromIdToken(
  idToken: string, expected: { clientId: string; nonce: string }, now: Date = new Date(),
): GoogleIdentity {
  const claims = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
  if (!ISSUERS.includes(claims.iss)) throw new Error('ID token de Google: iss inesperado');
  if (claims.aud !== expected.clientId) throw new Error('ID token de Google: aud inesperado');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now.getTime()) throw new Error('ID token de Google vencido');
  if (claims.nonce !== expected.nonce) throw new Error('ID token de Google: nonce inesperado');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('ID token de Google sin sub');
  if (typeof claims.email !== 'string' || claims.email_verified !== true) {
    throw new Error('ID token de Google sin email verificado');
  }
  return {
    sub: claims.sub,
    email: claims.email,
    name: typeof claims.name === 'string' ? claims.name : '',
    emailAuthoritative: /@gmail\.com$/i.test(claims.email) || (typeof claims.hd === 'string' && claims.hd !== ''),
  };
}

/** Canjea el código por el ID token y devuelve la identidad ya validada. */
export async function exchangeGoogleCode(
  config: GoogleConfig, opts: { code: string; redirectUri: string; verifier: string; nonce: string },
): Promise<GoogleIdentity> {
  const res = await fetch(config.tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code', code: opts.code, redirect_uri: opts.redirectUri, code_verifier: opts.verifier,
      client_id: config.clientId, client_secret: config.clientSecret,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.id_token !== 'string') {
    throw new Error(`Google rechazó el canje del código (${res.status}: ${body?.error ?? 'sin detalle'})`);
  }
  return identityFromIdToken(body.id_token, { clientId: config.clientId, nonce: opts.nonce });
}

/** Mensajes de `/login?error=`: solo se muestran estos, nunca el texto de la URL. */
export const GOOGLE_ERRORS = {
  google: 'No pudimos entrar con Google. Probá de nuevo.',
  google_vencido: 'El ingreso con Google venció. Probá de nuevo.',
  google_cuenta: 'Ya hay una cuenta con ese email. Entrá con tu contraseña.',
  google_config: 'El ingreso con Google no está configurado en este servidor.',
  google_limite: 'Demasiados intentos. Esperá unos minutos.',
} as const;
export type GoogleErrorCode = keyof typeof GOOGLE_ERRORS;

export function googleErrorMessage(code: unknown): string | undefined {
  return typeof code === 'string' && Object.hasOwn(GOOGLE_ERRORS, code) ? GOOGLE_ERRORS[code as GoogleErrorCode] : undefined;
}

/** URL absoluta a partir de APP_URL: detrás del proxy, request.url trae el host interno del contenedor. */
export function loginErrorUrl(error?: GoogleErrorCode, next?: string): string {
  const url = new URL('/login', appUrl());
  if (error) url.searchParams.set('error', error);
  if (next) url.searchParams.set('next', next);
  return url.href;
}
