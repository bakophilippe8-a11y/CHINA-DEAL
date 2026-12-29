const commerce = require('./commerce');
const { randomBytes, createHash } = require('node:crypto');
const { createPostgresAccounts } = require('./postgres-accounts');

const CLIENTS = 'china_deal_private.clients';
const CONFIG = 'china_deal_private.referral_config';
const PRIZES = 'china_deal_private.referral_prizes';
const WINNERS = 'china_deal_private.referral_winners';
const ORDERS = 'china_deal_private.orders';
const EVENTS = 'china_deal_private.order_events';
const ORDER_STATUS = new Set(commerce.ORDER_STEPS.map((s) => s.status).concat('annulee'));

function createCommerceStore(pool) {
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0] || null;

  async function configWith(client, thresholdFallback = commerce.REFERRAL_THRESHOLD) {
    const q = client ? client.query.bind(client) : pool.query.bind(pool);
    const cfg = (await q('SELECT threshold FROM ' + CONFIG + ' WHERE id=1', [])).rows[0];
    const prizes = (await q('SELECT rank,label FROM ' + PRIZES + ' ORDER BY rank', [])).rows;
    return { threshold: cfg?.threshold || thresholdFallback,
      prizes: prizes.length ? prizes : commerce.DEFAULT_PRIZES };
  }

  async function qualifiedWith(client, clientId) {
    const q = client ? client.query.bind(client) : pool.query.bind(pool);
    const row = (await q('SELECT COUNT(*)::int AS n FROM ' + CLIENTS + ' WHERE referred_by=$1', [clientId])).rows[0];
    return Number(row.n);
  }

  async function awardIfEligible(clientId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(728391)');
      const cfg = await configWith(client);
      const count = await qualifiedWith(client, clientId);
      if (count >= cfg.threshold) {
        const winners = Number((await client.query('SELECT COUNT(*)::int AS n FROM ' + WINNERS)).rows[0].n);
        if (winners < commerce.MAX_WINNERS) {
          const rank = winners + 1;
          const prize = cfg.prizes.find((p) => Number(p.rank) === rank) || commerce.DEFAULT_PRIZES[rank - 1];
          await client.query('INSERT INTO ' + WINNERS + ' (client_id, rank, prize_label, awarded_at) ' +
            'VALUES ($1,$2,$3,$4) ON CONFLICT (client_id) DO NOTHING', [clientId, rank, prize.label, Date.now()]);
        }
        await client.query('UPDATE ' + CLIENTS + ' SET qualified_at=COALESCE(qualified_at,$1) WHERE id=$2',
          [Date.now(), clientId]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  function decorateOrder(row, events = []) {
    const current = commerce.stepIndex(row.status);
    return {
      ref: row.order_ref,
      status: row.status,
      totalAmount: row.total_amount == null ? null : Number(row.total_amount),
      estimatedArrival: row.estimated_arrival == null ? null : Number(row.estimated_arrival),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      steps: commerce.ORDER_STEPS.map((step, i) => ({
        status: step.status, label: step.label, description: step.description,
        done: !['annulee','en_attente'].includes(row.status) && i <= current
      })),
      countdown: row.status === 'livree' || row.status === 'annulee'
        ? { state: 'closed', label: row.status === 'livree' ? 'Commande livrée' : 'Commande annulée', detail: '' }
        : commerce.countdown(row.estimated_arrival == null ? null : Number(row.estimated_arrival)),
      events: events.map((e) => ({ status: e.status, note: e.note, createdAt: Number(e.created_at) }))
    };
  }

  async function getOrders(clientId) {
    const rows = (await pool.query('SELECT * FROM ' + ORDERS + ' WHERE client_id=$1 ORDER BY created_at DESC', [clientId])).rows;
    return rows.map((row) => decorateOrder(row));
  }

  async function getOrder(clientId, orderRef) {
    if (typeof orderRef !== 'string' || !/^[A-Z0-9-]{4,40}$/.test(orderRef)) return null;
    const row = await one('SELECT * FROM ' + ORDERS + ' WHERE client_id=$1 AND order_ref=$2', [clientId, orderRef]);
    if (!row) return null;
    const events = (await pool.query('SELECT status,note,created_at FROM ' + EVENTS +
      ' WHERE order_id=$1 ORDER BY created_at,id', [row.id])).rows;
    return { ...decorateOrder(row, events), items: Array.isArray(row.items) ? row.items : [] };
  }

  async function getReferralDashboard(clientId) {
    const cfg = await configWith(null);
    const me = await one('SELECT id, referral_code, qualified_at FROM ' + CLIENTS + ' WHERE id=$1', [clientId]);
    const qualifiedCount = await qualifiedWith(null, clientId);
    const winners = (await pool.query('SELECT client_id, rank, prize_label, awarded_at FROM ' + WINNERS +
      ' ORDER BY rank')).rows;
    const myWinner = winners.find((w) => Number(w.client_id) === Number(clientId)) || null;
    const board = winners.map((w) => ({ rank: Number(w.rank),
      isMe: Number(w.client_id) === Number(clientId), prize: w.prize_label }));
    return {
      code: me?.referral_code || '',
      qualifiedCount,
      threshold: cfg.threshold,
      eligible: qualifiedCount >= cfg.threshold,
      prizes: cfg.prizes.map((p) => ({ rank: Number(p.rank), label: p.label })),
      board,
      myPrize: myWinner ? { rank: Number(myWinner.rank), label: myWinner.prize_label, awardedAt: Number(myWinner.awarded_at) } : null,
      inviteeCount: qualifiedCount
    };
  }

  async function setOrderStatus(orderRef, status, note = '', estimatedArrival = null) {
    if (typeof orderRef !== 'string' || !/^[A-Z0-9-]{4,40}$/.test(orderRef)) return { error: 'ref' };
    if (!ORDER_STATUS.has(status)) return { error: 'status' };
    if (estimatedArrival !== null && (!Number.isSafeInteger(estimatedArrival) || estimatedArrival <= 0))
      return { error: 'arrival' };
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const row = (await client.query('SELECT id,status FROM ' + ORDERS + ' WHERE order_ref=$1 FOR UPDATE', [orderRef])).rows[0];
      if (!row) { await client.query('ROLLBACK'); return { error: 'not_found' }; }
      const sequence = ['en_attente', ...commerce.ORDER_STEPS.map((s) => s.status)];
      const allowed = status === row.status ||
        (status === 'annulee' && !['livree','annulee'].includes(row.status)) ||
        (sequence.indexOf(row.status) >= 0 && sequence.indexOf(status) === sequence.indexOf(row.status) + 1);
      if (!allowed) { await client.query('ROLLBACK'); return { error: 'transition' }; }
      await client.query('UPDATE ' + ORDERS + ' SET status=$1, estimated_arrival=COALESCE($2,estimated_arrival), updated_at=$3 WHERE id=$4',
        [status, estimatedArrival, Date.now(), row.id]);
      if (status !== row.status) await client.query('INSERT INTO ' + EVENTS + ' (order_id,status,note,created_at) VALUES ($1,$2,$3,$4)',
          [row.id, status, String(note).slice(0, 500), Date.now()]);
      await client.query('COMMIT');
      return { ok: true };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  }

  async function createOrder(clientId, items = [], totalAmount = null, estimatedArrival = null) {
    const ref = 'CD-' + Date.now().toString(36).toUpperCase() + '-' + randomBytes(2).toString('hex').toUpperCase();
    const now = Date.now();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const row = (await client.query('INSERT INTO ' + ORDERS +
        ' (order_ref,client_id,status,items,total_amount,estimated_arrival,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$7) RETURNING id',
        [ref, clientId, 'confirmee', JSON.stringify(items), totalAmount, estimatedArrival, now])).rows[0];
      await client.query('INSERT INTO ' + EVENTS + ' (order_id,status,note,created_at) VALUES ($1,$2,$3,$4)',
        [row.id, 'confirmee', 'Commande enregistrée.', now]);
      await client.query('COMMIT');
      return ref;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  }

  async function requestOrder(clientId, input) {
    if (!input || typeof input.requestKey !== 'string' || !/^[a-f0-9]{32}$/.test(input.requestKey) ||
        !Array.isArray(input.items) || !input.items.length || input.items.length > 50) return { error: 'invalid' };
    const items = [];
    const seen = new Set();
    for (const item of input.items) {
      if (!item || !require('./catalogue').validId(item.id) || seen.has(item.id) ||
          !Number.isSafeInteger(item.price) || item.price < 0 ||
          !Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > 99) return { error: 'invalid' };
      seen.add(item.id);
      items.push({ id: item.id, qty: item.qty, price: item.price });
    }
    items.sort((a, b) => a.id.localeCompare(b.id));
    const hash = createHash('sha256').update(JSON.stringify(items)).digest('hex');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize requests for this account, including concurrent retries.
      const account = (await client.query('SELECT phone,city,neighborhood,address FROM ' + CLIENTS +
        ' WHERE id=$1 FOR UPDATE', [clientId])).rows[0];
      const previous = (await client.query('SELECT order_ref,request_hash FROM ' + ORDERS +
        ' WHERE client_id=$1 AND request_key=$2', [clientId,input.requestKey])).rows[0];
      if (previous) {
        await client.query('COMMIT');
        return previous.request_hash === hash ? { ref: previous.order_ref } : { error: 'conflict' };
      }
      if (!account?.phone || !account.city || !account.neighborhood) {
        await client.query('ROLLBACK'); return { error: 'profile' };
      }
      const rows = (await client.query('SELECT id,name,price FROM china_deal_private.products' +
        ' WHERE published=true AND id=ANY($1::text[]) FOR SHARE', [items.map((i) => i.id)])).rows;
      const byId = new Map(rows.map((r) => [r.id,r]));
      if (items.some((i) => !byId.has(i.id) || byId.get(i.id).price == null)) {
        await client.query('ROLLBACK'); return { error: 'unavailable' };
      }
      if (items.some((i) => Number(byId.get(i.id).price) !== i.price)) {
        await client.query('ROLLBACK'); return { error: 'unavailable' };
      }
      const snapshot = items.map((i) => ({ ...i, name: byId.get(i.id).name, price: Number(byId.get(i.id).price) }));
      const total = snapshot.reduce((sum, i) => sum + i.price * i.qty, 0);
      if (!Number.isSafeInteger(total)) { await client.query('ROLLBACK'); return { error: 'invalid' }; }
      const ref = 'CD-' + randomBytes(10).toString('hex').toUpperCase();
      const now = Date.now();
      const address = { phone: account.phone, city: account.city, neighborhood: account.neighborhood, address: account.address };
      const row = (await client.query('INSERT INTO ' + ORDERS +
        ' (order_ref,client_id,status,items,total_amount,created_at,updated_at,request_key,request_hash,delivery_address)' +
        ' VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9) RETURNING id',
        [ref,clientId,'en_attente',JSON.stringify(snapshot),total,now,input.requestKey,hash,JSON.stringify(address)])).rows[0];
      await client.query('INSERT INTO ' + EVENTS + ' (order_id,status,note,created_at) VALUES ($1,$2,$3,$4)',
        [row.id,'en_attente','Demande reçue, en attente de confirmation.',now]);
      await client.query('COMMIT');
      return { ref };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  }

  return { awardIfEligible, getOrders, getOrder, getReferralDashboard, createOrder, requestOrder, setOrderStatus, configWith };
}

function createStores(pool = require('./postgres-accounts').createPool()) {
  const commerceStore = createCommerceStore(pool);
  const accounts = createPostgresAccounts(pool, { onReferral: (sponsorId) => commerceStore.awardIfEligible(sponsorId) });
  accounts.commerce = commerceStore;
  accounts.catalog = require('./postgres-catalogue').createCatalogStore(pool);
  return { accounts, commerce: commerceStore };
}

module.exports = { createCommerceStore, createStores };
