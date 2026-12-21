/**
 * Static server for local development (no dependencies).
 *   cd frontend; npm start             -> serves frontend/ at http://localhost:5173/
 *   npm run preview                    -> serves the production build in dist/
 *   $env:PORT=8080; npm start          -> custom port
 * Bound to localhost; only page/asset files are served.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const SRC_ROOT = path.resolve(__dirname, '..');
const DIST_ROOT = path.join(SRC_ROOT, 'dist');
const ALLOWED_TOP = new Set(['index.html', 'game.html', 'results.html', 'css', 'js', 'assets']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

function createServer({ root = SRC_ROOT } = {}) {
  return http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (e) { res.writeHead(400); return res.end('Bad request'); }
    if (pathname === '/') pathname = '/index.html';
    const file = path.resolve(root, '.' + pathname);
    const top = path.relative(root, file).split(path.sep)[0];
    // Stay inside the root and never serve tooling files (package.json, scripts, tests, node_modules…).
    if (!file.startsWith(root + path.sep) || !ALLOWED_TOP.has(top)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      fs.createReadStream(file).pipe(res);
    });
  });
}

if (require.main === module) {
  const useDist = process.argv.includes('--dist');
  const root = useDist ? DIST_ROOT : SRC_ROOT;
  if (useDist && !fs.existsSync(path.join(DIST_ROOT, 'index.html'))) {
    console.error('No build found. Run: $env:API_BASE_URL="http://localhost:3000/api"; npm run build');
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 5173;
  createServer({ root }).listen(port, 'localhost', () => {
    console.log(`Frontend (${useDist ? 'production build' : 'source'}) at http://localhost:${port}/`);
    if (!useDist) console.log('API base URL is set in js/config.js (default http://localhost:3000/api).');
  });
}

module.exports = { createServer, SRC_ROOT, DIST_ROOT };
