const test = require('node:test');
const assert = require('node:assert/strict');
const board = require('../src/utils/board');
const { B } = require('./helpers');

test('there are exactly the eight standard winning lines', () => {
  assert.deepEqual(board.WINNING_LINES.map((l) => l.cells), [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6],
  ]);
});

test('every winning line is detected for both players', () => {
  for (const { cells, label } of board.WINNING_LINES) {
    for (const p of ['X', 'O']) {
      const b = board.createEmptyBoard();
      cells.forEach((i) => { b[i] = p; });
      const w = board.checkWinner(b);
      assert.equal(w.winner, p, label);
      assert.deepEqual(w.line, cells);
      assert.equal(w.label, label);
      assert.equal(board.checkGameOver(b).isOver, true);
    }
  }
});

test('draw detection', () => {
  assert.equal(board.checkDraw(B('XOXXOOOXX')), true);
  assert.equal(board.checkDraw(B('XOXXOOOX.')), false, 'not full');
  assert.equal(board.checkDraw(B('XOXOXOOXX')), false, 'full but X won the diagonal');
  assert.equal(board.checkGameOver(B('XOXXOOOXX')).isDraw, true);
});

test('available moves, player switching and board validation', () => {
  assert.deepEqual(board.getAvailableMoves(B('X...O...X')), [1, 2, 3, 5, 6, 7]);
  assert.equal(board.switchPlayer('X'), 'O');
  assert.equal(board.switchPlayer('O'), 'X');
  assert.equal(board.isValidBoard(B('X...O....')), true);
  assert.equal(board.isValidBoard([1, 2, 3]), false);
  assert.equal(board.isValidBoard(Array(9).fill('Z')), false);
  assert.equal(board.hasLegalCounts(B('XXX......')), false);
  assert.equal(board.hasLegalCounts(B('XO.......')), true);
});
