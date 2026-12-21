const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../stitch_monochrome_tic_tac_toe/js/storage.js');

/** Minimal localStorage stand-in. Shared between stores to simulate a page refresh. */
function fakeLocalStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    raw: data,
  };
}

const B = (s) => s.split('').map((c) => (c === '.' ? null : c));
const X_ROW_WIN = B('XXXOO....');
const DRAW = B('XOXXOOOXX');

test('defaults when storage is empty', () => {
  const store = S.createStore(fakeLocalStorage());
  assert.deepEqual(store.getScores('friend'), { x: 0, o: 0, draws: 0, games: 0 });
  assert.deepEqual(store.getHistory(), []);
  assert.equal(store.getLastResult(), null);
  assert.equal(store.getLastMode(), 'friend');
  assert.equal(store.getSoundEnabled(), true);
});

test('recordGame updates scores, history and last result in one commit', () => {
  const store = S.createStore(fakeLocalStorage());
  const entry = store.recordGame('friend', X_ROW_WIN);
  assert.equal(entry.gameNumber, 1);
  assert.equal(entry.winner, 'X');
  assert.equal(entry.result, 'win');
  assert.equal(entry.lineLabel, 'Top Row');
  assert.equal(entry.moves, 5);
  assert.ok(entry.timestamp > 0);
  assert.deepEqual(store.getScores('friend'), { x: 1, o: 0, draws: 0, games: 1 });
  assert.deepEqual(store.getScores('ai'), { x: 0, o: 0, draws: 0, games: 0 }, 'modes are tracked separately');
  assert.equal(store.getLastResult().winner, 'X');
  assert.deepEqual(store.getLastResult().board, X_ROW_WIN);
});

test('14. history records game number, mode, winner, result and time', () => {
  const store = S.createStore(fakeLocalStorage());
  store.recordGame('friend', X_ROW_WIN);
  store.recordGame('ai', B('OOOXX.X..'));  // computer wins
  store.recordGame('ai', DRAW);
  const h = store.getHistory();
  assert.equal(h.length, 3);
  assert.deepEqual(h.map((e) => e.gameNumber), [3, 2, 1], 'newest first');
  assert.deepEqual(h.map((e) => e.mode), ['ai', 'ai', 'friend']);
  assert.deepEqual(h.map((e) => e.winner), [null, 'O', 'X']);
  assert.deepEqual(h.map((e) => e.result), ['draw', 'loss', 'win']);
  assert.equal(h[0].lineLabel, 'Full Board');
});

test('recordGame rejects unfinished or invalid boards', () => {
  const store = S.createStore(fakeLocalStorage());
  assert.equal(store.recordGame('friend', B('XO.......')), null);
  assert.equal(store.recordGame('nope', X_ROW_WIN), null);
  assert.equal(store.recordGame('friend', [1, 2, 3]), null);
  assert.equal(store.getScores('friend').games, 0);
});

test('15. scores and history persist across a refresh (new store, same storage)', () => {
  const ls = fakeLocalStorage();
  const before = S.createStore(ls);
  before.recordGame('friend', X_ROW_WIN);
  before.recordGame('friend', DRAW);
  before.setLastMode('ai');
  before.saveCurrentGame('ai', B('X...O....'));

  const after = S.createStore(ls); // simulated page reload
  assert.deepEqual(after.getScores('friend'), { x: 1, o: 0, draws: 1, games: 2 });
  assert.equal(after.getHistory().length, 2);
  assert.equal(after.getLastMode(), 'ai');
  assert.deepEqual(after.getCurrentGame('ai').board, B('X...O....'));
  assert.equal(after.getCurrentGame('friend'), null);
});

test('resetScores only touches the given mode; clearHistory keeps scores', () => {
  const store = S.createStore(fakeLocalStorage());
  store.recordGame('friend', X_ROW_WIN);
  store.recordGame('ai', DRAW);
  store.resetScores('friend');
  assert.equal(store.getScores('friend').games, 0);
  assert.equal(store.getScores('ai').games, 1);
  store.clearHistory();
  assert.deepEqual(store.getHistory(), []);
  assert.equal(store.getScores('ai').draws, 1);
  assert.equal(store.recordGame('friend', X_ROW_WIN).gameNumber, 1, 'numbering restarts after clearing');
});

