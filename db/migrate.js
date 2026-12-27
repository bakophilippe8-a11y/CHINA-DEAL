require('../env');
const fs = require('node:fs');
const path = require('node:path');
const { createPool } = require('../postgres-accounts');
async function main() {
  const pool = createPool();
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query(fs.readFileSync(path.join(__dirname, 'migrations/001_accounts.sql'), 'utf8'));
    await client.query('COMMIT');
    console.log('Migration des comptes appliquée.');
  } catch {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw Error('Migration impossible. Vérifie la connexion privée et les droits du propriétaire.');
  } finally {
    client?.release();
    await pool.end();
  }
}
main().catch(() => { console.error('Migration non effectuée. Vérifie CHINA_DEAL_DATABASE_URL et le certificat TLS.'); process.exitCode = 1; });
