# Deploying to Render

The repo deploys as **two Render services** from one Blueprint (`render.yaml`):

| Service | Type | What it runs | Plan |
|---|---|---|---|
| `tic-tac-toe-api` | Web Service (Node 24) | `backend/`: Express API + SQLite on a 1 GB persistent disk at `/var/data` | `0.5c-512mb` (paid; legacy name "Starter") + disk ($0.25/GB/month) |
| `tic-tac-toe-web` | Static Site | `frontend/dist/`: the Stitch pages with compiled Tailwind | Free |

Check current prices for `0.5c-512mb` on https://render.com/pricing before you start.

> **Why the API is not on the Free plan:** Render's free web services have no persistent disk,
> so the SQLite file (scores, history, games) would be erased on every deploy, restart, and
> after 15 minutes without traffic. If you only want a throwaway demo, see
> [Free demo](#free-demo-data-is-not-kept) at the end.

---

## 1. Put the code on GitHub

Render deploys from a Git repository (GitHub, GitLab or Bitbucket). The local repo has already
been initialised and committed. Create an **empty** repository on GitHub (no README, no
.gitignore), e.g. `tic-tac-toe`, then in PowerShell:

```powershell
cd C:\Users\ukv-905\Documents\tic-tac-toe
git remote add origin https://github.com/<your-username>/tic-tac-toe.git
git branch -M main
git push -u origin main
```

Check on GitHub that `render.yaml` is in the repository root, and that no `node_modules`,
`.env`, `*.db` or `frontend/dist` folders were uploaded (they are git-ignored).

## 2. Work out your two URLs

Render gives each service the URL `https://<service-name>.onrender.com`. With the names in
`render.yaml` they will be:

* API: `https://tic-tac-toe-api.onrender.com`
* Site: `https://tic-tac-toe-web.onrender.com`

If a name is already taken, Render adds a suffix (for example `tic-tac-toe-api-x7k2`). You
correct this in step 5.

## 3. Create the Blueprint

1. Sign in at https://dashboard.render.com and connect your GitHub account.
2. Click **New → Blueprint**.
3. Select your `tic-tac-toe` repository and branch `main`. Render finds `render.yaml`.
4. Give the Blueprint a name (e.g. `tic-tac-toe`).
5. Render asks for the two values marked `sync: false`:

   | Service | Key | Value |
   |---|---|---|
   | tic-tac-toe-api | `CORS_ORIGINS` | `https://tic-tac-toe-web.onrender.com` |
   | tic-tac-toe-web | `API_BASE_URL` | `https://tic-tac-toe-api.onrender.com/api` |

   No trailing slash on `CORS_ORIGINS`; `API_BASE_URL` must end in `/api`.
6. Click **Deploy Blueprint**. Render may ask for a payment method for the paid API plan.

The first deploy takes a few minutes. Watch both services' **Logs**:

* API: `Tic Tac Toe API (production) listening on http://0.0.0.0:10000/api` and
  `Database: /var/data/tictactoe.db`
* Site: `Built dist/ for API https://tic-tac-toe-api.onrender.com/api`

## 4. Check it works

```powershell
Invoke-RestMethod https://tic-tac-toe-api.onrender.com/api/health
```

That should return `success: True` and `status: ok`. Then open
`https://tic-tac-toe-web.onrender.com/`, play a game in each mode, and refresh the page; the
scores must remain. In the browser console (F12) there should be no CORS or
Content-Security-Policy errors.

## 5. If Render gave your services different URLs

Open each service in the dashboard and copy its real URL (shown under the service name), then:

1. **tic-tac-toe-api → Environment**: set `CORS_ORIGINS` to the site's real URL → **Save changes**
   (the API restarts automatically).
2. **tic-tac-toe-web → Environment**: set `API_BASE_URL` to `<api real URL>/api` → **Save, rebuild,
   and deploy**. The URL is compiled into the site at build time, so a rebuild is required.

Symptoms of a wrong value: the site shows "Can't reach the game server…", and the browser console
shows a CORS error (wrong `CORS_ORIGINS`) or a CSP `connect-src` error (wrong `API_BASE_URL`).

## 6. Optional: custom domain

1. **tic-tac-toe-web → Settings → Custom Domains**: add e.g. `play.example.com` and create the
   DNS record Render shows.
2. Add the new origin to the API: `CORS_ORIGINS=https://tic-tac-toe-web.onrender.com,https://play.example.com`.
3. For an API domain such as `api.example.com`, add it to `tic-tac-toe-api` and set the site's
   `API_BASE_URL=https://api.example.com/api`, then rebuild the site.

---

## Updating the app

Push to `main`. Each service redeploys only when its own folder changes (`buildFilter`).

```powershell
git add -A
git commit -m "Describe the change"
git push
```

Things to expect:

* With a disk attached, Render stops the old API instance before starting the new one, so the
  API is unavailable for a few seconds during each deploy. The frontend shows a "Retry" message
  during that window.
* A service with a disk cannot be scaled to more than one instance. One `0.5c-512mb` instance
  easily handles a Tic Tac Toe game (each Minimax move takes well under a millisecond).
* Roll back from the service's **Events** page if a deploy misbehaves.

## Backups

Render takes automatic daily snapshots of the disk (**tic-tac-toe-api → Disks**). For a manual
copy, open **tic-tac-toe-api → Shell** and run:

```bash
node -e "new (require('node:sqlite').DatabaseSync)('/var/data/tictactoe.db').exec(\"VACUUM INTO '/var/data/backup-$(date +%F).db'\")"
wormhole send /var/data/backup-$(date +%F).db
```

Then run `wormhole receive` on your PC with the code it prints (install with `pip install magic-wormhole`).

## Environment variables (API)

| Key | Render value | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | binds 0.0.0.0, requires CORS_ORIGINS, enables HSTS + request logs |
| `DATABASE_PATH` | `/var/data/tictactoe.db` | must be under the disk mount path |
| `CORS_ORIGINS` | site URL(s), comma-separated | only these origins can call the API from a browser |
| `RATE_LIMIT_PER_MINUTE` | `300` | per client IP; `0` turns it off |
| `STALE_GAME_DAYS` | `7` | unfinished games untouched this long are deleted |
| `PORT` | *(set by Render)* | do not set it yourself |

## Troubleshooting

| Problem | Fix |
|---|---|
| API deploy fails with `Invalid configuration: CORS_ORIGINS must list…` | Set `CORS_ORIGINS` on the API service. |
| Site build fails with `API_BASE_URL must be the full backend API URL…` | Set `API_BASE_URL` (https, ending in `/api`) on the static site and redeploy. |
| Scores reset after a deploy | `DATABASE_PATH` is not under `/var/data`, or the disk is missing (check **Disks**). |
| `429 Too many requests` | Raise `RATE_LIMIT_PER_MINUTE`. |
| Health check failing | Check the API logs; `/api/health` returns 503 when the database cannot be opened. |

## Free demo (data is not kept)

For a free preview only, edit `render.yaml` before creating the Blueprint: set the API's
`plan: free` and delete its `disk:` block, and set `DATABASE_PATH: ./database/tictactoe.db`.
Everything else is the same. Scores and history will be **lost** whenever the free service
restarts or spins down after 15 idle minutes, and the first request after a spin-down takes about
a minute. For permanent data on the free tier you would need to move from SQLite to Render
Postgres, which means changing the backend's `models/`.
