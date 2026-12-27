// Base PostgreSQL éphémère en mémoire, réservée aux tests. Aucune connexion au projet réel.
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createPostgresAccounts } = require('../postgres-accounts');
async function createTestStore() {
  const db = new PGlite();
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    const dir = path.join(__dirname, '../db/migrations');
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
    }
    return createPostgresAccounts({ query: db.query.bind(db), end: () => db.close() });
  } catch (error) { await db.close(); throw error; }
}
module.exports = { createTestStore };
