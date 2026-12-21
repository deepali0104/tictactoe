-- Monochrome Tic Tac Toe schema (SQLite). Applied on startup; every statement is idempotent.

-- One row per game session. board_state is a JSON array of 9 cells: "X", "O" or null.
CREATE TABLE IF NOT EXISTS games (
  id              TEXT PRIMARY KEY,                       -- UUID v4
  game_mode       TEXT NOT NULL CHECK (game_mode IN ('friend', 'ai')),
  board_state     TEXT NOT NULL,
  current_player  TEXT NOT NULL CHECK (current_player IN ('X', 'O')),
  status          TEXT NOT NULL DEFAULT 'in_progress'
                  CHECK (status IN ('in_progress', 'completed', 'abandoned')),
  winner          TEXT CHECK (winner IN ('X', 'O')),      -- NULL while playing or for a draw
  winning_line    TEXT,                                   -- JSON [a,b,c] when won
  move_count      INTEGER NOT NULL DEFAULT 0 CHECK (move_count BETWEEN 0 AND 9),
  version         INTEGER NOT NULL DEFAULT 0,             -- optimistic locking
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_games_status ON games (status);

-- One scoreboard row per mode.
CREATE TABLE IF NOT EXISTS scores (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  game_mode       TEXT NOT NULL UNIQUE CHECK (game_mode IN ('friend', 'ai')),
  player_x_wins   INTEGER NOT NULL DEFAULT 0 CHECK (player_x_wins >= 0),
  player_o_wins   INTEGER NOT NULL DEFAULT 0 CHECK (player_o_wins >= 0),
  draws           INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
  total_games     INTEGER NOT NULL DEFAULT 0 CHECK (total_games >= 0),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO scores (game_mode) VALUES ('friend'), ('ai');

-- One row per completed game. UNIQUE(game_id) makes recording a game idempotent,
-- which is what guarantees scores are counted once per game.
CREATE TABLE IF NOT EXISTS game_history (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id         TEXT NOT NULL UNIQUE REFERENCES games (id) ON DELETE CASCADE,
  game_mode       TEXT NOT NULL CHECK (game_mode IN ('friend', 'ai')),
  winner          TEXT CHECK (winner IN ('X', 'O')),      -- NULL = draw
  result          TEXT NOT NULL CHECK (result IN ('win', 'loss', 'draw')), -- from Player X's side
  line_label      TEXT,
  moves           INTEGER NOT NULL CHECK (moves BETWEEN 5 AND 9),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_history_created ON game_history (created_at DESC);
