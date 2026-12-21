/**
 * Results screen (results.html?game=<id>). Read-only view of a finished game
 * loaded from GET /api/games/:id; it never records anything, so a refresh is safe.
 */
(function (root) {
  'use strict';
  const { api, ui } = root.TTT;
  ui.initSoundToggle();

  const $ = (id) => document.getElementById(id);
  const gameId = new URLSearchParams(root.location.search).get('game');
  const main = document.querySelector('main');

  function setLoading(on) {
    main.setAttribute('aria-busy', String(on));
    main.classList.toggle('opacity-60', on);
  }

  function renderResult(game, scores) {
    const { mode, winner, board, winningLine, moveCount } = game;
    const isDraw = game.isDraw;
    const title = ui.winnerTitle(winner, mode);
    document.title = `TIC TAC TOE — ${title}`;

    // Status bar
    $('resultBadgeText').textContent = title;
    $('resultBadgeIcon').textContent = isDraw ? 'balance' : 'emoji_events';
    $('resultModeText').textContent = ui.modeLabel(mode);
    $('roundText').textContent = game.result ? `Round ${game.result.id} Complete` : 'Round Complete';

    // Scoreboard with the winner's card (or Draws) highlighted
    $('resScoreX').textContent = ui.pad2(scores.playerXWins);
    $('resScoreO').textContent = ui.pad2(scores.playerOWins);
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

    // Final board; marks outside the winning line are faded
    const line = winningLine || [];
    $('resultBoardGrid').querySelectorAll('[data-index]').forEach((cell) => {
      const i = Number(cell.dataset.index);
      const mark = board[i];
      cell.innerHTML = ui.svgSymbol(mark, line.length && mark && !line.includes(i) ? 'opacity-40' : '');
      cell.setAttribute('aria-label', `Cell ${i + 1}${mark ? ': ' + mark : ''}`);
    });
    if (line.length) ui.drawWinLine($('resWinLineSvg'), $('resWinLineBg'), $('resWinLineFg'), line);
    else ui.hideWinLine($('resWinLineSvg'), $('resWinLineFg'));

    // Announcement card
    $('resultHeadline').textContent = title;
    $('resultIconLarge').textContent = isDraw ? 'balance' : 'emoji_events';
    $('resultSubtext').textContent = isDraw
      ? `Board filled in ${moveCount} moves. Ready for the next round?`
      : `${game.winningLineLabel} victory secured in ${moveCount} moves. Ready for the next round?`;

    // Play Again: POST /restart (same mode, fresh board, scores kept), then open the new game.
    const playAgain = $('playAgainLink');
    playAgain.href = ui.ROUTES.game(mode);
    playAgain.addEventListener('click', async (e) => {
      e.preventDefault();
      playAgain.setAttribute('aria-disabled', 'true');
      playAgain.classList.add('opacity-60', 'pointer-events-none');
      try {
        const { game: fresh } = await api.restartGame(game.id);
        root.location.href = ui.ROUTES.game(fresh.mode, fresh.id);
      } catch (err) {
        playAgain.removeAttribute('aria-disabled');
        playAgain.classList.remove('opacity-60', 'pointer-events-none');
        ui.toast(ui.errorMessage(err));
      }
    });
  }

  async function loadHistory() {
    try {
      const { history, total } = await api.getGameHistory({ limit: 20 });
      ui.renderHistory($('historyList'), $('historyCountText'), history, total, gameId);
      $('clearHistoryBtn').disabled = total === 0;
    } catch (err) {
      ui.historyMessage($('historyList'), 'History unavailable', ui.errorMessage(err));
    }
  }

  async function load() {
    setLoading(true);
    try {
      if (!gameId) { root.location.replace(ui.ROUTES.dashboard); return; }
      const { game } = await api.getGame(gameId);
      if (game.status !== 'completed') {
        // Unfinished game: send the player back to it.
        root.location.replace(ui.ROUTES.game(game.mode, game.status === 'in_progress' ? game.id : null));
        return;
      }
      const { scores } = await api.getScores(game.mode);
      renderResult(game, scores);
      await loadHistory();
      ui.dismissToast('load');
      setLoading(false);
    } catch (err) {
      if (err.kind === 'client') { root.location.replace(ui.ROUTES.dashboard); return; } // bad / unknown id
      ui.toast(ui.errorMessage(err), { id: 'load', sticky: true, actionLabel: 'Retry', onAction: load });
    }
  }

  ui.bindClearHistory($('clearHistoryBtn'), loadHistory);
  load();
})(window);
