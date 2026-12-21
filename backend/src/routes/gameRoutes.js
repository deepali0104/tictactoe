/** REST routes. All mounted under /api by app.js. */
const express = require('express');

function createGameRoutes(controller) {
  const router = express.Router();

  router.get('/health', controller.health);

  router.post('/games', controller.createGame);
  router.get('/games/:id', controller.getGame);
  router.post('/games/:id/move', controller.makeMove);
  router.post('/games/:id/restart', controller.restartGame);

  router.get('/scores', controller.getScores);
  router.post('/scores/reset', controller.resetScores);

  router.get('/history', controller.getHistory);
  router.delete('/history', controller.clearHistory);

  return router;
}

module.exports = { createGameRoutes };
