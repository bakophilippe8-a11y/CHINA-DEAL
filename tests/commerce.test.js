const { test } = require('node:test');
const assert = require('node:assert/strict');
const c = require('../commerce');

test('referral codes are normalized and generated from a safe alphabet', () => {
  assert.equal(c.normalizeCode(' ab-12 CD '), 'AB12CD');
  assert.equal(c.normalizeCode('short'), '');
  assert.equal(c.normalizeCode('<script>'), '');
  assert.equal(c.normalizeCode(null), '');
  const code = c.generateCode(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal(code, c.normalizeCode(code));
});

test('countdown reports days, hours and today/tomorrow in Ouagadougou time', () => {
  const now = Date.parse('2026-12-27T10:00:00Z');
  const in72 = c.countdown(now + 72 * 3600000, now);
  assert.equal(in72.state, 'counting');
  assert.equal(in72.days, 3);
  assert.equal(in72.label, 'J-3');
  assert.match(in72.detail, /72 h avant réception/);
  const in48 = c.countdown(now + 48 * 3600000, now);
  assert.equal(in48.days, 2);
  assert.match(in48.detail, /Dans 48 h avant réception/);
  const tomorrow = c.countdown(now + 24 * 3600000, now);
  assert.match(tomorrow.detail, /Demain : 24 h/);
  const in2h = c.countdown(now + 2 * 3600000, now);
  assert.equal(in2h.days, 0);
  assert.match(in2h.detail, /Aujourd’hui : 2 h/);
  assert.equal(c.countdown(null, now).state, 'pending');
  assert.equal(c.countdown(now - 1000, now).state, 'due');
});

test('ranking requires the threshold and keeps the first five to qualify', () => {
  const sponsors = [
    { id: 1, qualifiedCount: 7, qualifiedAt: 300 },
    { id: 2, qualifiedCount: 5, qualifiedAt: 100 },
    { id: 3, qualifiedCount: 6, qualifiedAt: 200 },
    { id: 4, qualifiedCount: 5, qualifiedAt: 150 },
    { id: 5, qualifiedCount: 8, qualifiedAt: 400 },
    { id: 6, qualifiedCount: 5, qualifiedAt: 500 },
    { id: 7, qualifiedCount: 4, qualifiedAt: 50 }
  ];
  const { eligible, winners } = c.rankSponsors(sponsors, 5);
  assert.equal(eligible.length, 6);
  assert.deepEqual(winners.map((w) => w.id), [2, 4, 3, 1, 5]);
  assert.equal(c.rankSponsors(sponsors, 6).winners.length, 3);
});

test('order steps define a complete, ordered lifecycle', () => {
  assert.equal(c.ORDER_STEPS.length, 6);
  assert.equal(c.stepIndex('confirmee'), 0);
  assert.equal(c.stepIndex('en_transit'), 3);
  assert.equal(c.stepIndex('livree'), 5);
  assert.equal(c.stepIndex('annulee'), -1);
  assert.equal(c.DEFAULT_PRIZES.length, c.MAX_WINNERS);
});
