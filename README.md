# Tic Tac Toe

A full-stack Tic Tac Toe game with a minimalist black-and-white interface and a Node.js + Express + SQLite REST API.

**Live demo:** [tictactoe-flame-nu.vercel.app](https://tictactoe-flame-nu.vercel.app)

![Tic Tac Toe homepage](docs/images/tic-tac-toe-homepage.png)

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Production build](#production-build)
- [Configuration](#configuration)
- [Testing](#testing)
- [API reference](#api-reference)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Author](#author)

## Features

- **Two game modes:** play a friend on the same device, or play an unbeatable Minimax AI.
- **Live scoreboard and game history:** stored in SQLite and kept across sessions.
- **Server-side game logic:** the backend owns board state, move validation, win/draw detection, the AI, scores and history. The frontend only displays what the API returns.
- **Production ready:** config validation, rate limiting, security headers, health checks, graceful shutdown and stale-game cleanup.

## Tech stack

| Layer    | Technology                                              |
| -------- | ------------------------------------------------------- |
| Frontend | HTML, Tailwind CSS, vanilla JavaScript                  |
| Backend  | Node.js, Express                                        |
| Database | SQLite (built-in `node:sqlite` driver, WAL mode)        |
| Testing  | Node test runner, headless Chrome end-to-end tests      |
| Hosting  | Render (`render.yaml`), Vercel                          |

## Project structure

```text
tictactoe/
├── frontend/          index.html, game.html, results.html, css/, js/, assets/
│   ├── js/            config.js, api.js, ui.js, dashboard.js, game.js, results.js, tailwind.config.js
│   ├── scripts/       dev-server.js (local server), build.js (production build -> dist/)
│   └── tests/         e2e.test.js (browser ↔ API integration)
├── backend/
│   ├── src/           server.js, app.js, config/, routes/, controllers/, services/, models/, middleware/, utils/
│   ├── database/      schema.sql (+ tictactoe.db, created on first run)
│   ├── tests/         board, aiService, API, production tests
│   └── .env.example
├── docs/              architecture.md, api.md, design-system.md, images/
├── render.yaml        Render Blueprint (API web service + disk, static site)
├── DEPLOY.md          step-by-step Render deployment
└── backups/           previous versions
```

## Getting started

### Prerequisites

- Node.js 22.13–24.x (uses the built-in `node:sqlite` driver). `.node-version` pins 24.
- Chrome or Edge (only for the end-to-end tests).

### 1. Clone the repository

```bash
git clone https://github.com/deepali0104/tictactoe.git
cd tictactoe
```

### 2. Start the backend (API on port 3000)

```bash
cd backend
npm install
cp .env.example .env      # optional; defaults match .env.example (PowerShell: Copy-Item .env.example .env)
npm run dev
```

You should see `Tic Tac Toe API (development) listening on http://localhost:3000/api`. Check it with:

```bash
curl http://localhost:3000/api/health
```

### 3. Start the frontend (port 5173)

In a second terminal:

```bash
cd frontend
npm start
```

Open http://localhost:5173/. `npm start` needs no `npm install`; in development the pages load Tailwind from its CDN.

> Use `localhost` rather than `127.0.0.1`. Some antivirus web filters block `http://127.0.0.1/…/game.html` but allow the same page on `localhost`.

Stop either server with `Ctrl+C`.

## Production build

```bash
cd frontend
npm install
API_BASE_URL=http://localhost:3000/api npm run build     # PowerShell: $env:API_BASE_URL = 'http://localhost:3000/api'; npm run build
npm run preview                                          # serves dist/ at http://localhost:5173/
```

The build:

- compiles Tailwind with the project's design tokens into one 20 KB CSS file (no CDN script),
- bakes `API_BASE_URL` into `js/config.js`,
- adds a Content-Security-Policy,
- version-stamps CSS/JS URLs for cache busting.

## Configuration

| Setting                         | Where                                                  | Default                                                              |
| ------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------- |
| API port, bind address          | `backend/.env`: `PORT`, `HOST`                         | `3000`; `127.0.0.1` (dev), `0.0.0.0` (production)                    |
| Database file                   | `backend/.env`: `DATABASE_PATH`                        | `./database/tictactoe.db`                                            |
| Allowed frontend origins (CORS) | `backend/.env`: `CORS_ORIGINS`                         | `http://localhost:5173,http://127.0.0.1:5173` (required in production) |
| Rate limit                      | `backend/.env`: `RATE_LIMIT_PER_MINUTE`                | `300` per IP (`0` = off)                                             |
| Stale game cleanup              | `backend/.env`: `STALE_GAME_DAYS`                      | `7`                                                                  |
| API URL used by the pages       | dev: `frontend/js/config.js`; build: `API_BASE_URL`    | dev: same host as the page, port 3000                                |
| Frontend port                   | `PORT=8080 npm start`                                  | `5173`                                                               |

If you change the frontend port or host, add the new origin to `CORS_ORIGINS`.

To wipe all local scores and history, stop the backend and delete `backend/database/tictactoe.db*`.

### Production features

- **Backend:** config validated at startup (fails fast with a readable message), per-IP rate limiting, security headers (CSP, HSTS in production, nosniff, frame denial), JSON request logs without bodies, `/api/health` checks the database (503 if down), graceful shutdown on SIGTERM with a WAL checkpoint, server timeouts, and cleanup of abandoned games (at startup and every 6 hours).
- **Frontend:** compiled and purged Tailwind (no CDN at runtime), strict Content-Security-Policy, cache-busted assets, security headers from `render.yaml`.
- **Data:** SQLite in WAL mode on a persistent disk. Transactions make each move atomic, and every game is scored exactly once.

## Testing

```bash
cd backend
npm test                 # 47 tests: rules, 8 lines, draws, AI, API errors, scoring, persistence, production config

cd ../frontend
npm run test:e2e         # real pages + real API in headless Chrome (source pages)
npm run test:e2e:dist    # same checks against the production build (compiled CSS, CSP)
```

The e2e tests start their own backend (port 3197, temporary database), so they don't touch your data and can run while `npm run dev` is running. Screenshots go to `.agents/screenshots/`.

## API reference

Full details: [docs/api.md](docs/api.md).

| Method   | Endpoint                                | Description                                                                 |
| -------- | --------------------------------------- | --------------------------------------------------------------------------- |
| `GET`    | `/api/health`                           | Health check                                                                |
| `POST`   | `/api/games`                            | Create a game: `{ mode: "friend" \| "ai" }`                                 |
| `GET`    | `/api/games/:id`                        | Get game state                                                              |
| `POST`   | `/api/games/:id/move`                   | Make a move: `{ position: 0–8, player: "X" \| "O" }` (AI replies in the same call) |
| `POST`   | `/api/games/:id/restart`                | Start a new game in the same mode                                           |
| `GET`    | `/api/scores[?mode=]`                   | Get scores                                                                  |
| `POST`   | `/api/scores/reset`                     | Reset scores: `{ mode? }`                                                   |
| `GET`    | `/api/history[?mode=&limit=&offset=]`   | Get game history                                                            |
| `DELETE` | `/api/history`                          | Delete game history                                                         |

## Deployment

See [DEPLOY.md](DEPLOY.md) for step-by-step deployment to Render using the `render.yaml` Blueprint.

## Documentation

- [Architecture](docs/architecture.md)
- [API](docs/api.md)
- [Design system](docs/design-system.md)

`backups/` keeps earlier iterations of the project, including the first browser-only version where the game logic ran client-side and data was stored in `localStorage`.

## Author

**Deepali Yadav** · GitHub [@deepali0104](https://github.com/deepali0104)
