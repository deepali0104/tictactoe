const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../src/services/aiService');
const board = require('../src/utils/board');
const { B } = require('./helpers');

test('AI always picks an empty cell, and -1 when the game is over or input is invalid', () => {
  for (const s of ['X........', 'XO.X.....', 'XOXOX.O..', 'XOXXOOOX.']) {
    const b = B(s);
    assert.ok(board.getAvailableMoves(b).includes(ai.getBestMove(b)), s);
  }
  assert.equal(ai.getBestMove(B('XOXXOOOXX')), -1, 'full board');
  assert.equal(ai.getBestMove(B('XXXOO....')), -1, 'already won');
  assert.equal(ai.getBestMove('not a board'), -1);
  assert.equal(ai.getBestMove(B('X........'), 'Z'), -1);
});

test('AI blocks immediate winning moves', () => {
  assert.equal(ai.getBestMove(B('XX..O....')), 2, 'row');
  assert.equal(ai.getBestMove(B('X..XO....')), 6, 'column');
  assert.equal(ai.getBestMove(B('O.X.X....')), 6, 'anti-diagonal');
});

test('AI takes a winning move (even over blocking)', () => {
  assert.equal(ai.getBestMove(B('XX.OO...X')), 5, 'wins row instead of blocking 2');
  assert.equal(ai.getBestMove(B('OXX.O.X..')), 8, 'wins diagonal');
});

test('AI prefers center, then corners', () => {
  assert.equal(ai.getBestMove(B('X........')), 4);
  assert.ok([0, 2, 6, 8].includes(ai.getBestMove(B('....X....'))));
});

test('AI does not mutate the board passed in', () => {
  const b = B('X...O....');
  const copy = b.slice();
  ai.getBestMove(b);
  assert.deepEqual(b, copy);
});

test('Minimax AI is unbeatable: no human move sequence ever wins', () => {
  let games = 0;
  const explore = (b) => {
    for (const i of board.getAvailableMoves(b)) {
      const afterHuman = b.slice();
      afterHuman[i] = 'X';
      const over = board.checkGameOver(afterHuman);
      if (over.isOver) {
        games++;
        assert.notEqual(over.winner, 'X', `human won: ${afterHuman}`);
        continue;
      }
      const afterAi = afterHuman.slice();
      afterAi[ai.getBestMove(afterAi)] = 'O';
      if (board.checkGameOver(afterAi).isOver) { games++; continue; }
      explore(afterAi);
    }
  };
  explore(board.createEmptyBoard());
  assert.ok(games > 100, `explored ${games} complete games`);
});
