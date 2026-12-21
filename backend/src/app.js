/**
 * Builds the Express app with its dependencies wired together.
 * Kept separate from server.js so tests can create an app on an in-memory database.
 */
const express = require('express');
const cors = require('cors');
const { openDatabase } = require('./config/database');
const { createGameModel } = require('./models/Game');
const { createScoreModel } = require('./models/Score');
const { createHistoryModel } = require('./models/History');
const { createScoreService } = require('./services/scoreService');
const { createGameService } = require('./services/gameService');
const ai = require('./services/aiService');
const { createGameController } = require('./controllers/gameController');
const { createGameRoutes } = require('./routes/gameRoutes');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { createRateLimiter } = require('./middleware/rateLimit');
const { requestLogger } = require('./middleware/requestLogger');

function createApp(config, { db = openDatabase(config.databasePath), silentErrors = false } = {}) {
  const games = createGameModel(db);
  const scores = createScoreModel(db);
  const history = createHistoryModel(db);
  const scoreService = createScoreService({ db, scores, history });
  const gameService = createGameService({ db, games, scoreService, ai });
  const controller = createGameController({ gameService, scoreService, config, db });

  const app = express();
  app.disable('x-powered-by');
  app.set('silentErrors', silentErrors);
  app.set('trust proxy', config.trustProxy); // Render's load balancer = 1 hop

  if (config.logRequests) app.use(requestLogger);

  // Security headers for a JSON-only API.
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'no-referrer');
    res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.set('Cache-Control', 'no-store');
    if (config.isProduction) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  // CORS: only the configured frontend origins may call the API from a browser.
  // Requests without an Origin header (curl, health checks) are not CORS requests.
  const allowed = new Set(config.corsOrigins);
  app.use(cors({
    origin(origin, cb) { cb(null, !origin || allowed.has(origin)); },
    methods: ['GET', 'POST', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  }));

  app.use(createRateLimiter({
    limitPerMinute: config.rateLimitPerMinute,
    skip: (req) => req.path === '/api/health' || req.method === 'OPTIONS',
  }));

  app.use(express.json({ limit: '10kb' }));
  app.use('/api', createGameRoutes(controller));
  app.use(notFoundHandler);
  app.use(errorHandler);

  app.locals.db = db;
  app.locals.gameService = gameService;
  return app;
}

module.exports = { createApp };
