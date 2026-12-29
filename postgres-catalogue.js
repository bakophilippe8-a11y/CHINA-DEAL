const { category, validId, roundPrice, AUDIENCES, SHOE_TYPES } = require('./catalogue');
const IMAGE = /^\/assets\/catalogue\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif)$/;
function validateEntry(input) {
  if (!input || !validId(input.id) || !category(input.categorySlug) ||
      typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200 ||
      typeof input.sourceRef !== 'string' || !input.sourceRef.trim() || input.sourceRef.length > 1000 ||
      (input.description != null && (typeof input.description !== 'string' || input.description.length > 5000)) ||
      (input.price != null && (!Number.isSafeInteger(input.price) || input.price < 0)) ||
      (input.audience != null && !Object.hasOwn(AUDIENCES, input.audience)) ||
      (input.shoeType != null && !Object.hasOwn(SHOE_TYPES, input.shoeType)) ||
      (input.imagePath != null && (typeof input.imagePath !== 'string' || !IMAGE.test(input.imagePath)))) return null;
  const shoes = input.categorySlug === 'chaussures';
  return { id: input.id, categorySlug: input.categorySlug, name: input.name.trim(),
    description: input.description || '', price: roundPrice(input.price), imagePath: input.imagePath ?? null,
    audience: shoes ? input.audience ?? null : null,
    shoeType: shoes ? input.shoeType ?? null : null,
    sourceRef: input.sourceRef.trim() };
}
function createCatalogStore(pool) {
  const table = 'china_deal_private.products';
  return {
    async list() {
      const rows = (await pool.query('SELECT p.*, ARRAY(SELECT position FROM china_deal_private.product_images i' +
        ' WHERE i.product_id=p.id ORDER BY position) AS positions FROM ' + table +
        ' p WHERE published=true ORDER BY category_slug,name,id')).rows;
      return rows.map((r) => ({ id: r.id, categorySlug: r.category_slug, name: r.name,
        reference: typeof (r.source_details?.reference || r.source_details?.code) === 'string' &&
          /^[A-Za-z0-9 _/-]{1,40}$/.test(r.source_details.reference || r.source_details.code)
          ? (r.source_details.reference || r.source_details.code) : '',
        description: r.description, price: r.price == null ? null : Number(r.price),
        imagePath: r.positions.length ? '/api/catalog/images/' + r.id + '/' + r.positions[0] : r.image_path,
        imagePaths: r.positions.map((pos) => '/api/catalog/images/' + r.id + '/' + pos),
        audience: r.category_slug === 'chaussures' && Object.hasOwn(AUDIENCES, r.source_details?.audience)
          ? r.source_details.audience : null,
        shoeType: r.category_slug === 'chaussures' && Object.hasOwn(SHOE_TYPES, r.source_details?.shoeType)
          ? r.source_details.shoeType : null }));
    },
    async image(id, position) {
      if (!validId(id) || !/^[0-3]$/.test(String(position))) return null;
      const row = (await pool.query('SELECT i.image FROM china_deal_private.product_images i JOIN ' + table +
        ' p ON p.id=i.product_id WHERE p.published=true AND p.id=$1 AND i.position=$2', [id, Number(position)])).rows[0];
      return row?.image || null;
    },
    // The operator must explicitly publish. Updating a draft never publishes it.
    async save(input, published = false) {
      const p = validateEntry(input);
      if (!p || typeof published !== 'boolean') throw Error('Référence invalide.');
      await pool.query('INSERT INTO ' + table +
        ' (id,category_slug,name,description,price,image_path,source_ref,source_details,published,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)' +
        ' ON CONFLICT (id) DO UPDATE SET category_slug=EXCLUDED.category_slug,name=EXCLUDED.name,' +
        ' description=EXCLUDED.description,price=EXCLUDED.price,image_path=EXCLUDED.image_path,' +
        ' source_ref=EXCLUDED.source_ref,source_details=COALESCE(china_deal_private.products.source_details,\'{}\'::jsonb) || EXCLUDED.source_details,' +
        ' published=EXCLUDED.published,updated_at=EXCLUDED.updated_at',
        [p.id,p.categorySlug,p.name,p.description,p.price,p.imagePath,p.sourceRef,
          JSON.stringify({ ...(p.audience ? { audience: p.audience } : {}), ...(p.shoeType ? { shoeType: p.shoeType } : {}) }),
          published,Date.now()]);
    }
  };
}
module.exports = { createCatalogStore, validateEntry, IMAGE };
