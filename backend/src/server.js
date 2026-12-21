/** Entry point: `npm run dev` (auto-restart on change) or `npm start` (production). */
const { loadConfig, ConfigError } = require('./config/env');
const { createApp } = require('./app');

let config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message); // fail fast with a readable message instead of a stack trace
    process.exit(1);
  }
  throw err;
}

const app = createApp(config);
const { db, gameService } = app.locals;

// Housekeeping: drop unfinished games nobody has touched for STALE_GAME_DAYS.
function purge() {
  try {
    const removed = gameService.purgeStaleGames(config.staleGameDays);
    if (removed) console.log(JSON.stringify({ t: new Date().toISOString(), event: 'purge_stale_games', removed }));
  } catch (err) {
    console.error('Stale game cleanup failed:', err);
  }
}
purge();
setInterval(purge, 6 * 60 * 60 * 1000).unref();

const server = app.listen(config.port, config.host, () => {
  const { port } = server.address();
  const shownHost = config.host === '127.0.0.1' ? 'localhost' : config.host;
  console.log(`Tic Tac Toe API (${config.env}) listening on http://${shownHost}:${port}/api`);
  console.log(`Database: ${config.databasePath}`);
  console.log(`Allowed frontend origins: ${config.corsOrigins.join(', ') || '(none)'}`);
});
// Slightly above typical load-balancer idle timeouts to avoid dropped keep-alive connections.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.requestTimeout = 30_000;

let shuttingDown = false;
function shutdown(signal, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down.`);
  server.close(() => {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); db.close(); } catch (e) { /* already closed */ }
    process.exit(code);
  });
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(code || 1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM')); // Render sends SIGTERM on deploy/restart
process.on('unhandledRejection', (err) => { console.error('Unhandled rejection:', err); shutdown('unhandledRejection', 1); });
process.on('uncaughtException', (err) => { console.error('Uncaught exception:', err); shutdown('uncaughtException', 1); });
