const { test } = require('node:test');
const assert = require('node:assert/strict');
const { connectionUrl, replaceConnection } = require('../scripts/connect-supabase');

test('Supabase setup encodes passwords and preserves private configuration', () => {
  const password = 'test @:/#%é!';
  const url = connectionUrl(password, 'projetexemple', 'aws-1-eu-west-1.pooler.supabase.com');
  assert.equal(decodeURIComponent(new URL(url).password), password);
  assert.equal(new URL(url).username, 'postgres.projetexemple');
  assert.equal(new URL(url).hostname, 'aws-1-eu-west-1.pooler.supabase.com');
  const env = replaceConnection('OTHER=value\r\nCHINA_DEAL_DATABASE_URL=old\r\n', url);
  assert.match(env, /^OTHER=value\n/);
  assert.equal(env.match(/^CHINA_DEAL_DATABASE_URL=/gm).length, 1);
  assert.ok(env.includes(url));
  assert.throws(() => connectionUrl(''));
  assert.throws(() => connectionUrl(password, '', 'aws-1-eu-west-1.pooler.supabase.com'));
  assert.throws(() => connectionUrl(password, 'projetexemple', ''));
  assert.throws(() => connectionUrl(password, '../autre', 'aws-1-eu-west-1.pooler.supabase.com'));
});
