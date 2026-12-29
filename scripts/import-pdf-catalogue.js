require('../env');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createPool } = require('../postgres-accounts');
const { validateEntry } = require('../postgres-catalogue');

async function main() {
  const directory = process.argv[2];
  const publish = process.argv.includes('--publish');
  const commissionArg = process.argv.find((arg) => arg.startsWith('--commission='));
  const commission = commissionArg ? Number(commissionArg.split('=')[1]) : 0;
  if (!Number.isSafeInteger(commission) || commission < 0) throw Error('Commission invalide.');
  if (publish && !commissionArg) throw Error('Préciser --commission pour publier.');
  const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
  const sourceArg = process.argv.find((arg) => arg.startsWith('--source='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : null;
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) throw Error('Limite invalide.');
  if (!directory) throw Error('Usage : node scripts/import-pdf-catalogue.js dossier [--publish]');
  const records = (await fs.readFile(path.join(directory,'products.jsonl'),'utf8')).trim().split(/\r?\n/).map(JSON.parse);
  const seen = new Set();
  for (const r of records) {
    if (!validateEntry(r) || seen.has(r.id) || !Array.isArray(r.images) || !r.images.length || r.images.length > 4 ||
        r.images.some((k) => !/^[a-f0-9]{28}\.jpg$/.test(k)) ||
        !Array.isArray(r.supplierPrices) || r.supplierPrices.some((p) => !Number.isSafeInteger(p.xof) || p.xof < 0 ||
          !Number.isSafeInteger(p.xof + commission)) ||
        (r.audience != null && !['homme','femme','unisexe'].includes(r.audience)) ||
        (r.shoeType != null && !['sneakers','sport','ballerines','tissees','mocassins','ville','sandales','autres'].includes(r.shoeType)) ||
        (r.categorySlug !== 'chaussures' && (r.audience != null || r.shoeType != null)))
      throw Error('Fiche invalide : ' + r.id);
    seen.add(r.id);
  }
  const pool = createPool();
  const filtered = sourceArg ? records.filter((r) => r.sourceRef.startsWith(sourceArg.slice(9))) : records;
  const selected = limit === null ? filtered : filtered.slice(0,limit);
  try {
    for (let offset=0;offset<selected.length;offset+=20) {
      const batch = selected.slice(offset,offset+20);
      const photos = [];
      for (const r of batch) for (let i=0;i<r.images.length;i++) {
        const image = await fs.readFile(path.join(directory,'images',r.images[i]));
        if (image.length > 300000 || image[0] !== 255 || image[1] !== 216) throw Error('Image JPEG invalide.');
        photos.push({product_id:r.id,position:i,image:image.toString('base64')});
      }
      const payload = batch.map((r) => {
        const supplierPrices = r.supplierPrices.map((p) => ({ ...p, saleXof:p.xof+commission }));
        // A single public price uses the highest listed supplier variant, rounded upward
        // to the next 10 FCFA so the displayed amount never undercuts the source range.
        const maxSalePrice = supplierPrices.length ? Math.max(...supplierPrices.map((p) => p.saleXof)) : null;
        const price = maxSalePrice === null ? null : Math.ceil(maxSalePrice / 50) * 50;
        return {id:r.id,category_slug:r.categorySlug,name:r.name,description:r.description,
          source_ref:r.sourceRef,price,supplier_prices:supplierPrices,
          source_details:{text:r.sourceText,code:r.code,
            ...(r.audience ? {audience:r.audience} : {}),
            ...(r.shoeType ? {shoeType:r.shoeType} : {})}};
      });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`INSERT INTO china_deal_private.products
          (id,category_slug,name,description,price,source_ref,supplier_prices,source_details,published,updated_at)
          SELECT id,category_slug,name,description,price,source_ref,supplier_prices,source_details,$2,$3
          FROM jsonb_to_recordset($1::jsonb) AS x(id text,category_slug text,name text,description text,
          price bigint,source_ref text,supplier_prices jsonb,source_details jsonb)
          ON CONFLICT (id) DO UPDATE SET category_slug=EXCLUDED.category_slug,name=EXCLUDED.name,
          description=EXCLUDED.description,price=EXCLUDED.price,source_ref=EXCLUDED.source_ref,
          supplier_prices=EXCLUDED.supplier_prices,source_details=EXCLUDED.source_details,
          published=EXCLUDED.published,updated_at=EXCLUDED.updated_at`,
          [JSON.stringify(payload),publish,Date.now()]);
        await client.query('DELETE FROM china_deal_private.product_images WHERE product_id=ANY($1::text[])',[batch.map((r) => r.id)]);
        await client.query(`INSERT INTO china_deal_private.product_images (product_id,position,image)
          SELECT product_id,position,decode(image,'base64') FROM jsonb_to_recordset($1::jsonb)
          AS x(product_id text,position smallint,image text)`,[JSON.stringify(photos)]);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
      finally { client.release(); }
      console.log('Import',Math.min(offset+20,selected.length),'/',selected.length);
    }
  } finally { await pool.end(); }
}
main().catch((error) => { console.error('Import interrompu :',error.message); process.exitCode=1; });
