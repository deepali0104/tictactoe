/**
 * Scoreboard and history. `recordCompletedGame` is the only code path that
 * changes scores, and it is idempotent per game id.
 */
const { withTransaction } = require('../config/database');
const { checkGameOver } = require('../utils/board');
const { internal } = require('../utils/errors');

/** Win / Loss / Draw from Player X's side (Player X is the human in AI mode). */
const resultFor = (winner) => (winner === null ? 'draw' : winner === 'X' ? 'win' : 'loss');

function createScoreService({ db, scores, history }) {
  return {
    getScores(mode) {
      return mode ? scores.get(mode) : scores.getAll();
    },

    /** Resets one mode, or both when mode is omitted. History is kept. */
    resetScores(mode) {
      return withTransaction(db, () => {
        const modes = mode ? [mode] : ['friend', 'ai'];
        modes.forEach((m) => scores.reset(m));
        return mode ? scores.get(mode) : scores.getAll();
      });
    },

    /**
     * Writes the history row and increments the scoreboard for a finished game.
     * The UNIQUE(game_id) insert decides: only the first call for a game counts.
     * The winner is re-derived from the board, never taken from the caller.
     * @returns {{ recorded: boolean, entry: object }}
     */
    recordCompletedGame(game) {
      const over = checkGameOver(game.board);
      if (!over.isOver) throw internal('GAME_NOT_FINISHED', 'Cannot record a game that is not finished.');
      return withTransaction(db, () => {
        const inserted = history.insert({
          gameId: game.id,
          mode: game.mode,
          winner: over.winner,
          result: resultFor(over.winner),
          lineLabel: over.label,
          moves: game.board.filter(Boolean).length,
        });
        if (inserted) scores.increment(game.mode, over.winner);
        return { recorded: inserted, entry: history.findByGameId(game.id) };
      });
    },

    /** History row for one game, or null (not finished, or history was cleared). */
    getHistoryEntry(gameId) {
      return history.findByGameId(gameId);
    },

    getHistory({ mode, limit, offset }) {
      return history.list({ mode, limit, offset });
    },

    /** Removes history rows only; scores are unaffected. */
    clearHistory() {
      return { deleted: history.clear() };
    },
  };
}

module.exports = { createScoreService, resultFor };
