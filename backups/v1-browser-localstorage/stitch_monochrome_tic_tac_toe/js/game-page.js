/**
 * Game Interface screen controller (game_interface_scoreboard/code.html).
 * Renders session snapshots into the existing Stitch markup and forwards
 * clicks to the session. Holds no game rules of its own.
 */
(function (root) {
  'use strict';
  const { engine, storage, session: sessionLib, ui } = root.TTT;

  // Pause after a finished game so the winning line animation is visible
  // before moving to the results screen.
  const RESULTS_REDIRECT_DELAY = 1600;

  const store = storage.getBrowserStore();
  ui.initSoundToggle(store);

  /* ---------- Mode from URL (?mode=friend|ai), else last used mode ---------- */
  const params = new URLSearchParams(root.location.search);
  const urlMode = params.get('mode');
  const initialMode = engine.isValidMode(urlMode) ? urlMode : store.getLastMode();
  const fresh = params.has('new');
  syncUrl(initialMode); // drops ?new=1 so a later refresh resumes instead of wiping

  function syncUrl(mode) {
    try {
      const url = new URL(root.location.href);
      url.search = `?mode=${mode}`;
      root.history.replaceState(null, '', url);
    } catch (e) { /* file:// in some browsers: harmless */ }
  }

  /* ---------- Elements ---------- */
  const $ = (id) => document.getElementById(id);
  const cells = Array.from(document.querySelectorAll('.cell-btn'));
  const el = {
    board: $('gameBoard'),
    turnText: $('turnIndicatorText'),
    modeText: $('modeLabelText'),
    switchModeBtn: $('switchModeBtn'),
    gamesPlayed: $('gamesPlayedText'),
    labelO: $('labelPlayerO'),
    cardX: $('cardPlayerX'),
    cardO: $('cardPlayerO'),
    dotX: $('activeDotX'),
    dotO: $('activeDotO'),
    scoreX: $('scoreX'),
    scoreO: $('scoreO'),
    scoreDraws: $('scoreDraws'),
    winSvg: $('winLineSvg'),
    winBg: $('winLineBg'),
    winFg: $('winLineFg'),
    banner: $('resultBanner'),
    resultHeadline: $('resultHeadline'),
    resultSubtext: $('resultSubtext'),
    resultIcon: $('resultIcon'),
    historyList: $('historyList'),
    historyCount: $('historyCountText'),
    clearHistoryBtn: $('clearHistoryBtn'),
    restartBtn: $('restartBtn'),
    resetScoresBtn: $('resetScoresBtn'),
    playAgainBtn: $('playAgainBtn'),
  };

  let redirectTimer = null;
  let renderedBoard = Array(9).fill(null);
  let renderedWinLine = -1;

  function cancelRedirect() {
    if (redirectTimer !== null) { clearTimeout(redirectTimer); redirectTimer = null; }
  }

  /* ---------- Rendering ---------- */
  function renderBoard(game) {
    const won = game.winningLine !== null;
    cells.forEach((btn, i) => {
      const mark = game.board[i];
      if (mark !== renderedBoard[i]) {
        // Only newly placed marks get the pop-in animation.
        btn.innerHTML = ui.svgSymbol(mark, mark ? 'symbol-enter' : '');
        if (mark) ui.sounds.move(mark);
      }
      // Highlight the winning combination by fading the other marks.
      const svg = btn.querySelector('svg');
      if (svg) svg.classList.toggle('opacity-40', won && !game.winningLine.includes(i));
      btn.setAttribute('aria-label', `Cell ${i + 1}${mark ? ': ' + mark : ''}`);
    });
    renderedBoard = game.board.slice();

    if (won && renderedWinLine !== game.winningLineIndex) {
      ui.drawWinLine(el.winSvg, el.winBg, el.winFg, game.winningLineIndex);
    } else if (!won) {
      ui.hideWinLine(el.winSvg, el.winFg);
    }
    renderedWinLine = won ? game.winningLineIndex : -1;
  }

  function renderTurn(snap) {
    const { game, mode } = snap;
    const aiTurn = mode === engine.MODES.AI && game.currentPlayer === 'O' && !game.isOver;

    if (game.isOver) {
      el.turnText.textContent = ui.winnerTitle(game.winner, mode);
    } else if (aiTurn) {
      el.turnText.textContent = 'Computer is thinking…';
    } else {
      el.turnText.textContent = game.currentPlayer === 'X' ? "Player X's Turn" : "Player O's Turn";
    }

    // Active card = player to move; after a win, the winner's card stays outlined.
    const xActive = game.isOver ? game.winner === 'X' : game.currentPlayer === 'X';
    const oActive = game.isOver ? game.winner === 'O' : game.currentPlayer === 'O';
    el.cardX.className = xActive ? ui.CARD_ACTIVE : ui.CARD_IDLE;
    el.cardO.className = oActive ? ui.CARD_ACTIVE : ui.CARD_IDLE;
    el.dotX.classList.toggle('opacity-0', !xActive);
    el.dotO.classList.toggle('opacity-0', !oActive);
    el.dotX.setAttribute('aria-label', game.isOver ? 'Winner' : 'Active player');
    el.dotO.setAttribute('aria-label', game.isOver ? 'Winner' : 'Active player');
    el.dotX.setAttribute('aria-hidden', String(!xActive));
    el.dotO.setAttribute('aria-hidden', String(!oActive));

    // Cells: disabled when occupied, on the AI's turn, or after the game ended.
    cells.forEach((btn, i) => { btn.disabled = !snap.canHumanMove || game.board[i] !== null; });
    el.board.setAttribute('aria-busy', String(snap.aiThinking));
  }

  function renderScores(snap) {
    const s = snap.scores;
    el.scoreX.textContent = ui.pad2(s.x);
    el.scoreO.textContent = ui.pad2(s.o);
    el.scoreDraws.textContent = ui.pad2(s.draws);
    el.gamesPlayed.textContent = `Games ${ui.pad2(s.games)}`;
    const hasScores = s.games > 0;
    el.resetScoresBtn.disabled = !hasScores;
  }

  function renderMode(mode) {
    el.modeText.textContent = ui.modeLabel(mode);
    el.labelO.textContent = ui.playerOLabel(mode);
    el.switchModeBtn.textContent = mode === engine.MODES.AI ? 'Switch to 2 Players' : 'Switch to AI Mode';
  }

  function renderBanner(snap) {
    const { game, mode } = snap;
    el.banner.hidden = !game.isOver;
    if (!game.isOver) return;
    el.resultHeadline.textContent = ui.winnerTitle(game.winner, mode);
    el.resultSubtext.textContent = game.isDraw
      ? `Board filled in ${game.moveCount} moves.`
      : `${engine.WINNING_LINES[game.winningLineIndex].label} victory in ${game.moveCount} moves.`;
    el.resultIcon.textContent = game.isDraw ? 'balance' : 'emoji_events';
  }

  function render(snap) {
    renderMode(snap.mode);
    renderBoard(snap.game);
    renderTurn(snap);
    renderScores(snap);
    renderBanner(snap);
    ui.renderHistory(el.historyList, el.historyCount, snap.history, -1);
    el.clearHistoryBtn.disabled = snap.history.length === 0;
  }

  /* ---------- Session ---------- */
  const session = sessionLib.createSession({
    mode: initialMode,
    store,
    onChange: render,
    onFinish(snap) {
      if (snap.game.isDraw) ui.sounds.draw(); else ui.sounds.win();
      cancelRedirect();
      redirectTimer = setTimeout(() => { root.location.href = ui.ROUTES.results; }, RESULTS_REDIRECT_DELAY);
    },
  });

  /* ---------- Controls ---------- */
  cells.forEach((btn) => {
    btn.addEventListener('click', () => session.playHumanMove(Number(btn.dataset.index)));
  });

  function newRound(action) {
    cancelRedirect();
    renderedBoard = Array(9).fill(null);
    cells.forEach((btn) => { btn.innerHTML = ''; });
    action();
  }

  el.restartBtn.addEventListener('click', () => newRound(() => session.restart()));
  el.playAgainBtn.addEventListener('click', () => newRound(() => session.restart()));
  el.resetScoresBtn.addEventListener('click', () => newRound(() => session.resetScores()));
  el.switchModeBtn.addEventListener('click', () => {
    const next = session.getMode() === engine.MODES.AI ? engine.MODES.FRIEND : engine.MODES.AI;
    newRound(() => session.switchMode(next));
    syncUrl(next);
  });
  ui.bindClearHistory(el.clearHistoryBtn, () => session.clearHistory());

  // Another tab changed scores/history: re-render from storage.
  root.addEventListener('storage', (e) => {
    if (e.key === storage.DATA_KEY) render(session.getSnapshot());
  });
  root.addEventListener('pagehide', () => { cancelRedirect(); });
  // Returning via the Back button (bfcache): refresh scores/history from storage.
  root.addEventListener('pageshow', (e) => { if (e.persisted) render(session.getSnapshot()); });

  // Initial paint without pop-in animation for a resumed board.
  const saved = fresh ? null : store.getCurrentGame(initialMode);
  if (saved) {
    renderedBoard = saved.board.slice();
    cells.forEach((btn, i) => { btn.innerHTML = ui.svgSymbol(saved.board[i]); });
  }
  session.start({ fresh });

  root.TTT.gamePage = { session }; // handle for manual debugging / browser tests
})(window);
