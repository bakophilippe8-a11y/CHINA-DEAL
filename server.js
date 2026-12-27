// Local development server. Production hosting should supply HTTP security headers.
require('./env');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
function createServer(accountStore) {
const accounts = require('./accounts-api.js').createAccountApi(accountStore);
const root = __dirname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const allowed = new Set(['index.html', 'a-propos.html', 'categorie.html', 'categories.html',
  'connexion.html', 'contact.html', 'faq.html', 'offres.html', 'panier.html', 'produit.html',
  'recherche.html', 'data.js', 'catalogue.js', 'script.js', 'pages.js', 'account-ui.js', 'styles.css',
  'assets/marketplace.svg', 'assets/favicon.svg']);
const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch { res.writeHead(400); res.end(); return; }
  if (pathname.startsWith('/api/')) { accounts.handle(req, res, pathname); return; }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\//, '') || 'index.html'; }
  catch { res.writeHead(400); res.end(); return; }
  if (!allowed.has(name)) { res.writeHead(404); res.end('Not found'); return; }
  fs.readFile(path.join(root, name), (error, content) => {
    if (error) { res.writeHead(500); res.end('Erreur de lecture'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] });
    res.end(req.method === 'HEAD' ? undefined : content);
  });
});
server.on('close', () => accounts.close());
return server;
}
const server = createServer();
module.exports = server;
module.exports.createServer = createServer;
if (require.main === module) {
  const port = Number(process.env.PORT || 4173);
  const production = process.env.NODE_ENV === 'production';
  if (production && (!process.env.CHINA_DEAL_DATABASE_URL ||
      !process.env.CHINA_DEAL_ORIGIN?.startsWith('https://'))) {
    console.error('Configuration de production incomplète : connexion Supabase et origine HTTPS requises.');
    process.exitCode = 1;
  } else {
    const host = process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1');
    server.listen(port, host, () => console.log('CHINA DEAL écoute sur ' + host + ':' + port));
  }
}
