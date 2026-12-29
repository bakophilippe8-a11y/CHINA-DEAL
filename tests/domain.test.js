const test = require('node:test');
const assert = require('node:assert/strict');
const d = require('../catalogue.js');

// Artificial identifiers and numeric values exercise validation only.
const record = (overrides = {}) => ({
  id: 'TEST_A', name: 'TEST_A', categorySlug: d.categories[0].slug, description: 'TEST', ...overrides
});
function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
}
test('five approved categories have unique slugs', () => {
  assert.equal(d.categories.length, 5);
  assert.equal(new Set(d.categories.map((c) => c.slug)).size, 5);
  assert.equal(d.category('missing'), null);
});
test('invalid records and duplicate identifiers are excluded', async () => {
  const repo = d.createCatalogRepository([record(), record(), record({ id: '../x' }),
    record({ id: 'TEST_B', categorySlug: 'unknown' }), null]);
  assert.equal((await repo.list()).length, 1);
  assert.equal(await repo.get(null), null);
  assert.equal(await repo.get('missing'), null);
  assert.equal((await repo.get('TEST_A')).name, 'TEST_A');
  assert.equal((await repo.get('TEST_A')).price, null);
});
test('price validation, search normalization and absent prices', () => {
  assert.equal(d.validateProduct(record({ price: -1 })).price, null);
  assert.equal(d.validateProduct(record({ price: 1.5 })).price, null);
  assert.equal(d.validateProduct(record({ price: 0 })).price, 0);
  assert.equal(d.price(null), 'Prix à confirmer');
  assert.equal(d.search([record({ name: 'ÉTÉ' })], 'ete').length, 1);
  assert.equal(d.search([record()], 'inconnu').length, 0);
});
test('public prices round upward to the next fifty and shoe metadata is explicit', () => {
  assert.equal(d.roundPrice(3050), 3050);
  assert.equal(d.roundPrice(3350), 3350);
  assert.equal(d.roundPrice(3460), 3500);
  assert.equal(d.roundPrice(4057), 4100);
  assert.equal(d.roundPrice(4346), 4350);
  assert.equal(d.roundPrice(4300), 4300);
  assert.equal(d.roundPrice(null), null);
  assert.equal(d.price(4346).replace(/[\s\u00a0\u202f]/g, ''), '4350FCFA');
  const shoe = d.validateProduct(record({ categorySlug: 'chaussures', price: 4057,
    audience: 'femme', shoeType: 'ballerines' }));
  assert.equal(shoe.price, 4100);
  assert.equal(shoe.audience, 'femme');
  assert.equal(shoe.shoeType, 'ballerines');
  const unknown = d.validateProduct(record({ categorySlug: 'chaussures', audience: 'maybe', shoeType: 'unknown' }));
  assert.equal(unknown.audience, null);
  assert.equal(unknown.shoeType, null);
});

test('search tolerates approximate names and accents', () => {
  const items = [record({ name: 'Baskets RF-524' }), record({ name: 'Mocassins ZS-001' })];
  assert.equal(d.search(items, 'basktes').length, 1);
  assert.equal(d.search(items, 'rf 524').length, 1);
  assert.equal(d.search(items, 'mocassin').length, 1);
  assert.equal(d.search([record({ name: 'Baskets', reference: 'BTKT2015' })], 'BTKT2015').length, 1);
});
test('cart sanitizes malformed storage, merges legacy IDs and bounds quantities', () => {
  const s = storage();
  s.setItem('china_deal_cart_v1', JSON.stringify([{ id: 12, qty: 2 }, { id: '12', qty: 200 },
    { id: '<x>', qty: 1 }, { id: 'BAD', qty: -1 }, null]));
  const cart = d.createCartStore(s);
  assert.deepEqual(cart.read(), [{ id: '12', qty: 99 }]);
  cart.set('12', 1);
  cart.add('12', 2);
  assert.deepEqual(d.createCartStore(s).read(), [{ id: '12', qty: 3 }]);
  cart.remove('12');
  assert.deepEqual(cart.read(), []);
});
test('cart handles corrupt JSON and unavailable storage without throwing', () => {
  const s = storage();
  s.setItem('china_deal_cart_v1', '{');
  assert.deepEqual(d.createCartStore(s).read(), []);
  const blocked = d.createCartStore({ getItem() { throw Error('blocked'); } });
  blocked.read();
  blocked.add('TEST_A');
  assert.equal(blocked.persistent(), false);
  assert.deepEqual(blocked.read(), [{ id: 'TEST_A', qty: 1 }]);
  const noWrite = d.createCartStore({ getItem: () => null, setItem() { throw Error('quota'); } });
  noWrite.add('TEST_A');
  assert.equal(noWrite.persistent(), false);
  assert.equal(noWrite.read().length, 1);
});
test('cart ignores invalid mutations and preserves unknown references until removal', () => {
  const cart = d.createCartStore(storage());
  cart.add('TEST_A', 2);
  cart.add('<script>', 2);
  cart.add('TEST_B', -1);
  cart.set('TEST_A', NaN);
  assert.deepEqual(cart.read(), [{ id: 'TEST_A', qty: 2 }]);
  cart.set('TEST_A', 0);
  assert.deepEqual(cart.read(), []);
});
