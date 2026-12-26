import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeTransaction, encodeTransaction, googleConfig, googleErrorMessage, identityFromIdToken,
} from '@/lib/google-oauth';

const expected = { clientId: 'cliente', nonce: 'n1' };
const now = new Date('2026-12-26T12:00:00Z');
const claims = {
  iss: 'https://accounts.google.com', aud: 'cliente', sub: '123', email: 'ana@gmail.com', email_verified: true,
  name: 'Ana', nonce: 'n1', exp: now.getTime() / 1000 + 60,
};
const token = (over: object = {}) => `x.${Buffer.from(JSON.stringify({ ...claims, ...over })).toString('base64url')}.x`;

afterEach(() => vi.unstubAllEnvs());

describe('identityFromIdToken', () => {
  it('devuelve la identidad de un token válido', () => {
    expect(identityFromIdToken(token(), expected, now)).toEqual({
      sub: '123', email: 'ana@gmail.com', name: 'Ana', emailAuthoritative: true,
    });
  });

  it('solo considera garantizado el email de Gmail o de Workspace', () => {
    const authoritative = (over: object) => identityFromIdToken(token(over), expected, now).emailAuthoritative;
    expect(authoritative({ email: 'ana@empresa.com', hd: 'empresa.com' })).toBe(true);
    expect(authoritative({ email: 'ana@empresa.com' })).toBe(false);
    expect(authoritative({ email: 'ana@gmail.com.evil.com' })).toBe(false);
  });

  it.each([
    ['iss', { iss: 'https://evil.com' }], ['aud', { aud: 'otro' }], ['exp', { exp: now.getTime() / 1000 }],
    ['nonce', { nonce: 'n2' }], ['sub', { sub: '' }], ['email sin verificar', { email_verified: false }],
  ])('rechaza %s inválido', (_name, over) => {
    expect(() => identityFromIdToken(token(over), expected, now)).toThrow();
  });

  it('rechaza algo que no es un JWT', () => {
    expect(() => identityFromIdToken('basura', expected, now)).toThrow();
  });
});

describe('transacción', () => {
  const tx = { state: 's', nonce: 'n', verifier: 'v', next: '/oauth/authorize?a=ñ' };
  it('va y vuelve, y descarta un destino que no entra en la cookie', () => {
    expect(decodeTransaction(encodeTransaction(tx))).toEqual(tx);
    expect(decodeTransaction(encodeTransaction({ ...tx, next: `/${'a'.repeat(5000)}` }))).toEqual({ ...tx, next: undefined });
  });
  it('rechaza cookies ausentes o rotas', () => {
    for (const raw of [undefined, '', '%%%', Buffer.from('null').toString('base64url'), Buffer.from('{"state":"s"}').toString('base64url')]) {
      expect(decodeTransaction(raw)).toBeNull();
    }
  });
});

describe('configuración y errores', () => {
  it('sin las dos variables está apagado; en producción ignora el Google de mentira', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    expect(googleConfig()).toBeNull();
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secreto');
    vi.stubEnv('GOOGLE_OAUTH_FAKE_URL', 'http://127.0.0.1:3101');
    expect(googleConfig()?.tokenUrl).toBe('http://127.0.0.1:3101/token');
    vi.stubEnv('NODE_ENV', 'production');
    expect(googleConfig()?.tokenUrl).toBe('https://oauth2.googleapis.com/token');
  });
  it('solo muestra mensajes conocidos', () => {
    expect(googleErrorMessage('google')).toMatch(/Google/);
    expect(googleErrorMessage('texto ajeno')).toBeUndefined();
    expect(googleErrorMessage('toString')).toBeUndefined();
  });
});
