/**
 * Production build: frontend/ -> frontend/dist/
 *
 *   $env:API_BASE_URL='https://<your-api>.onrender.com/api'; npm run build
 *
 * - Compiles Tailwind with the Stitch theme into one minified CSS file (no CDN script at runtime).
 * - Writes API_BASE_URL into js/config.js.
 * - Adds a Content-Security-Policy <meta> allowing only this site, Google Fonts and the API.
 * - Adds ?v=<content hash> to local CSS/JS so browsers pick up new versions after a deploy.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PAGES = ['index.html', 'game.html', 'results.html'];
const JS_FILES = ['config.js', 'api.js', 'ui.js', 'dashboard.js', 'game.js', 'results.js'];

function fail(msg) {
  console.error(`Build failed: ${msg}`);
  process.exit(1);
}

/* ---------- API URL ---------- */
// API_BASE_URL env var wins; otherwise use PRODUCTION_API_BASE_URL from js/config.js (single source).
const configSrc = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');
const defaultMatch = configSrc.match(/const PRODUCTION_API_BASE_URL = '([^']+)';/);
const apiBaseUrl = (process.env.API_BASE_URL || (defaultMatch && defaultMatch[1]) || '').trim().replace(/\/+$/, '');
let apiOrigin;
try {
  const u = new URL(apiBaseUrl);
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('must use https');
  if (u.search || u.hash) throw new Error('must not contain ? or #');
  apiOrigin = u.origin;
} catch (e) {
  fail(`API_BASE_URL must be the full backend API URL, e.g. https://tic-tac-toe-api.onrender.com/api (got "${apiBaseUrl}"): ${e.message}`);
}

/* ---------- Clean ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
for (const d of ['css', 'js', 'assets']) fs.mkdirSync(path.join(DIST, d), { recursive: true });

/* ---------- Tailwind ---------- */
const cli = require.resolve('tailwindcss/lib/cli.js');
const tw = spawnSync(process.execPath, [cli, '-c', 'tailwind.config.cjs', '-i', 'css/tailwind.input.css', '-o', 'dist/css/tailwind.css', '--minify'], {
  cwd: ROOT, encoding: 'utf8',
});
if (tw.status !== 0) fail(`tailwind exited with ${tw.status}\n${tw.stderr}`);

/* ---------- Copy assets, CSS, JS ---------- */
for (const f of fs.readdirSync(path.join(ROOT, 'assets'))) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, 'assets', f));
fs.copyFileSync(path.join(ROOT, 'css', 'app.css'), path.join(DIST, 'css', 'app.css'));

const marker = /\/\* build:API_BASE_URL \*\/[^\n]*,\n/;
for (const f of JS_FILES) {
  let src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  if (f === 'config.js') {
    if (!marker.test(src)) fail('js/config.js is missing the build:API_BASE_URL marker');
    src = src.replace(marker, `${JSON.stringify(apiBaseUrl)},\n`);
  }
  fs.writeFileSync(path.join(DIST, 'js', f), src);
}

/* ---------- HTML ---------- */
const hashOf = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, rel))).digest('hex').slice(0, 10);
const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  `connect-src ${apiOrigin}`,
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

for (const page of PAGES) {
  let html = fs.readFileSync(path.join(ROOT, page), 'utf8').replace(/\r\n/g, '\n');
  const before = html;
  html = html.replace(/ *<script src="https:\/\/cdn\.tailwindcss\.com[^"]*"><\/script>\n/, '');
  html = html.replace(/ *<script src="js\/tailwind\.config\.js"><\/script>\n/, '');
  if (html === before || /cdn\.tailwindcss|tailwind\.config/.test(html)) fail(`${page}: could not remove the Tailwind CDN scripts`);

  html = html.replace('<link rel="stylesheet" href="css/app.css">', '<link rel="stylesheet" href="css/tailwind.css">\n  <link rel="stylesheet" href="css/app.css">');
  html = html.replace('<meta charset="UTF-8">', `<meta charset="UTF-8">\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`);
  // Cache-busting for local assets.
  html = html.replace(/(href|src)="((?:css|js|assets)\/[^"?]+)"/g, (m, attr, rel) => `${attr}="${rel}?v=${hashOf(rel)}"`);
  if (/<script>(?!<\/script>)/.test(html) || / on[a-z]+="/.test(html)) fail(`${page}: inline scripts/handlers would be blocked by the CSP`);
  fs.writeFileSync(path.join(DIST, page), html);
}

const size = (rel) => `${(fs.statSync(path.join(DIST, rel)).size / 1024).toFixed(1)} KB`;
console.log(`Built ${path.relative(process.cwd(), DIST) || 'dist'}/ for API ${apiBaseUrl}`);
console.log(`  css/tailwind.css ${size('css/tailwind.css')}`);
