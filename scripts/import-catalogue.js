require('../env');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createPool } = require('../postgres-accounts');
const { createCatalogStore, validateEntry } = require('../postgres-catalogue');

async function main() {
  const file = process.argv[2];
  const flags = process.argv.slice(3);
  if (!file || flags.some((f) => f !== '--publish'))
    throw Error('Usage : npm run catalogue:import -- fichier.json [--publish]');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!Array.isArray(data) || !data.length || data.length > 10000) throw Error('Un tableau non vide est requis.');
  const entries = data.map(validateEntry);
  if (entries.some((p) => !p) || new Set(entries.map((p) => p.id)).size !== entries.length)
    throw Error('Références invalides ou identifiants en double. Consultez docs/CATALOGUE.md.');
  for (const entry of entries) {
    if (entry.imagePath) {
      const stat = await fs.stat(path.join(__dirname, '..', entry.imagePath.slice(1)));
      if (!stat.isFile()) throw Error('Visuel absent pour ' + entry.id);
    }
  }
  const pool = createPool();
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const store = createCatalogStore(client);
    for (const entry of entries) await store.save(entry, flags.includes('--publish'));
    await client.query('COMMIT');
    console.log(entries.length + ' référence(s) enregistrée(s) en ' + (flags.includes('--publish') ? 'publication' : 'brouillon') + '.');
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client?.release(); await pool.end(); }
}
main().catch(() => { console.error('Import interrompu. Vérifiez le fichier, les visuels, la connexion et docs/CATALOGUE.md.'); process.exitCode = 1; });
