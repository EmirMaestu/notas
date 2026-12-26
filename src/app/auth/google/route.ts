import { type NextRequest, NextResponse } from 'next/server';
import { generateSecret, sha256Base64Url } from '@/core/secrets';
import {
  GOOGLE_TX_COOKIE, GOOGLE_TX_MAX_AGE, GOOGLE_TX_PATH, encodeTransaction, googleAuthorizationUrl, googleConfig,
  googleRedirectUri, loginErrorUrl,
} from '@/lib/google-oauth';
import { safeRedirect } from '@/lib/safe-redirect';

export const dynamic = 'force-dynamic';

/** Empieza el ingreso: guarda state, nonce y verifier en una cookie y manda a Google. */
export async function GET(request: NextRequest): Promise<Response> {
  const rawNext = request.nextUrl.searchParams.get('next');
  const next = rawNext ? safeRedirect(rawNext) : undefined;
  const config = googleConfig();
  if (!config) return NextResponse.redirect(loginErrorUrl('google_config', next));

  const tx = { state: generateSecret(''), nonce: generateSecret(''), verifier: generateSecret(''), next };
  const response = NextResponse.redirect(googleAuthorizationUrl(config, {
    redirectUri: googleRedirectUri(), state: tx.state, nonce: tx.nonce, codeChallenge: sha256Base64Url(tx.verifier),
  }));
  response.cookies.set(GOOGLE_TX_COOKIE, encodeTransaction(tx), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: GOOGLE_TX_PATH,
    maxAge: GOOGLE_TX_MAX_AGE,
  });
  return response;
}
