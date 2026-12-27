// Commande réservée à un opérateur disposant de la connexion PostgreSQL privée.
require('./env');
async function main() {
  const store = require('./postgres-accounts').createPostgresAccounts();
  try {
    const rows = await store.listClients();
    if (rows.length) console.table(rows);
    else console.log('Aucun client inscrit.');
  } finally { await store.close(); }
}
main().catch(() => {
  console.error('Impossible de consulter les comptes. Vérifie la connexion privée Supabase.');
  process.exitCode = 1;
});
