// Operator-only CLI for recording real orders and tracking steps.
// Requires a private PostgreSQL connection in .env or environment.
require('../env');
const { normalizePhone } = require('../accounts');
const { createStores } = require('../postgres-commerce');

function args() {
  const map = {};
  for (let i = 2; i < process.argv.length; i += 2) {
    map[process.argv[i]] = process.argv[i + 1];
  }
  return map;
}

async function main() {
  const input = args();
  const action = input['--action'];
  const { accounts, commerce } = createStores();
  try {
    if (action === 'create') {
      const phone = normalizePhone(input['--phone']);
      const amount = input['--amount'] === undefined ? null : Number(input['--amount']);
      const arrival = input['--arrival'] ? Date.parse(input['--arrival']) : null;
      if (!phone || (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) ||
          (input['--arrival'] && !Number.isSafeInteger(arrival))) {
        throw Error('Usage : npm run order -- --action create --phone +226XXXXXXXX [--amount 15000] [--arrival 2026-12-31T10:00:00Z]');
      }
      const row = (await accounts.pool.query('SELECT id FROM china_deal_private.clients WHERE phone=$1', [phone])).rows[0];
      if (!row) throw Error('Aucun client trouvé pour ce numéro.');
      const ref = await commerce.createOrder(row.id, [], amount, arrival);
      console.log('Commande créée : ' + ref);
      return;
    }
    if (action === 'update') {
      const arrival = input['--arrival'] ? Date.parse(input['--arrival']) : null;
      if (!input['--ref'] || !input['--status'] || (input['--arrival'] && !Number.isSafeInteger(arrival))) {
        throw Error('Usage : npm run order -- --action update --ref CD-XXXX --status en_transit [--note "..."] [--arrival 2026-12-31T10:00:00Z]');
      }
      const result = await commerce.setOrderStatus(input['--ref'], input['--status'], input['--note'] || '', arrival);
      if (result.error) throw Error('Mise à jour refusée : ' + result.error);
      console.log('Suivi mis à jour pour ' + input['--ref'] + ' : ' + input['--status']);
      return;
    }
    throw Error('Usage : npm run order -- --action create|update ...');
  } finally {
    await accounts.close();
  }
}

if (require.main === module) main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
