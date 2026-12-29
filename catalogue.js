(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'));
  else root.ChinaDealDomain = factory(root.CHINADEAL_DATA);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (data) {
  'use strict';

  const MAX_QUANTITY = 99;
  const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
  const category = (slug) => data.CATEGORIES.find((entry) => entry.slug === slug) || null;
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const price = (value) => Number.isSafeInteger(value) && value >= 0
    ? new Intl.NumberFormat('fr-FR').format(value) + ' FCFA' : 'Prix à confirmer';

  // Published records must have an approved identifier, category and name.
  // Optional prices are integer XOF amounts. No availability is inferred.
  function validateProduct(record) {
    if (!record || !validId(record.id) || !category(record.categorySlug) ||
        typeof record.name !== 'string' || !record.name.trim() || record.name.length > 200) return null;
    return {
      id: record.id,
      categorySlug: record.categorySlug,
      name: record.name.trim(),
      description: typeof record.description === 'string' ? record.description.slice(0, 5000) : '',
      price: Number.isSafeInteger(record.price) && record.price >= 0 ? record.price : null,
      imagePath: typeof record.imagePath === 'string' && /^\/assets\/catalogue\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif)$/.test(record.imagePath) ? record.imagePath : null
    };
  }

  // The UI depends on this asynchronous contract. A server adapter can replace it.
  function createCatalogRepository(records = data.CATALOG) {
    return {
      async list() {
        const seen = new Set();
        return records.map(validateProduct).filter((entry) => {
          if (!entry || seen.has(entry.id)) return false;
          seen.add(entry.id);
          return true;
        });
      },
      async get(id) {
        if (!validId(id)) return null;
        return (await this.list()).find((entry) => entry.id === id) || null;
      }
    };
  }
  function createHttpCatalogRepository(fetcher = globalThis.fetch.bind(globalThis)) {
    let pending;
    const list = () => {
      if (!pending) pending = fetcher('/api/catalog', { credentials: 'same-origin' })
        .then(async (response) => {
          if (!response.ok) throw Error('Catalogue indisponible');
          const data = await response.json();
          if (!Array.isArray(data.products)) throw Error('Catalogue invalide');
          return createCatalogRepository(data.products).list();
        }).catch((error) => { pending = null; throw error; });
      return pending;
    };
    return { list, async get(id) {
      return validId(id) ? (await list()).find((entry) => entry.id === id) || null : null;
    } };
  }

  function search(products, query) {
    const q = normalize(query);
    return products.filter((p) => !q || normalize(
      [p.name, p.description, category(p.categorySlug)?.name].join(' ')
    ).includes(q));
  }

  function sanitizeCart(value) {
    if (!Array.isArray(value)) return [];
    const entries = new Map();
    for (const item of value.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'number' && Number.isSafeInteger(item.id) ? String(item.id) : item.id;
      if (!validId(id) || !Number.isSafeInteger(item.qty) || item.qty < 1) continue;
      entries.set(id, Math.min(MAX_QUANTITY, (entries.get(id) || 0) + item.qty));
    }
    return Array.from(entries, ([id, qty]) => ({ id, qty }));
  }

  function createCartStore(storage) {
    const key = 'china_deal_cart_v1';
    let memory = [];
    let persistent = Boolean(storage);
    function read() {
      if (persistent) {
        try {
          const raw = storage.getItem(key);
          try { memory = sanitizeCart(raw ? JSON.parse(raw) : []); }
          catch { memory = []; }
        } catch { persistent = false; }
      }
      return memory.map((item) => ({ ...item }));
    }
    function write(items) {
      memory = sanitizeCart(items);
      if (persistent) {
        try { storage.setItem(key, JSON.stringify(memory)); }
        catch { persistent = false; }
      }
      return read();
    }
    return {
      read,
      persistent: () => persistent,
      add(id, qty = 1) {
        if (!validId(id) || !Number.isSafeInteger(qty) || qty < 1) return read();
        return write([...read(), { id, qty }]);
      },
      set(id, qty) {
        const items = read();
        if (!Number.isSafeInteger(qty)) return items;
        return write(items.flatMap((item) => item.id !== id ? [item] :
          qty > 0 ? [{ id, qty }] : []));
      },
      remove(id) { return write(read().filter((item) => item.id !== id)); }
    };
  }

  return { categories: data.CATEGORIES, category, validId, validateProduct, createCatalogRepository, createHttpCatalogRepository,
    createCartStore, sanitizeCart, search, normalize, price, MAX_QUANTITY };
});
