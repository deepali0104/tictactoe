/**
 * Computer opponent: Minimax with alpha-beta pruning (unbeatable on 3×3).
 *
 * Scoring is depth-adjusted: a win is worth (10 - depth), a loss (depth - 10).
 * The AI therefore prefers the fastest win and the slowest loss, which makes it
 * take an immediate win and block an immediate threat with no special cases.
 * Ties are broken by MOVE_PREFERENCE (center, corners, edges).
 */
const { PLAYER_O, switchPlayer, checkWinner, checkGameOver, getAvailableMoves, isValidBoard, isPlayer } = require('../utils/board');

const MOVE_PREFERENCE = Object.freeze([4, 0, 2, 6, 8, 1, 3, 5, 7]);

function minimax(board, depth, isMaximizing, aiPlayer, alpha, beta) {
  const win = checkWinner(board);
  if (win) return win.winner === aiPlayer ? 10 - depth : depth - 10;
  if (getAvailableMoves(board).length === 0) return 0;

  const mark = isMaximizing ? aiPlayer : switchPlayer(aiPlayer);
  let best = isMaximizing ? -Infinity : Infinity;
  for (const i of MOVE_PREFERENCE) {
    if (board[i] !== null) continue;
    board[i] = mark;
    const score = minimax(board, depth + 1, !isMaximizing, aiPlayer, alpha, beta);
    board[i] = null;
    if (isMaximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break; // prune: the opponent will never allow this branch
  }
  return best;
}

/**
 * Best cell index for `aiPlayer` (default O), or -1 if the game is over or the board is invalid.
 * Never returns an occupied cell.
 */
function getBestMove(board, aiPlayer = PLAYER_O) {
  if (!isValidBoard(board) || !isPlayer(aiPlayer)) return -1;
  if (checkGameOver(board).isOver) return -1;

  const work = board.slice();
  let bestScore = -Infinity;
  let bestMove = -1;
  for (const i of MOVE_PREFERENCE) {
    if (work[i] !== null) continue;
    work[i] = aiPlayer;
    const score = minimax(work, 1, false, aiPlayer, -Infinity, Infinity);
    work[i] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMove = i;
    }
  }
  return bestMove;
}

module.exports = { getBestMove, MOVE_PREFERENCE };
