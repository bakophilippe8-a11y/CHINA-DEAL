// Local development server. Production hosting should supply HTTP security headers.
require('./env');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
function createServer(accountStore) {
const accounts = require('./accounts-api.js').createAccountApi(accountStore);
const root = __dirname;
const configuredOrigin = process.env.CHINA_DEAL_ORIGIN ? new URL(process.env.CHINA_DEAL_ORIGIN).origin : null;
const secureOrigin = Boolean(configuredOrigin?.startsWith('https://'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif' };
const allowed = new Set(['index.html', 'a-propos.html', 'categorie.html', 'categories.html',
  'compte.html', 'connexion.html', 'inscription.html', 'mot-de-passe-oublie.html',
  'contact.html', 'faq.html', 'offres.html', 'panier.html',
  'produit.html', 'recherche.html', 'data.js', 'commerce.js', 'catalogue.js', 'script.js',
  'pages.js', 'auth-pages.js', 'compte-ui.js', 'styles.css',
  'assets/marketplace.svg', 'assets/favicon.svg']);
const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  if (secureOrigin) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch { res.writeHead(400); res.end(); return; }
  if (pathname.startsWith('/api/')) { accounts.handle(req, res, pathname); return; }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  const host = req.headers.host || '';
  const origin = configuredOrigin || (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    ? 'http://' + host : 'http://127.0.0.1:' + (process.env.PORT || 4173));
  if (pathname === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': types['.txt'], 'Cache-Control': 'public, max-age=3600' });
    res.end(req.method === 'HEAD' ? undefined :
      'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ' + origin + '/sitemap.xml\n');
    return;
  }
  if (pathname === '/sitemap.xml') {
    const pages = [...allowed].filter((name) => name.endsWith('.html')).sort();
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      pages.map((name) => '  <url><loc>' + origin + '/' + (name === 'index.html' ? '' : name) + '</loc></url>').join('\n') +
      '\n</urlset>\n';
    res.writeHead(200, { 'Content-Type': types['.xml'], 'Cache-Control': 'public, max-age=3600' });
    res.end(req.method === 'HEAD' ? undefined : xml);
    return;
  }
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\//, '') || 'index.html'; }
  catch { res.writeHead(400); res.end(); return; }
  if (!allowed.has(name) && !/^assets\/catalogue\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif)$/.test(name)) {
    res.writeHead(404); res.end('Not found'); return;
  }
  const production = process.env.NODE_ENV === 'production';
  fs.readFile(path.join(root, name), (error, content) => {
    if (error) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(name)],
      'Cache-Control': !production || name.endsWith('.html') ? 'no-cache' : 'public, max-age=300' });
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
