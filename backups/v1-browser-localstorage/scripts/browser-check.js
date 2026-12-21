/**
 * End-to-end check of the real pages in headless Chrome/Edge via the DevTools
 * protocol (Node >= 22 built-in WebSocket, no npm dependencies).
 *   npm run test:browser
 * Screenshots are written to .agents/screenshots/.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SERVER_PORT = 5199;
const DEBUG_PORT = 9339;
const APP_DIR = path.resolve(__dirname, '..', 'stitch_monochrome_tic_tac_toe');
// Default: open the files directly (file://), like the original Stitch export.
// `--http` serves them through scripts/serve.js instead.
const USE_HTTP = process.argv.includes('--http');
const BASE = USE_HTTP
  ? `http://127.0.0.1:${SERVER_PORT}`
  : 'file:///' + APP_DIR.replace(/\\/g, '/').replace(/^\//, '');
const SHOTS = path.resolve(__dirname, '..', '.agents', 'screenshots');

const BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, cond, detail) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}${detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ''}`); }
}

async function waitFor(fn, timeout = 8000, interval = 100) {
  const end = Date.now() + timeout;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* retry */ }
    if (Date.now() > end) return null;
    await sleep(interval);
  }
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = USE_HTTP
    ? spawn(process.execPath, [path.join(__dirname, 'serve.js')], { env: { ...process.env, PORT: String(SERVER_PORT) }, stdio: 'ignore' })
    : null;
  const exe = BROWSERS.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('No Chrome/Edge found');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ttt-cdp-'));
  const browser = spawn(exe, [
    '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1280,1100', '--autoplay-policy=no-user-gesture-required', 'about:blank',
  ], { stdio: 'ignore' });

  const cleanup = () => { try { browser.kill(); } catch (e) {} try { if (server) server.kill(); } catch (e) {} };
  try {
    const targets = await waitFor(async () => {
      const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const list = await r.json();
      return list.find((t) => t.type === 'page');
    });
    if (!targets) throw new Error('DevTools endpoint not reachable');

    const ws = new WebSocket(targets.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (msg) => {
      const data = JSON.parse(msg.data);
      if (data.id && pending.has(data.id)) { pending.get(data.id)(data); pending.delete(data.id); return; }
      if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
      if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') errors.push(data.params.args.map((a) => a.value || a.description).join(' '));
    };
    const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval error');
      return r.result?.result?.value;
    };
    const ready = (marker) => waitFor(() => evaluate(`document.readyState === 'complete' && !!(${marker})`));
    const go = async (url, marker = 'window.TTT') => { await send('Page.navigate', { url }); await sleep(150); return ready(marker); };
    const shot = async (name) => {
      await sleep(600);
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64'));
    };
    const click = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
    const text = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim()`);
    const board = () => evaluate(`[...document.querySelectorAll('.cell-btn')].map(b => b.querySelector('circle') ? 'O' : b.querySelector('line') ? 'X' : null)`);
    // Path relative to the app folder, e.g. "/game_interface_scoreboard/code.html?mode=ai"
    const url = () => evaluate(`decodeURIComponent(location.pathname).replace(/^.*stitch_monochrome_tic_tac_toe/, '') + location.search`);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });

    console.log('Dashboard');
    await go(`${BASE}/main_dashboard/code.html`, 'window.TTT && document.getElementById("soundToggleBtn")');
    await evaluate('localStorage.clear()');
    await go(`${BASE}/main_dashboard/code.html`);
    check('dashboard loads with heading', (await text('h1')) === 'A Classic Game. A Timeless Challenge.');
    check('Play with Friend card links to 2P mode', (await evaluate(`document.querySelector('[data-component-id="card-interactive"]').getAttribute('href')`)).includes('mode=friend'));
    check('Play with Computer card links to AI mode', (await evaluate(`document.querySelector('[data-component-id="card-interactive-2"]').getAttribute('href')`)).includes('mode=ai'));
    await click('#soundToggleBtn');
    check('sound toggle mutes and persists', (await text('#soundIcon')) === 'volume_off' && (await evaluate(`localStorage.getItem('ttt_sound')`)) === 'false');
    await click('#soundToggleBtn');
    check('sound toggle unmutes', (await text('#soundIcon')) === 'volume_up');
    await shot('1-dashboard');

    console.log('Player vs Player');
    await click('[data-component-id="card-interactive"]');
    await ready('window.TTT && window.TTT.gamePage');
    check('URL is the game page in friend mode (?new removed)', (await url()) === '/game_interface_scoreboard/code.html?mode=friend', await url());
    check('empty board, scores 00, X to move',
      JSON.stringify(await board()) === JSON.stringify(Array(9).fill(null)) && (await text('#scoreX')) === '00' && (await text('#turnIndicatorText')) === "Player X's Turn");
    check('history shows empty state', (await text('#historyCountText')) === '0' && (await text('#historyList')).includes('No games yet'));
    await click('[data-index="4"]');
    check('turn passes to Player O', (await text('#turnIndicatorText')) === "Player O's Turn");
    await click('[data-index="4"]');
    check('occupied cell is disabled and unchanged', (await evaluate(`document.querySelector('[data-index="4"]').disabled`)) === true && (await board()).filter(Boolean).length === 1);
    await click('[data-index="0"]');
    await shot('2-game-pvp-midgame');

    await go(`${BASE}/game_interface_scoreboard/code.html?mode=friend`, 'window.TTT && window.TTT.gamePage');
    const resumed = await board();
    check('refresh resumes the in-progress round', resumed[4] === 'X' && resumed[0] === 'O', resumed);
    await click('#restartBtn');
    check('Restart Game clears the board', (await board()).every((v) => v === null));

    for (const i of [0, 3, 1, 4, 2]) await click(`[data-index="${i}"]`); // X top row
    check('X wins: result banner shown', (await evaluate(`!document.getElementById('resultBanner').hidden`)) && (await text('#resultHeadline')) === 'Player X Wins!');
    // Check what is actually rendered (computed style), not just attributes/classes.
    check('winning line drawn', await waitFor(() => evaluate(`(() => { const s = document.getElementById('winLineSvg'); return getComputedStyle(s).display !== 'none' && document.getElementById('winLineFg').style.strokeDashoffset === '0'; })()`), 2000));
    check('non-winning marks dimmed', await evaluate(`[3,4].every(i => getComputedStyle(document.querySelector('[data-index="'+i+'"] svg')).opacity === '0.4')`));
    // The last mark is still popping in (180ms), so wait for its animation to settle.
    check('winning marks fully visible', await waitFor(() => evaluate(`[0,1,2].every(i => getComputedStyle(document.querySelector('[data-index="'+i+'"] svg')).opacity === '1')`), 1000));
    check('scoreboard updated once', (await text('#scoreX')) === '01' && (await text('#gamesPlayedText')) === 'Games 01');
    check('all cells locked after win', await evaluate(`[...document.querySelectorAll('.cell-btn')].every(b => b.disabled)`));
    await click('[data-index="8"]');
    check('click after win ignored', (await board())[8] === null);
    check('history entry added', (await text('#historyCountText')) === '1' && (await text('#historyList')).includes('Player X Wins!'));
    await shot('3-game-pvp-win');

    console.log('Results screen');
    const onResults = await waitFor(async () => (await url()).startsWith('/game_results_player_x_wins/'), 5000);
    check('auto-navigates to results screen', !!onResults);
    await ready('window.TTT && document.getElementById("resultHeadline")');
    check('results headline', (await text('#resultHeadline')) === 'Player X Wins!');
    check('results subtext names the line', (await text('#resultSubtext')).startsWith('Top Row victory secured in 5 moves'));
    check('results scoreboard', (await text('#resScoreX')) === '01' && (await text('#resScoreO')) === '00' && (await text('#roundText')) === 'Round 1 Complete');
    check('results board rendered', (await evaluate(`[...document.querySelectorAll('#resultBoardGrid [data-index]')].filter(c => c.querySelector('svg')).length`)) === 5);
    check('results win line visible', await waitFor(() => evaluate(`getComputedStyle(document.getElementById('resWinLineSvg')).display !== 'none' && document.getElementById('resWinLineFg').style.strokeDashoffset === '0'`), 2000));
    check('results dims non-winning marks', await evaluate(`[3,4].every(i => getComputedStyle(document.querySelector('#resultBoardGrid [data-index="'+i+'"] svg')).opacity === '0.4')`));
    check('Play Again keeps mode', (await evaluate(`document.getElementById('playAgainLink').getAttribute('href')`)).includes('mode=friend&new=1'));
    await shot('4-results-x-wins');

    await click('#playAgainLink');
    await ready('window.TTT && window.TTT.gamePage');
    check('Play Again: fresh board, X starts, scores kept',
      (await board()).every((v) => v === null) && (await text('#turnIndicatorText')) === "Player X's Turn" && (await text('#scoreX')) === '01');

    // O wins via a column, then a draw
    for (const i of [0, 1, 3, 4, 8, 7]) await click(`[data-index="${i}"]`);
    check('O wins via column', (await text('#resultHeadline')) === 'Player O Wins!' && (await text('#scoreO')) === '01');
    await click('#playAgainBtn'); // banner button cancels the redirect
    for (const i of [0, 1, 2, 4, 3, 5, 7, 6, 8]) await click(`[data-index="${i}"]`);
    check('draw detected', (await text('#resultHeadline')) === "It's a Draw!" && (await text('#scoreDraws')) === '01');
    check('no win line on draw', await evaluate(`getComputedStyle(document.getElementById('winLineSvg')).display === 'none'`));
    await waitFor(async () => (await url()).startsWith('/game_results_player_x_wins/'), 5000);
    await ready('window.TTT && document.getElementById("resultHeadline")');
    check('results screen shows draw', (await text('#resultHeadline')) === "It's a Draw!" && (await text('#resultIconLarge')) === 'balance');
    await shot('5-results-draw');

    console.log('Refresh persistence');
    await go(`${BASE}/game_interface_scoreboard/code.html?mode=friend`, 'window.TTT && window.TTT.gamePage');
    check('scores persist after refresh', (await text('#scoreX')) === '01' && (await text('#scoreO')) === '01' && (await text('#scoreDraws')) === '01' && (await text('#gamesPlayedText')) === 'Games 03');
    check('history persists (3 games)', (await text('#historyCountText')) === '3');

    console.log('Player vs Computer');
    await click('#switchModeBtn');
    check('switch mode -> AI labels', (await text('#modeLabelText')) === 'AI Mode' && (await text('#labelPlayerO')) === 'Computer (O)' && (await url()).endsWith('mode=ai'));
    check('AI scoreboard is separate', (await text('#scoreX')) === '00');
    await click('[data-index="0"]');
    await click('[data-index="1"]');
    await click('[data-index="2"]');
    check('rapid clicks during AI turn ignored', (await board()).filter((v) => v === 'X').length === 1);
    check('busy state while AI thinks', (await text('#turnIndicatorText')) === 'Computer is thinking…');
    await waitFor(async () => (await board()).includes('O'), 3000);
    check('AI replied in the center', (await board())[4] === 'O');
    // Human picks the first free cell each time; AI must never lose.
    for (let n = 0; n < 6; n++) {
      if (await evaluate(`!document.getElementById('resultBanner').hidden`)) break;
      await waitFor(() => evaluate(`window.TTT.gamePage.session.getSnapshot().canHumanMove`), 3000);
      const b = await board();
      await click(`[data-index="${b.indexOf(null)}"]`);
      await sleep(700);
    }
    const aiHeadline = await text('#resultHeadline');
    check('AI game finished without a human win', ['Computer Wins!', "It's a Draw!"].includes(aiHeadline), aiHeadline);
    await shot('6-game-ai-result');
    await waitFor(async () => (await url()).startsWith('/game_results_player_x_wins/'), 5000);
    await ready('window.TTT && document.getElementById("resultHeadline")');
    check('results screen in AI mode', (await text('#resultModeText')) === 'AI Mode' && (await text('#resLabelO')) === 'Computer (O)');
    check('history marks AI result', (await text('#historyList')).includes('AI Mode'));
    await shot('7-results-ai');

    console.log('Reset Scores / Clear History / bad data');
    await go(`${BASE}/game_interface_scoreboard/code.html?mode=friend`, 'window.TTT && window.TTT.gamePage');
    await click('[data-index="4"]');
    await click('#resetScoresBtn');
    check('Reset Scores zeroes the scoreboard and board', (await text('#scoreX')) === '00' && (await text('#scoreDraws')) === '00' && (await board()).every((v) => v === null));
    check('Reset Scores disabled when nothing to reset', await evaluate(`document.getElementById('resetScoresBtn').disabled`));
    await click('#clearHistoryBtn');
    check('clear history asks for confirmation', await evaluate(`!!document.querySelector('dialog[open]')`));
    await shot('8-clear-history-dialog');
    await click('dialog[open] button[value="cancel"]');
    check('cancel keeps history', (await text('#historyCountText')) === '4');
    await click('#clearHistoryBtn');
    await click('dialog[open] button[value="confirm"]');
    await sleep(100);
    check('confirm clears history', (await text('#historyCountText')) === '0');

    await evaluate(`localStorage.setItem('ttt_data_v1', '{corrupt'); true`);
    await go(`${BASE}/game_interface_scoreboard/code.html?mode=ai`, 'window.TTT && window.TTT.gamePage');
    check('corrupted storage handled', (await text('#scoreX')) === '00' && (await board()).every((v) => v === null));
    await go(`${BASE}/game_results_player_x_wins/code.html`, 'window.TTT && document.querySelector("h1")');
    await waitFor(async () => (await url()).startsWith('/main_dashboard/'), 3000);
    check('results without a finished game -> dashboard', (await url()).startsWith('/main_dashboard/'));

    check('no JavaScript errors on any page', errors.length === 0, errors);
    ws.close();
  } finally {
    cleanup();
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* locked on Windows, ignore */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll browser checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
