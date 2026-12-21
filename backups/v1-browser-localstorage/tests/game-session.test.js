const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../stitch_monochrome_tic_tac_toe/js/storage.js');
const { createSession } = require('../stitch_monochrome_tic_tac_toe/js/game-session.js');

function fakeLocalStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** Manual timers: nothing runs until flush() is called. */
function fakeTimers() {
  let id = 0;
  const pending = new Map();
  return {
    setTimeout(fn) { pending.set(++id, fn); return id; },
    clearTimeout(t) { pending.delete(t); },
    flush() { const fns = [...pending.values()]; pending.clear(); fns.forEach((f) => f()); },
    get size() { return pending.size; },
  };
}

const tick = () => new Promise((r) => setImmediate(r));

function setup(mode, ls = fakeLocalStorage()) {
  const store = S.createStore(ls);
  const timers = fakeTimers();
  const finishes = [];
  const s = createSession({ mode, store, timers, aiDelay: 0, onFinish: (snap, entry) => finishes.push(entry) });
  s.start();
  return { s, store, timers, finishes, ls };
}

const playAll = (s, moves) => moves.forEach((i) => s.playHumanMove(i));

test('PvP: X starts, turns alternate, occupied cell is rejected', () => {
  const { s } = setup('friend');
  assert.equal(s.getSnapshot().game.currentPlayer, 'X');
  assert.equal(s.playHumanMove(4), true);
  assert.equal(s.getSnapshot().game.currentPlayer, 'O');
  assert.equal(s.playHumanMove(4), false, 'occupied');
  assert.equal(s.playHumanMove(0), true);
  assert.deepEqual(s.getSnapshot().game.board.slice(0, 5), ['O', null, null, null, 'X']);
});

test('7/10. no moves after game over; score recorded exactly once', async () => {
  const { s, store, finishes } = setup('friend');
  playAll(s, [0, 3, 1, 4, 2]); // X top row
  assert.equal(s.getSnapshot().game.winner, 'X');
  // Rapid extra clicks after the win
  for (const i of [5, 6, 7, 8, 5]) assert.equal(s.playHumanMove(i), false);
  await tick();
  assert.deepEqual(store.getScores('friend'), { x: 1, o: 0, draws: 0, games: 1 });
  assert.equal(store.getHistory().length, 1);
  assert.equal(finishes.length, 1);
});

