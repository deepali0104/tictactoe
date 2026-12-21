/**
 * Tic Tac Toe game engine.
 *
 * Pure functions only: no DOM, no storage, no timers. Every function that
 * "changes" state returns a new object, so callers can compare references and
 * the UI can never half-apply a move.
 *
 * Loaded as a classic <script> in the browser (exposes window.TTT.engine) and
 * via require() in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.TTT = root.TTT || {}).engine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PLAYER_X = 'X';
  const PLAYER_O = 'O';
  const MODES = Object.freeze({ FRIEND: 'friend', AI: 'ai' });
  const BOARD_SIZE = 9;

  /** All eight winning combinations, with a human-readable label for results/history. */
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

  /** Move ordering for the AI: center first, then corners, then edges. */
  const MOVE_PREFERENCE = Object.freeze([4, 0, 2, 6, 8, 1, 3, 5, 7]);

  function createEmptyBoard() {
    return Array(BOARD_SIZE).fill(null);
  }

  function isValidMode(mode) {
    return mode === MODES.FRIEND || mode === MODES.AI;
  }

  function switchPlayer(player) {
    return player === PLAYER_X ? PLAYER_O : PLAYER_X;
  }

  function getAvailableMoves(board) {
    const moves = [];
    for (let i = 0; i < BOARD_SIZE; i++) if (board[i] === null) moves.push(i);
    return moves;
  }

  /**
   * Returns { winner, line, lineIndex, label } for the first completed line, or null.
   */
  function checkWinner(board) {
    for (let i = 0; i < WINNING_LINES.length; i++) {
      const [a, b, c] = WINNING_LINES[i].cells;
      if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line: [a, b, c], lineIndex: i, label: WINNING_LINES[i].label };
      }
    }
    return null;
  }

  /** A draw is a full board with no winner. */
  function checkDraw(board) {
    return getAvailableMoves(board).length === 0 && checkWinner(board) === null;
  }

  /**
   * Summarises whether the game has ended.
   * @returns {{ isOver: boolean, winner: 'X'|'O'|null, isDraw: boolean, line: number[]|null, lineIndex: number }}
   */
  function checkGameOver(board) {
    const win = checkWinner(board);
    if (win) return { isOver: true, winner: win.winner, isDraw: false, line: win.line, lineIndex: win.lineIndex };
    if (checkDraw(board)) return { isOver: true, winner: null, isDraw: true, line: null, lineIndex: -1 };
    return { isOver: false, winner: null, isDraw: false, line: null, lineIndex: -1 };
  }

  /** Fresh round. Player X always starts. */
  function initializeGame(mode) {
    return {
      mode: isValidMode(mode) ? mode : MODES.FRIEND,
      board: createEmptyBoard(),
      currentPlayer: PLAYER_X,
      moveCount: 0,
      isOver: false,
      winner: null,
      isDraw: false,
      winningLine: null,
      winningLineIndex: -1,
    };
  }

  /** Clears the board for a new round in the same mode (scores live elsewhere). */
  function resetGame(state) {
    return initializeGame(state && state.mode);
  }

  /**
   * Places the current player's mark at `index`.
   * Returns the SAME state object when the move is rejected (game over,
   * out of range, or occupied cell), so callers can detect it with `next === state`.
   */
  function makeMove(state, index) {
    if (!state || state.isOver) return state;
    if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) return state;
    if (state.board[index] !== null) return state;

    const board = state.board.slice();
    board[index] = state.currentPlayer;
    const result = checkGameOver(board);

    return {
      mode: state.mode,
      board,
      // Turn only passes on when the game continues.
      currentPlayer: result.isOver ? state.currentPlayer : switchPlayer(state.currentPlayer),
      moveCount: state.moveCount + 1,
      isOver: result.isOver,
      winner: result.winner,
      isDraw: result.isDraw,
      winningLine: result.line,
      winningLineIndex: result.lineIndex,
    };
  }

  /**
   * Minimax with alpha-beta pruning.
   * Scores are depth-adjusted (10 - depth / depth - 10) so the AI prefers the
   * fastest win and the slowest loss. That makes it take immediate wins and
   * block immediate threats without any special-case code.
   */
  function minimax(board, depth, isMaximizing, aiPlayer, alpha, beta) {
    const humanPlayer = switchPlayer(aiPlayer);
    const win = checkWinner(board);
    if (win) return win.winner === aiPlayer ? 10 - depth : depth - 10;
    if (getAvailableMoves(board).length === 0) return 0;

    if (isMaximizing) {
      let best = -Infinity;
      for (const i of MOVE_PREFERENCE) {
        if (board[i] !== null) continue;
        board[i] = aiPlayer;
        best = Math.max(best, minimax(board, depth + 1, false, aiPlayer, alpha, beta));
        board[i] = null;
        alpha = Math.max(alpha, best);
        if (beta <= alpha) break;
      }
      return best;
    }

    let best = Infinity;
    for (const i of MOVE_PREFERENCE) {
      if (board[i] !== null) continue;
      board[i] = humanPlayer;
      best = Math.min(best, minimax(board, depth + 1, true, aiPlayer, alpha, beta));
      board[i] = null;
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  /**
   * Best move for `aiPlayer` (default O), or -1 when the game is over / no moves remain.
   * Ties are broken by MOVE_PREFERENCE, so center and corners win equal evaluations.
   */
  function getComputerMove(board, aiPlayer) {
    const ai = aiPlayer === PLAYER_X ? PLAYER_X : PLAYER_O;
    if (checkGameOver(board).isOver) return -1;

    const work = board.slice();
    let bestScore = -Infinity;
    let bestMove = -1;
    for (const i of MOVE_PREFERENCE) {
      if (work[i] !== null) continue;
      work[i] = ai;
      const score = minimax(work, 1, false, ai, -Infinity, Infinity);
      work[i] = null;
      if (score > bestScore) {
        bestScore = score;
        bestMove = i;
      }
    }
    return bestMove;
  }

  /* ---------- Scoreboard (pure) ---------- */

  function resetScores() {
    return { x: 0, o: 0, draws: 0, games: 0 };
  }

  /** Adds one finished game to a scoreboard. `winner` is 'X', 'O' or null for a draw. */
  function recordScore(scores, winner) {
    return {
      x: scores.x + (winner === PLAYER_X ? 1 : 0),
      o: scores.o + (winner === PLAYER_O ? 1 : 0),
      draws: scores.draws + (winner === null ? 1 : 0),
      games: scores.games + 1,
    };
  }

  return {
    PLAYER_X,
    PLAYER_O,
    MODES,
    WINNING_LINES,
    MOVE_PREFERENCE,
    isValidMode,
    createEmptyBoard,
    initializeGame,
    makeMove,
    checkWinner,
    checkDraw,
    checkGameOver,
    switchPlayer,
    resetGame,
    resetScores,
    recordScore,
    getAvailableMoves,
    getComputerMove,
  };
});
