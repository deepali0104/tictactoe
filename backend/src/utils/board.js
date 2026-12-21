/**
 * Pure Tic Tac Toe board rules. No I/O; shared by gameService and aiService.
 * A board is an array of 9 cells, each 'X', 'O' or null, indexed:
 *   0 | 1 | 2
 *   3 | 4 | 5
 *   6 | 7 | 8
 */
const PLAYER_X = 'X';
const PLAYER_O = 'O';
const BOARD_SIZE = 9;
const MODES = Object.freeze({ FRIEND: 'friend', AI: 'ai' });

/** The eight winning combinations, with labels used in results and history. */
const WINNING_LINES = Object.freeze([
  { cells: [0, 1, 2], label: 'Top Row' },
  { cells: [3, 4, 5], label: 'Middle Row' },
  { cells: [6, 7, 8], label: 'Bottom Row' },
  { cells: [0, 3, 6], label: 'Left Column' },
  { cells: [1, 4, 7], label: 'Center Column' },
  { cells: [2, 5, 8], label: 'Right Column' },
  { cells: [0, 4, 8], label: 'Diagonal' },
  { cells: [2, 4, 6], label: 'Anti-Diagonal' },
]);

const isValidMode = (mode) => mode === MODES.FRIEND || mode === MODES.AI;
const isPlayer = (p) => p === PLAYER_X || p === PLAYER_O;
const createEmptyBoard = () => Array(BOARD_SIZE).fill(null);
const switchPlayer = (player) => (player === PLAYER_X ? PLAYER_O : PLAYER_X);

function getAvailableMoves(board) {
  const moves = [];
  for (let i = 0; i < BOARD_SIZE; i++) if (board[i] === null) moves.push(i);
  return moves;
}

/** First completed line as { winner, line, label }, or null. */
function checkWinner(board) {
  for (const { cells, label } of WINNING_LINES) {
    const [a, b, c] = cells;
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: cells.slice(), label };
    }
  }
  return null;
}

/** Full board and no winner. */
function checkDraw(board) {
  return getAvailableMoves(board).length === 0 && checkWinner(board) === null;
}

/** { isOver, winner, isDraw, line, label } */
function checkGameOver(board) {
  const win = checkWinner(board);
  if (win) return { isOver: true, winner: win.winner, isDraw: false, line: win.line, label: win.label };
  if (checkDraw(board)) return { isOver: true, winner: null, isDraw: true, line: null, label: 'Full Board' };
  return { isOver: false, winner: null, isDraw: false, line: null, label: null };
}

/** Structural check: 9 cells of X/O/null. */
function isValidBoard(board) {
  return Array.isArray(board) && board.length === BOARD_SIZE && board.every((c) => c === null || isPlayer(c));
}

/** X always moves first, so #X is #O or #O + 1 on any reachable board. */
function hasLegalCounts(board) {
  const x = board.filter((c) => c === PLAYER_X).length;
  const o = board.filter((c) => c === PLAYER_O).length;
  return x === o || x === o + 1;
}

module.exports = {
  PLAYER_X, PLAYER_O, BOARD_SIZE, MODES, WINNING_LINES,
  isValidMode, isPlayer, createEmptyBoard, switchPlayer,
  getAvailableMoves, checkWinner, checkDraw, checkGameOver, isValidBoard, hasLegalCounts,
};
