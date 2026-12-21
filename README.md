# Monochrome Tic Tac Toe

A full-stack Tic Tac Toe game by **Deepali Yadav**
([@deepali0104](https://github.com/deepali0104)), with a minimalist black-and-white interface
(`frontend/`) and a Node.js + Express + SQLite REST API (`backend/`).

* **Two modes:** play a friend on the same device, or play an unbeatable Minimax AI.
* **Live scoreboard and game history,** stored in SQLite and kept across sessions.
* **Server-side game logic:** the backend owns board state, move validation, win/draw detection,
  the AI, scores and history. The frontend displays what the API returns.

**Deploying?** See [DEPLOY.md](DEPLOY.md) (Render, via `render.yaml`).

```
tic-tac-toe/
├── frontend/          index.html, game.html, results.html, css/, js/, assets/
│   ├── js/            config.js, api.js, ui.js, dashboard.js, game.js, results.js, tailwind.config.js
│   ├── scripts/       dev-server.js (local server), build.js (production build -> dist/)
│   └── tests/         e2e.test.js (browser ↔ API integration)
├── backend/
│   ├── src/           server.js, app.js, config/, routes/, controllers/, services/, models/, middleware/, utils/
│   ├── database/      schema.sql (+ tictactoe.db, created on first run)
│   ├── tests/         board, aiService, api, production tests
│   └── .env.example
├── docs/              architecture.md, api.md, design-system.md
├── render.yaml        Render Blueprint (API web service + disk, static site)
├── DEPLOY.md          step-by-step Render deployment
└── backups/           previous versions (see below)
```

## Requirements

* Node.js **22.13 – 24.x** (uses the built-in `node:sqlite` driver). `.node-version` pins 24.
* Chrome or Edge (only for the end-to-end tests).

## Run locally (Windows PowerShell)

Open **two** PowerShell windows.

**Window 1: backend (API on port 3000)**

```powershell
cd C:\Users\ukv-905\Documents\tic-tac-toe\backend
npm install
Copy-Item .env.example .env   # optional; the defaults match .env.example
npm run dev
```

You should see `Tic Tac Toe API (development) listening on http://localhost:3000/api`.
Check it: `Invoke-RestMethod http://localhost:3000/api/health`

**Window 2: frontend (port 5173)**

```powershell
cd C:\Users\ukv-905\Documents\tic-tac-toe\frontend
npm start
```

Open **http://localhost:5173/**. (`npm start` needs no `npm install`; in development the pages
load Tailwind from its CDN.)

> Use `localhost`, not `127.0.0.1`. On this PC the antivirus web filter blocks
> `http://127.0.0.1/…/game.html`, but it lets the same page through on `localhost`.

Stop either server with `Ctrl+C`.

### Preview the production build locally

```powershell
cd C:\Users\ukv-905\Documents\tic-tac-toe\frontend
npm install
$env:API_BASE_URL = 'http://localhost:3000/api'; npm run build
npm run preview          # serves dist/ at http://localhost:5173/
```

The build compiles Tailwind with the project's design tokens into one 20 KB CSS file (no CDN script), bakes
`API_BASE_URL` into `js/config.js`, adds a Content-Security-Policy, and version-stamps CSS/JS URLs.

### Configuration

| Setting | Where | Default |
|---|---|---|
| API port, bind address | `backend/.env`: `PORT`, `HOST` | `3000`; `127.0.0.1` (dev), `0.0.0.0` (production) |
| Database file | `backend/.env`: `DATABASE_PATH` | `./database/tictactoe.db` |
| Allowed frontend origins (CORS) | `backend/.env`: `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` (required in production) |
| Rate limit | `backend/.env`: `RATE_LIMIT_PER_MINUTE` | `300` per IP (`0` = off) |
| Stale game cleanup | `backend/.env`: `STALE_GAME_DAYS` | `7` |
| API URL used by the pages | dev: `frontend/js/config.js`; build: `API_BASE_URL` env var | dev: same host as the page, port 3000 |
| Frontend port | `$env:PORT=8080; npm start` | `5173` |

If you change the frontend port or host, add the new origin to `CORS_ORIGINS`.
To wipe all local scores and history, stop the backend and delete `backend\database\tictactoe.db*`.

## Production features

* **Backend:** config validated at startup (fails fast with a readable message), per-IP rate
  limiting, security headers (CSP, HSTS in production, nosniff, frame denial), JSON request logs
  without bodies, `/api/health` checks the database (503 if down), graceful shutdown on SIGTERM
  with a WAL checkpoint, server timeouts, and cleanup of abandoned games (at startup and every 6 hours).
* **Frontend:** compiled and purged Tailwind (no CDN at runtime), strict Content-Security-Policy,
  cache-busted assets, security headers from `render.yaml`.
* **Data:** SQLite in WAL mode on a persistent disk. Transactions make each move atomic, and
  every game is scored exactly once.

## Test

```powershell
cd C:\Users\ukv-905\Documents\tic-tac-toe\backend
npm test                 # 47 tests: rules, 8 lines, draws, AI, API errors, scoring, persistence, production config

cd ..\frontend
npm run test:e2e         # real pages + real API in headless Chrome (source pages)
npm run test:e2e:dist    # same checks against the production build (compiled CSS, CSP)
```

The e2e tests start their own backend (port 3197, temporary database), so they do not touch your
data and can run while `npm run dev` is running. Screenshots go to `.agents\screenshots\`.

## API

See [docs/api.md](docs/api.md). Summary:

```
GET    /api/health
POST   /api/games                 { mode: "friend" | "ai" }
GET    /api/games/:id
POST   /api/games/:id/move        { position: 0-8, player: "X" | "O" }   (AI replies in the same call)
POST   /api/games/:id/restart     -> new game, same mode
GET    /api/scores[?mode=]
POST   /api/scores/reset          { mode? }
GET    /api/history[?mode=&limit=&offset=]
DELETE /api/history
```

## Earlier versions

`backups/` keeps earlier iterations of the project, including the first browser-only version
where the game logic ran client-side and data was stored in localStorage.

## Author

**Deepali Yadav** · GitHub [@deepali0104](https://github.com/deepali0104)
