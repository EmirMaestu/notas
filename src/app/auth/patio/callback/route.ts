import { type NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/core/errors';
import { safeEqual } from '@/core/secrets';
import { enterWithPatio } from '@/core/users';
import { getDb } from '@/db';
import { appUrl } from '@/lib/app-url';
import { startSession } from '@/lib/auth';
import { clientIpFrom, rateLimitKey, trustedProxyHops } from '@/lib/client-ip';
import {
  PATIO_PATH, PATIO_TX_COOKIE, type PatioErrorCode, decodeTransaction, exchangePatioCode, loginErrorUrl, patioConfig,
} from '@/lib/patio';
import { createRateLimiter } from '@/lib/rate-limit';
import { safeRedirect } from '@/lib/safe-redirect';

export const dynamic = 'force-dynamic';

const callbackLimiter = createRateLimiter({ max: 30, windowMs: 15 * 60 * 1000 });

/** Vuelta de Patio: valida el state, canjea el código, une o crea la cuenta e inicia la sesión de Notas. */
export async function GET(request: NextRequest): Promise<Response> {
  const query = request.nextUrl.searchParams;
  const tx = decodeTransaction(request.cookies.get(PATIO_TX_COOKIE)?.value);
  const finish = (url: string) => {
    const response = NextResponse.redirect(url);
    // De un solo uso.
    response.cookies.set(PATIO_TX_COOKIE, '', { path: PATIO_PATH, maxAge: 0 });
    return response;
  };
  const fail = (code: PatioErrorCode) => finish(loginErrorUrl(code, tx?.next));

  if (!callbackLimiter.check(rateLimitKey(clientIpFrom(request.headers.get('x-forwarded-for'), trustedProxyHops())))) return fail('patio_limite');
  const config = patioConfig();
  if (!config) return fail('patio');
  if (!tx || !safeEqual(query.get('state') ?? '', tx.state)) return fail('patio_vencido');
  // RFC 9207: la respuesta tiene que venir de la cuenta Patio y no de otro emisor.
  if (query.has('iss') && query.get('iss') !== config.issuer) return fail('patio');
  const code = query.get('code');
  if (!code) return fail('patio');

  try {
    const identity = await exchangePatioCode(config, { code, verifier: tx.verifier, nonce: tx.nonce });
    const user = await enterWithPatio(await getDb(), identity);
    await startSession(user.id, identity.sid);
  } catch (err) {
    if (err instanceof ValidationError) return fail('patio_cuenta');
    console.error('[auth/patio] no se pudo completar el ingreso', err);
    return fail('patio');
  }
  return finish(new URL(safeRedirect(tx.next), appUrl()).href);
}
