/**
 * Game Results screen controller (game_results_player_x_wins/code.html).
 * Read-only view of the last finished game stored by the game screen; it
 * never records scores, so refreshing this page cannot double-count a game.
 */
(function (root) {
  'use strict';
  const { engine, storage, ui } = root.TTT;
  const store = storage.getBrowserStore();
  ui.initSoundToggle(store);

  const result = store.getLastResult();
  if (!result) {
    // Nothing finished yet (or the stored result was invalid): go home.
    root.location.replace(ui.ROUTES.dashboard);
    return;
  }

  const $ = (id) => document.getElementById(id);
  const { mode, winner, board, lineIndex, moves } = result;
  const isDraw = winner === null;
  const title = ui.winnerTitle(winner, mode);
  const scores = store.getScores(mode);

  document.title = `TIC TAC TOE — ${title}`;

  /* Status bar */
  $('resultBadgeText').textContent = title;
  $('resultBadgeIcon').textContent = isDraw ? 'balance' : 'emoji_events';
  $('resultModeText').textContent = ui.modeLabel(mode);
  $('roundText').textContent = `Round ${scores.games || 1} Complete`;

  /* Scoreboard: highlight the winner's card (or Draws) */
  $('resScoreX').textContent = ui.pad2(scores.x);
  $('resScoreO').textContent = ui.pad2(scores.o);
  $('resScoreDraws').textContent = ui.pad2(scores.draws);
  $('resLabelO').textContent = ui.playerOLabel(mode);
  const highlight = { X: winner === 'X', O: winner === 'O', Draws: isDraw };
  for (const key of Object.keys(highlight)) {
    const on = highlight[key];
    $(`resCard${key}`).className = on
      ? 'h-full p-gutter-md rounded-lg bg-surface border-2 border-primary flex flex-col justify-between gap-gutter-sm'
      : 'h-full p-gutter-md rounded-lg bg-surface border border-outline-variant flex flex-col justify-between gap-gutter-sm';
    const dot = $(`resDot${key}`);
    dot.classList.toggle('opacity-0', !on);
    dot.setAttribute('aria-hidden', String(!on));
  }

  /* Final board with the winning combination highlighted */
  const winning = isDraw ? [] : engine.WINNING_LINES[lineIndex].cells;
  $('resultBoardGrid').querySelectorAll('[data-index]').forEach((cell) => {
    const i = Number(cell.dataset.index);
    const mark = board[i];
    cell.innerHTML = ui.svgSymbol(mark, !isDraw && mark && !winning.includes(i) ? 'opacity-40' : '');
    cell.setAttribute('aria-label', `Cell ${i + 1}${mark ? ': ' + mark : ''}`);
  });
  if (!isDraw) ui.drawWinLine($('resWinLineSvg'), $('resWinLineBg'), $('resWinLineFg'), lineIndex);

  /* Announcement card */
  $('resultHeadline').textContent = title;
  $('resultIconLarge').textContent = isDraw ? 'balance' : 'emoji_events';
  $('resultSubtext').textContent = isDraw
    ? `Board filled in ${moves} moves. Ready for the next round?`
    : `${engine.WINNING_LINES[lineIndex].label} victory secured in ${moves} moves. Ready for the next round?`;

  // Play Again: same mode, fresh board, scores kept. New Game: dashboard (mode select).
  $('playAgainLink').href = ui.ROUTES.game(mode, true);

  /* History */
  const renderHistory = () => {
    const history = store.getHistory();
    ui.renderHistory($('historyList'), $('historyCountText'), history, result.gameNumber);
    $('clearHistoryBtn').disabled = history.length === 0;
  };
  ui.bindClearHistory($('clearHistoryBtn'), () => { store.clearHistory(); renderHistory(); });
  renderHistory();
  root.addEventListener('storage', (e) => { if (e.key === storage.DATA_KEY) renderHistory(); });
})(window);
