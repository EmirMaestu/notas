// Google de mentira para los e2e: misma forma que el real (código + PKCE + ID token), sin estado: el «código» lleva
// adentro todo lo que hace falta para el canje.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const escape = (value) => value.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:3101');
  const q = url.searchParams;
  if (url.pathname === '/health') return res.end('ok');

  if (url.pathname === '/auth') {
    const hidden = [...q].map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join('');
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.end(`<form action="/elegir">${hidden}<label>Email de Google <input name="email"></label><button>Elegir cuenta</button></form>`);
  }

  if (url.pathname === '/elegir') {
    const back = new URL(q.get('redirect_uri'));
    back.searchParams.set('state', q.get('state'));
    back.searchParams.set('code', b64({
      email: q.get('email'), nonce: q.get('nonce'), challenge: q.get('code_challenge'), aud: q.get('client_id'),
      redirectUri: q.get('redirect_uri'),
    }));
    return res.writeHead(302, { location: back.href }).end();
  }

  if (url.pathname === '/token' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const form = new URLSearchParams(raw);
    const code = JSON.parse(Buffer.from(form.get('code'), 'base64url').toString());
    const challenge = createHash('sha256').update(form.get('code_verifier')).digest('base64url');
    const ok = challenge === code.challenge && form.get('client_id') === code.aud
      && form.get('client_secret') === 'e2e-secret' && form.get('redirect_uri') === code.redirectUri;
    res.setHeader('content-type', 'application/json');
    if (!ok) return res.writeHead(400).end('{"error":"invalid_grant"}');
    const idToken = `${b64({ alg: 'none' })}.${b64({
      iss: 'https://accounts.google.com', aud: code.aud, sub: `sub-${code.email}`, email: code.email,
      email_verified: true, nonce: code.nonce, exp: Math.floor(Date.now() / 1000) + 3600,
    })}.firma`;
    return res.end(JSON.stringify({ id_token: idToken }));
  }
  res.writeHead(404).end();
}).listen(3101, '127.0.0.1');
