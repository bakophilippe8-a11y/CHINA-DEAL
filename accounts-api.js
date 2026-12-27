const path = require('node:path');
const { createAccounts, SESSION_MS } = require('./accounts.js');
const COOKIE = 'china_deal_session';

function createAccountApi() {
  let accounts;
  const attempts = new Map();
  const configuredOrigin = process.env.CHINA_DEAL_ORIGIN ? new URL(process.env.CHINA_DEAL_ORIGIN).origin : null;
  const secure = configuredOrigin?.startsWith('https://') || false;
  const store = () => accounts ||= process.env.CHINA_DEAL_DATABASE_URL
    ? require('./postgres-accounts').createPostgresAccounts()
    : createAccounts(process.env.CHINA_DEAL_DATA_DIR || path.join(__dirname, '.local-data'));
  function respond(res, status, data, cookie) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      ...(cookie ? { 'Set-Cookie': cookie } : {}) });
    res.end(JSON.stringify(data));
  }
  function cookieValue(req) {
    const part = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(COOKIE + '='));
    return part ? part.slice(COOKIE.length + 1) : '';
  }
  function cookie(token, maxAge = Math.floor(SESSION_MS / 1000)) {
    return COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (secure ? '; Secure' : '');
  }
  function permittedHost(req) {
    const host = req.headers.host || '';
    return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      (configuredOrigin && new URL(configuredOrigin).host === host);
  }
  function originAllowed(req) {
    const expected = configuredOrigin || 'http://' + req.headers.host;
    return permittedHost(req) && req.headers.origin === expected;
  }
  function limited(req) {
    const now = Date.now();
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    const key = req.socket.remoteAddress || 'unknown';
    const entry = attempts.get(key) || { count: 0, until: now + 15 * 60 * 1000 };
    entry.count++;
    attempts.set(key, entry);
    return entry.count > 30;
  }
  async function body(req) {
    if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) throw Error('body');
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= 8192) chunks.push(chunk);
    }
    if (size > 8192) throw Error('body');
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('body');
    return value;
  }
  async function handle(req, res, pathname) {
    if (!permittedHost(req)) return respond(res, 403, { error: 'Accès refusé.' });
    const routes = { '/api/session': 'GET', '/api/register': 'POST', '/api/login': 'POST',
      '/api/logout': 'POST', '/api/profile': 'PUT' };
    if (!routes[pathname]) return respond(res, 404, { error: 'Route inconnue.' });
    if (req.method !== routes[pathname]) return respond(res, 405, { error: 'Méthode refusée.' });
    if (req.method !== 'GET' && !originAllowed(req)) return respond(res, 403, { error: 'Origine refusée.' });
    if (['/api/register', '/api/login'].includes(pathname) && limited(req))
      return respond(res, 429, { error: 'Trop de tentatives. Réessaie plus tard.' });
    let input;
    if (req.method !== 'GET') {
      try { input = await body(req); }
      catch { return respond(res, 400, { error: 'Requête invalide.' }); }
    }
    try {
      const db = store();
      const token = cookieValue(req);
      if (pathname === '/api/session') return respond(res, 200, { profile: db.publicProfile(await db.current(token)) });
      if (pathname === '/api/register') {
        const result = await db.register(input, input.password);
        if (result.error === 'invalid') return respond(res, 400, { error: 'Vérifie les champs et utilise un mot de passe de 10 à 128 caractères.' });
        if (result.error === 'duplicate') return respond(res, 409, { error: 'Ce téléphone est déjà associé à un compte.' });
        await db.logout(token);
        return respond(res, 201, { profile: result.profile }, cookie(result.token));
      }
      if (pathname === '/api/login') {
        const result = await db.login(input.phone, input.password);
        if (!result) return respond(res, 401, { error: 'Téléphone ou mot de passe incorrect.' });
        await db.logout(token);
        return respond(res, 200, { profile: result.profile }, cookie(result.token));
      }
      if (pathname === '/api/logout') {
        await db.logout(token);
        return respond(res, 200, { profile: null }, cookie('', 0));
      }
      const result = await db.update(token, input);
      if (result.error) {
        const errors = { auth: [401, 'Reconnecte-toi pour modifier ton profil.'],
          invalid: [400, 'Vérifie les informations du profil.'], password: [403, 'Mot de passe actuel incorrect.'],
          duplicate: [409, 'Ce téléphone est déjà associé à un compte.'] };
        const [status, error] = errors[result.error];
        return respond(res, status, { error });
      }
      return respond(res, 200, { profile: result.profile });
    } catch {
      return respond(res, 500, { error: 'Le service des comptes est indisponible. Réessaie plus tard.' });
    }
  }
  return { handle, close() { accounts?.close(); } };
}
module.exports = { createAccountApi };