test('corrupted JSON falls back to defaults and is repaired', () => {
  const ls = fakeLocalStorage({ [S.DATA_KEY]: '{not json' });
  const store = S.createStore(ls);
  assert.deepEqual(store.getScores('ai'), { x: 0, o: 0, draws: 0, games: 0 });
  store.load();
  assert.doesNotThrow(() => JSON.parse(ls.raw.get(S.DATA_KEY)));
});

test('invalid stored values are sanitised field by field', () => {
  const tampered = {
    scores: { friend: { x: -3, o: 'lots', draws: 2.5, games: 1 }, ai: { x: 4, o: 1, draws: 2, games: 0 } },
    history: [
      { gameNumber: 1, mode: 'ai', winner: 'O', result: 'win', moves: 6, timestamp: 1700000000000, lineLabel: 'Middle Row' },
      { gameNumber: 'two', mode: 'ai', winner: 'X', timestamp: 1 },
      { gameNumber: 3, mode: 'chess', winner: 'X', timestamp: 1 },
      { gameNumber: 4, mode: 'friend', winner: 'Z', timestamp: 1 },
      null, 42, 'x',
    ],
    nextGameNumber: -5,
    lastMode: 'evil',
    currentGame: { mode: 'ai', board: ['X', 'X', 'X', null, null, null, null, null, null] }, // illegal counts
    lastResult: { mode: 'friend', board: B('XO.......') }, // not finished
  };
  const store = S.createStore(fakeLocalStorage({ [S.DATA_KEY]: JSON.stringify(tampered) }));
  assert.deepEqual(store.getScores('friend'), { x: 0, o: 0, draws: 0, games: 1 });
  assert.deepEqual(store.getScores('ai'), { x: 4, o: 1, draws: 2, games: 7 }, 'games >= sum of results');
  const h = store.getHistory();
  assert.equal(h.length, 1);
  assert.equal(h[0].result, 'loss', 'result re-derived from winner');
  assert.equal(store.getLastMode(), 'friend');
  assert.equal(store.getCurrentGame('ai'), null);
  assert.equal(store.getLastResult(), null);
  assert.equal(store.recordGame('friend', X_ROW_WIN).gameNumber, 2, 'numbering continues after highest valid entry');
});

test('lastResult winner is recomputed from the board, not trusted', () => {
  const ls = fakeLocalStorage({
    [S.DATA_KEY]: JSON.stringify({ lastResult: { mode: 'ai', board: X_ROW_WIN, winner: 'O', lineIndex: 7 } }),
  });
  const r = S.createStore(ls).getLastResult();
  assert.equal(r.winner, 'X');
  assert.equal(r.lineIndex, 0);
});

test('non-object JSON (array, number, null) is handled', () => {
  for (const raw of ['[]', '7', 'null', '"str"']) {
    const store = S.createStore(fakeLocalStorage({ [S.DATA_KEY]: raw }));
    assert.deepEqual(store.getHistory(), []);
  }
});

test('history is capped', () => {
  const store = S.createStore(fakeLocalStorage());
  for (let i = 0; i < S.MAX_HISTORY + 5; i++) store.recordGame('friend', DRAW);
  assert.equal(store.getHistory().length, S.MAX_HISTORY);
  assert.equal(store.getScores('friend').games, S.MAX_HISTORY + 5, 'scores keep counting');
});

test('works in memory when localStorage throws (private mode / blocked)', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  const store = S.createStore(broken);
  store.recordGame('friend', X_ROW_WIN);
  assert.equal(store.getScores('friend').x, 1);
  const none = S.createStore(null);
  assert.equal(none.getScores('ai').games, 0);
});

test('sound preference uses the existing ttt_sound key', () => {
  const ls = fakeLocalStorage({ ttt_sound: 'false' });
  const store = S.createStore(ls);
  assert.equal(store.getSoundEnabled(), false);
  store.setSoundEnabled(true);
  assert.equal(ls.raw.get('ttt_sound'), 'true');
});

test('resetAll wipes game data', () => {
  const ls = fakeLocalStorage();
  const store = S.createStore(ls);
  store.recordGame('friend', X_ROW_WIN);
  store.resetAll();
  assert.equal(store.getScores('friend').games, 0);
});
