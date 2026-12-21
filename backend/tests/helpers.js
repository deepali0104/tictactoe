/** Test helpers: spin up the real app on a random port with its own database. */
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config/env');

const B = (s) => s.split('').map((c) => (c === '.' ? null : c));

async function startServer({ databasePath = ':memory:', corsOrigins = 'http://localhost:5173' } = {}) {
  const config = loadConfig({ DATABASE_PATH: databasePath, CORS_ORIGINS: corsOrigins, PORT: '0' });
  const app = createApp(config, { silentErrors: true });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(method, path, body, headers = {}) {
    const init = { method, headers: { ...headers } };
    if (body !== undefined) {
      init.headers['Content-Type'] = init.headers['Content-Type'] || 'application/json';
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await fetch(base + path, init);
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* non-JSON */ }
    return { status: res.status, body: json, headers: res.headers };
  }

  const api = {
    get: (p, h) => request('GET', p, undefined, h),
    post: (p, b, h) => request('POST', p, b, h),
    del: (p, h) => request('DELETE', p, undefined, h),
    request,
    async newGame(mode = 'friend') {
      const r = await api.post('/games', { mode });
      return r.body.data.game;
    },
    /** Plays moves alternating X/O starting from the game's current player (friend mode). */
    async play(id, positions) {
      let last;
      for (const position of positions) {
        const g = (await api.get(`/games/${id}`)).body.data.game;
        last = await api.post(`/games/${id}/move`, { position, player: g.currentPlayer });
        if (last.status !== 200) throw new Error(`move ${position} failed: ${JSON.stringify(last.body)}`);
      }
      return last.body.data;
    },
  };

  return {
    api,
    base,
    db: app.locals.db,
    async close() {
      await new Promise((r) => server.close(r));
      app.locals.db.close();
    },
  };
}

module.exports = { startServer, B };
