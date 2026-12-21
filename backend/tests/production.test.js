const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig, ConfigError } = require('../src/config/env');
const { createApp } = require('../src/app');
const { startServer } = require('./helpers');

async function listen(app) {
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${server.address().port}/api`, close: () => new Promise((r) => server.close(r)) };
}

test('production config requires CORS_ORIGINS and binds to 0.0.0.0', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), ConfigError);
  const c = loadConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://ttt.onrender.com/', PORT: '10000' });
  assert.equal(c.host, '0.0.0.0');
  assert.equal(c.port, 10000);
  assert.deepEqual(c.corsOrigins, ['https://ttt.onrender.com'], 'trailing slash removed');
  assert.equal(c.trustProxy, 1);
  assert.equal(c.logRequests, true);
});

test('invalid configuration values fail fast with a readable message', () => {
  for (const env of [{ PORT: 'abc' }, { PORT: '70000' }, { CORS_ORIGINS: 'not a url' }, { CORS_ORIGINS: 'https://a.com/path' }, { RATE_LIMIT_PER_MINUTE: '-1' }]) {
    assert.throws(() => loadConfig(env), ConfigError, JSON.stringify(env));
  }
  assert.equal(loadConfig({}).host, '127.0.0.1', 'dev stays on loopback');
});

test('security headers are set on API responses', async () => {
  const srv = await startServer();
  try {
    const r = await srv.api.get('/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(r.headers.get('x-powered-by'), null);
  } finally { await srv.close(); }
});

test('HSTS is sent in production', async () => {
  const config = loadConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://ttt.onrender.com', DATABASE_PATH: ':memory:', LOG_REQUESTS: 'false' });
  const app = createApp(config, { silentErrors: true });
  const s = await listen(app);
  try {
    const r = await fetch(`${s.base}/health`);
    assert.match(r.headers.get('strict-transport-security'), /max-age=31536000/);
  } finally { await s.close(); app.locals.db.close(); }
});

test('rate limiting returns 429 with Retry-After, health check exempt', async () => {
  const config = loadConfig({ DATABASE_PATH: ':memory:', RATE_LIMIT_PER_MINUTE: '5' });
  const app = createApp(config, { silentErrors: true });
  const s = await listen(app);
  try {
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await fetch(`${s.base}/scores`)).status);
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429, 429]);
    const limited = await fetch(`${s.base}/scores`);
    assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await fetch(`${s.base}/health`)).status, 200, 'health is never rate limited');
  } finally { await s.close(); app.locals.db.close(); }
});

test('health check reports 503 when the database is unavailable', async () => {
  const srv = await startServer();
  try {
    srv.db.close();
    const r = await srv.api.get('/health');
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, 'DATABASE_UNAVAILABLE');
  } finally {
    await srv.close().catch(() => {});
  }
});

test('stale unfinished games are purged; completed games and history are kept', async () => {
  const srv = await startServer();
  try {
    const { api, db } = srv;
    const done = await api.newGame('friend');
    await api.play(done.id, [0, 3, 1, 4, 2]);
    const stale = await api.newGame('ai');
    const fresh = await api.newGame('ai');
    const old = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')";
    db.prepare(`UPDATE games SET updated_at = ${old} WHERE id IN (?, ?)`).run(stale.id, done.id);

    const { createGameModel } = require('../src/models/Game');
    const removed = createGameModel(db).deleteStale(7);
    assert.equal(removed, 1);
    assert.equal((await api.get(`/games/${stale.id}`)).status, 404);
    assert.equal((await api.get(`/games/${fresh.id}`)).status, 200);
    assert.equal((await api.get(`/games/${done.id}`)).body.data.game.status, 'completed');
    assert.equal((await api.get('/history')).body.data.total, 1);
  } finally { await srv.close(); }
});
