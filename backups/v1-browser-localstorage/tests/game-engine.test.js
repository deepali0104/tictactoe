const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../stitch_monochrome_tic_tac_toe/js/game-engine.js');

/** Plays a list of cell indexes from a fresh game (X starts, alternating). */
function play(moves, mode = 'friend') {
  return moves.reduce((s, i) => E.makeMove(s, i), E.initializeGame(mode));
}

/** Builds a board from a 9-char string, '.' = empty. */
const B = (s) => s.split('').map((c) => (c === '.' ? null : c));

test('initializeGame: empty 9-cell board, X starts', () => {
  const g = E.initializeGame('ai');
  assert.deepEqual(g.board, Array(9).fill(null));
  assert.equal(g.currentPlayer, 'X');
  assert.equal(g.mode, 'ai');
  assert.equal(g.isOver, false);
  assert.equal(E.initializeGame('bogus').mode, 'friend');
});

test('there are exactly the 8 standard winning lines', () => {
  assert.deepEqual(E.WINNING_LINES.map((l) => l.cells), [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6],
  ]);
});

test('1. Player X wins through a row', () => {
  const g = play([0, 3, 1, 4, 2]);
  assert.equal(g.isOver, true);
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winningLine, [0, 1, 2]);
  assert.equal(E.WINNING_LINES[g.winningLineIndex].label, 'Top Row');
});

test('2. Player O wins through a column', () => {
  const g = play([0, 1, 3, 4, 8, 7]);
  assert.equal(g.winner, 'O');
  assert.deepEqual(g.winningLine, [1, 4, 7]);
});

test('3. Player X wins through a diagonal', () => {
  const g = play([0, 1, 4, 2, 8]);
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winningLine, [0, 4, 8]);
});

test('4. Player O wins through the anti-diagonal', () => {
  const g = play([0, 2, 1, 4, 8, 6]);
  assert.equal(g.winner, 'O');
  assert.deepEqual(g.winningLine, [2, 4, 6]);
});

