// Configuration locale du secret serveur. Aucun mot de passe n’est affiché ou envoyé à Git.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const readline = require('node:readline');
const { Writable } = require('node:stream');
const { createPool } = require('../postgres-accounts');
const envFile = path.join(__dirname, '..', '.env');

function connectionUrl(password,
  project = process.env.CHINA_DEAL_SUPABASE_PROJECT,
  host = process.env.CHINA_DEAL_SUPABASE_HOST) {
  if (typeof password !== 'string' || !password.length || /[\r\n]/.test(password)) throw Error('Mot de passe invalide.');
  if (!project || !/^[a-z0-9]+$/.test(project)) throw Error('CHINA_DEAL_SUPABASE_PROJECT est requis.');
  if (!host || !/^[a-z0-9.-]+$/.test(host)) throw Error('CHINA_DEAL_SUPABASE_HOST est requis.');
  const encoded = encodeURIComponent(password).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return 'postgresql://postgres.' + project + ':' + encoded + '@' + host + ':5432/postgres';
}

function replaceConnection(content, url) {
  const lines = content.split(/\r?\n/).filter((line) => !/^\s*CHINA_DEAL_DATABASE_URL\s*=/.test(line));
  return lines.join('\n').trimEnd() + '\nCHINA_DEAL_DATABASE_URL=' + url + '\n';
}

function readPassword() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw Error('Un terminal interactif est nécessaire.');
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = readline.createInterface({ input: process.stdin, output: muted, terminal: true });
  process.stderr.write('Mot de passe PostgreSQL Supabase (saisie masquée) : ');
  return new Promise((resolve, reject) => {
    let answered = false;
    rl.once('line', (line) => { answered = true; rl.close(); process.stderr.write('\n'); resolve(line); });
    rl.once('close', () => { if (!answered) { process.stderr.write('\n'); reject(Error('Annulé.')); } });
  });
}

async function verifyConnection() {
  const pool = createPool();
  try {
    const result = await pool.query(`SELECT c.relname, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='china_deal_private'
      AND c.relname IN ('clients','sessions','rate_limits') AND c.relkind='r'`);
    if (result.rows.length !== 3 || !result.rows.every((row) => row.relrowsecurity)) throw Error('Schéma incomplet.');
    await pool.query('SELECT 1 FROM china_deal_private.clients LIMIT 0');
    await pool.query('SELECT 1 FROM china_deal_private.sessions LIMIT 0');
    await pool.query('SELECT 1 FROM china_deal_private.rate_limits LIMIT 0');
  } finally { await pool.end(); }
}

async function main() {
  require('../env');
  if (process.argv.includes('--check')) {
    await verifyConnection();
    console.log('Connexion Supabase et tables privées vérifiées.');
    return;
  }
  const original = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
  const project = process.env.CHINA_DEAL_SUPABASE_PROJECT;
  const host = process.env.CHINA_DEAL_SUPABASE_HOST;
  if (!project || !/^[a-z0-9]+$/.test(project)) throw Error('CHINA_DEAL_SUPABASE_PROJECT est requis.');
  if (!host || !/^[a-z0-9.-]+$/.test(host)) throw Error('CHINA_DEAL_SUPABASE_HOST est requis.');
  process.stderr.write('Projet CHINA DEAL ' + project + '\n');
  const url = connectionUrl(await readPassword(), project, host);
  process.env.CHINA_DEAL_DATABASE_URL = url;
  await verifyConnection();
  const current = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
  if (current !== original) throw Error('Le fichier de configuration a changé.');
  const temp = envFile + '.setup-' + randomBytes(8).toString('hex');
  try {
    fs.writeFileSync(temp, replaceConnection(original, url), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, envFile);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  console.log('Connexion vérifiée et configuration privée enregistrée. Redémarre le serveur.');
}

if (require.main === module) main().catch(() => {
  console.error('Connexion non enregistrée ou indisponible. Vérifie le mot de passe, le réseau et le certificat Supabase.');
  process.exitCode = 1;
});
module.exports = { connectionUrl, replaceConnection };
