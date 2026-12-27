// Local operator command. Access requires filesystem access to the database.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const file = path.join(process.env.CHINA_DEAL_DATA_DIR || path.join(__dirname, '.local-data'), 'china-deal.sqlite');
if (!fs.existsSync(file)) {
  console.log('Aucune base de comptes locale pour le moment.');
} else {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const clients = db.prepare('SELECT last_name AS nom, first_name AS prenom, phone AS telephone, city AS ville, address AS adresse FROM clients ORDER BY id').all();
    if (clients.length) console.table(clients);
    else console.log('Aucun client inscrit.');
  } finally { db.close(); }
}
