/**
 * HTTP layer: validate input, call a service, send { success: true, data }.
 * Errors propagate to middleware/errorHandler.js (Express 5 forwards thrown errors).
 */
const validate = require('../middleware/validate');

function createGameController({ gameService, scoreService, config, db }) {
  const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

  return {
    /** Used by Render's health check: 503 if the database is unreachable. */
    health(req, res) {
      try {
        db.prepare('SELECT 1').get();
      } catch (err) {
        return res.status(503).json({ success: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'Database is not reachable.' } });
      }
      ok(res, { status: 'ok', uptimeSeconds: Math.round(process.uptime()), timestamp: new Date().toISOString() });
    },

    createGame(req, res) {
      const { mode } = validate.createGameBody(req);
      const game = gameService.createGame(mode);
      res.location(`/api/games/${game.id}`);
      ok(res, { game }, 201);
    },

    getGame(req, res) {
      ok(res, { game: gameService.getGame(validate.gameId(req)) });
    },

    makeMove(req, res) {
      const id = validate.gameId(req);
      const move = validate.moveBody(req);
      ok(res, gameService.makeMove(id, move));
    },

    restartGame(req, res) {
      const game = gameService.restartGame(validate.gameId(req));
      res.location(`/api/games/${game.id}`);
      ok(res, { game }, 201);
    },

    getScores(req, res) {
      const mode = validate.mode(req.query.mode, { required: false });
      ok(res, { scores: scoreService.getScores(mode) });
    },

    resetScores(req, res) {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const mode = validate.mode(body.mode, { required: false });
      ok(res, { scores: scoreService.resetScores(mode) });
    },

    getHistory(req, res) {
      const query = validate.historyQuery(req, config.historyMaxLimit);
      const { items, total } = scoreService.getHistory(query);
      ok(res, { history: items, total, limit: query.limit, offset: query.offset });
    },

    clearHistory(req, res) {
      ok(res, scoreService.clearHistory());
    },
  };
}

module.exports = { createGameController };
