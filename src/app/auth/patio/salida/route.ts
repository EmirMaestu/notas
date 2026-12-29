import { deletePatioSessions } from '@/core/sessions';
import { getDb } from '@/db';
import { patioConfig, verifyLogoutToken } from '@/lib/patio';

export const dynamic = 'force-dynamic';

const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/** Patio avisa que se cerró una sesión: se cortan las que esa sesión abrió acá. */
export async function POST(request: Request): Promise<Response> {
  const config = patioConfig();
  if (!config) return reply(404);
  if (Number(request.headers.get('content-length') ?? 0) > 10_000) return reply(413);
  const token = (await request.formData().catch(() => null))?.get('logout_token');
  if (typeof token !== 'string') return reply(400);
  let target;
  try {
    target = await verifyLogoutToken(config, token);
  } catch (err) {
    console.warn('[auth/patio] aviso de cierre rechazado', err instanceof Error ? err.message : err);
    return reply(400);
  }
  await deletePatioSessions(await getDb(), target);
  return reply(200);
}
