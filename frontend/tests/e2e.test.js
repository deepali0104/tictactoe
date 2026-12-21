/**
 * Frontend ↔ backend integration test in headless Chrome/Edge (DevTools protocol,
 * Node's built-in WebSocket; no npm dependencies).
 *
 * Starts its own backend (temp SQLite file, port 3197) and frontend (port 5197),
 * so it never touches your dev database. Screenshots: ../.agents/screenshots/.
 *   cd frontend; npm run test:e2e
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer, SRC_ROOT, DIST_ROOT } = require('../scripts/dev-server');
const { spawnSync } = require('node:child_process');

// --dist: build the production bundle (compiled Tailwind, CSP, no CDN) and test that instead.
const USE_DIST = process.argv.includes('--dist');

const FRONT_PORT = 5197;
const API_PORT = 3197;
const DEBUG_PORT = 9341;
const FRONT = `http://localhost:${FRONT_PORT}`;
const API = `http://localhost:${API_PORT}/api`;
const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, '.agents', 'screenshots', USE_DIST ? 'dist' : 'src');
const BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, cond, detail) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}${detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ''}`); }
}
async function waitFor(fn, timeout = 6000, interval = 60) {
  const end = Date.now() + timeout;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* retry */ }
    if (Date.now() > end) return null;
    await sleep(interval);
  }
}

/* ---------- Static check: no game rules in the frontend ---------- */
function staticChecks() {
  console.log('Frontend contains no game logic');
  const dir = path.resolve(__dirname, '..', 'js');
  const src = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'tailwind.config.js')
    .map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
  const forbidden = [/minimax/i, /WINNING_LINES/, /checkWinner|checkDraw|getBestMove|getComputerMove/, /\[\s*0\s*,\s*1\s*,\s*2\s*\]/];
  for (const re of forbidden) {
    const hit = src.find(([, s]) => re.test(s));
    check(`no ${re} in frontend/js`, !hit, hit && hit[0]);
  }
  const ls = src.filter(([, s]) => /localStorage\.(get|set)Item\((?!SOUND_KEY)/.test(s)).map(([f]) => f);
  check('localStorage only used for the sound preference', ls.length === 0, ls);
}

