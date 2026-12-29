import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose';
import type { PatioIdentity } from '@/core/users';
import { appUrl } from '@/lib/app-url';

/** Cookie de corta vida que ata la vuelta de Patio al navegador que empezó el ingreso. */
export const PATIO_TX_COOKIE = 'notas_patio';
export const PATIO_PATH = '/auth/patio';
export const PATIO_TX_MAX_AGE = 15 * 60;
/** Los navegadores descartan cookies de más de 4096 bytes (nombre y atributos incluidos). */
const MAX_TX_LENGTH = 3800;
/** La cuenta Patio le dice a Notas con qué cuenta de Google entró la persona, para reconocer a quien ya usaba ese botón. */
const GOOGLE_SUB_CLAIM = 'https://patioapps.com/google_sub';

export interface PatioConfig {
  /** Dirección de la cuenta Patio; es también el emisor de los tokens. */
  issuer: string;
  clientId: string;
  clientSecret: string;
}

/** Configuración del ingreso con Patio, o null si está apagado. Se lee en cada llamada, como APP_URL. */
export function patioConfig(): PatioConfig | null {
  const url = process.env.PATIO_URL?.trim();
  const clientSecret = process.env.PATIO_CLIENT_SECRET?.trim();
  if (!url || !clientSecret) return null;
  const issuer = new URL(url);
  if (process.env.NODE_ENV === 'production' && issuer.protocol !== 'https:') {
    throw new Error('PATIO_URL inválida: en producción tiene que ser https://');
  }
  return { issuer: issuer.origin, clientId: process.env.PATIO_CLIENT_ID?.trim() || 'notas', clientSecret };
}

export function patioRedirectUri(): string {
  return `${appUrl()}${PATIO_PATH}/callback`;
}

export interface PatioTransaction {
  state: string;
  nonce: string;
  verifier: string;
  next?: string;
}

export function encodeTransaction(tx: PatioTransaction): string {
  const encode = (value: PatioTransaction) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const full = encode(tx);
  // Un destino larguísimo haría que el navegador descarte la cookie: se prefiere perder el destino y poder entrar.
  return full.length <= MAX_TX_LENGTH ? full : encode({ ...tx, next: undefined });
}

export function decodeTransaction(raw: string | undefined): PatioTransaction | null {
  if (!raw) return null;
  try {
    const tx = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    return [tx.state, tx.nonce, tx.verifier].every((v) => typeof v === 'string' && v !== '') ? tx : null;
  } catch {
    return null;
  }
}

export function patioAuthorizationUrl(config: PatioConfig, opts: { state: string; nonce: string; codeChallenge: string }): string {
  const query = new URLSearchParams({
    client_id: config.clientId, redirect_uri: patioRedirectUri(), response_type: 'code', scope: 'openid profile email',
    state: opts.state, nonce: opts.nonce, code_challenge: opts.codeChallenge, code_challenge_method: 'S256',
  });
  return `${config.issuer}/api/auth/oauth2/authorize?${query}`;
}

export type PatioLogin = PatioIdentity & { sid: string | null };

/**
 * Valida los claims del ID token. No se verifica la firma porque el token llega directo de la cuenta Patio por TLS
 * (OpenID Connect Core §3.1.3.7, punto 6): nunca usar esto con un token que mande el navegador.
 */
export function identityFromIdToken(
  idToken: string, expected: { issuer: string; clientId: string; nonce: string }, now: Date = new Date(),
): PatioLogin {
  const claims = decodeJwt(idToken);
  if (claims.iss !== expected.issuer) throw new Error('ID token de Patio: iss inesperado');
  if (claims.aud !== expected.clientId) throw new Error('ID token de Patio: aud inesperado');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now.getTime()) throw new Error('ID token de Patio vencido');
  if (claims.nonce !== expected.nonce) throw new Error('ID token de Patio: nonce inesperado');
  if (!claims.sub) throw new Error('ID token de Patio sin sub');
  if (typeof claims.email !== 'string') throw new Error('ID token de Patio sin email');
  return {
    sub: claims.sub, email: claims.email, emailVerified: claims.email_verified === true,
    name: typeof claims.name === 'string' ? claims.name : '',
    googleSub: typeof claims[GOOGLE_SUB_CLAIM] === 'string' ? claims[GOOGLE_SUB_CLAIM] : null,
    sid: typeof claims.sid === 'string' ? claims.sid : null,
  };
}

/** Canjea el código por el ID token y devuelve la identidad ya validada. */
export async function exchangePatioCode(config: PatioConfig, opts: { code: string; verifier: string; nonce: string }): Promise<PatioLogin> {
  const res = await fetch(`${config.issuer}/api/auth/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${Buffer.from(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`).toString('base64')}` },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: opts.code, redirect_uri: patioRedirectUri(), code_verifier: opts.verifier }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.id_token !== 'string') {
    throw new Error(`Patio rechazó el canje del código (${res.status}: ${body?.error ?? 'sin detalle'})`);
  }
  return identityFromIdToken(body.id_token, { issuer: config.issuer, clientId: config.clientId, nonce: opts.nonce });
}

const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** Valida el aviso de cierre de sesión que manda Patio (OpenID Connect Back-Channel Logout §2.6). Este sí llega de afuera. */
export async function verifyLogoutToken(config: PatioConfig, token: string): Promise<{ sub?: string; sid?: string }> {
  const url = `${config.issuer}/api/auth/jwks`;
  const keys = keySets.get(url) ?? createRemoteJWKSet(new URL(url));
  keySets.set(url, keys);
  const { payload } = await jwtVerify(token, keys, { issuer: config.issuer, audience: config.clientId, typ: 'logout+jwt', maxTokenAge: '5m' });
  const events = payload.events as Record<string, unknown> | undefined;
  if (!events || typeof events[LOGOUT_EVENT] !== 'object' || 'nonce' in payload) throw new Error('No es un aviso de cierre de sesión');
  const sid = typeof payload.sid === 'string' ? payload.sid : undefined;
  if (!sid && !payload.sub) throw new Error('El aviso no dice qué sesión cerrar');
  return { sub: payload.sub, sid };
}

/** Mensajes de `/login?error=`: solo se muestran estos, nunca el texto de la URL. */
export const PATIO_ERRORS = {
  patio: 'No pudimos entrar con tu cuenta Patio. Probá de nuevo.',
  patio_vencido: 'El ingreso con Patio venció. Probá de nuevo.',
  patio_cuenta: 'Esa cuenta de Notas ya está unida a otra cuenta Patio.',
  patio_limite: 'Demasiados intentos. Esperá unos minutos.',
} as const;
export type PatioErrorCode = keyof typeof PATIO_ERRORS;

export function patioErrorMessage(code: unknown): string | undefined {
  return typeof code === 'string' && Object.hasOwn(PATIO_ERRORS, code) ? PATIO_ERRORS[code as PatioErrorCode] : undefined;
}

/** URL absoluta a partir de APP_URL: detrás del proxy, request.url trae el host interno del contenedor. */
export function loginErrorUrl(error: PatioErrorCode, next?: string): string {
  const url = new URL('/login', appUrl());
  url.searchParams.set('error', error);
  if (next) url.searchParams.set('next', next);
  return url.href;
}
