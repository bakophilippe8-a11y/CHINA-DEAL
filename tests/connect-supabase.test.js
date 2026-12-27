const { test } = require('node:test');
const assert = require('node:assert/strict');
const { connectionUrl, replaceConnection } = require('../scripts/connect-supabase');

test('Supabase setup encodes passwords and preserves private configuration', () => {
  const password = 'test @:/#%é!';
  const url = connectionUrl(password);
  assert.equal(decodeURIComponent(new URL(url).password), password);
  assert.equal(new URL(url).username, 'postgres.zmfagdzlbnsuxidzilhi');
  const env = replaceConnection('OTHER=value\r\nCHINA_DEAL_DATABASE_URL=old\r\n', url);
  assert.match(env, /^OTHER=value\n/);
  assert.equal(env.match(/^CHINA_DEAL_DATABASE_URL=/gm).length, 1);
  assert.ok(env.includes(url));
  assert.throws(() => connectionUrl(''));
});
