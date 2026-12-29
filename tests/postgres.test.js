const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createPostgresAccounts } = require('../postgres-accounts');

test('PostgreSQL migration, private access and account lifecycle', async () => {
  const db = new PGlite();
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    const dir = path.join(__dirname, '../db/migrations');
    const migrations = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const sql of migrations) { await db.exec(sql); await db.exec(sql); }
    const permissions = (await db.query(`SELECT
      has_schema_privilege('anon','china_deal_private','USAGE') AS anon,
      has_table_privilege('authenticated','china_deal_private.clients','SELECT') AS authenticated,
      (SELECT relrowsecurity FROM pg_class WHERE oid='china_deal_private.clients'::regclass) AS rls,
      has_table_privilege('authenticated','china_deal_private.rate_limits','SELECT') AS limits_access,
      (SELECT relrowsecurity FROM pg_class WHERE oid='china_deal_private.rate_limits'::regclass) AS limits_rls`)).rows[0];
    assert.deepEqual(permissions, { anon: false, authenticated: false, rls: true, limits_access: false, limits_rls: true });
    const store = createPostgresAccounts({ query: db.query.bind(db), end: () => db.close() });
    const profile = { lastName: 'TEST_NOM', firstName: 'TEST_PRENOM', phone: '00000000',
      city: 'Kadi', neighborhood: 'TEST_QUARTIER', address: '' };
    const password = 'test-password-123';
    const registered = await store.register(profile, password);
    assert.equal(registered.profile.neighborhood, 'TEST_QUARTIER');
    assert.equal((await store.register(profile, password)).error, 'duplicate');
    assert.equal(store.publicProfile(await store.current(registered.token)).city, 'Kadi');
    assert.equal(await store.login(profile.phone, 'wrong'), null);
    assert.equal((await store.login(profile.phone, password)).profile.neighborhood, 'TEST_QUARTIER');
    const updated = await store.update(registered.token, { ...profile, neighborhood: 'TEST_QUARTIER_2' });
    assert.equal(updated.profile.neighborhood, 'TEST_QUARTIER_2');
    assert.equal((await store.listClients())[0].quartier, 'TEST_QUARTIER_2');
    assert.equal(await store.hitLimit('test:cle', 60000, 2), false);
    assert.equal(await store.hitLimit('test:cle', 60000, 2), false);
    assert.equal(await store.hitLimit('test:cle', 60000, 2), true);
    await store.logout(registered.token);
    assert.equal(await store.current(registered.token), null);
    const state = require('../google-oauth').randomState();
    await store.saveOAuthState(state, 'test-verifier');
    assert.equal((await store.consumeOAuthState(state)).code_verifier, 'test-verifier');
    assert.equal(await store.consumeOAuthState(state), null);
    const emailProfile = { ...profile, phone: '', email: 'test@example.com' };
    const emailAccount = await store.register(emailProfile, password);
    assert.ok(emailAccount.token);
    assert.equal((await store.googleLogin({ sub: 'test_google_123', email: 'test@example.com',
      email_verified: true })).error, 'link_required');
    assert.ok(await store.login('test@example.com', password));
    const google = { sub: 'test_google_456', email: 'google@example.com', email_verified: true };
    assert.ok((await store.googleLogin(google)).token);
    assert.ok((await store.googleLogin({ ...google, email: 'changed@example.com' })).token);
    assert.equal((await store.update(emailAccount.token, { ...emailProfile, email: 'other@example.com' })).error, 'password');
  } finally { await db.close(); }
});
