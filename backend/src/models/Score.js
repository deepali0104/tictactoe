/** Data access for the `scores` table (one row per game mode). */
const { MODES } = require('../utils/board');

const toCount = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);

function fromRow(mode, row) {
  // A missing row (deleted manually) reads as zeros; it is re-created on next write.
  const r = row || {};
  return {
    mode,
    playerXWins: toCount(r.player_x_wins),
    playerOWins: toCount(r.player_o_wins),
    draws: toCount(r.draws),
    totalGames: toCount(r.total_games),
    updatedAt: r.updated_at || null,
  };
}

function createScoreModel(db) {
  const stmts = {
    get: db.prepare('SELECT * FROM scores WHERE game_mode = ?'),
    ensure: db.prepare('INSERT OR IGNORE INTO scores (game_mode) VALUES (?)'),
    increment: db.prepare(`UPDATE scores SET
                             player_x_wins = player_x_wins + :x,
                             player_o_wins = player_o_wins + :o,
                             draws = draws + :d,
                             total_games = total_games + 1,
                             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                           WHERE game_mode = :mode`),
    reset: db.prepare(`UPDATE scores SET player_x_wins = 0, player_o_wins = 0, draws = 0, total_games = 0,
                         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                       WHERE game_mode = ?`),
  };

  return {
    get(mode) { return fromRow(mode, stmts.get.get(mode)); },
    getAll() { return { friend: this.get(MODES.FRIEND), ai: this.get(MODES.AI) }; },
    /** winner: 'X' | 'O' | null (draw) */
    increment(mode, winner) {
      stmts.ensure.run(mode);
      stmts.increment.run({ mode, x: winner === 'X' ? 1 : 0, o: winner === 'O' ? 1 : 0, d: winner === null ? 1 : 0 });
    },
    reset(mode) {
      stmts.ensure.run(mode);
      stmts.reset.run(mode);
    },
  };
}

module.exports = { createScoreModel };
