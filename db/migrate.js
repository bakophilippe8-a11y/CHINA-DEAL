require('../env');
const fs = require('node:fs');
const path = require('node:path');
const { createPool } = require('../postgres-accounts');
async function main() {
  const pool = createPool();
  let client;
  try {
    client = await pool.connect();
    const dir = path.join(__dirname, 'migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    await client.query('BEGIN');
    for (const file of files) {
      await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
    }
    await client.query('COMMIT');
    console.log('Migrations appliquées : ' + files.join(', '));
  } catch {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw Error('Migration impossible. Vérifie la connexion privée et les droits du propriétaire.');
  } finally {
    client?.release();
    await pool.end();
  }
}
main().catch(() => { console.error('Migration non effectuée. Vérifie CHINA_DEAL_DATABASE_URL et le certificat TLS.'); process.exitCode = 1; });
