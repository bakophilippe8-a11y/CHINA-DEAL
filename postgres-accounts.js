const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { randomBytes } = require('node:crypto');
const { validateProfile, normalizePhone, normalizeEmail, resolveIdentifier, validPassword,
  passwordHash, verifyPassword, publicProfile, hashToken, SESSION_MS } = require('./accounts');
const commerce = require('./commerce');

function createPool() {
  const value = process.env.CHINA_DEAL_DATABASE_URL;
  if (!value) throw Error('CHINA_DEAL_DATABASE_URL manquante.');
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw Error('URL PostgreSQL invalide.');
  // pg can replace the explicit TLS options when ssl parameters occur in the URL.
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('ssl')) url.searchParams.delete(key);
  }
  const caFile = process.env.CHINA_DEAL_DATABASE_CA ||
    (url.hostname.endsWith('.pooler.supabase.com') ? 'certs/supabase-prod-ca-2021.crt' : null);
  const ca = caFile ? fs.readFileSync(path.resolve(__dirname, caFile), 'utf8') : undefined;
  return new Pool({ connectionString: url.toString(), max: 5, connectionTimeoutMillis: 10000,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } });
}

// The adapter uses server-side credentials only. No database URL reaches the browser.
function createPostgresAccounts(pool = createPool(), options = {}) {
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0] || null;
  const clients = 'china_deal_private.clients';
  const sessions = 'china_deal_private.sessions';
  const limits = 'china_deal_private.rate_limits';
  async function uniqueCode() {
    for (let i = 0; i < 12; i++) {
      const code = commerce.generateCode(randomBytes(8));
      if (!await one('SELECT 1 FROM ' + clients + ' WHERE referral_code=$1', [code])) return code;
    }
    throw Error('Code de parrainage indisponible.');
  }
  async function issue(id) {
    const now = Date.now();
    await pool.query('DELETE FROM ' + sessions + ' WHERE expires_at <= $1', [now]);
    await pool.query('DELETE FROM ' + limits + ' WHERE window_start < $1', [now - 24 * 60 * 60 * 1000]);
    const token = randomBytes(32).toString('hex');
    await pool.query('INSERT INTO ' + sessions + ' (token_hash, client_id, expires_at) VALUES ($1,$2,$3)',
      [hashToken(token), id, Date.now() + SESSION_MS]);
    return token;
  }
  async function current(token) {
    if (!/^[a-f0-9]{64}$/.test(token || '')) return null;
    return one('SELECT c.* FROM ' + clients + ' c JOIN ' + sessions +
      ' s ON s.client_id=c.id WHERE s.token_hash=$1 AND s.expires_at>$2', [hashToken(token), Date.now()]);
  }
  async function hitLimit(key, windowMs, limit) {
    const now = Date.now();
    const row = await one('INSERT INTO ' + limits + ' AS rl (key, count, window_start) VALUES ($1, 1, $2) ' +
      'ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rl.window_start <= $3 THEN 1 ELSE rl.count + 1 END, ' +
      'window_start = CASE WHEN rl.window_start <= $3 THEN $2 ELSE rl.window_start END RETURNING count',
      [String(key).slice(0, 120), now, now - windowMs]);
    return Number(row.count) > limit;
  }
  return {
    pool, publicProfile, current, hitLimit,
    async register(input, password, referralCode, identifier) {
      const ident = identifier !== undefined ? identifier : input?.identifier;
      const id = resolveIdentifier(ident);
      const p = validateProfile({
        ...input, identifier: undefined,
        email: input?.email || (id?.type === 'email' ? id.value : undefined),
        phone: input?.phone || (id?.type === 'phone' ? id.value : undefined)
      });
      if (!p || !validPassword(password)) return { error: 'invalid' };
      const code = commerce.normalizeCode(referralCode);
      let sponsor = null;
      if (referralCode !== undefined && referralCode !== null && String(referralCode).trim() !== '') {
        if (!code) return { error: 'referral' };
        sponsor = await one('SELECT id FROM ' + clients + ' WHERE referral_code=$1', [code]);
        if (!sponsor) return { error: 'referral' };
      }
      const ownCode = await uniqueCode();
      const hash = await passwordHash(password);
      let row;
      try {
        row = await one('INSERT INTO ' + clients +
          ' (last_name,first_name,phone,email,city,neighborhood,address,password_hash,created_at,referral_code,referred_by) ' +
          'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id',
          [p.lastName, p.firstName, p.phone, p.email, p.city, p.neighborhood, p.address, hash,
            Date.now(), ownCode, sponsor?.id || null]);
      } catch (error) {
        if (error.code === '23505') return { error: 'duplicate' };
        throw error;
      }
      if (sponsor && options.onReferral) await options.onReferral(sponsor.id);
      return { token: await issue(row.id), profile: { ...p, referralCode: ownCode } };
    },
    async login(identifier, password) {
      const id = resolveIdentifier(identifier);
      if (!id || typeof password !== 'string' || password.length > 128) return null;
      const row = id.type === 'email'
        ? await one('SELECT * FROM ' + clients + ' WHERE lower(email)=$1', [id.value])
        : await one('SELECT * FROM ' + clients + ' WHERE phone=$1', [id.value]);
      const valid = await verifyPassword(password, row?.password_hash);
      if (!row || !valid) return null;
      return { token: await issue(row.id), profile: publicProfile(row) };
    },
    async update(token, input) {
      const row = await current(token);
      if (!row) return { error: 'auth' };
      const p = validateProfile(input);
      if (!p) return { error: 'invalid' };
      if (row.google_sub && p.email !== row.email) return { error: 'linked_email' };
      if ((p.phone !== row.phone || p.email !== row.email) && (typeof input.password !== 'string' || input.password.length > 128 ||
          !await verifyPassword(input.password, row.password_hash))) return { error: 'password' };
      try {
        const updated = await one('UPDATE ' + clients +
          ' SET last_name=$1,first_name=$2,phone=$3,email=$4,city=$5,neighborhood=$6,address=$7 WHERE id=$8 RETURNING *',
          [p.lastName, p.firstName, p.phone, p.email, p.city, p.neighborhood, p.address, row.id]);
        return { profile: publicProfile(updated) };
      } catch (error) {
        if (error.code === '23505') return { error: 'duplicate' };
        throw error;
      }
    },
    async saveOAuthState(state, codeVerifier, sponsorId = null) {
      await pool.query('DELETE FROM china_deal_private.oauth_states WHERE expires_at <= $1', [Date.now()]);
      await pool.query('INSERT INTO china_deal_private.oauth_states (state_hash,code_verifier,referral_by,expires_at) VALUES ($1,$2,$3,$4)',
        [hashToken(state), codeVerifier, sponsorId, Date.now() + 10 * 60 * 1000]);
    },
    async consumeOAuthState(state) {
      if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(state)) return null;
      const row = await one('DELETE FROM china_deal_private.oauth_states WHERE state_hash=$1 AND expires_at>$2 RETURNING code_verifier,referral_by',
        [hashToken(state), Date.now()]);
      return row || null;
    },
    async googleLogin(google) {
      const sub = typeof google.sub === 'string' && /^[0-9A-Za-z_-]{6,128}$/.test(google.sub) ? google.sub : null;
      const email = normalizeEmail(google.email);
      if (!sub || !email || google.email_verified !== true) return { error: 'invalid' };
      const existing = await one('SELECT * FROM ' + clients + ' WHERE google_sub=$1', [sub]);
      if (existing) {
        return { token: await issue(existing.id), profile: publicProfile(existing) };
      }
      // An email match alone cannot prove ownership of the existing password account.
      if (await one('SELECT id FROM ' + clients + ' WHERE lower(email)=$1', [email])) return { error: 'link_required' };
      const code = commerce.normalizeCode(google.referralCode);
      let sponsor = null;
      if (code) sponsor = await one('SELECT id FROM ' + clients + ' WHERE referral_code=$1', [code]);
      const ownCode = await uniqueCode();
      const hash = await passwordHash(randomBytes(32).toString('hex'));
      const firstName = (typeof google.given_name === 'string' ? google.given_name : '').trim().slice(0, 100) || email.split('@')[0];
      const lastName = (typeof google.family_name === 'string' ? google.family_name : '').trim().slice(0, 100) || 'Client';
      const row = await one('INSERT INTO ' + clients +
        ' (last_name,first_name,email,google_sub,password_hash,city,neighborhood,address,created_at,referral_code,referred_by) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id',
        [lastName, firstName, email, sub, hash, '', '', '', Date.now(), ownCode, sponsor?.id || null]);
      if (sponsor && options.onReferral) await options.onReferral(sponsor.id);
      const created = await one('SELECT * FROM ' + clients + ' WHERE id=$1', [row.id]);
      return { token: await issue(row.id), profile: publicProfile(created) };
    },
    async logout(token) {
      if (/^[a-f0-9]{64}$/.test(token || '')) await pool.query('DELETE FROM ' + sessions + ' WHERE token_hash=$1', [hashToken(token)]);
    },
    async listClients() {
      return (await pool.query('SELECT last_name AS nom, first_name AS prenom, phone AS telephone, city AS ville, neighborhood AS quartier, address AS adresse FROM ' + clients + ' ORDER BY id')).rows;
    },
    close() { return pool.end(); }
  };
}
module.exports = { createPool, createPostgresAccounts };
