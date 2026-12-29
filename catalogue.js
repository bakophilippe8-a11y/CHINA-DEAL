(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'));
  else root.ChinaDealDomain = factory(root.CHINADEAL_DATA);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (data) {
  'use strict';

  const MAX_QUANTITY = 99;
  const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
  const category = (slug) => data.CATEGORIES.find((entry) => entry.slug === slug) || null;
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const AUDIENCES = Object.freeze({ homme: 'Homme', femme: 'Femme', unisexe: 'Unisexe' });
  const SHOE_TYPES = Object.freeze({
    sneakers: 'Sneakers',
    sport: 'Chaussures de sport',
    ballerines: 'Ballerines',
    tissees: 'Chaussures tissées',
    mocassins: 'Mocassins',
    ville: 'Chaussures de ville',
    sandales: 'Sandales et claquettes',
    autres: 'Autres modèles'
  });
  const roundPrice = (value) => {
    if (!Number.isSafeInteger(value) || value < 0) return null;
    const rounded = Math.ceil(value / 50) * 50;
    return Number.isSafeInteger(rounded) ? rounded : null;
  };
  const price = (value) => {
    const rounded = roundPrice(value);
    return rounded === null ? 'Prix à confirmer'
      : new Intl.NumberFormat('fr-FR').format(rounded) + ' FCFA';
  };
  const validImage = (path) => typeof path === 'string' &&
    (/^\/assets\/catalogue\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif)$/.test(path) ||
     /^\/api\/catalog\/images\/[A-Za-z0-9_-]{1,80}\/[0-3]$/.test(path));

  // Published records must have an approved identifier, category and name.
  // Optional prices are integer XOF amounts. No availability is inferred.
  function validateProduct(record) {
    if (!record || !validId(record.id) || !category(record.categorySlug) ||
        typeof record.name !== 'string' || !record.name.trim() || record.name.length > 200) return null;
    return {
      id: record.id,
      reference: typeof record.reference === 'string' ? record.reference.slice(0,40) : '',
      categorySlug: record.categorySlug,
      name: record.name.trim(),
      description: typeof record.description === 'string' ? record.description.slice(0, 5000) : '',
      price: roundPrice(record.price),
      audience: record.categorySlug === 'chaussures' && Object.hasOwn(AUDIENCES, record.audience) ? record.audience : null,
      shoeType: record.categorySlug === 'chaussures' && Object.hasOwn(SHOE_TYPES, record.shoeType) ? record.shoeType : null,
      imagePath: validImage(record.imagePath) ? record.imagePath : null,
      imagePaths: Array.isArray(record.imagePaths) ? record.imagePaths.filter(validImage).slice(0,4) : [],
      catalogPriceCurrencies: Array.isArray(record.catalogPriceCurrencies) ? record.catalogPriceCurrencies
        .filter((c) => ['USD','CNY'].includes(c)).slice(0,100) : [],
      catalogPrices: Array.isArray(record.catalogPrices) ? record.catalogPrices
        .filter((n) => Number.isSafeInteger(n) && n >= 0).slice(0,100) : []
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
    if (!q) return products;
    const synonyms = { sneakers: 'basket', sneaker: 'basket', souliers: 'chaussure', soulier: 'chaussure' };
    const tokens = (s) => normalize(s).split(/[^a-z0-9]+/).filter(Boolean).map((t) => synonyms[t] || t);
    function near(a, b) {
      if (b.includes(a) || a.includes(b) && b.length >= 4) return true;
      if (a.length === b.length) {
        const i = [...a].findIndex((c,j) => c !== b[j]);
        if (i >= 0 && a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2) && a.slice(0,i) === b.slice(0,i)) return true;
      }
      const limit = a.length >= 8 ? 2 : a.length >= 4 ? 1 : 0;
      if (!limit || Math.abs(a.length-b.length) > limit) return false;
      let prev = Array.from({length: b.length+1}, (_, i) => i);
      for (let i=1;i<=a.length;i++) {
        const next = [i];
        for (let j=1;j<=b.length;j++) next[j] = Math.min(next[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
        prev=next;
      }
      return prev[b.length] <= limit;
    }
    const wanted = tokens(q).slice(0,12);
    return products.filter((p) => {
      const words = tokens([p.name,p.reference,p.description,category(p.categorySlug)?.name,
        AUDIENCES[p.audience] || '', SHOE_TYPES[p.shoeType] || ''].join(' '));
      return wanted.every((a) => words.some((b) => near(a,b)));
    });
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
    createCartStore, sanitizeCart, search, normalize, price, roundPrice, AUDIENCES, SHOE_TYPES,
    audienceLabel: (value) => AUDIENCES[value] || '',
    shoeTypeLabel: (value) => SHOE_TYPES[value] || '', MAX_QUANTITY };
});
