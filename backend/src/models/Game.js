/**
 * Data access for the `games` table. Rows are validated when read so a
 * corrupted record surfaces as a clear error instead of breaking game logic.
 */
const { isValidBoard, hasLegalCounts, isValidMode, isPlayer } = require('../utils/board');
const { internal } = require('../utils/errors');

const STATUS = Object.freeze({ IN_PROGRESS: 'in_progress', COMPLETED: 'completed', ABANDONED: 'abandoned' });

function parseJson(text) {
  try { return JSON.parse(text); } catch (e) { return undefined; }
}

/** DB row -> domain object. Throws GAME_DATA_CORRUPTED for invalid stored data. */
function fromRow(row) {
  const board = parseJson(row.board_state);
  const line = row.winning_line === null ? null : parseJson(row.winning_line);
  const valid = isValidBoard(board) && hasLegalCounts(board)
    && isValidMode(row.game_mode) && isPlayer(row.current_player)
    && Object.values(STATUS).includes(row.status)
    && (line === null || (Array.isArray(line) && line.length === 3));
  if (!valid) throw internal('GAME_DATA_CORRUPTED', 'Stored game data is invalid.');
  return {
    id: row.id,
    mode: row.game_mode,
    board,
    currentPlayer: row.current_player,
    status: row.status,
    winner: row.winner,
    winningLine: line,
    moveCount: row.move_count,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

function createGameModel(db) {
  const stmts = {
    insert: db.prepare(`INSERT INTO games (id, game_mode, board_state, current_player)
                        VALUES (:id, :mode, :board, :currentPlayer)`),
    findById: db.prepare('SELECT * FROM games WHERE id = ?'),
    // Optimistic lock: the update only applies if nobody changed the row since it was read.
    update: db.prepare(`UPDATE games SET
                          board_state = :board, current_player = :currentPlayer, status = :status,
                          winner = :winner, winning_line = :winningLine, move_count = :moveCount,
                          completed_at = :completedAt, version = version + 1,
                          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                        WHERE id = :id AND version = :version`),
    abandon: db.prepare(`UPDATE games SET status = 'abandoned', version = version + 1,
                           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                         WHERE id = ? AND status = 'in_progress'`),
    // Completed games are kept (history references them); only unfinished/abandoned ones expire.
    deleteStale: db.prepare(`DELETE FROM games
                             WHERE status IN ('in_progress', 'abandoned')
                               AND updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', :age)`),
  };

  return {
    STATUS,
    create({ id, mode, board, currentPlayer }) {
      stmts.insert.run({ id, mode, board: JSON.stringify(board), currentPlayer });
      return this.findById(id);
    },
    findById(id) {
      const row = stmts.findById.get(id);
      return row ? fromRow(row) : null;
    },
    /** Returns true when the row was updated (false = concurrent modification). */
    save(game, expectedVersion) {
      const info = stmts.update.run({
        id: game.id,
        version: expectedVersion,
        board: JSON.stringify(game.board),
        currentPlayer: game.currentPlayer,
        status: game.status,
        winner: game.winner,
        winningLine: game.winningLine ? JSON.stringify(game.winningLine) : null,
        moveCount: game.moveCount,
        completedAt: game.completedAt,
      });
      return info.changes === 1;
    },
    abandon(id) {
      return stmts.abandon.run(id).changes === 1;
    },
    /** Deletes unfinished/abandoned games untouched for `days`. Returns the number removed. */
    deleteStale(days) {
      return Number(stmts.deleteStale.run({ age: `-${Number(days)} days` }).changes);
    },
  };
}

module.exports = { createGameModel, STATUS };
