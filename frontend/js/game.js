/**
 * Game screen (game.html). Thin view over the backend:
 *   - every click is sent to POST /api/games/:id/move; the server validates it,
 *     decides the winner and (in AI mode) plays the computer's reply
 *   - the page renders whatever game state the server returns
 *   - the game id lives in the URL (?game=…), so a refresh resumes the same game
 */
(function (root) {
  'use strict';
  const { api, ui } = root.TTT;
  const CFG = root.TTT_CONFIG;
  ui.initSoundToggle();

  const $ = (id) => document.getElementById(id);
  const cells = Array.from(document.querySelectorAll('.cell-btn'));
  const el = {
    board: $('gameBoard'), turnText: $('turnIndicatorText'), modeText: $('modeLabelText'),
    switchModeBtn: $('switchModeBtn'), gamesPlayed: $('gamesPlayedText'), labelO: $('labelPlayerO'),
    cardX: $('cardPlayerX'), cardO: $('cardPlayerO'), dotX: $('activeDotX'), dotO: $('activeDotO'),
    scoreX: $('scoreX'), scoreO: $('scoreO'), scoreDraws: $('scoreDraws'),
    winSvg: $('winLineSvg'), winBg: $('winLineBg'), winFg: $('winLineFg'),
    banner: $('resultBanner'), resultHeadline: $('resultHeadline'), resultSubtext: $('resultSubtext'), resultIcon: $('resultIcon'),
    historyList: $('historyList'), historyCount: $('historyCountText'), clearHistoryBtn: $('clearHistoryBtn'),
    restartBtn: $('restartBtn'), resetScoresBtn: $('resetScoresBtn'), playAgainBtn: $('playAgainBtn'),
  };

  const HISTORY_LIMIT = 20;
  const state = {
    game: null,          // last game object from the server
    scores: null,        // scoreboard for the current mode
    history: [], historyTotal: 0,
    loading: true,       // initial load / new game being created
    busy: false,         // a move request is in flight
  };
  let renderedBoard = Array(9).fill(null);
  let renderedLine = '';
  let redirectTimer = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const currentMode = () => (state.game ? state.game.mode : initialMode);
  const params = new URLSearchParams(root.location.search);
  const initialMode = ui.isMode(params.get('mode')) ? params.get('mode') : 'friend';

  function cancelRedirect() {
    if (redirectTimer !== null) { clearTimeout(redirectTimer); redirectTimer = null; }
  }

  function syncUrl() {
    if (!state.game) return;
    try { root.history.replaceState(null, '', ui.ROUTES.game(state.game.mode, state.game.id)); } catch (e) { /* ignore */ }
  }

  /* ---------- Rendering ---------- */
  function renderBoard(game) {
    const board = game ? game.board : Array(9).fill(null);
    const line = game && game.winningLine ? game.winningLine : null;
    cells.forEach((btn, i) => {
      const mark = board[i];
      if (mark !== renderedBoard[i]) {
        btn.innerHTML = ui.svgSymbol(mark, mark ? 'symbol-enter' : '');
        if (mark) ui.sounds.move(mark);
      }
      const svg = btn.querySelector('svg');
      if (svg) svg.classList.toggle('opacity-40', Boolean(line) && !line.includes(i));
      btn.setAttribute('aria-label', `Cell ${i + 1}${mark ? ': ' + mark : ''}`);
    });
    renderedBoard = board.slice();

    const key = line ? line.join(',') : '';
    if (key && key !== renderedLine) ui.drawWinLine(el.winSvg, el.winBg, el.winFg, line);
    else if (!key) ui.hideWinLine(el.winSvg, el.winFg);
    renderedLine = key;
  }

  function renderTurn() {
    const g = state.game;
    const mode = currentMode();
    const over = g && g.status === 'completed';
    if (state.loading || !g) el.turnText.textContent = 'Connecting…';
    else if (over) el.turnText.textContent = ui.winnerTitle(g.winner, mode);
    else if (state.busy && mode === 'ai') el.turnText.textContent = 'Computer is thinking…';
    else el.turnText.textContent = g.currentPlayer === 'X' ? "Player X's Turn" : "Player O's Turn";

    const xActive = g ? (over ? g.winner === 'X' : g.currentPlayer === 'X') : true;
    const oActive = g ? (over ? g.winner === 'O' : g.currentPlayer === 'O') : false;
    el.cardX.className = xActive ? ui.CARD_ACTIVE : ui.CARD_IDLE;
    el.cardO.className = oActive ? ui.CARD_ACTIVE : ui.CARD_IDLE;
    [[el.dotX, xActive], [el.dotO, oActive]].forEach(([dot, on]) => {
      dot.classList.toggle('opacity-0', !on);
      dot.setAttribute('aria-hidden', String(!on));
      dot.setAttribute('aria-label', over ? 'Winner' : 'Active player');
    });

    const playable = g && g.status === 'in_progress' && !state.loading && !state.busy;
    cells.forEach((btn, i) => { btn.disabled = !playable || g.board[i] !== null; });
    el.board.setAttribute('aria-busy', String(state.loading || state.busy));
  }

  function renderSidebar() {
    const mode = currentMode();
    el.modeText.textContent = ui.modeLabel(mode);
    el.labelO.textContent = ui.playerOLabel(mode);
    el.switchModeBtn.textContent = mode === 'ai' ? 'Switch to 2 Players' : 'Switch to AI Mode';

    const s = state.scores;
    el.scoreX.textContent = ui.pad2(s ? s.playerXWins : 0);
    el.scoreO.textContent = ui.pad2(s ? s.playerOWins : 0);
    el.scoreDraws.textContent = ui.pad2(s ? s.draws : 0);
    el.gamesPlayed.textContent = `Games ${ui.pad2(s ? s.totalGames : 0)}`;

    el.resetScoresBtn.disabled = state.loading || !s || s.totalGames === 0;
    el.restartBtn.disabled = state.loading;
    el.switchModeBtn.disabled = state.loading;
    el.playAgainBtn.disabled = state.loading;

    const g = state.game;
    const over = g && g.status === 'completed';
    el.banner.hidden = !over;
    if (over) {
      el.resultHeadline.textContent = ui.winnerTitle(g.winner, g.mode);
      el.resultSubtext.textContent = g.isDraw
        ? `Board filled in ${g.moveCount} moves.`
        : `${g.winningLineLabel} victory in ${g.moveCount} moves.`;
      el.resultIcon.textContent = g.isDraw ? 'balance' : 'emoji_events';
    }
  }

  function renderHistory() {
    ui.renderHistory(el.historyList, el.historyCount, state.history, state.historyTotal, null);
    el.clearHistoryBtn.disabled = state.historyTotal === 0;
  }

  function render() {
    renderBoard(state.game);
    renderTurn();
    renderSidebar();
  }

  /* ---------- Data loading ---------- */
  function setGame(game) {
    state.game = game;
    syncUrl();
    render();
  }

  async function refreshScoresAndHistory() {
    const mode = currentMode();
    try {
      const [s, h] = await Promise.all([api.getScores(mode), api.getGameHistory({ limit: HISTORY_LIMIT })]);
      if (mode !== currentMode()) return; // mode switched meanwhile
      state.scores = s.scores;
      state.history = h.history;
      state.historyTotal = h.total;
      renderSidebar();
      renderHistory();
    } catch (err) {
      ui.toast(ui.errorMessage(err), { id: 'sidebar' });
    }
  }

  /** Clears the board display and loads a new game produced by `createFn`. */
  async function startNewGame(createFn, { refreshSidebar = false } = {}) {
    cancelRedirect();
    state.loading = true;
    state.busy = false;
    render();
    try {
      const { game } = await createFn();
      renderedBoard = Array(9).fill(null);
      cells.forEach((b) => { b.innerHTML = ''; });
      state.loading = false;
      setGame(game);
      if (refreshSidebar) await refreshScoresAndHistory();
      ui.dismissToast('load');
    } catch (err) {
      state.loading = false;
      render();
      ui.toast(ui.errorMessage(err), { id: 'load' });
    }
  }

  async function init() {
    state.loading = true;
    render();
    renderHistory();
    const requestedId = params.get('game');
    try {
      let game = null;
      if (requestedId) {
        try {
          game = (await api.getGame(requestedId)).game;
        } catch (err) {
          if (err.kind !== 'client') throw err;
          ui.toast('That game could not be found, so a new one was started.');
        }
      }
      // Finished or restarted games are not resumed: start a fresh one in the same mode.
      if (!game || game.status === 'abandoned') game = (await api.createGame(game ? game.mode : initialMode)).game;
      renderedBoard = game.board.slice(); // resumed marks appear without the pop-in animation
      cells.forEach((b, i) => { b.innerHTML = ui.svgSymbol(game.board[i]); });
      state.loading = false;
      setGame(game);
      ui.dismissToast('load');
      await refreshScoresAndHistory();
    } catch (err) {
      state.loading = true;
      render();
      ui.historyMessage(el.historyList, 'History unavailable', 'Waiting for the game server.');
      ui.toast(ui.errorMessage(err), { id: 'load', sticky: true, actionLabel: 'Retry', onAction: init });
    }
  }

  /* ---------- Moves ---------- */
  async function onCellClick(index) {
    const g = state.game;
    // UI-side guards only avoid pointless requests; the server enforces the rules.
    if (!g || state.loading || state.busy || g.status !== 'in_progress' || g.board[index] !== null) return;

    const gameId = g.id;
    state.busy = true;
    renderTurn();
    try {
      const { game, moves } = await api.makeMove(gameId, index, g.currentPlayer);
      if (!state.game || state.game.id !== gameId) return; // restarted meanwhile: drop stale reply

      // AI mode: show the player's mark first, then the computer's reply a moment later.
      const reply = moves.find((m, i) => i > 0 && m.player === 'O');
      if (reply) {
        const interim = Object.assign({}, game, {
          board: game.board.slice(), status: 'in_progress', winner: null, winningLine: null, currentPlayer: 'O',
        });
        interim.board[reply.position] = null;
        state.game = interim;
        renderBoard(interim);
        renderTurn();
        await sleep(CFG.AI_REPLY_DISPLAY_DELAY_MS);
        if (!state.game || state.game.id !== gameId) return;
      }

      state.busy = false;
      setGame(game);
      if (game.status === 'completed') onGameFinished(game);
    } catch (err) {
      if (!state.game || state.game.id !== gameId) return;
      state.busy = false;
      ui.sounds.error();
      if (err.kind === 'client' && err.status === 409) {
        // Rejected (occupied, out of turn, already over): resync with the server's state.
        ui.toast(err.message);
        try { setGame((await api.getGame(gameId)).game); } catch (e) { render(); }
      } else {
        ui.toast(ui.errorMessage(err));
        render();
      }
    }
  }

  function onGameFinished(game) {
    if (game.isDraw) ui.sounds.draw(); else ui.sounds.win();
    refreshScoresAndHistory();
    cancelRedirect();
    redirectTimer = setTimeout(() => { root.location.href = ui.ROUTES.results(game.id); }, CFG.RESULTS_REDIRECT_DELAY_MS);
  }

  /* ---------- Controls ---------- */
  cells.forEach((btn) => btn.addEventListener('click', () => onCellClick(Number(btn.dataset.index))));

  const restart = () => {
    if (!state.game) return init();
    const id = state.game.id;
    return startNewGame(() => api.restartGame(id));
  };
  el.restartBtn.addEventListener('click', restart);
  el.playAgainBtn.addEventListener('click', restart);

  el.resetScoresBtn.addEventListener('click', async () => {
    el.resetScoresBtn.disabled = true;
    try {
      const { scores } = await api.resetScores(currentMode());
      state.scores = scores;
      renderSidebar();
      await restart();
    } catch (err) {
      ui.toast(ui.errorMessage(err));
      renderSidebar();
    }
  });

  el.switchModeBtn.addEventListener('click', () => {
    const next = currentMode() === 'ai' ? 'friend' : 'ai';
    state.scores = null;
    startNewGame(() => api.createGame(next), { refreshSidebar: true });
  });

  ui.bindClearHistory(el.clearHistoryBtn, () => {
    state.history = [];
    state.historyTotal = 0;
    renderHistory();
  });

  root.addEventListener('pagehide', cancelRedirect);
  // Back button from the results page (bfcache): the page state is intact, refresh server data.
  root.addEventListener('pageshow', (e) => { if (e.persisted) refreshScoresAndHistory(); });

  init();
})(window);
