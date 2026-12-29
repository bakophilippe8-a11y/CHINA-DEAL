// Apply reviewed supplier descriptions to existing PDF products only.
// Usage: node scripts/update-catalogue-names.js <review.json> [--apply]
const fs = require('node:fs');
const { createPool } = require('../postgres-accounts');

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag && flag !== '--apply')) throw Error('Fichier JSON et option valides requis.');
  const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
  const ids = new Set();
  if (!Array.isArray(rows) || !rows.length || rows.some(r => {
    if (!r || !/^pdf-[a-f0-9]{20}$/.test(r.id) || ids.has(r.id) ||
      typeof r.name !== 'string' || !r.name.trim() || r.name.length > 200 ||
      typeof r.description !== 'string' || r.description.length > 5000 ||
      typeof r.reference !== 'string' || !/^[A-Za-z0-9 _/-]{0,40}$/.test(r.reference)) return true;
    ids.add(r.id);
    return false;
  })) throw Error('Fiches invalides ou identifiants en double.');
  if (!flag) { console.log(rows.length + ' fiches validées, aucune modification.'); return; }
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < rows.length; i += 200) {
      const batch = rows.slice(i, i + 200);
      const result = await client.query(
        "UPDATE china_deal_private.products p SET name=x.name, description=x.description," +
        " source_details=jsonb_set(COALESCE(p.source_details,'{}'::jsonb),'{reference}',to_jsonb(x.reference))," +
        " updated_at=$2 FROM jsonb_to_recordset($1::jsonb) AS x(id text,name text,description text,reference text)" +
        " WHERE p.id=x.id AND p.id LIKE 'pdf-%'", [JSON.stringify(batch), Date.now()]);
      if (result.rowCount !== batch.length) throw Error('Une fiche source est absente.');
    }
    await client.query('COMMIT');
    console.log(rows.length + ' fiches mises à jour.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
