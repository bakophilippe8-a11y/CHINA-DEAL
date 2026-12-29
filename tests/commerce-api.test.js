const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.CHINA_DEAL_SKIP_ENV = '1';
delete process.env.CHINA_DEAL_DATABASE_URL;
delete process.env.CHINA_DEAL_ORIGIN;
const { createServer } = require('../server');
const { createTestStore } = require('./postgres-fixture');

let server;
let origin;
let store;
const password = 'test-password-123';
const profile = (n) => ({
  lastName: 'NOM' + n, firstName: 'PRENOM' + n, phone: String(10000000 + n),
  city: 'Ouagadougou', neighborhood: 'Centre', address: ''
});

before(async () => {
  store = await createTestStore();
  server = createServer(store);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => { await new Promise((resolve) => server.close(resolve)); });

async function call(route, method = 'GET', data, cookie) {
  const response = await fetch(origin + route, { method, headers: {
    ...(method !== 'GET' ? { Origin: origin, 'Content-Type': 'application/json' } : {}),
    ...(cookie ? { Cookie: cookie } : {})
  }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
}

async function register(n, referralCode) {
  const r = await call('/api/register', 'POST', { ...profile(n), password, ...(referralCode ? { referralCode } : {}) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { cookie: r.cookie.split(';')[0], profile: r.body.profile };
}

test('registration issues a referral code and rejects unknown codes', async () => {
  const a = await register(1);
  assert.match(a.profile.referralCode, /^[A-Z2-9]{8}$/);
  const bad = await call('/api/register', 'POST', { ...profile(2), password, referralCode: 'INCONNU1' });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /parrainage/);
});

test('first five sponsors reaching the threshold win the ranked prizes', async () => {
  const threshold = (await store.commerce.configWith(null)).threshold;
  assert.equal(threshold, 5);
  const sponsors = [];
  for (let s = 0; s < 6; s++) sponsors.push(await register(10 + s));
  let invitee = 100;
  for (const sponsor of sponsors) {
    for (let i = 0; i < threshold; i++) await register(invitee++, sponsor.profile.referralCode);
  }
  const board = await call('/api/referrals', 'GET', undefined, sponsors[0].cookie);
  assert.equal(board.status, 200);
  assert.equal(board.body.referral.qualifiedCount, threshold);
  assert.equal(board.body.referral.eligible, true);
  assert.equal(board.body.referral.board.length, 5);
  assert.deepEqual(board.body.referral.board.map((b) => b.prize), [
    'Un ordinateur', 'Un téléphone', 'Un bon d’achat', 'Une somme d’argent', 'Une somme d’argent'
  ]);
  assert.equal(board.body.referral.myPrize.rank, 1);
  assert.equal(board.body.referral.myPrize.label, 'Un ordinateur');
  const sixth = await call('/api/referrals', 'GET', undefined, sponsors[5].cookie);
  assert.equal(sixth.body.referral.myPrize, null);
  assert.equal(sixth.body.referral.eligible, true);
});

test('account, orders and tracking endpoints stay private and show countdown', async () => {
  const guest = await call('/api/account');
  assert.equal(guest.status, 401);
  const user = await register(500);
  const other = await register(501);
  const arrival = Date.now() + 48 * 3600000;
  const uid = (await store.current(user.cookie.split('=')[1])).id;
  const ref = await store.commerce.createOrder(uid, [{ id: 'REF-1', qty: 1 }], 15000, arrival);
  assert.equal((await store.commerce.setOrderStatus(ref, 'en_transit')).error, 'transition');
  await store.commerce.setOrderStatus(ref, 'fournisseur');
  await store.commerce.setOrderStatus(ref, 'usine');
  await store.commerce.setOrderStatus(ref, 'en_transit', 'Départ de l’usine', null);
  const account = await call('/api/account', 'GET', undefined, user.cookie);
  assert.equal(account.status, 200);
  assert.equal(account.body.orders.length, 1);
  assert.equal(account.body.orders[0].ref, ref);
  assert.equal(account.body.orders[0].steps[3].done, true);
  assert.equal(account.body.orders[0].steps[4].done, false);
  assert.equal(account.body.orders[0].countdown.state, 'counting');
  const detail = await call('/api/orders/' + ref, 'GET', undefined, user.cookie);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.order.events.length, 4);
  assert.equal(detail.body.order.events[3].note, 'Départ de l’usine');
  assert.equal((await call('/api/orders/' + ref, 'GET', undefined, other.cookie)).status, 404);
});

test('published catalogue and order requests validate prices, identity and retries', async () => {
  const product = { id: 'TEST_ORDER', categorySlug: 'chaussures', name: 'TEST_ORDER',
    price: 123, sourceRef: 'TEST_ONLY' };
  await store.catalog.save(product);
  assert.equal((await call('/api/catalog')).body.products.some((p) => p.id === product.id), false);
  await store.catalog.save(product, true);
  const catalog = await call('/api/catalog');
  assert.equal(catalog.body.products.find((p) => p.id === product.id).price, 123);
  assert.equal(JSON.stringify(catalog.body).includes('TEST_ONLY'), false);
  const input = { requestKey: 'a'.repeat(32), items: [{ id: product.id, qty: 2, price: 123 }] };
  assert.equal((await call('/api/orders', 'POST', input)).status, 401);
  const user = await register(600);
  assert.equal((await call('/api/orders', 'POST', { ...input, items: [{ id: product.id, qty: 2, price: 1 }] }, user.cookie)).status, 409);
  const first = await call('/api/orders', 'POST', input, user.cookie);
  assert.equal(first.status, 201);
  const retry = await call('/api/orders', 'POST', input, user.cookie);
  assert.equal(retry.body.ref, first.body.ref);
  assert.equal((await call('/api/orders', 'POST', { ...input, items: [{ id: product.id, qty: 1, price: 123 }] }, user.cookie)).status, 409);
  const orders = (await call('/api/orders', 'GET', undefined, user.cookie)).body.orders;
  assert.equal(orders.length, 1);
  assert.equal(orders[0].totalAmount, 246);
  assert.equal(orders[0].status, 'en_attente');
  assert.equal(orders[0].steps.some((s) => s.done), false);
  assert.equal((await store.commerce.setOrderStatus(first.body.ref, 'livree')).error, 'transition');
  assert.equal((await store.commerce.setOrderStatus(first.body.ref, 'confirmee')).ok, true);
  await store.catalog.save(product, false);
});

test('email identifiers are rate limited and referral data excludes other codes', async () => {
  for (let i = 0; i < 10; i++)
    assert.equal((await call('/api/login', 'POST', { identifier: 'limited@example.com', password: 'wrong-password' })).status, 401);
  assert.equal((await call('/api/login', 'POST', { identifier: 'LIMITED@example.com', password: 'wrong-password' })).status, 429);
  const sponsor = await register(700);
  const child = await register(701, sponsor.profile.referralCode);
  const dashboard = (await call('/api/referrals', 'GET', undefined, sponsor.cookie)).body.referral;
  assert.equal(JSON.stringify(dashboard).includes(child.profile.referralCode), false);
});

test('catalogue images are served only for published references', async () => {
  const p = { id: 'TEST_IMAGE', categorySlug: 'chaussures', name: 'TEST_IMAGE', sourceRef: 'TEST_ONLY' };
  await store.catalog.save(p, true);
  await store.pool.query('INSERT INTO china_deal_private.product_images (product_id,position,image) VALUES ($1,0,$2)',
    [p.id, Buffer.from([255,216,255,217])]);
  const response = await fetch(origin + '/api/catalog/images/TEST_IMAGE/0');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  await store.catalog.save(p, false);
  assert.equal((await fetch(origin + '/api/catalog/images/TEST_IMAGE/0')).status, 404);
});
