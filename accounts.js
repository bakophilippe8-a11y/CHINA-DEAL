// Server-only account storage. Never serve this file as a public asset.
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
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
function normalizeEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const clean = value.trim().toLowerCase();
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(clean)
    ? clean : null;
}
function resolveIdentifier(value) {
  if (typeof value !== 'string') return null;
  const email = normalizeEmail(value);
  if (email) return { type: 'email', value: email };
  const phone = normalizePhone(value);
  if (phone) return { type: 'phone', value: phone };
  return null;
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
  const phone = input.phone === undefined || input.phone === null || input.phone === '' ? null : normalizePhone(input.phone);
  if (input.phone && !phone) return null;
  const email = input.email === undefined || input.email === null || input.email === '' ? null : normalizeEmail(input.email);
  if (input.email && !email) return null;
  if (!phone && !email) return null;
  return lastName && firstName && city && neighborhood && address !== null
    ? { lastName, firstName, phone, email, city, neighborhood, address } : null;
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
  return { lastName: row.last_name, firstName: row.first_name, phone: row.phone || '',
    email: row.email || '', city: row.city, neighborhood: row.neighborhood || '',
    address: row.address, referralCode: row.referral_code || '' };
}
module.exports = { normalizePhone, normalizeEmail, resolveIdentifier, validateProfile, validPassword, SESSION_MS,
  passwordHash, verifyPassword, publicProfile, hashToken };
