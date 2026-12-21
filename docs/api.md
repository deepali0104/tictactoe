# REST API

Base URL: `http://localhost:3000/api`. Bodies are JSON (`Content-Type: application/json`, max 10 KB).

Every response uses one envelope:

```json
{ "success": true,  "data": { ... } }
{ "success": false, "error": { "code": "CELL_OCCUPIED", "message": "Cell 4 is already taken.", "details": { "position": 4 } } }
```

## Endpoints

| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | `/health` | | 200 `{ status: "ok", uptimeSeconds, timestamp }` |
| POST | `/games` | `{ "mode": "friend" \| "ai" }` | 201 `{ game }` + `Location` header |
| GET | `/games/:id` | | 200 `{ game }` |
| POST | `/games/:id/move` | `{ "position": 0-8, "player": "X" \| "O" }` | 200 `{ game, moves }` |
| POST | `/games/:id/restart` | | 201 `{ game }` (a **new** game in the same mode) |
| GET | `/scores` | `?mode=friend\|ai` (optional) | 200 `{ scores }` (one mode, or `{ friend, ai }`) |
| POST | `/scores/reset` | `{ "mode": "friend" \| "ai" }` (optional; omit for both) | 200 `{ scores }` |
| GET | `/history` | `?mode=`, `?limit=1-100` (default 50), `?offset=` | 200 `{ history, total, limit, offset }` |
| DELETE | `/history` | | 200 `{ deleted }` |

### Game object

```json
{
  "id": "b3c1…-uuid", "mode": "ai",
  "board": ["X", null, null, null, "O", null, null, null, null],
  "currentPlayer": "X", "status": "in_progress",
  "winner": null, "isDraw": false, "winningLine": null, "winningLineLabel": null,
  "moveCount": 2, "availableMoves": [1, 2, 3, 5, 6, 7, 8],
  "createdAt": "…", "completedAt": null,
  "result": null
}
```

`status` is `in_progress`, `completed` or `abandoned` (restarted before finishing). When completed,
`winner` is `"X"`, `"O"` or `null` (draw), `winningLine` is e.g. `[0, 4, 8]`, and `result` is the
history entry: `{ id, gameId, mode, winner, result: "win"|"loss"|"draw", lineLabel, moves, createdAt }`.
`result` (win/loss/draw) is from Player X's side; `id` is the game number shown in the UI.

### Moves

`moves` lists what the request changed, in order. In AI mode one call returns both moves:

```json
"moves": [{ "player": "X", "position": 0 }, { "player": "O", "position": 4 }]
```

The `player` field is the client's claim of whose turn it is; the server checks it, which stops
double clicks and replays. In AI mode the client may only send `"X"`.

## Error codes

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_MODE` | mode missing or not `friend`/`ai` |
| 400 | `INVALID_GAME_ID` | `:id` is not a UUID |
| 400 | `INVALID_POSITION` | position not an integer 0–8 |
| 400 | `INVALID_PLAYER` | player not `X`/`O` |
| 400 | `INVALID_QUERY` | bad `limit`/`offset` |
| 400 | `INVALID_JSON` | malformed body |
| 404 | `GAME_NOT_FOUND` / `ROUTE_NOT_FOUND` | |
| 409 | `CELL_OCCUPIED` | cell already taken |
| 409 | `NOT_YOUR_TURN` | wrong player, or `O` in AI mode |
| 409 | `GAME_OVER` | game already finished |
| 409 | `GAME_ABANDONED` | game was restarted |
| 409 | `CONCURRENT_UPDATE` | the game changed during the request; reload and retry |
| 413 | `PAYLOAD_TOO_LARGE` | body over 10 KB |
| 429 | `RATE_LIMITED` | more than `RATE_LIMIT_PER_MINUTE` requests from one IP (see `Retry-After`) |
| 503 | `DATABASE_UNAVAILABLE` | `/api/health` only: the database cannot be queried |
| 500 | `GAME_DATA_CORRUPTED` | stored record is invalid |
| 500 | `INTERNAL_ERROR` | anything unexpected (details only in server logs) |

## Examples (PowerShell)

```powershell
$api = 'http://localhost:3000/api'
$game = (Invoke-RestMethod -Method Post "$api/games" -ContentType 'application/json' -Body '{"mode":"ai"}').data.game
Invoke-RestMethod -Method Post "$api/games/$($game.id)/move" -ContentType 'application/json' -Body '{"position":0,"player":"X"}'
Invoke-RestMethod "$api/scores"
Invoke-RestMethod "$api/history?limit=5"
```