test('8. Play Again clears the board, keeps scores, X starts', () => {
  const { s, store } = setup('friend');
  playAll(s, [0, 1, 3, 4, 8, 7]); // O wins column
  s.restart();
  const snap = s.getSnapshot();
  assert.deepEqual(snap.game.board, Array(9).fill(null));
  assert.equal(snap.game.currentPlayer, 'X');
  assert.equal(snap.game.isOver, false);
  assert.deepEqual(store.getScores('friend'), { x: 0, o: 1, draws: 0, games: 1 });
  // Next round also scores normally
  playAll(s, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.deepEqual(store.getScores('friend'), { x: 0, o: 1, draws: 1, games: 2 });
});

test('9. Reset Scores clears all scoreboard values and starts a clean round', () => {
  const { s, store } = setup('friend');
  playAll(s, [0, 3, 1, 4, 2]);
  s.restart();
  playAll(s, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  s.resetScores();
  assert.deepEqual(store.getScores('friend'), { x: 0, o: 0, draws: 0, games: 0 });
  assert.deepEqual(s.getSnapshot().game.board, Array(9).fill(null));
  assert.equal(store.getHistory().length, 2, 'history is separate from scores');
});

test('AI mode: computer replies automatically with O after the human', () => {
  const { s, timers } = setup('ai');
  s.playHumanMove(0);
  const snap = s.getSnapshot();
  assert.equal(snap.aiThinking, true);
  assert.equal(snap.canHumanMove, false);
  timers.flush();
  const after = s.getSnapshot();
  assert.equal(after.game.board.filter((v) => v === 'O').length, 1);
  assert.equal(after.game.board[4], 'O', 'takes the center against a corner opening');
  assert.equal(after.game.currentPlayer, 'X');
  assert.equal(after.canHumanMove, true);
});

test('12. race: human clicks during the AI turn are ignored', () => {
  const { s, timers } = setup('ai');
  s.playHumanMove(0);
  assert.equal(s.playHumanMove(1), false);
  assert.equal(s.playHumanMove(2), false);
  timers.flush();
  const b = s.getSnapshot().game.board;
  assert.equal(b.filter((v) => v === 'X').length, 1);
  assert.equal(b.filter((v) => v === 'O').length, 1);
});

test('5/12. AI never plays after a restart or mode switch issued mid-think', () => {
  const { s, timers } = setup('ai');
  s.playHumanMove(0);
  s.restart(); // pending AI move must be cancelled
  timers.flush();
  assert.deepEqual(s.getSnapshot().game.board, Array(9).fill(null));

  s.playHumanMove(0);
  s.switchMode('friend');
  timers.flush();
  const snap = s.getSnapshot();
  assert.equal(snap.mode, 'friend');
  assert.deepEqual(snap.game.board, Array(9).fill(null));
});

test('AI does not move after the human finishes the game (e.g. draw on move 9)', async () => {
  // Hand-crafted resume state where X fills the last cell.
  const ls = fakeLocalStorage();
  const store = S.createStore(ls);
  // X O X / X O O / O X _  : X to play at 8 => draw
  store.saveCurrentGame('ai', ['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', null]);
  const timers = fakeTimers();
  const s = createSession({ mode: 'ai', store, timers, aiDelay: 0 });
  s.start();
  assert.equal(s.playHumanMove(8), true);
  assert.equal(s.getSnapshot().game.isDraw, true);
  assert.equal(timers.size, 0, 'no AI move scheduled');
  assert.equal(store.getScores('ai').draws, 1);
});

test('AI games count Computer wins as O and record a Loss in history', async () => {
  const { s, timers, store } = setup('ai');
  // Weak human line: 1, 2, 3 ... AI should win.
  const human = [1, 2, 3, 5, 7, 6, 8, 0];
  for (const m of human) {
    if (s.getSnapshot().game.isOver) break;
    s.playHumanMove(m) || s.playHumanMove(s.getSnapshot().game.board.indexOf(null));
    timers.flush();
  }
  const snap = s.getSnapshot();
  assert.equal(snap.game.isOver, true);
  assert.notEqual(snap.game.winner, 'X');
  const scores = store.getScores('ai');
  assert.equal(scores.games, 1);
  assert.equal(scores.x, 0);
  if (snap.game.winner === 'O') assert.equal(store.getHistory()[0].result, 'loss');
});

test('refresh mid-round resumes the board and the AI finishes its pending turn', () => {
  const ls = fakeLocalStorage();
  const first = setup('ai', ls);
  first.s.playHumanMove(0);   // AI turn pending...
  first.s.destroy();          // ...page unloads before it plays

  const timers = fakeTimers();
  const s = createSession({ mode: 'ai', store: S.createStore(ls), timers, aiDelay: 0 });
  s.start();
  assert.equal(s.getSnapshot().game.board[0], 'X');
  assert.equal(s.getSnapshot().game.currentPlayer, 'O');
  timers.flush();
  assert.equal(s.getSnapshot().game.board.filter((v) => v === 'O').length, 1);
});

test('start({fresh:true}) ignores a saved round; other mode round is not resumed', () => {
  const ls = fakeLocalStorage();
  const a = setup('friend', ls);
  a.s.playHumanMove(4);
  const fresh = createSession({ mode: 'friend', store: S.createStore(ls), timers: fakeTimers() });
  fresh.start({ fresh: true });
  assert.deepEqual(fresh.getSnapshot().game.board, Array(9).fill(null));

  a.s.playHumanMove(0);
  const other = createSession({ mode: 'ai', store: S.createStore(ls), timers: fakeTimers() });
  other.start();
  assert.deepEqual(other.getSnapshot().game.board, Array(9).fill(null));
});

test('finished game is not double-counted after a refresh', async () => {
  const ls = fakeLocalStorage();
  const { s } = setup('friend', ls);
  playAll(s, [0, 3, 1, 4, 2]);
  await tick();
  const again = setup('friend', ls); // reload page
  assert.deepEqual(again.s.getSnapshot().game.board, Array(9).fill(null));
  assert.equal(S.createStore(ls).getScores('friend').games, 1);
});

test('scores per mode: switching mode shows that mode\'s scoreboard', () => {
  const { s } = setup('friend');
  playAll(s, [0, 3, 1, 4, 2]);
  s.switchMode('ai');
  assert.equal(s.getSnapshot().scores.games, 0);
  s.switchMode('friend');
  assert.equal(s.getSnapshot().scores.x, 1);
});
