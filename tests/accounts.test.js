const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.CHINA_DEAL_SKIP_ENV = '1';
delete process.env.CHINA_DEAL_DATABASE_URL;
delete process.env.CHINA_DEAL_ORIGIN;
const { createServer } = require('../server');
const { createTestStore } = require('./postgres-fixture');
const { normalizePhone, normalizeEmail, validateProfile, resolveIdentifier } = require('../accounts');
let server;
let origin;
let sessionCookie;
const profile = { lastName: 'TEST_NOM', firstName: 'TEST_PRENOM', phone: '00000000',
  city: 'Kadi', neighborhood: 'TEST_QUARTIER', address: 'TEST_ADRESSE' };
const password = 'test-password-123';
before(async () => {
  server = createServer(await createTestStore());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
});
async function call(route, method = 'GET', data, cookie, customOrigin = origin) {
  const response = await fetch(origin + route, { method, headers: {
    ...(method !== 'GET' ? { Origin: customOrigin, 'Content-Type': 'application/json' } : {}),
    ...(cookie ? { Cookie: cookie } : {})
  }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
}
test('phone and profile validation', () => {
  assert.equal(normalizePhone('00 226 00000000'), '+22600000000');
  assert.equal(normalizePhone('00000000'), '+22600000000');
  assert.equal(normalizePhone('invalid'), null);
  assert.equal(validateProfile({ ...profile, city: '' }), null);
  assert.equal(validateProfile({ ...profile, neighborhood: '' }), null);
  assert.equal(validateProfile({ ...profile, address: '' }).address, '');
});
test('email normalization and identifier resolution', () => {
  assert.equal(normalizeEmail('  Bladers147@Gmail.COM '), 'bladers147@gmail.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeEmail('a'.repeat(250) + '@x.com'), null);
  const withEmail = validateProfile({ ...profile, phone: '', email: ' test@exemple.com ' });
  assert.equal(withEmail.email, 'test@exemple.com');
  assert.equal(withEmail.phone, null);
  assert.deepEqual(resolveIdentifier('test@exemple.com'), { type: 'email', value: 'test@exemple.com' });
  assert.deepEqual(resolveIdentifier('00000000'), { type: 'phone', value: '+22600000000' });
  assert.equal(resolveIdentifier(''), null);
});

test('accounts fail closed without a PostgreSQL connection', async () => {
  const unconfigured = require('../server').createServer();
  await new Promise((resolve) => unconfigured.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + unconfigured.address().port + '/api/session');
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /indisponible/);
  } finally { await new Promise((resolve) => unconfigured.close(resolve)); }
});
test('registration is persisted and session cookie is protected', async () => {
  const r = await call('/api/register', 'POST', { ...profile, password });
  assert.equal(r.status, 201);
  assert.match(r.cookie, /HttpOnly/);
  assert.match(r.cookie, /SameSite=Lax/);
  sessionCookie = r.cookie.split(';')[0];
  assert.equal(r.body.profile.phone, '+22600000000');
  assert.equal(r.body.profile.neighborhood, 'TEST_QUARTIER');
  assert.equal(r.body.profile.password_hash, undefined);
  assert.equal((await call('/api/login', 'POST', { phone: profile.phone, password })).body.profile.city, 'Kadi');
  assert.equal((await call('/api/register', 'POST', { ...profile, password })).status, 409);
});
test('unauthorized changes and cross-origin requests are rejected', async () => {
  assert.equal((await call('/api/profile', 'PUT', profile)).status, 401);
  assert.equal((await call('/api/login', 'POST', { phone: profile.phone, password }, null, 'https://example.invalid')).status, 403);
  assert.equal((await call('/api/login', 'POST', { phone: profile.phone, password: 'wrong' })).status, 401);
  assert.equal((await call('/api/session')).body.profile, null);
  assert.equal((await call('/api/register', 'POST', { ...profile, password: 'short' })).status, 400);
});
test('profile update, phone verification by password, logout and login', async () => {
  const current = await call('/api/session', 'GET', undefined, sessionCookie);
  assert.equal(current.body.profile.city, 'Kadi');
  const changed = { ...profile, city: 'Ouahigouya', phone: '00000001' };
  assert.equal((await call('/api/profile', 'PUT', changed, sessionCookie)).status, 403);
  const update = await call('/api/profile', 'PUT', { ...changed, password }, sessionCookie);
  assert.equal(update.status, 200);
  assert.equal(update.body.profile.city, 'Ouahigouya');
  await call('/api/logout', 'POST', {}, sessionCookie);
  assert.equal((await call('/api/session', 'GET', undefined, sessionCookie)).body.profile, null);
  assert.equal((await call('/api/login', 'POST', { phone: profile.phone, password })).status, 401);
  assert.equal((await call('/api/login', 'POST', { phone: changed.phone, password })).status, 200);
});
test('security headers, cache policy, robots.txt and sitemap.xml', async () => {
  const home = await fetch(origin + '/');
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(home.headers.get('cache-control'), 'no-cache');
  const cssDev = await fetch(origin + '/styles.css');
  assert.equal(cssDev.headers.get('cache-control'), 'no-cache');
  process.env.NODE_ENV = 'production';
  try {
    const cssProd = await fetch(origin + '/styles.css');
    assert.equal(cssProd.headers.get('cache-control'), 'public, max-age=300');
  } finally { delete process.env.NODE_ENV; }
  const robots = await fetch(origin + '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Disallow: \/api\//);
  const sitemap = await fetch(origin + '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  const xml = await sitemap.text();
  assert.match(xml, /<loc>http:\/\/127\.0\.0\.1:\d+\/<\/loc>/);
  assert.match(xml, /connexion\.html/);
  assert.equal((await fetch(origin + '/.env')).status, 404);
});
test('oversized request bodies return 413', async () => {
  const response = await fetch(origin + '/api/login', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '00000002', password: 'x'.repeat(9000) })
  });
  assert.equal(response.status, 413);
});
test('per-phone rate limit blocks repeated login attempts in PostgreSQL', async () => {
  const phone = '99999999';
  for (let i = 0; i < 10; i++) {
    const r = await call('/api/login', 'POST', { phone, password: 'wrong-password' });
    assert.equal(r.status, 401);
  }
  assert.equal((await call('/api/login', 'POST', { phone, password: 'wrong-password' })).status, 429);
});
