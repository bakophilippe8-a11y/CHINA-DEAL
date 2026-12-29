const { randomBytes, createHash, timingSafeEqual } = require('node:crypto');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const SCOPE = 'openid email profile';

function config() {
  const id = process.env.GOOGLE_CLIENT_ID || '';
  const secret = process.env.GOOGLE_CLIENT_SECRET || '';
  const origin = process.env.CHINA_DEAL_ORIGIN ? new URL(process.env.CHINA_DEAL_ORIGIN).origin : null;
  return { id, secret, origin, enabled: Boolean(id && secret && origin && origin.startsWith('https://')) };
}
function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function challenge(verifier) {
  return base64url(createHash('sha256').update(verifier).digest());
}
function startUrl(state, verifier, cfg) {
  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', cfg.id);
  url.searchParams.set('redirect_uri', cfg.origin + '/api/google/callback');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}
async function exchange(code, verifier, cfg) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: cfg.id, client_secret: cfg.secret,
      redirect_uri: cfg.origin + '/api/google/callback', grant_type: 'authorization_code',
      code_verifier: verifier }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Error('Google token exchange failed');
  const token = await response.json();
  if (!token.access_token) throw Error('Google access token missing');
  const info = await fetch(USERINFO_URL, {
    headers: { Authorization: 'Bearer ' + token.access_token }, signal: AbortSignal.timeout(10000)
  });
  if (!info.ok) throw Error('Google userinfo failed');
  return info.json();
}
function matchesState(state, cookie) {
  if (typeof state !== 'string' || typeof cookie !== 'string' ||
      !/^[A-Za-z0-9_-]{32}$/.test(state) || !/^[A-Za-z0-9_-]{32}$/.test(cookie)) return false;
  return timingSafeEqual(Buffer.from(state), Buffer.from(cookie));
}
module.exports = { config, startUrl, exchange, challenge, base64url, matchesState, randomState: () => base64url(randomBytes(24)) };
