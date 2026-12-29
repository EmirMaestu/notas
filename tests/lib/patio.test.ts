import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ startSession: vi.fn(async () => {}) }));

import { GET as start } from '@/app/auth/patio/route';
import { GET as callback } from '@/app/auth/patio/callback/route';
import { POST as backchannel } from '@/app/auth/patio/salida/route';
import { createSession, getSessionUser } from '@/core/sessions';
import { ValidationError } from '@/core/errors';
import { enterWithPatio, findOrCreateGoogleUser, verifyCredentials } from '@/core/users';
import { setDbForTests } from '@/db';
import { lists, users } from '@/db/schema';
import type { DB } from '@/db/types';
import { startSession } from '@/lib/auth';
import { PATIO_TX_COOKIE, decodeTransaction } from '@/lib/patio';
import { createTestDb, createTestUser } from '../helpers/db';

const ISSUER = 'https://cuenta.example.com';
const identity = { sub: 'p-1', email: 'emir@example.com', emailVerified: true, name: 'Emir', googleSub: null };

let db: DB;
beforeEach(async () => {
  db = await createTestDb();
  setDbForTests(db);
  vi.stubEnv('PATIO_URL', `${ISSUER}/`);
  vi.stubEnv('PATIO_CLIENT_SECRET', 'secreto');
  vi.stubEnv('APP_URL', 'https://notas.example.com');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  setDbForTests(undefined);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('enterWithPatio', () => {
  it('une la cuenta que ya existe por correo verificado y conserva la contraseña', async () => {
    const existing = await createTestUser(db);
    expect((await enterWithPatio(db, { ...identity, email: 'Emir@Example.com' })).id).toBe(existing.id);
    // Ya unida, manda el identificador: el correo de Patio puede cambiar.
    expect((await enterWithPatio(db, { ...identity, email: 'otro@example.com' })).id).toBe(existing.id);
    expect((await verifyCredentials(db, 'emir@example.com', 'contraseña-segura'))?.id).toBe(existing.id);
  });

  it('reconoce por la cuenta de Google aunque el correo sea otro', async () => {
    const existing = await findOrCreateGoogleUser(db, { sub: 'g-1', email: 'emir@gmail.com', name: 'Emir', emailAuthoritative: true });
    expect((await enterWithPatio(db, { ...identity, googleSub: 'g-1' })).id).toBe(existing.id);
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it('no une con un correo sin verificar ni pisa una cuenta unida a otra persona', async () => {
    await createTestUser(db);
    await expect(enterWithPatio(db, { ...identity, emailVerified: false })).rejects.toThrow(ValidationError);
    await enterWithPatio(db, identity);
    await expect(enterWithPatio(db, { ...identity, sub: 'p-2' })).rejects.toThrow(ValidationError);
  });

  it('crea una cuenta nueva con su Bandeja y sin contraseña', async () => {
    const user = await enterWithPatio(db, { ...identity, googleSub: 'g-1' });
    expect(user).toMatchObject({ email: 'emir@example.com', name: 'Emir' });
    for (const secret of ['patioSub', 'googleSub', 'passwordHash']) expect(user).not.toHaveProperty(secret);
    expect(await db.select().from(lists)).toMatchObject([{ userId: user.id, isInbox: true }]);
    expect(await verifyCredentials(db, 'emir@example.com', '')).toBeNull();
    // Si se apaga Patio, el botón de Google sigue abriendo la misma cuenta.
    expect((await findOrCreateGoogleUser(db, { sub: 'g-1', email: 'emir@example.com', name: '', emailAuthoritative: false })).id).toBe(user.id);
  });
});

const unsigned = (claims: object) => `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;

/** Empieza el ingreso y devuelve lo que hace falta para volver. */
async function begin(next = '/app/hoy') {
  const res = await start(new NextRequest(`https://notas.example.com/auth/patio?next=${encodeURIComponent(next)}`));
  const url = new URL(res.headers.get('location')!);
  const cookie = (res as NextResponse).cookies.get(PATIO_TX_COOKIE)!.value;
  return { url, cookie, tx: decodeTransaction(cookie)! };
}

function comeBack(params: Record<string, string>, cookies: Record<string, string>) {
  return callback(new NextRequest(`https://notas.example.com/auth/patio/callback?${new URLSearchParams(params)}`, {
    headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') },
  }));
}

function patioAnswers(claims: object) {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ id_token: unsigned(claims) }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const claimsFor = (nonce: string) => ({
  iss: ISSUER, aud: 'notas', exp: Math.floor(Date.now() / 1000) + 600, nonce, sub: 'p-1', sid: 's-1', email: 'emir@example.com', email_verified: true, name: 'Emir',
});

describe('ingreso', () => {
  it('va a Patio con PKCE, vuelve, abre la sesión y sigue adonde iba', async () => {
    const user = await createTestUser(db);
    const { url, cookie, tx } = await begin();
    expect(url.origin + url.pathname).toBe(`${ISSUER}/api/auth/oauth2/authorize`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'notas', redirect_uri: 'https://notas.example.com/auth/patio/callback', code_challenge_method: 'S256', scope: 'openid profile email',
    });
    const fetchMock = patioAnswers(claimsFor(tx.nonce));
    const res = await comeBack({ code: 'abc', state: tx.state, iss: ISSUER }, { [PATIO_TX_COOKIE]: cookie });
    expect(res.headers.get('location')).toBe('https://notas.example.com/app/hoy');
    expect(startSession).toHaveBeenCalledWith(user.id, 's-1');
    const [tokenUrl, init] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe(`${ISSUER}/api/auth/oauth2/token`);
    expect(String(init.body)).toContain(`code_verifier=${tx.verifier}`);
  });

  it('no entra con state ajeno, emisor ajeno ni nonce ajeno', async () => {
    const { cookie, tx } = await begin();
    const cookies = { [PATIO_TX_COOKIE]: cookie };
    patioAnswers(claimsFor(tx.nonce));
    const errorOf = async (res: Promise<Response>) => new URL((await res).headers.get('location')!).searchParams.get('error');
    expect(await errorOf(comeBack({ code: 'abc', state: 'otro' }, cookies))).toBe('patio_vencido');
    expect(await errorOf(comeBack({ code: 'abc', state: tx.state }, {}))).toBe('patio_vencido');
    expect(await errorOf(comeBack({ code: 'abc', state: tx.state, iss: 'https://malo.example.com' }, cookies))).toBe('patio');
    patioAnswers(claimsFor('otro'));
    expect(await errorOf(comeBack({ code: 'abc', state: tx.state }, cookies))).toBe('patio');
    expect(startSession).not.toHaveBeenCalled();
  });

  it('apagado, no manda a ningún lado', async () => {
    vi.stubEnv('PATIO_CLIENT_SECRET', '');
    const res = await start(new NextRequest('https://notas.example.com/auth/patio'));
    expect(res.headers.get('location')).toBe('https://notas.example.com/login?error=patio');
  });
});

describe('aviso de cierre de sesión', () => {
  it('corta solo las sesiones que abrió esa sesión de Patio y rechaza avisos falsos', async () => {
    const user = await createTestUser(db);
    await enterWithPatio(db, identity);
    const own = await createSession(db, user.id);
    const a = await createSession(db, user.id, new Date(), 's-1');
    const b = await createSession(db, user.id, new Date(), 's-2');

    const keys = await generateKeyPair('EdDSA');
    const jwk = { ...await exportJWK(keys.publicKey), kid: 'k', alg: 'EdDSA' };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ keys: [jwk] })));
    const sign = (claims: object, key = keys.privateKey) => new SignJWT({ events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...claims })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'k', typ: 'logout+jwt' }).setIssuer(ISSUER).setAudience('notas').setSubject('p-1').setIssuedAt().setExpirationTime('2m').sign(key);
    const post = async (token: string) => (await backchannel(new Request('https://notas.example.com/auth/patio/salida', {
      method: 'POST', body: new URLSearchParams({ logout_token: token }),
    }))).status;

    expect(await post(await sign({ sid: 's-1' }, (await generateKeyPair('EdDSA')).privateKey))).toBe(400);
    expect(await post(await sign({ sid: 's-1', events: {} }))).toBe(400);
    expect(await getSessionUser(db, a.token)).not.toBeNull();

    expect(await post(await sign({ sid: 's-1' }))).toBe(200);
    expect(await getSessionUser(db, a.token)).toBeNull();
    expect(await getSessionUser(db, b.token)).not.toBeNull();

    expect(await post(await sign({}))).toBe(200);
    expect(await getSessionUser(db, b.token)).toBeNull();
    // La que abrió con su contraseña de Notas no es de Patio.
    expect(await getSessionUser(db, own.token)).not.toBeNull();
  });
});
