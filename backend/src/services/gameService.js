/**
 * Game sessions: the server is the source of truth for board, turn and result.
 * Every move is validated and applied inside a single SQLite transaction,
 * including the computer's reply and score recording, so a request either
 * fully happens or not at all.
 */
const { randomUUID } = require('node:crypto');
const { withTransaction } = require('../config/database');
const board = require('../utils/board');
const { notFound, conflict, internal } = require('../utils/errors');
const { STATUS } = require('../models/Game');

const AI_PLAYER = board.PLAYER_O;
const HUMAN_PLAYER = board.PLAYER_X;

/** Public JSON shape of a game. */
function toView(game, extra = {}) {
  const over = game.status === STATUS.COMPLETED ? board.checkGameOver(game.board) : null;
  return {
    id: game.id,
    mode: game.mode,
    board: game.board,
    currentPlayer: game.currentPlayer,
    status: game.status,
    winner: game.winner,
    isDraw: Boolean(over && over.isDraw),
    winningLine: game.winningLine,
    winningLineLabel: over ? over.label : null,
    moveCount: game.moveCount,
    availableMoves: game.status === STATUS.IN_PROGRESS ? board.getAvailableMoves(game.board) : [],
    createdAt: game.createdAt,
    completedAt: game.completedAt,
    ...extra,
  };
}

/** Places `player` at `position` on a copy of the game. Assumes the move was validated. */
function applyMove(game, position, player) {
  const next = { ...game, board: game.board.slice() };
  next.board[position] = player;
  next.moveCount = game.moveCount + 1;
  const result = board.checkGameOver(next.board);
  if (result.isOver) {
    next.status = STATUS.COMPLETED;
    next.winner = result.winner;
    next.winningLine = result.line;
    next.completedAt = new Date().toISOString();
  } else {
    next.currentPlayer = board.switchPlayer(player);
  }
  return next;
}

function createGameService({ db, games, scoreService, ai }) {
  function loadGame(id) {
    const game = games.findById(id);
    if (!game) throw notFound('GAME_NOT_FOUND', 'Game not found.');
    return game;
  }

  // Read-only: a GET must never record scores (history may have been cleared since).
  function historyEntryFor(game) {
    if (game.status !== STATUS.COMPLETED) return null;
    return scoreService.getHistoryEntry(game.id);
  }

  return {
    createGame(mode) {
      const game = games.create({
        id: randomUUID(),
        mode,
        board: board.createEmptyBoard(),
        currentPlayer: HUMAN_PLAYER, // Player X always starts
      });
      return toView(game);
    },

    getGame(id) {
      const game = loadGame(id);
      return toView(game, { result: historyEntryFor(game) });
    },

    /**
     * Validates and applies a human move; in AI mode also plays the computer's reply.
     * @returns {{ game: object, moves: Array<{player, position}> }}  game.result is the history entry once finished
     */
    makeMove(id, { position, player }) {
      return withTransaction(db, () => {
        const game = loadGame(id);

        if (game.status === STATUS.COMPLETED) throw conflict('GAME_OVER', 'This game has already finished.');
        if (game.status === STATUS.ABANDONED) throw conflict('GAME_ABANDONED', 'This game was restarted and is no longer active.');
        if (game.mode === board.MODES.AI && player !== HUMAN_PLAYER) {
          throw conflict('NOT_YOUR_TURN', 'In AI mode you play as X; the computer plays O.');
        }
        if (player !== game.currentPlayer) {
          throw conflict('NOT_YOUR_TURN', `It is Player ${game.currentPlayer}'s turn.`, { currentPlayer: game.currentPlayer });
        }
        if (game.board[position] !== null) {
          throw conflict('CELL_OCCUPIED', `Cell ${position} is already taken.`, { position });
        }

        const moves = [{ player, position }];
        let next = applyMove(game, position, player);

        // Computer reply, computed by the server in the same transaction.
        if (next.status === STATUS.IN_PROGRESS && next.mode === board.MODES.AI && next.currentPlayer === AI_PLAYER) {
          const aiPosition = ai.getBestMove(next.board, AI_PLAYER);
          if (aiPosition < 0 || next.board[aiPosition] !== null) throw internal('AI_MOVE_FAILED', 'Computer could not find a valid move.');
          next = applyMove(next, aiPosition, AI_PLAYER);
          moves.push({ player: AI_PLAYER, position: aiPosition });
        }

        if (!games.save(next, game.version)) {
          throw conflict('CONCURRENT_UPDATE', 'The game was changed by another request. Reload and try again.');
        }

        const result = next.status === STATUS.COMPLETED ? scoreService.recordCompletedGame(next).entry : null;
        return { game: toView(loadGame(id), { result }), moves };
      });
    },

    /**
     * Restart / Play Again: abandons the game if it is still running (no score change)
     * and starts a fresh game in the same mode with Player X to move.
     */
    /** Housekeeping: removes unfinished games nobody touched for `days`. */
    purgeStaleGames(days) {
      return games.deleteStale(days);
    },

    restartGame(id) {
      return withTransaction(db, () => {
        const game = loadGame(id);
        if (game.status === STATUS.IN_PROGRESS) games.abandon(id);
        return this.createGame(game.mode);
      });
    },
  };
}

module.exports = { createGameService, toView, applyMove, AI_PLAYER, HUMAN_PLAYER };
