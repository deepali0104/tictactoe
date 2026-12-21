/**
 * Tiny static file server for local play (no dependencies).
 *   npm start            -> http://localhost:5173/
 *   PORT=8080 npm start  -> custom port
 * Serves only files inside stitch_monochrome_tic_tac_toe/, bound to localhost.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'stitch_monochrome_tic_tac_toe');
const PORT = Number(process.env.PORT) || 5173;
const HOST = '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, `http://${HOST}`).pathname);
  } catch (e) {
    return send(res, 400, 'Bad request');
  }
  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(302, { Location: '/main_dashboard/code.html' });
    return res.end();
  }
  const file = path.resolve(ROOT, '.' + pathname);
  // Block path traversal outside ROOT.
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden');

  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Tic Tac Toe running at http://localhost:${PORT}/`);
});
