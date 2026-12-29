// Base PostgreSQL éphémère en mémoire, réservée aux tests. Aucune connexion au projet réel.
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createPostgresAccounts } = require('../postgres-accounts');
const { createCommerceStore } = require('../postgres-commerce');
async function createTestStore() {
  const db = new PGlite();
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    const dir = path.join(__dirname, '../db/migrations');
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
    }
    const pool = { query: db.query.bind(db), end: () => db.close(),
      connect: async () => ({ query: db.query.bind(db), release() {} }) };
    let commerce;
    const accounts = createPostgresAccounts(pool, { onReferral: (id) => commerce.awardIfEligible(id) });
    commerce = createCommerceStore(pool);
    accounts.commerce = commerce;
    accounts.catalog = require('../postgres-catalogue').createCatalogStore(pool);
    return accounts;
  } catch (error) { await db.close(); throw error; }
}
module.exports = { createTestStore };
