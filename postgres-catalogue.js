const { category, validId } = require('./catalogue');
const IMAGE = /^\/assets\/catalogue\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif)$/;
function validateEntry(input) {
  if (!input || !validId(input.id) || !category(input.categorySlug) ||
      typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200 ||
      typeof input.sourceRef !== 'string' || !input.sourceRef.trim() || input.sourceRef.length > 1000 ||
      (input.description != null && (typeof input.description !== 'string' || input.description.length > 5000)) ||
      (input.price != null && (!Number.isSafeInteger(input.price) || input.price < 0)) ||
      (input.imagePath != null && (typeof input.imagePath !== 'string' || !IMAGE.test(input.imagePath)))) return null;
  return { id: input.id, categorySlug: input.categorySlug, name: input.name.trim(),
    description: input.description || '', price: input.price ?? null, imagePath: input.imagePath ?? null,
    sourceRef: input.sourceRef.trim() };
}
function createCatalogStore(pool) {
  const table = 'china_deal_private.products';
  return {
    async list() {
      const rows = (await pool.query('SELECT * FROM ' + table + ' WHERE published=true ORDER BY category_slug,name,id')).rows;
      return rows.map((r) => ({ id: r.id, categorySlug: r.category_slug, name: r.name,
        description: r.description, price: r.price == null ? null : Number(r.price), imagePath: r.image_path }));
    },
    // The operator must explicitly publish. Updating a draft never publishes it.
    async save(input, published = false) {
      const p = validateEntry(input);
      if (!p || typeof published !== 'boolean') throw Error('Référence invalide.');
      await pool.query('INSERT INTO ' + table +
        ' (id,category_slug,name,description,price,image_path,source_ref,published,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)' +
        ' ON CONFLICT (id) DO UPDATE SET category_slug=EXCLUDED.category_slug,name=EXCLUDED.name,' +
        ' description=EXCLUDED.description,price=EXCLUDED.price,image_path=EXCLUDED.image_path,' +
        ' source_ref=EXCLUDED.source_ref,published=EXCLUDED.published,updated_at=EXCLUDED.updated_at',
        [p.id,p.categorySlug,p.name,p.description,p.price,p.imagePath,p.sourceRef,published,Date.now()]);
    }
  };
}
module.exports = { createCatalogStore, validateEntry, IMAGE };
