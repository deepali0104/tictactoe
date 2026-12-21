/**
 * Configuration from environment variables (see .env.example).
 * Locally, `npm run dev` / `npm start` load backend/.env via Node's --env-file-if-exists.
 * On Render, variables come from the service settings (render.yaml).
 */
const path = require('node:path');

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');

function parseInt10(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
}

function parseOrigins(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

class ConfigError extends Error {}

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const dbPath = env.DATABASE_PATH || './database/tictactoe.db';

  const config = {
    env: nodeEnv,
    isProduction,
    port: parseInt10(env.PORT, 3000, { max: 65535 }),
    // Render routes traffic to 0.0.0.0:$PORT; locally stay on loopback.
    host: env.HOST || (isProduction ? '0.0.0.0' : '127.0.0.1'),
    // ':memory:' is allowed (tests); relative paths resolve from backend/.
    databasePath: dbPath === ':memory:' ? dbPath : path.resolve(BACKEND_ROOT, dbPath),
    corsOrigins: parseOrigins(env.CORS_ORIGINS || (isProduction ? '' : 'http://localhost:5173,http://127.0.0.1:5173')),
    // Number of proxy hops in front of the app (Render: 1) so req.ip is the real client.
    trustProxy: parseInt10(env.TRUST_PROXY, isProduction ? 1 : 0, { max: 10 }),
    rateLimitPerMinute: parseInt10(env.RATE_LIMIT_PER_MINUTE, 300, { min: 0, max: 100000 }), // 0 disables
    // Unfinished / abandoned games older than this are deleted (completed games are kept).
    staleGameDays: parseInt10(env.STALE_GAME_DAYS, 7, { min: 1, max: 3650 }),
    logRequests: env.LOG_REQUESTS ? env.LOG_REQUESTS === 'true' : isProduction,
    historyMaxLimit: 100,
  };

  const problems = [];
  for (const key of ['port', 'trustProxy', 'rateLimitPerMinute', 'staleGameDays']) {
    if (Number.isNaN(config[key])) problems.push(`${key} has an invalid value`);
  }
  if (isProduction && config.corsOrigins.length === 0) {
    problems.push('CORS_ORIGINS must list the frontend URL(s) in production, e.g. https://tic-tac-toe.onrender.com');
  }
  for (const origin of config.corsOrigins) {
    if (!/^https?:\/\/[^/\s]+$/.test(origin)) problems.push(`CORS_ORIGINS entry "${origin}" is not an origin like https://example.com`);
  }
  if (problems.length) throw new ConfigError(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
  return config;
}

module.exports = { loadConfig, ConfigError, BACKEND_ROOT };
