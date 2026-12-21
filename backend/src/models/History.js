/** Data access for the `game_history` table (one row per completed game). */

function fromRow(row) {
  return {
    id: row.id,               // shown as the game number
    gameId: row.game_id,
    mode: row.game_mode,
    winner: row.winner,       // 'X' | 'O' | null (draw)
    result: row.result,       // 'win' | 'loss' | 'draw' from Player X's side
    lineLabel: row.line_label,
    moves: row.moves,
    createdAt: row.created_at,
  };
}

function createHistoryModel(db) {
  const stmts = {
    // OR IGNORE + UNIQUE(game_id): recording the same game twice is a no-op.
    insert: db.prepare(`INSERT OR IGNORE INTO game_history (game_id, game_mode, winner, result, line_label, moves)
                        VALUES (:gameId, :mode, :winner, :result, :lineLabel, :moves)`),
    findByGameId: db.prepare('SELECT * FROM game_history WHERE game_id = ?'),
    listAll: db.prepare('SELECT * FROM game_history ORDER BY id DESC LIMIT ? OFFSET ?'),
    listByMode: db.prepare('SELECT * FROM game_history WHERE game_mode = ? ORDER BY id DESC LIMIT ? OFFSET ?'),
    countAll: db.prepare('SELECT COUNT(*) AS n FROM game_history'),
    countByMode: db.prepare('SELECT COUNT(*) AS n FROM game_history WHERE game_mode = ?'),
    clear: db.prepare('DELETE FROM game_history'),
  };

  return {
    /** Returns true if a new row was written, false if the game was already recorded. */
    insert(entry) { return stmts.insert.run(entry).changes === 1; },
    findByGameId(gameId) {
      const row = stmts.findByGameId.get(gameId);
      return row ? fromRow(row) : null;
    },
    list({ mode, limit, offset }) {
      const rows = mode ? stmts.listByMode.all(mode, limit, offset) : stmts.listAll.all(limit, offset);
      const total = (mode ? stmts.countByMode.get(mode) : stmts.countAll.get()).n;
      return { items: rows.map(fromRow), total };
    },
    clear() { return Number(stmts.clear.run().changes); },
  };
}

module.exports = { createHistoryModel };
