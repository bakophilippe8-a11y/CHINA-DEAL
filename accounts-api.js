const { SESSION_MS } = require('./accounts.js');
const googleOAuth = require('./google-oauth');
const COOKIE = 'china_deal_session';
const WINDOW_MS = 15 * 60 * 1000;
const IP_LIMIT = 200;
const PHONE_LIMIT = 10;
const MAX_BODY = 8192;
const MAX_DRAIN = MAX_BODY + 65536;
const TRUST_PROXY = process.env.CHINA_DEAL_TRUST_PROXY === '1';

function createAccountApi(accountStore) {
  let accounts = accountStore;
  const attempts = new Map();
  const configuredOrigin = process.env.CHINA_DEAL_ORIGIN ? new URL(process.env.CHINA_DEAL_ORIGIN).origin : null;
  const secure = configuredOrigin?.startsWith('https://') || false;
  const store = () => accounts ||= require('./postgres-commerce').createStores().accounts;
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
  function clientIp(req) {
    if (TRUST_PROXY) {
      const first = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (/^[0-9a-fA-F.:]{3,45}$/.test(first)) return first;
    }
    return req.socket.remoteAddress || 'unknown';
  }
  function memoryHit(key) {
    const now = Date.now();
    for (const [entryKey, entry] of attempts) if (entry.until <= now) attempts.delete(entryKey);
    const entry = attempts.get(key) || { count: 0, until: now + WINDOW_MS };
    entry.count++;
    attempts.set(key, entry);
    return entry.count > (key.startsWith('phone:') ? PHONE_LIMIT : IP_LIMIT);
  }
  async function limited(store, req, input, pathname) {
    const ipKey = 'ip:' + clientIp(req);
    let blocked = typeof store.hitLimit === 'function'
      ? await store.hitLimit(ipKey, WINDOW_MS, IP_LIMIT)
      : memoryHit(ipKey);
    if (['/api/register', '/api/login'].includes(pathname) && input && typeof input.phone === 'string') {
      const phone = input.phone.replace(/[\s().-]/g, '');
      if (phone && phone.length <= 40) {
        const phoneKey = 'phone:' + phone;
        const hit = typeof store.hitLimit === 'function'
          ? await store.hitLimit(phoneKey, WINDOW_MS, PHONE_LIMIT)
          : memoryHit(phoneKey);
        if (hit) blocked = true;
      }
    }
    return blocked;
  }
  async function body(req) {
    if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json'))
      throw Object.assign(Error('body'), { code: 'invalid' });
    let size = 0;
    let overflow = false;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) {
        // Stop buffering immediately; drain a bounded amount so a 413 can be sent cleanly.
        if (size > MAX_DRAIN) {
          req.destroy();
          throw Object.assign(Error('too_large'), { code: 'too_large' });
        }
        chunks.length = 0;
        overflow = true;
        continue;
      }
      if (!overflow) chunks.push(chunk);
    }
    if (overflow) throw Object.assign(Error('too_large'), { code: 'too_large' });
    let value;
    try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw Object.assign(Error('body'), { code: 'invalid' }); }
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw Object.assign(Error('body'), { code: 'invalid' });
    return value;
  }
  async function handle(req, res, pathname) {
    if (!permittedHost(req)) return respond(res, 403, { error: 'Accès refusé.' });
    const routes = { '/api/session': 'GET', '/api/register': 'POST', '/api/login': 'POST',
      '/api/logout': 'POST', '/api/profile': 'PUT', '/api/account': 'GET',
      '/api/orders': 'GET', '/api/referrals': 'GET', '/api/google/config': 'GET',
      '/api/google/start': 'GET', '/api/google/callback': 'GET' };
    if (pathname.startsWith('/api/google/') && pathname !== '/api/google/config' &&
        pathname !== '/api/google/start' && pathname !== '/api/google/callback')
      return respond(res, 404, { error: 'Route inconnue.' });
    const orderMatch = /^\/api\/orders\/([A-Z0-9-]{4,40})$/.exec(pathname);
    if (!routes[pathname] && !orderMatch) return respond(res, 404, { error: 'Route inconnue.' });
    if (routes[pathname] && req.method !== routes[pathname]) return respond(res, 405, { error: 'Méthode refusée.' });
    if (orderMatch && req.method !== 'GET') return respond(res, 405, { error: 'Méthode refusée.' });
    if (req.method !== 'GET' && !originAllowed(req)) return respond(res, 403, { error: 'Origine refusée.' });
    let input;
    if (req.method !== 'GET') {
      try { input = await body(req); }
      catch (error) {
        if (error.code === 'too_large') return respond(res, 413, { error: 'Requête trop volumineuse.' });
        return respond(res, 400, { error: 'Requête invalide.' });
      }
    }
    try {
      const db = store();
      if (pathname === '/api/google/config') {
        return respond(res, 200, { enabled: googleOAuth.config().enabled });
      }
      if (pathname === '/api/google/start') {
        const cfg = googleOAuth.config();
        if (!cfg.enabled || !permittedHost(req)) return respond(res, 503, { error: 'Connexion Google non configurée.' });
        const state = googleOAuth.randomState();
        const verifier = googleOAuth.randomState() + googleOAuth.randomState();
        const ref = new URL(req.url, 'http://localhost').searchParams.get('parrain');
        const code = require('./commerce').normalizeCode(ref);
        const sponsor = code ? await oneOrNull(db, 'SELECT id FROM china_deal_private.clients WHERE referral_code=$1', [code]) : null;
        await db.saveOAuthState(state, verifier, sponsor?.id || null);
        res.writeHead(302, { Location: googleOAuth.startUrl(state, verifier, cfg), 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      if (pathname === '/api/google/callback') {
        const cfg = googleOAuth.config();
        const url = new URL(req.url, 'http://localhost');
        if (!cfg.enabled || !permittedHost(req)) {
          res.writeHead(302, { Location: '/connexion.html?erreur=google', 'Cache-Control': 'no-store' }); res.end(); return;
        }
        const state = url.searchParams.get('state') || '';
        const code = url.searchParams.get('code') || '';
        const saved = await db.consumeOAuthState(state);
        if (!saved || !code) {
          res.writeHead(302, { Location: '/connexion.html?erreur=google', 'Cache-Control': 'no-store' }); res.end(); return;
        }
        try {
          const google = await googleOAuth.exchange(code, saved.code_verifier, cfg);
          const sponsor = saved.referral_by
            ? await oneOrNull(db, 'SELECT referral_code FROM china_deal_private.clients WHERE id=$1', [saved.referral_by])
            : null;
          const result = await db.googleLogin({ ...google, referralCode: sponsor?.referral_code });
          if (result.error) {
            res.writeHead(302, { Location: '/connexion.html?erreur=google', 'Cache-Control': 'no-store' }); res.end(); return;
          }
          res.writeHead(302, { Location: '/index.html?bienvenue=1', 'Set-Cookie': cookie(result.token), 'Cache-Control': 'no-store' });
          res.end();
          return;
        } catch {
          res.writeHead(302, { Location: '/connexion.html?erreur=google', 'Cache-Control': 'no-store' }); res.end(); return;
        }
      }
      if (await limited(db, req, input, pathname))
        return respond(res, 429, { error: 'Trop de tentatives. Réessaie plus tard.' });
      const token = cookieValue(req);
      if (pathname === '/api/session') return respond(res, 200, { profile: db.publicProfile(await db.current(token)) });
      if (pathname === '/api/account' || pathname === '/api/orders' || pathname === '/api/referrals' || orderMatch) {
        const current = await db.current(token);
        if (!current) return respond(res, 401, { error: 'Reconnecte-toi pour accéder à ton compte.' });
        const commerce = db.commerce;
        if (!commerce) return respond(res, 503, { error: 'Le service des commandes est indisponible.' });
        if (pathname === '/api/account') return respond(res, 200, {
          profile: db.publicProfile(current),
          orders: await commerce.getOrders(current.id),
          referral: await commerce.getReferralDashboard(current.id)
        });
        if (pathname === '/api/orders') return respond(res, 200, { orders: await commerce.getOrders(current.id) });
        if (pathname === '/api/referrals') return respond(res, 200, { referral: await commerce.getReferralDashboard(current.id) });
        const order = await commerce.getOrder(current.id, orderMatch[1]);
        return order ? respond(res, 200, { order }) : respond(res, 404, { error: 'Commande introuvable.' });
      }
      if (pathname === '/api/register') {
        const result = await db.register(input, input.password, input.referralCode, input.identifier);
        if (result.error === 'invalid') return respond(res, 400, { error: 'Vérifie les champs et utilise un mot de passe de 10 à 128 caractères.' });
        if (result.error === 'referral') return respond(res, 400, { error: 'Code de parrainage inconnu.' });
        if (result.error === 'duplicate') return respond(res, 409, { error: 'Ce téléphone est déjà associé à un compte.' });
        await db.logout(token);
        return respond(res, 201, { profile: result.profile }, cookie(result.token));
      }
      if (pathname === '/api/login') {
        const result = await db.login(input.identifier || input.phone || input.email, input.password);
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
      return respond(res, 503, { error: 'Le service des comptes est indisponible. Réessaie plus tard.' });
    }
  }
  return { handle, close() { return accounts?.close(); } };
}
async function oneOrNull(db, sql, args) {
  return (await db.pool.query(sql, args)).rows[0] || null;
}
module.exports = { createAccountApi };
