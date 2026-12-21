/**
 * Frontend configuration. Only public settings belong here; secrets stay in backend/.env.
 *
 * Which backend the pages call:
 *   - opened from localhost / 127.0.0.1 -> the local backend on port 3000
 *   - anywhere else (e.g. the Render site) -> PRODUCTION_API_BASE_URL
 * `npm run build` writes the API_BASE_URL environment variable into this file
 * instead, if that variable is set; otherwise it uses PRODUCTION_API_BASE_URL.
 * The backend must list this site's address in CORS_ORIGINS.
 *
 * window.TTT_CONFIG_OVERRIDE (if defined before this script runs) replaces any
 * value; the end-to-end test uses it to point at a throwaway backend.
 */
const PRODUCTION_API_BASE_URL = 'https://tic-tac-toe-k616.onrender.com/api';

const IS_LOCAL = ['localhost', '127.0.0.1', ''].includes(location.hostname);

window.TTT_CONFIG = Object.freeze(Object.assign({
  // `npm run build` replaces this line with the final URL.
  API_BASE_URL: /* build:API_BASE_URL */ IS_LOCAL ? `http://${location.hostname || 'localhost'}:3000/api` : PRODUCTION_API_BASE_URL,
  REQUEST_TIMEOUT_MS: 8000,
  // Pause after a finished game so the winning line is visible before the results screen opens.
  RESULTS_REDIRECT_DELAY_MS: 1600,
  // Delay between showing the player's mark and the computer's reply (display only).
  AI_REPLY_DISPLAY_DELAY_MS: 380,
}, window.TTT_CONFIG_OVERRIDE || {}));
