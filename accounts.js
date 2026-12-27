// Server-only account storage. Never serve this file as a public asset.
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const derive = promisify(scrypt);
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

function normalizePhone(value) {
  if (typeof value !== 'string' || value.length > 40 || !/^[+\d\s().-]+$/.test(value)) return null;
  let phone = value.replace(/[\s().-]/g, '');
  if (/^\d{8}$/.test(phone)) phone = '+226' + phone;
  if (/^00226\d{8}$/.test(phone)) phone = '+' + phone.slice(2);
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return null;
  if (phone.startsWith('+226') && !/^\+226\d{8}$/.test(phone)) return null;
  return phone;
}
function validateProfile(input) {
  if (!input || typeof input !== 'object') return null;
  const clean = (key, max) => typeof input[key] === 'string' && input[key].trim().length <= max &&
    !/[\u0000-\u001f\u007f]/.test(input[key]) ? input[key].trim() : null;
  const lastName = clean('lastName', 100);
  const firstName = clean('firstName', 100);
  const city = clean('city', 120);
  const neighborhood = clean('neighborhood', 120);
  const address = input.address == null ? '' : clean('address', 300);
  const phone = normalizePhone(input.phone);
  return lastName && firstName && city && neighborhood && address !== null && phone
    ? { lastName, firstName, phone, city, neighborhood, address } : null;
}
function validPassword(value) {
  return typeof value === 'string' && value.length >= 10 && value.length <= 128;
}
async function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64);
  return salt + ':' + key.toString('hex');
}
async function verifyPassword(password, stored) {
  const [salt, hex] = (stored || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
  const expected = Buffer.from(hex, 'hex');
  const actual = await derive(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function publicProfile(row) {
  if (!row) return null;
  return { lastName: row.last_name, firstName: row.first_name, phone: row.phone, city: row.city,
    neighborhood: row.neighborhood || '', address: row.address };
}
function createAccounts(directory) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(directory, 'china-deal.sqlite'));
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY, last_name TEXT NOT NULL, first_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE, city TEXT NOT NULL, neighborhood TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
  `);
  // Existing local installations retain their accounts when upgrading.
  if (!db.prepare('PRAGMA table_info(clients)').all().some((column) => column.name === 'neighborhood')) {
    db.exec("ALTER TABLE clients ADD COLUMN neighborhood TEXT NOT NULL DEFAULT ''");
  }
  const byPhone = db.prepare('SELECT * FROM clients WHERE phone = ?');
  const byId = db.prepare('SELECT * FROM clients WHERE id = ?');
  const insert = db.prepare('INSERT INTO clients (last_name, first_name, phone, city, neighborhood, address, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const update = db.prepare('UPDATE clients SET last_name = ?, first_name = ?, phone = ?, city = ?, neighborhood = ?, address = ? WHERE id = ?');
  const session = db.prepare('SELECT clients.* FROM sessions JOIN clients ON clients.id = sessions.client_id WHERE token_hash = ? AND expires_at > ?');
  const addSession = db.prepare('INSERT INTO sessions (token_hash, client_id, expires_at) VALUES (?, ?, ?)');
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  function issue(id) {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    addSession.run(hashToken(token), id, Date.now() + SESSION_MS);
    return token;
  }
  return {
    async register(profile, password) {
      const p = validateProfile(profile);
      if (!p || !validPassword(password)) return { error: 'invalid' };
      const hash = await passwordHash(password);
      if (byPhone.get(p.phone)) return { error: 'duplicate' };
      const result = insert.run(p.lastName, p.firstName, p.phone, p.city, p.neighborhood, p.address, hash, Date.now());
      return { token: issue(result.lastInsertRowid), profile: p };
    },
    async login(phone, password) {
      const normalized = normalizePhone(phone);
      if (!normalized || typeof password !== 'string' || password.length > 128) return null;
      const row = byPhone.get(normalized);
      if (!await verifyPassword(password, row?.password_hash) || !row) return null;
      return { token: issue(row.id), profile: publicProfile(row) };
    },
    current(token) {
      if (!/^[a-f0-9]{64}$/.test(token || '')) return null;
      return session.get(hashToken(token), Date.now()) || null;
    },
    async update(token, input) {
      const row = this.current(token);
      if (!row) return { error: 'auth' };
      const p = validateProfile(input);
      if (!p) return { error: 'invalid' };
      if (p.phone !== row.phone && (typeof input.password !== 'string' || input.password.length > 128 ||
          !await verifyPassword(input.password, row.password_hash))) return { error: 'password' };
      const other = byPhone.get(p.phone);
      if (other && other.id !== row.id) return { error: 'duplicate' };
      update.run(p.lastName, p.firstName, p.phone, p.city, p.neighborhood, p.address, row.id);
      return { profile: publicProfile(byId.get(row.id)) };
    },
    logout(token) { if (/^[a-f0-9]{64}$/.test(token || '')) removeSession.run(hashToken(token)); },
    publicProfile,
    close() { db.close(); }
  };
}
module.exports = { createAccounts, normalizePhone, validateProfile, validPassword, SESSION_MS,
  passwordHash, verifyPassword, publicProfile, hashToken };
