# Architecture

```
Browser (frontend/, static files)            Node.js (backend/)
┌──────────────────────────────┐   fetch    ┌──────────────────────────────────────────┐
│ index.html  game.html        │  JSON/HTTP │ routes/gameRoutes.js                     │
│ results.html                 │ ─────────► │   └ controllers/gameController.js        │
│                              │            │       ├ middleware/validate.js (input)   │
│ js/dashboard|game|results.js │            │       ├ services/gameService.js (rules)  │
│   └ js/ui.js   (display)     │            │       │   └ services/aiService.js        │
│   └ js/api.js  (fetch)       │ ◄───────── │       └ services/scoreService.js         │
│   └ js/config.js (API URL)   │            │ models/Game|Score|History.js (SQL)       │
└──────────────────────────────┘            │ config/database.js ─► SQLite file        │
                                            └──────────────────────────────────────────┘
```

## Who owns what

| Concern | Where |
|---|---|
| Board state, turn, move validation, win/draw detection | `backend/src/services/gameService.js`, `backend/src/utils/board.js` |
| Computer move (Minimax, alpha-beta) | `backend/src/services/aiService.js` |
| Scores, history, record-once rule | `backend/src/services/scoreService.js` |
| SQL | `backend/src/models/*.js` (prepared statements only) |
| Input validation | `backend/src/middleware/validate.js` |
| Error envelope | `backend/src/middleware/errorHandler.js` |
| Rendering, clicks, loading/error states | `frontend/js/*.js` |

The frontend never decides a winner or computes a move. It sends `{ position, player }` and
renders the game object the server returns. The `e2e` test checks that no game-rule code
(minimax, winning lines, win checks) exists in `frontend/js/`.

## Request flow: a move in AI mode

1. `game.js` disables the board, shows "Computer is thinking…", and calls `api.makeMove(id, 4, 'X')`.
2. `gameController` validates the id and body (400 on bad input).
3. `gameService.makeMove`, inside one `BEGIN IMMEDIATE` transaction:
   loads the game (404) → rejects finished/abandoned games, wrong player, occupied cell (409) →
   applies X → if the game continues, asks `aiService.getBestMove` and applies O →
   saves with an optimistic-lock version check → on completion calls `scoreService.recordCompletedGame`.
4. The response carries the full game and `moves: [X, O]`. `game.js` shows X, waits ~0.4 s
   (display only), shows O, and when the game is completed opens `results.html?game=<id>`.

## Scores are counted once

* A game only moves from `in_progress` to `completed` once (later moves get 409 `GAME_OVER`).
* `game_history.game_id` is `UNIQUE`; the score increment only runs when that insert adds a row.
* Both happen in the same transaction as the final move; a failure rolls everything back.
* Reads (`GET /games/:id`, the results page) never write.
* Concurrent requests: SQLite's write lock (`BEGIN IMMEDIATE`) plus the `version` check mean two
  simultaneous final moves produce one 200 and one 409 (tested).

## Database (SQLite, `backend/database/schema.sql`)

* `games`: id (UUID), game_mode, board_state (JSON), current_player, status, winner,
  winning_line, move_count, version, created_at, updated_at, completed_at
* `scores`: id, game_mode (unique), player_x_wins, player_o_wins, draws, total_games
* `game_history`: id, game_id (unique, FK), game_mode, winner, result, line_label, moves, created_at

The driver is Node's built-in `node:sqlite`, so there is no native module to compile. Records
are validated on read; a corrupted row returns 500 `GAME_DATA_CORRUPTED` and does not crash the server.

## Frontend state

* The current game id is in the URL (`game.html?mode=ai&game=<uuid>`), so refreshing resumes the
  same server game. Results use `results.html?game=<uuid>`.
* `localStorage` only holds the sound on/off preference.
* Requests time out after 8 s (`js/config.js`). Network, timeout, 4xx and 5xx errors show a toast;
  load failures show a Retry button. Replies for a game that was restarted meanwhile are ignored.

## Security notes

* CORS allows only `CORS_ORIGINS` (default `http://localhost:5173`, `http://127.0.0.1:5173`).
* Backend binds to `127.0.0.1` by default; set `HOST` to expose it on a network.
* JSON body limit 10 KB, strict type checks, UUID ids, parameterised SQL, generic 500 messages,
  `X-Content-Type-Options: nosniff`, no `X-Powered-By`.
* No secrets exist in the frontend; backend settings live in `backend/.env` (git-ignored).
* Production adds per-IP rate limiting (`RATE_LIMIT_PER_MINUTE`), HSTS, and a strict
  Content-Security-Policy on the built frontend (`connect-src` is only the API origin).
* There is no user authentication: the scoreboard and history are **shared by everyone** who uses
  the deployed site, and anyone can press Reset Scores or Clear History. Per-player data would
  need accounts or anonymous player tokens (a schema change).
