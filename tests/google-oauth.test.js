const { test } = require('node:test');
const assert = require('node:assert/strict');
const g = require('../google-oauth');

test('Google OAuth start URL carries PKCE challenge and exact callback origin', () => {
  process.env.GOOGLE_CLIENT_ID = 'client-id-test';
  process.env.GOOGLE_CLIENT_SECRET = 'secret-test';
  process.env.CHINA_DEAL_ORIGIN = 'https://chinadeal.example';
  const cfg = g.config();
  assert.equal(cfg.enabled, true);
  const state = g.randomState();
  const verifier = g.randomState() + g.randomState();
  const url = new URL(g.startUrl(state, verifier, cfg));
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('client_id'), 'client-id-test');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://chinadeal.example/api/google/callback');
  assert.equal(url.searchParams.get('state'), state);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), g.challenge(verifier));
  assert.doesNotMatch(url.searchParams.get('code_challenge'), /[+/=]/);
});

test('Google OAuth stays disabled without HTTPS origin and credentials', () => {
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.CHINA_DEAL_ORIGIN;
  assert.equal(g.config().enabled, false);
});

test('OAuth state must match the initiating browser', () => {
  const state = g.randomState();
  assert.equal(g.matchesState(state, state), true);
  assert.equal(g.matchesState(state, g.randomState()), false);
  assert.equal(g.matchesState(state, ''), false);
  assert.equal(g.matchesState('a'.repeat(32), 'a'.repeat(31)), false);
});