test('5. a full board without a line is a draw', () => {
  // X O X / X O O / O X X
  const g = play([0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.equal(g.isOver, true);
  assert.equal(g.isDraw, true);
  assert.equal(g.winner, null);
  assert.equal(E.checkDraw(g.board), true);
  assert.equal(E.checkDraw(B('XXX......')), false);
});

test('a win on the 9th move is a win, not a draw', () => {
  // X O X / O X O / O X _ : X's 9th move at 8 fills the board and completes the diagonal
  const board = B('XOXOXOOX.');
  const g = E.makeMove(Object.assign(E.initializeGame('friend'), { board, currentPlayer: 'X', moveCount: 8 }), 8);
  assert.equal(g.winner, 'X');
  assert.equal(g.isDraw, false);
});

test('6. an occupied cell cannot be selected', () => {
  const g1 = play([4]);
  const g2 = E.makeMove(g1, 4);
  assert.equal(g2, g1, 'same state reference means rejected');
  assert.equal(g1.board[4], 'X');
  assert.equal(g1.currentPlayer, 'O');
});

test('invalid indexes are rejected', () => {
  const g = E.initializeGame('friend');
  for (const i of [-1, 9, 1.5, '4', null, undefined, NaN]) assert.equal(E.makeMove(g, i), g);
});

test('7. no moves are allowed after a win or a draw', () => {
  const won = play([0, 3, 1, 4, 2]);
  assert.equal(E.makeMove(won, 8), won);
  const draw = play([0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.equal(E.getAvailableMoves(draw.board).length, 0);
  assert.equal(E.makeMove(draw, 0), draw);
});

test('makeMove does not mutate the previous state', () => {
  const g0 = E.initializeGame('friend');
  const g1 = E.makeMove(g0, 0);
  assert.deepEqual(g0.board, Array(9).fill(null));
  assert.equal(g1.board[0], 'X');
});

test('players alternate and switchPlayer flips', () => {
  assert.equal(E.switchPlayer('X'), 'O');
  assert.equal(E.switchPlayer('O'), 'X');
  const g = play([0, 1, 2]);
  assert.deepEqual(g.board.slice(0, 3), ['X', 'O', 'X']);
  assert.equal(g.currentPlayer, 'O');
});

test('resetGame clears the board, keeps mode, X starts', () => {
  const g = E.resetGame(play([0, 1, 2], 'ai'));
  assert.deepEqual(g.board, Array(9).fill(null));
  assert.equal(g.mode, 'ai');
  assert.equal(g.currentPlayer, 'X');
});

test('checkGameOver / getAvailableMoves', () => {
  assert.deepEqual(E.getAvailableMoves(B('X...O...X')), [1, 2, 3, 5, 6, 7]);
  assert.equal(E.checkGameOver(B('X...O...X')).isOver, false);
  assert.deepEqual(E.checkGameOver(B('OOO.XX.X.')).line, [0, 1, 2]);
});

test('scores: resetScores and recordScore', () => {
  let s = E.resetScores();
  assert.deepEqual(s, { x: 0, o: 0, draws: 0, games: 0 });
  s = E.recordScore(s, 'X');
  s = E.recordScore(s, 'O');
  s = E.recordScore(s, null);
  assert.deepEqual(s, { x: 1, o: 1, draws: 1, games: 3 });
});

/* ---------- AI ---------- */

test('10. AI only picks empty cells and returns -1 when no move remains', () => {
  const boards = [B('X........'), B('XO.X.....'), B('XOXOX.O..'), B('XOXXOOOX.')];
  for (const b of boards) {
    const m = E.getComputerMove(b, 'O');
    assert.ok(E.getAvailableMoves(b).includes(m), `move ${m} on ${b}`);
  }
  assert.equal(E.getComputerMove(B('XOXXOOOXX'), 'O'), -1); // full
  assert.equal(E.getComputerMove(B('XXXOO....'), 'O'), -1); // already won
});

test('11. AI blocks an immediate winning threat', () => {
  // X threatens 0-1-2 at cell 2
  assert.equal(E.getComputerMove(B('XX..O....'), 'O'), 2);
  // X threatens column 0-3-6 at 6
  assert.equal(E.getComputerMove(B('X..XO....'), 'O'), 6);
  // X threatens diagonal 2-4-6 at 6
  assert.equal(E.getComputerMove(B('O.X.X....'), 'O'), 6);
});

test('12. AI takes a winning move instead of blocking', () => {
  // O can win at 5 (3-4-5); X also threatens at 2 (0-1-2). Winning beats blocking.
  assert.equal(E.getComputerMove(B('XX.OO...X'), 'O'), 5);
  // O wins on the diagonal at 8
  assert.equal(E.getComputerMove(B('OXX.O.X..'), 'O'), 8);
});

test('AI prefers the center, then a corner, on open boards', () => {
  assert.equal(E.getComputerMove(B('X........'), 'O'), 4, 'corner opening -> center');
  assert.ok([0, 2, 6, 8].includes(E.getComputerMove(B('....X....'), 'O')), 'center opening -> corner');
  assert.equal(E.getComputerMove(B('.........'), 'O'), 4);
});

test('13. Minimax AI never loses against any sequence of human moves', () => {
  let games = 0;
  let aiWins = 0;
  let draws = 0;
  // Explore every possible human choice; the AI replies with its best move.
  function explore(state) {
    if (state.isOver) {
      games++;
      assert.notEqual(state.winner, 'X', `human won with board ${state.board}`);
      if (state.winner === 'O') aiWins++; else draws++;
      return;
    }
    for (const i of E.getAvailableMoves(state.board)) {
      let s = E.makeMove(state, i); // human X
      if (!s.isOver) s = E.makeMove(s, E.getComputerMove(s.board, 'O'));
      explore(s);
    }
  }
  explore(E.initializeGame('ai'));
  assert.ok(games > 100, `explored ${games} games`);
  assert.equal(games, aiWins + draws);
});
