const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer } = require('./helpers');
const board = require('../src/utils/board');

let srv;
let api;
test.beforeEach(async () => { srv = await startServer(); api = srv.api; });
test.afterEach(async () => { await srv.close(); });

const EMPTY = Array(9).fill(null);
const scoresOf = async (mode) => (await api.get(`/scores?mode=${mode}`)).body.data.scores;

/* ---------- Health & creation ---------- */

test('GET /api/health', async () => {
  const r = await api.get('/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.data.status, 'ok');
});

test('POST /api/games creates an empty game with X to move', async () => {
  for (const mode of ['friend', 'ai']) {
    const r = await api.post('/games', { mode });
    assert.equal(r.status, 201);
    const g = r.body.data.game;
    assert.match(g.id, /^[0-9a-f-]{36}$/);
    assert.equal(r.headers.get('location'), `/api/games/${g.id}`);
    assert.equal(g.mode, mode);
    assert.deepEqual(g.board, EMPTY);
    assert.equal(g.currentPlayer, 'X');
    assert.equal(g.status, 'in_progress');
    assert.equal(g.winner, null);
    assert.equal(g.moveCount, 0);
  }
});

test('POST /api/games rejects missing or invalid mode', async () => {
  for (const body of [{}, { mode: 'chess' }, { mode: 1 }, '[]']) {
    const r = await api.post('/games', body);
    assert.equal(r.status, 400);
    assert.equal(r.body.success, false);
    assert.equal(r.body.error.code, 'INVALID_MODE');
  }
});

test('GET /api/games/:id returns the game; 404 and 400 for bad ids', async () => {
  const g = await api.newGame();
  const r = await api.get(`/games/${g.id}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.game.id, g.id);

  const missing = await api.get('/games/00000000-0000-4000-8000-000000000000');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'GAME_NOT_FOUND');

  for (const bad of ['123', 'not-a-uuid', "1' OR '1'='1"]) {
    const r2 = await api.get(`/games/${encodeURIComponent(bad)}`);
    assert.equal(r2.status, 400);
    assert.equal(r2.body.error.code, 'INVALID_GAME_ID');
  }
});

/* ---------- Moves ---------- */

test('valid moves update the board and switch turns', async () => {
  const g = await api.newGame('friend');
  let r = await api.post(`/games/${g.id}/move`, { position: 4, player: 'X' });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.game.board[4], 'X');
  assert.equal(r.body.data.game.currentPlayer, 'O');
  assert.deepEqual(r.body.data.moves, [{ player: 'X', position: 4 }]);
  r = await api.post(`/games/${g.id}/move`, { position: 0, player: 'O' });
  assert.equal(r.body.data.game.board[0], 'O');
  assert.equal(r.body.data.game.currentPlayer, 'X');
  assert.equal(r.body.data.game.moveCount, 2);
});

test('invalid move payloads are rejected with 400', async () => {
  const g = await api.newGame();
  const cases = [
    [{ position: -1, player: 'X' }, 'INVALID_POSITION'],
    [{ position: 9, player: 'X' }, 'INVALID_POSITION'],
    [{ position: 1.5, player: 'X' }, 'INVALID_POSITION'],
    [{ position: '4', player: 'X' }, 'INVALID_POSITION'],
    [{ player: 'X' }, 'INVALID_POSITION'],
    [{ position: 4, player: 'Z' }, 'INVALID_PLAYER'],
    [{ position: 4 }, 'INVALID_PLAYER'],
    ['{bad json', 'INVALID_JSON'],
  ];
  for (const [body, code] of cases) {
    const r = await api.post(`/games/${g.id}/move`, body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error.code, code);
  }
  assert.deepEqual((await api.get(`/games/${g.id}`)).body.data.game.board, EMPTY, 'board unchanged');
});

test('occupied cell is rejected with 409 CELL_OCCUPIED', async () => {
  const g = await api.newGame();
  await api.post(`/games/${g.id}/move`, { position: 4, player: 'X' });
  const r = await api.post(`/games/${g.id}/move`, { position: 4, player: 'O' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'CELL_OCCUPIED');
});

test('playing out of turn is rejected with 409 NOT_YOUR_TURN', async () => {
  const g = await api.newGame();
  let r = await api.post(`/games/${g.id}/move`, { position: 0, player: 'O' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'NOT_YOUR_TURN');
  await api.post(`/games/${g.id}/move`, { position: 0, player: 'X' });
  r = await api.post(`/games/${g.id}/move`, { position: 1, player: 'X' }); // double click as X
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'NOT_YOUR_TURN');
});

test('all eight winning combinations end the game via the API', async () => {
  for (const { cells, label } of board.WINNING_LINES) {
    // X takes the line; O plays the first free cells not on it.
    const others = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !cells.includes(i));
    const g = await api.newGame('friend');
    const result = await api.play(g.id, [cells[0], others[0], cells[1], others[1], cells[2]]);
    assert.equal(result.game.status, 'completed', label);
    assert.equal(result.game.winner, 'X', label);
    assert.deepEqual(result.game.winningLine, cells, label);
    assert.equal(result.game.winningLineLabel, label);
    assert.equal(result.game.result.result, 'win');
  }
});

test('O can win (column) and the game reports it', async () => {
  const g = await api.newGame('friend');
  const r = await api.play(g.id, [0, 1, 3, 4, 8, 7]);
  assert.equal(r.game.winner, 'O');
  assert.deepEqual(r.game.winningLine, [1, 4, 7]);
});

test('draw detection', async () => {
  const g = await api.newGame('friend');
  const r = await api.play(g.id, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.equal(r.game.status, 'completed');
  assert.equal(r.game.winner, null);
  assert.equal(r.game.isDraw, true);
  assert.equal(r.game.winningLineLabel, 'Full Board');
  assert.equal(r.game.result.result, 'draw');
});

test('no moves after the game is over (409 GAME_OVER)', async () => {
  const g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);
  const r = await api.post(`/games/${g.id}/move`, { position: 8, player: 'O' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'GAME_OVER');
});

/* ---------- AI mode ---------- */

test('AI mode: the move endpoint plays the computer reply as O', async () => {
  const g = await api.newGame('ai');
  const r = await api.post(`/games/${g.id}/move`, { position: 0, player: 'X' });
  assert.equal(r.status, 200);
  const { game, moves } = r.body.data;
  assert.deepEqual(moves, [{ player: 'X', position: 0 }, { player: 'O', position: 4 }]);
  assert.equal(game.board[4], 'O');
  assert.equal(game.currentPlayer, 'X');
});

test('AI mode: the client cannot play O', async () => {
  const g = await api.newGame('ai');
  const r = await api.post(`/games/${g.id}/move`, { position: 0, player: 'O' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'NOT_YOUR_TURN');
});

test('AI mode: computer takes a win and the game is recorded as a loss', async () => {
  const g = await api.newGame('ai');
  // Human plays badly: 1, 2, 3 ... the AI must win.
  let data;
  for (const p of [1, 2, 3, 5, 6, 7, 8, 0]) {
    const cur = (await api.get(`/games/${g.id}`)).body.data.game;
    if (cur.status !== 'in_progress') break;
    const pos = cur.board[p] === null ? p : cur.availableMoves[0];
    data = (await api.post(`/games/${g.id}/move`, { position: pos, player: 'X' })).body.data;
  }
  assert.equal(data.game.status, 'completed');
  assert.equal(data.game.winner, 'O');
  assert.equal(data.game.result.result, 'loss');
  assert.equal((await scoresOf('ai')).playerOWins, 1);
});

test('AI mode: human can never win through the API (random play)', async () => {
  for (let n = 0; n < 15; n++) {
    const g = await api.newGame('ai');
    let game = g;
    while (game.status === 'in_progress') {
      const pos = game.availableMoves[Math.floor(Math.random() * game.availableMoves.length)];
      game = (await api.post(`/games/${g.id}/move`, { position: pos, player: 'X' })).body.data.game;
    }
    assert.notEqual(game.winner, 'X');
  }
});

/* ---------- Restart ---------- */

test('restart abandons a running game and returns a fresh one in the same mode', async () => {
  const g = await api.newGame('ai');
  await api.post(`/games/${g.id}/move`, { position: 0, player: 'X' });
  const r = await api.post(`/games/${g.id}/restart`);
  assert.equal(r.status, 201);
  const fresh = r.body.data.game;
  assert.notEqual(fresh.id, g.id);
  assert.equal(fresh.mode, 'ai');
  assert.deepEqual(fresh.board, EMPTY);
  assert.equal(fresh.currentPlayer, 'X');
  const old = (await api.get(`/games/${g.id}`)).body.data.game;
  assert.equal(old.status, 'abandoned');
  const move = await api.post(`/games/${g.id}/move`, { position: 1, player: 'X' });
  assert.equal(move.body.error.code, 'GAME_ABANDONED');
  assert.equal((await scoresOf('ai')).totalGames, 0, 'abandoning never scores');
});

test('restart after a finished game keeps the scores (Play Again)', async () => {
  const g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);
  const fresh = (await api.post(`/games/${g.id}/restart`)).body.data.game;
  assert.deepEqual(fresh.board, EMPTY);
  assert.equal((await api.get(`/games/${g.id}`)).body.data.game.status, 'completed', 'finished game untouched');
  assert.equal((await scoresOf('friend')).playerXWins, 1);
});

/* ---------- Scores ---------- */

test('scores update per mode after each completed game', async () => {
  let g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);         // X
  g = await api.newGame('friend');
  await api.play(g.id, [0, 1, 3, 4, 8, 7]);      // O
  g = await api.newGame('friend');
  await api.play(g.id, [0, 1, 2, 4, 3, 5, 7, 6, 8]); // draw
  const s = await scoresOf('friend');
  assert.deepEqual([s.playerXWins, s.playerOWins, s.draws, s.totalGames], [1, 1, 1, 3]);
  const all = (await api.get('/scores')).body.data.scores;
  assert.equal(all.ai.totalGames, 0);
  assert.equal(all.friend.totalGames, 3);
});

test('a game is never scored twice (repeat moves, GET, restart, history clear)', async () => {
  const g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);
  await api.post(`/games/${g.id}/move`, { position: 8, player: 'O' });
  await api.get(`/games/${g.id}`);
  await api.del('/history');
  await api.get(`/games/${g.id}`);
  await api.post(`/games/${g.id}/restart`);
  const s = await scoresOf('friend');
  assert.equal(s.playerXWins, 1);
  assert.equal(s.totalGames, 1);
});

test('concurrent final moves count once', async () => {
  const g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4]);
  const results = await Promise.all([2, 2, 2, 2].map((p) => api.post(`/games/${g.id}/move`, { position: p, player: 'X' })));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal((await scoresOf('friend')).totalGames, 1);
});

test('POST /api/scores/reset resets one mode or all', async () => {
  for (const mode of ['friend', 'ai']) {
    const g = await api.newGame(mode);
    if (mode === 'friend') await api.play(g.id, [0, 3, 1, 4, 2]);
    else await api.post(`/games/${g.id}/move`, { position: 0, player: 'X' });
  }
  let r = await api.post('/scores/reset', { mode: 'friend' });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.scores.totalGames, 0);
  r = await api.post('/scores/reset', { mode: 'nope' });
  assert.equal(r.status, 400);
  r = await api.post('/scores/reset');
  assert.equal(r.body.data.scores.friend.totalGames, 0);
  assert.equal(r.body.data.scores.ai.totalGames, 0);
  assert.equal((await api.get('/history')).body.data.total, 1, 'history is kept');
});

/* ---------- History ---------- */

test('history lists completed games newest first, filterable and paginated', async () => {
  let g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);
  g = await api.newGame('friend');
  await api.play(g.id, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  const abandoned = await api.newGame('ai');
  await api.post(`/games/${abandoned.id}/restart`);

  const r = await api.get('/history');
  assert.equal(r.status, 200);
  const { history, total } = r.body.data;
  assert.equal(total, 2, 'only completed games');
  assert.deepEqual(history.map((h) => h.result), ['draw', 'win']);
  assert.equal(history[1].winner, 'X');
  assert.equal(history[1].lineLabel, 'Top Row');
  assert.equal(history[1].moves, 5);
  assert.equal(history[1].mode, 'friend');
  assert.ok(history[0].id > history[1].id);
  assert.ok(!Number.isNaN(Date.parse(history[0].createdAt)));

  assert.equal((await api.get('/history?mode=ai')).body.data.total, 0);
  assert.equal((await api.get('/history?limit=1')).body.data.history.length, 1);
  for (const q of ['limit=0', 'limit=1000', 'limit=abc', 'offset=-1', 'mode=x']) {
    assert.equal((await api.get(`/history?${q}`)).status, 400, q);
  }
});

test('DELETE /api/history clears history but not scores', async () => {
  const g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);
  const r = await api.del('/history');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.deleted, 1);
  assert.equal((await api.get('/history')).body.data.total, 0);
  assert.equal((await scoresOf('friend')).playerXWins, 1);
});

/* ---------- Errors, CORS, data integrity ---------- */

test('unknown routes return a JSON 404', async () => {
  const r = await api.get('/nope');
  assert.equal(r.status, 404);
  assert.equal(r.body.error.code, 'ROUTE_NOT_FOUND');
});

test('oversized bodies are rejected', async () => {
  const g = await api.newGame();
  const r = await api.post(`/games/${g.id}/move`, { position: 1, player: 'X', pad: 'x'.repeat(20000) });
  assert.equal(r.status, 413);
});

test('corrupted game records return a safe 500 without leaking internals', async () => {
  const g = await api.newGame();
  srv.db.prepare('UPDATE games SET board_state = ? WHERE id = ?').run('{garbage', g.id);
  const r = await api.get(`/games/${g.id}`);
  assert.equal(r.status, 500);
  assert.equal(r.body.error.code, 'GAME_DATA_CORRUPTED');
  assert.ok(!JSON.stringify(r.body).includes('SELECT'));
});

test('a deleted scores row reads as zero and is recreated', async () => {
  srv.db.prepare("DELETE FROM scores WHERE game_mode = 'friend'").run();
  assert.equal((await scoresOf('friend')).totalGames, 0);
  const g = await api.newGame('friend');
  await api.play(g.id, [0, 3, 1, 4, 2]);
  assert.equal((await scoresOf('friend')).playerXWins, 1);
});

test('CORS allows the configured frontend origin only', async () => {
  const allowed = await api.get('/health', { Origin: 'http://localhost:5173' });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const denied = await api.get('/health', { Origin: 'http://evil.example' });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  const preflight = await api.request('OPTIONS', '/games', undefined, {
    Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type',
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
});

test('data persists in the SQLite file across server restarts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ttt-db-'));
  const file = path.join(dir, 'test.db');
  let s = await startServer({ databasePath: file });
  const g = await s.api.newGame('friend');
  await s.api.play(g.id, [0, 3, 1, 4, 2]);
  const running = await s.api.newGame('ai');
  await s.api.post(`/games/${running.id}/move`, { position: 0, player: 'X' });
  await s.close();

  s = await startServer({ databasePath: file }); // "restart"
  try {
    const sc = (await s.api.get('/scores?mode=friend')).body.data.scores;
    assert.equal(sc.playerXWins, 1);
    assert.equal((await s.api.get('/history')).body.data.total, 1);
    const resumed = (await s.api.get(`/games/${running.id}`)).body.data.game;
    assert.equal(resumed.board[0], 'X');
    assert.equal(resumed.board[4], 'O');
    const finished = (await s.api.get(`/games/${g.id}`)).body.data.game;
    assert.equal(finished.winner, 'X');
    assert.equal(finished.result.result, 'win');
  } finally {
    await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
