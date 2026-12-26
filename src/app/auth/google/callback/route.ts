import { type NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/core/errors';
import { safeEqual } from '@/core/secrets';
import { findOrCreateGoogleUser } from '@/core/users';
import { getDb } from '@/db';
import { appUrl } from '@/lib/app-url';
import { startSession } from '@/lib/auth';
import { clientIpFrom, rateLimitKey, trustedProxyHops } from '@/lib/client-ip';
import {
  GOOGLE_TX_COOKIE, GOOGLE_TX_PATH, type GoogleErrorCode, decodeTransaction, exchangeGoogleCode, googleConfig,
  googleRedirectUri, loginErrorUrl,
} from '@/lib/google-oauth';
import { createRateLimiter } from '@/lib/rate-limit';
import { safeRedirect } from '@/lib/safe-redirect';

export const dynamic = 'force-dynamic';

const callbackLimiter = createRateLimiter({ max: 30, windowMs: 15 * 60 * 1000 });

/** Vuelta de Google: valida el state, canjea el código e inicia la sesión (creando la cuenta si hace falta). */
export async function GET(request: NextRequest): Promise<Response> {
  const query = request.nextUrl.searchParams;
  const tx = decodeTransaction(request.cookies.get(GOOGLE_TX_COOKIE)?.value);
  const finish = (url: string) => {
    const response = NextResponse.redirect(url);
    response.cookies.set(GOOGLE_TX_COOKIE, '', { path: GOOGLE_TX_PATH, maxAge: 0 }); // un solo uso
    return response;
  };
  const fail = (code?: GoogleErrorCode) => finish(loginErrorUrl(code, tx?.next));

  const ip = clientIpFrom(request.headers.get('x-forwarded-for'), trustedProxyHops());
  if (!callbackLimiter.check(rateLimitKey(ip))) return fail('google_limite');
  const config = googleConfig();
  if (!config) return fail('google_config');
  if (!tx || !safeEqual(query.get('state') ?? '', tx.state)) return fail('google_vencido');
  // Canceló en Google: vuelve al login sin mensaje de error.
  if (query.get('error') === 'access_denied') return fail();
  const code = query.get('code');
  if (!code) return fail('google');

  try {
    const identity = await exchangeGoogleCode(config, {
      code, redirectUri: googleRedirectUri(), verifier: tx.verifier, nonce: tx.nonce,
    });
    const user = await findOrCreateGoogleUser(await getDb(), identity);
    await startSession(user.id);
  } catch (err) {
    if (err instanceof ValidationError) return fail('google_cuenta');
    console.error('[auth/google] no se pudo completar el ingreso', err);
    return fail('google');
  }
  return finish(new URL(safeRedirect(tx.next), appUrl()).href);
}