function startBackend(dbPath) {
  const proc = spawn(process.execPath, [path.join(ROOT, 'backend', 'src', 'server.js')], {
    env: { ...process.env, PORT: String(API_PORT), HOST: '::', DATABASE_PATH: dbPath, CORS_ORIGINS: FRONT, RATE_LIMIT_PER_MINUTE: '0' }, // test polls fast; limiter has its own backend test
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  proc.stderr.on('data', (d) => process.stderr.write(`[backend] ${d}`));
  return proc;
}
const backendUp = () => waitFor(async () => (await fetch(`${API}/health`)).ok, 8000);
const apiGet = async (p) => (await (await fetch(API + p)).json()).data;

async function main() {
  staticChecks();
  fs.mkdirSync(SHOTS, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ttt-e2e-'));
  const dbPath = path.join(tmp, 'e2e.db');
  let backend = startBackend(dbPath);
  if (USE_DIST) {
    const b = spawnSync(process.execPath, [path.join(SRC_ROOT, 'scripts', 'build.js')], { env: { ...process.env, API_BASE_URL: API }, encoding: 'utf8' });
    if (b.status !== 0) throw new Error(`build failed: ${b.stderr}`);
    console.log(`Testing production build (${b.stdout.trim().split('\n')[0]})`);
  }
  const front = createServer({ root: USE_DIST ? DIST_ROOT : SRC_ROOT }).listen(FRONT_PORT, 'localhost');
  if (!(await backendUp())) throw new Error('backend did not start');

  const exe = BROWSERS.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('No Chrome/Edge found');
  const browser = spawn(exe, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${path.join(tmp, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1280,1100', 'about:blank'], { stdio: 'ignore' });

  try {
    const target = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()).find((t) => t.type === 'page'), 10000);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0;
    const pending = new Map();
    const exceptions = [];
    const cspViolations = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return; }
      if (d.method === 'Log.entryAdded' && /Content Security Policy|Refused to/i.test(d.params.entry.text)) cspViolations.push(d.params.entry.text);
      if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') {
        const msg = d.params.args.map((a) => a.value || a.description || '').join(' ');
        if (/Content Security Policy|Refused to/i.test(msg)) cspViolations.push(msg);
      }
      if (d.method === 'Runtime.exceptionThrown') exceptions.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval error');
      return r.result?.result?.value;
    };
    const text = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim()`);
    const click = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
    const board = () => evaluate(`[...document.querySelectorAll('.cell-btn')].map(b => b.querySelector('circle') ? 'O' : b.querySelector('line') ? 'X' : null)`);
    const loc = () => evaluate('location.pathname + location.search');
    const gameIdInUrl = () => evaluate(`new URLSearchParams(location.search).get('game')`);
    const turn = () => text('#turnIndicatorText');
    const toastText = () => evaluate(`[...document.querySelectorAll('[data-toast-id], .toast-enter')].map(t => t.textContent.trim()).join(' | ')`);
    const go = async (url) => { await send('Page.navigate', { url }); await sleep(200); await waitFor(() => evaluate(`document.readyState === 'complete' && !!window.TTT && !!window.TTT.ui`)); };
    const gameReady = () => waitFor(async () => (await turn()) !== 'Connecting…' && !!(await gameIdInUrl()));
    const clickCell = async (i) => {
      await waitFor(() => evaluate(`!document.querySelector('[data-index="${i}"]').disabled`), 3000);
      await click(`[data-index="${i}"]`);
    };
    /** Clicks cells in order (friend mode), waiting for the server to accept each. */
    const playCells = async (cells) => {
      for (const i of cells) {
        const before = (await board()).filter(Boolean).length;
        await clickCell(i);
        await waitFor(async () => (await board()).filter(Boolean).length > before, 3000);
      }
    };
    const shot = async (name) => {
      await sleep(600);
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64'));
    };
    const onResults = () => waitFor(async () => (await loc()).startsWith('/results.html'), 5000);
    const resultsReady = () => waitFor(async () => !(await text('#resultHeadline')).startsWith('Loading'), 5000);
    const visible = (id) => evaluate(`getComputedStyle(document.getElementById('${id}')).display !== 'none'`);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.TTT_CONFIG_OVERRIDE = { API_BASE_URL: ${JSON.stringify(API)} };` });

    console.log('Dashboard');
    await go(`${FRONT}/`);
    await sleep(400);
    check('dashboard renders the Stitch heading', (await text('h1')) === 'A Classic Game. A Timeless Challenge.');
    check('health check passes (no offline toast)', (await toastText()) === '');
    check('mode cards link to game.html', (await evaluate(`[...document.querySelectorAll('main a')].map(a => a.getAttribute('href')).join(',')`)) === 'game.html?mode=friend,game.html?mode=ai');
    await click('#soundToggleBtn');
    check('sound toggle', (await text('#soundIcon')) === 'volume_off');
    await click('#soundToggleBtn');
    if (USE_DIST) {
      check('production build: no Tailwind CDN script', !(await evaluate(`!!document.querySelector('script[src*="cdn.tailwindcss"]')`)));
      check('production build: compiled CSS applied (bg-primary)', (await evaluate(`getComputedStyle(document.querySelector('[data-component-id="card-interactive-2"]')).backgroundColor`)) === 'rgb(17, 17, 17)');
      check('production build: Inter font applied', /Inter/.test(await evaluate(`getComputedStyle(document.querySelector('h1')).fontFamily`)));
    }
    await shot('v2-1-dashboard');

    console.log('Player vs Player');
    await click('[data-component-id="card-interactive"]');
    await gameReady();
    const firstId = await gameIdInUrl();
    check('POST /api/games created a game; id in URL', /^[0-9a-f-]{36}$/.test(firstId || ''), await loc());
    check('empty board, X to move, scores 00', (await board()).every((c) => c === null) && (await turn()) === "Player X's Turn" && (await text('#scoreX')) === '00');
    check('history empty state', (await text('#historyList')).includes('No games yet'));
    await clickCell(4);
    await waitFor(async () => (await turn()) === "Player O's Turn");
    check('server accepted X at 4; turn switched to O', (await board())[4] === 'X' && (await turn()) === "Player O's Turn");
    check('occupied cell disabled', await evaluate(`document.querySelector('[data-index="4"]').disabled`));
    await playCells([0]);
    const serverGame = (await apiGet(`/games/${firstId}`)).game;
    check('server board matches UI', serverGame.board[4] === 'X' && serverGame.board[0] === 'O');
    await shot('v2-2-game-midgame');

    await go(`${FRONT}/game.html?mode=friend&game=${firstId}`);
    await gameReady();
    check('refresh resumes the same server game', (await gameIdInUrl()) === firstId && (await board())[4] === 'X' && (await board())[0] === 'O');

    await click('#restartBtn');
    await waitFor(async () => (await gameIdInUrl()) !== firstId && (await turn()) === "Player X's Turn");
    check('Restart creates a fresh game', (await board()).every((c) => c === null));
    check('old game marked abandoned on the server', (await apiGet(`/games/${firstId}`)).game.status === 'abandoned');

    await playCells([0, 3, 1, 4, 2]);
    await waitFor(async () => (await text('#resultHeadline')) === 'Player X Wins!' && (await visible('resultBanner')));
    check('X wins: banner from server result', (await text('#resultSubtext')) === 'Top Row victory in 5 moves.');
    check('winning line drawn', await waitFor(() => visible('winLineSvg'), 1500));
    check('non-winning marks dimmed', await waitFor(() => evaluate(`[3,4].every(i => getComputedStyle(document.querySelector('[data-index="'+i+'"] svg')).opacity === '0.4')`), 1500));
    check('cells locked after win', await evaluate(`[...document.querySelectorAll('.cell-btn')].every(b => b.disabled)`));
    check('scoreboard from server', await waitFor(async () => (await text('#scoreX')) === '01' && (await text('#gamesPlayedText')) === 'Games 01'));
    check('history from server', await waitFor(async () => (await text('#historyCountText')) === '1'));
    await shot('v2-3-game-x-wins');
    const wonId = await gameIdInUrl();

    console.log('Results screen');
    check('navigates to results.html?game=<id>', await onResults());
    await resultsReady();
    check('results URL carries the game id', (await loc()) === `/results.html?game=${wonId}`);
    check('results headline', (await text('#resultHeadline')) === 'Player X Wins!');
    check('results subtext', (await text('#resultSubtext')).startsWith('Top Row victory secured in 5 moves'));
    check('results scoreboard', (await text('#resScoreX')) === '01' && (await text('#resScoreO')) === '00');
    check('results board + win line', (await evaluate(`document.querySelectorAll('#resultBoardGrid svg.w-12').length`)) === 5 && (await waitFor(() => visible('resWinLineSvg'), 1500)));
    check('latest game highlighted in history', await evaluate(`!!document.querySelector('#historyList li.bg-primary')`));
    await shot('v2-4-results-x-wins');
    await click('#playAgainLink');
    await waitFor(async () => (await loc()).startsWith('/game.html'));
    await gameReady();
    check('Play Again (POST /restart): fresh board, scores kept', (await board()).every((c) => c === null) && (await gameIdInUrl()) !== wonId && (await waitFor(async () => (await text('#scoreX')) === '01')));

    await playCells([0, 1, 3, 4, 8, 7]);
    await waitFor(async () => (await text('#resultHeadline')) === 'Player O Wins!');
    check('O wins via column', (await text('#resultSubtext')) === 'Center Column victory in 6 moves.');
    await click('#playAgainBtn'); // cancels the redirect
    await gameReady();
    await waitFor(async () => (await board()).every((c) => c === null));
    await playCells([0, 1, 2, 4, 3, 5, 7, 6, 8]);
    await waitFor(async () => (await text('#resultHeadline')) === "It's a Draw!");
    check('draw detected by server', (await text('#resultSubtext')) === 'Board filled in 9 moves.' && !(await visible('winLineSvg')));
    check('draw scored', await waitFor(async () => (await text('#scoreDraws')) === '01'));
    await onResults();
    await resultsReady();
    check('results shows draw', (await text('#resultHeadline')) === "It's a Draw!" && (await text('#resultIconLarge')) === 'balance');
    await shot('v2-5-results-draw');

    console.log('Player vs Computer');
    await go(`${FRONT}/game.html?mode=ai`);
    await gameReady();
    check('AI mode labels', (await text('#modeLabelText')) === 'AI Mode' && (await text('#labelPlayerO')) === 'Computer (O)');
    check('AI scoreboard separate', await waitFor(async () => (await text('#gamesPlayedText')) === 'Games 00'));
    await click('[data-index="0"]');
    await click('[data-index="1"]');
    await click('[data-index="2"]');
    check('busy state while waiting for the computer', await waitFor(async () => (await turn()) === 'Computer is thinking…', 1500));
    await waitFor(async () => (await board()).includes('O'), 3000);
    const b1 = await board();
    check('rapid clicks: only one X sent', b1.filter((c) => c === 'X').length === 1, b1);
    check('computer (server) replied in the center', b1[4] === 'O');
    for (let n = 0; n < 5; n++) {
      if (await visible('resultBanner')) break;
      await waitFor(async () => (await turn()) === "Player X's Turn" || (await visible('resultBanner')), 3000);
      if (await visible('resultBanner')) break;
      const b = await board();
      const before = b.filter(Boolean).length;
      await clickCell(b.indexOf(null));
      await waitFor(async () => (await board()).filter(Boolean).length > before + 1 || (await visible('resultBanner')), 3000);
    }
    const aiResult = await text('#resultHeadline');
    check('AI game ends without a human win', ['Computer Wins!', "It's a Draw!"].includes(aiResult), aiResult);
    await shot('v2-6-game-ai');
    const aiGameId = await gameIdInUrl();
    const cheat = await evaluate(`fetch(${JSON.stringify(API)} + '/games/' + ${JSON.stringify(aiGameId)} + '/move', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ position: 8, player: 'X' }) }).then(r => r.status)`);
    check('server rejects moves after game over, even from devtools', cheat === 409);
    await onResults();
    await resultsReady();
    check('results in AI mode', (await text('#resultModeText')) === 'AI Mode' && (await text('#resLabelO')) === 'Computer (O)');
    await shot('v2-7-results-ai');

    console.log('Cheating attempts from the browser');
    const g = await evaluate(`TTT.api.createGame('ai').then(d => d.game.id)`);
    const asO = await evaluate(`TTT.api.makeMove('${g}', 0, 'O').then(() => 'accepted', e => e.code)`);
    check('cannot play as O in AI mode', asO === 'NOT_YOUR_TURN');
    const bad = await evaluate(`TTT.api.makeMove('${g}', 42, 'X').then(() => 'accepted', e => e.status + ' ' + e.code)`);
    check('invalid position rejected', bad === '400 INVALID_POSITION');

    console.log('Reset Scores / Clear History');
    await go(`${FRONT}/game.html?mode=friend`);
    await gameReady();
    await waitFor(async () => (await text('#gamesPlayedText')) === 'Games 03');
    await click('#resetScoresBtn');
    check('Reset Scores (server) zeroes the board', await waitFor(async () => (await text('#scoreX')) === '00' && (await text('#scoreDraws')) === '00'));
    check('server scores reset', (await apiGet('/scores?mode=friend')).scores.totalGames === 0);
    await click('#clearHistoryBtn');
    check('clear history asks for confirmation', await evaluate(`!!document.querySelector('dialog[open]')`));
    await click('dialog[open] button[value="cancel"]');
    check('cancel keeps server history', (await apiGet('/history')).total === 4);
    await click('#clearHistoryBtn');
    await click('dialog[open] button[value="confirm"]');
    check('confirm clears server history', await waitFor(async () => (await text('#historyCountText')) === '0' && (await apiGet('/history')).total === 0), { badge: await text('#historyCountText'), server: (await apiGet('/history')).total, toasts: await toastText() });

    console.log('Error handling');
    await go(`${FRONT}/game.html?mode=friend&game=00000000-0000-4000-8000-000000000000`);
    await gameReady();
    check('unknown game id -> new game + message', (await toastText()).includes('could not be found') && (await gameIdInUrl()) !== '00000000-0000-4000-8000-000000000000');
    await go(`${FRONT}/results.html?game=not-a-real-id`);
    check('results with bad id -> dashboard', await waitFor(async () => (await loc()) === '/index.html' || (await loc()) === '/', 4000));

    backend.kill();
    await sleep(500);
    await go(`${FRONT}/game.html?mode=ai`);
    // Refused (network) or, on Windows "localhost", a timeout: both must point at the backend.
    const offline = await waitFor(async () => (await toastText()).includes('Is the backend running?'), 12000);
    check('backend offline: error message with Retry', offline && (await evaluate(`[...document.querySelectorAll('button')].some(b => b.textContent === 'Retry')`)));
    check('board stays locked while offline', (await turn()) === 'Connecting…' && (await evaluate(`[...document.querySelectorAll('.cell-btn')].every(b => b.disabled)`)));
    await shot('v2-8-offline');
    backend = startBackend(dbPath);
    check('backend restarted', !!(await backendUp()));
    // Press Retry whenever it is offered. Locally on Windows, connections opened while the server was
    // down can stall Chrome's per-host pool for a few seconds; on Render this does not occur.
    const clickRetry = () => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent === 'Retry'); if (b) b.click(); return !!b; })()`);
    await clickRetry();
    check('Retry recovers once the backend is back', await waitFor(async () => { if ((await turn()) === "Player X's Turn") return true; await clickRetry(); return false; }, 30000, 1000), { turn: await turn(), toasts: await toastText() });
    check('data survived the backend restart (SQLite)', (await apiGet('/scores?mode=ai')).scores.totalGames === 1);

    check('no uncaught JavaScript exceptions', exceptions.length === 0, exceptions);
    check('no Content-Security-Policy violations', cspViolations.length === 0, cspViolations);
    ws.close();
  } finally {
    browser.kill();
    backend.kill();
    front.close();
    await sleep(400);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* Windows file locks */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll integration checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
