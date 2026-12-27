// Local operator command. Never expose this command through a public HTTP route.
require('./env');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
async function main() {
  let rows;
  if (process.env.CHINA_DEAL_DATABASE_URL) {
    const store = require('./postgres-accounts').createPostgresAccounts();
    try { rows = await store.listClients(); } finally { await store.close(); }
  } else {
    const file = path.join(process.env.CHINA_DEAL_DATA_DIR || path.join(__dirname, '.local-data'), 'china-deal.sqlite');
    if (!fs.existsSync(file)) { console.log('Aucune base de comptes locale pour le moment.'); return; }
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const columns = db.prepare('PRAGMA table_info(clients)').all();
      const neighborhood = columns.some((column) => column.name === 'neighborhood') ? 'neighborhood' : "''";
      rows = db.prepare('SELECT last_name AS nom, first_name AS prenom, phone AS telephone, city AS ville, ' +
        neighborhood + ' AS quartier, address AS adresse FROM clients ORDER BY id').all();
    } finally { db.close(); }
  }
  if (rows.length) console.table(rows);
  else console.log('Aucun client inscrit.');
}
main().catch(() => { console.error('Impossible de consulter les comptes. Vérifie la configuration privée.'); process.exitCode = 1; });
