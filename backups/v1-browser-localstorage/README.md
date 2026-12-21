# Monochrome Tic Tac Toe

Stitch frontend (`stitch_monochrome_tic_tac_toe/`) with game logic, Minimax AI,
scoreboard, history and localStorage persistence. Plain HTML + Tailwind CDN +
vanilla JS; no build step and no npm dependencies.

## Run

Open `stitch_monochrome_tic_tac_toe/main_dashboard/code.html` in a browser.

Or serve over HTTP: `npm start` → http://localhost:5173/
(On this machine the antivirus blocks browser URLs containing `/game`, so use
the file option above.)

## Test

```
npm test              # 48 unit tests: engine, AI, storage, session rules
npm run test:browser  # end-to-end in headless Chrome/Edge, screenshots in .agents/screenshots/
```

## Code layout (`stitch_monochrome_tic_tac_toe/js/`)

| File | Role |
|---|---|
| `game-engine.js` | Pure rules: board, moves, win/draw, Minimax AI, score math |
| `storage.js` | localStorage persistence with validation and an in-memory fallback |
| `game-session.js` | Turn locking, AI scheduling/cancellation, record-once scoring, resume after refresh |
| `ui-common.js` | Shared UI: navigation, sound, symbols, win line, history list, confirm dialog |
| `dashboard-page.js`, `game-page.js`, `results-page.js` | Per-screen controllers |

The original Stitch export is kept unchanged in `stitch_backup_original/`.
