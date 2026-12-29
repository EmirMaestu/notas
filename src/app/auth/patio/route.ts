import { type NextRequest, NextResponse } from 'next/server';
import { generateSecret, sha256Base64Url } from '@/core/secrets';
import { PATIO_PATH, PATIO_TX_COOKIE, PATIO_TX_MAX_AGE, encodeTransaction, loginErrorUrl, patioAuthorizationUrl, patioConfig } from '@/lib/patio';
import { safeRedirect } from '@/lib/safe-redirect';

export const dynamic = 'force-dynamic';

/** Empieza el ingreso: guarda state, nonce y verifier en una cookie y manda a la cuenta Patio. */
export async function GET(request: NextRequest): Promise<Response> {
  const rawNext = request.nextUrl.searchParams.get('next');
  const next = rawNext ? safeRedirect(rawNext) : undefined;
  const config = patioConfig();
  if (!config) return NextResponse.redirect(loginErrorUrl('patio', next));
  const tx = { state: generateSecret(''), nonce: generateSecret(''), verifier: generateSecret(''), next };
  const response = NextResponse.redirect(patioAuthorizationUrl(config, {
    state: tx.state, nonce: tx.nonce, codeChallenge: sha256Base64Url(tx.verifier),
  }));
  response.cookies.set(PATIO_TX_COOKIE, encodeTransaction(tx), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: PATIO_PATH, maxAge: PATIO_TX_MAX_AGE,
  });
  return response;
}
