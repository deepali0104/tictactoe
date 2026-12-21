/**
 * Shared browser UI helpers for the Stitch pages: navigation, sound toggle,
 * board symbols, the winning-line overlay, game history list and a confirm
 * dialog styled with the existing design tokens. Markup and classes are taken
 * from the Stitch screens so every page keeps the same look.
 */
(function (root) {
  'use strict';
  const TTT = root.TTT;
  const engine = TTT.engine;

  /* ---------- Navigation (pages are sibling folders) ---------- */
  const ROUTES = {
    dashboard: '../main_dashboard/code.html',
    game: (mode, fresh) => `../game_interface_scoreboard/code.html?mode=${encodeURIComponent(mode)}${fresh ? '&new=1' : ''}`,
    results: '../game_results_player_x_wins/code.html',
  };

  /* ---------- Text ---------- */
  function winnerTitle(winner, mode) {
    if (winner === null) return "It's a Draw!";
    if (winner === 'X') return 'Player X Wins!';
    return mode === engine.MODES.AI ? 'Computer Wins!' : 'Player O Wins!';
  }
  const modeLabel = (mode) => (mode === engine.MODES.AI ? 'AI Mode' : '2 Players');
  const playerOLabel = (mode) => (mode === engine.MODES.AI ? 'Computer (O)' : 'Player O');
  const pad2 = (n) => String(n).padStart(2, '0');
  const RESULT_TEXT = { win: 'Win', loss: 'Loss', draw: 'Draw' };

  function formatDateTime(ts) {
    try {
      return new Date(ts).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch (e) { return ''; }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Sound ---------- */
  let soundEnabled = true;
  let audioCtx = null;
  let store = null;

  function playTone(freq, duration) {
    if (!soundEnabled) return;
    try {
      audioCtx = audioCtx || new (root.AudioContext || root.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) { /* audio unavailable: stay silent */ }
  }

  const sounds = {
    move: (player) => playTone(player === 'X' ? 440 : 392, 0.08),
    win: () => playTone(587.33, 0.22),
    draw: () => playTone(330, 0.2),
    click: () => playTone(520, 0.05),
  };

  /** Wires #soundToggleBtn / #soundIcon (present on every Stitch page). */
  function initSoundToggle(storeInstance) {
    store = storeInstance;
    soundEnabled = store.getSoundEnabled();
    const btn = document.getElementById('soundToggleBtn');
    const icon = document.getElementById('soundIcon');
    if (!btn || !icon) return;
    const render = () => {
      icon.textContent = soundEnabled ? 'volume_up' : 'volume_off';
      btn.setAttribute('aria-pressed', String(soundEnabled));
      btn.setAttribute('aria-label', soundEnabled ? 'Mute sound effects' : 'Unmute sound effects');
    };
    btn.addEventListener('click', () => {
      soundEnabled = !soundEnabled;
      store.setSoundEnabled(soundEnabled);
      render();
      sounds.click();
    });
    render();
  }

  /* ---------- Board ---------- */
  function svgSymbol(mark, extraClass) {
    const cls = `w-12 h-12 sm:w-14 sm:h-14 ${extraClass || ''}`.trim();
    if (mark === 'X') {
      return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round"><line x1="16" y1="16" x2="48" y2="48"/><line x1="48" y1="16" x2="16" y2="48"/></svg>`;
    }
    if (mark === 'O') {
      return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="7.5"><circle cx="32" cy="32" r="17"/></svg>`;
    }
    return '';
  }

  /** Overlay coordinates (300×300 viewBox) for each entry of engine.WINNING_LINES. */
  const WIN_LINE_COORDS = [
    [25, 50, 275, 50], [25, 150, 275, 150], [25, 250, 275, 250],
    [50, 25, 50, 275], [150, 25, 150, 275], [250, 25, 250, 275],
    [30, 30, 270, 270], [270, 30, 30, 270],
  ];

  /** Animates the winning line by drawing the stroke from 0 to full length. */
  function drawWinLine(svg, bg, fg, lineIndex) {
    const coords = WIN_LINE_COORDS[lineIndex];
    if (!coords) { svg.setAttribute('hidden', ''); return; }
    const [x1, y1, x2, y2] = coords;
    const len = Math.hypot(x2 - x1, y2 - y1);
    [bg, fg].forEach((el) => {
      el.setAttribute('x1', x1); el.setAttribute('y1', y1);
      el.setAttribute('x2', x2); el.setAttribute('y2', y2);
    });
    fg.style.strokeDasharray = String(len);
    fg.style.strokeDashoffset = String(len);
    // `hidden` is an attribute on <svg>; the .hidden property only exists on HTML elements.
    svg.removeAttribute('hidden');
    requestAnimationFrame(() => requestAnimationFrame(() => { fg.style.strokeDashoffset = '0'; }));
  }

  function hideWinLine(svg, fg) {
    svg.setAttribute('hidden', '');
    fg.style.strokeDashoffset = '';
    fg.style.strokeDasharray = '';
  }

  /* ---------- Scoreboard card styling (classes from the Stitch screens) ---------- */
  const CARD_ACTIVE = 'h-full p-gutter-md rounded-lg bg-surface border-2 border-primary flex flex-col justify-between gap-gutter-sm transition-colors duration-state-change';
  const CARD_IDLE = 'h-full p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-gutter-sm transition-colors duration-state-change';
  const CARD_NEUTRAL = 'h-full p-gutter-md rounded-lg bg-surface border border-outline-variant flex flex-col justify-between gap-gutter-sm transition-colors duration-state-change';

  /* ---------- History ---------- */
  const LI_LIGHT = 'p-gutter-md rounded bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm';
  const LI_DARK = 'p-gutter-md rounded bg-primary text-on-primary flex items-center justify-between gap-gutter-sm';

  /**
   * Renders history entries into a <ul>. `highlightNumber` gets the dark
   * "latest result" treatment used on the results screen.
   */
  function renderHistory(listEl, countEl, history, highlightNumber) {
    countEl.textContent = String(history.length);
    if (history.length === 0) {
      listEl.innerHTML = `<li class="${LI_LIGHT}">
          <div class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-lg text-on-surface" data-design-text-token="label-lg">No games yet</span>
            <span class="font-body text-body-md text-on-surface-variant" data-design-text-token="body-md">Finished games will appear here.</span>
          </div>
        </li>`;
      return;
    }
    listEl.innerHTML = history.map((h) => {
      const dark = h.gameNumber === highlightNumber;
      const parts = [`Game ${h.gameNumber}`, modeLabel(h.mode)];
      if (h.mode === engine.MODES.AI) parts.push(RESULT_TEXT[h.result]);
      if (h.lineLabel) parts.push(h.lineLabel);
      const titleCls = dark ? 'text-on-primary' : 'text-on-surface';
      const subCls = dark ? 'text-surface-container-high' : 'text-on-surface-variant';
      const monoCls = dark ? 'text-on-primary' : 'text-on-surface-variant';
      return `<li class="${dark ? LI_DARK : LI_LIGHT}">
          <div class="flex flex-col gap-gutter-xs min-w-0">
            <span class="font-label text-label-lg ${titleCls}" data-design-text-token="label-lg">${escapeHtml(winnerTitle(h.winner, h.mode))}</span>
            <span class="font-body text-body-md ${subCls}" data-design-text-token="body-md">${escapeHtml(parts.join(' • '))}</span>
          </div>
          <div class="flex flex-col items-end gap-gutter-xs shrink-0">
            <span class="font-mono text-mono-md ${monoCls} tabular-nums" data-design-text-token="mono-md">${h.moves ? `${h.moves} moves` : ''}</span>
            <time datetime="${new Date(h.timestamp).toISOString()}" class="font-mono text-label-sm ${subCls} tabular-nums">${escapeHtml(formatDateTime(h.timestamp))}</time>
          </div>
        </li>`;
    }).join('');
  }

  /* ---------- Confirm dialog (design-system styled <dialog>) ---------- */
  let dialogEl = null;
  function confirmAction({ title, message, confirmLabel }) {
    if (typeof HTMLDialogElement === 'undefined') {
      return Promise.resolve(root.confirm(`${title}\n\n${message}`));
    }
    if (!dialogEl) {
      dialogEl = document.createElement('dialog');
      dialogEl.className = 'p-0 rounded-lg bg-surface text-on-surface border-2 border-primary w-[calc(100%-32px)] max-w-sm backdrop:bg-primary/40';
      dialogEl.innerHTML = `
        <form method="dialog" class="p-gutter-lg flex flex-col gap-gutter-md">
          <div class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-md text-on-surface-variant uppercase" data-design-text-token="label-md">Confirm</span>
            <h2 data-role="title" class="font-headline text-headline-md text-on-surface" data-design-text-token="headline-md"></h2>
            <p data-role="message" class="font-body text-body-md text-on-surface-variant text-pretty" data-design-text-token="body-md"></p>
          </div>
          <footer class="flex flex-wrap items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
            <button value="cancel" class="inline-flex items-center justify-center px-gutter-lg py-2.5 rounded bg-surface text-on-surface border border-outline-variant hover:bg-surface-container hover:border-outline active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change cursor-pointer">
              <span class="font-label text-label-lg">Cancel</span>
            </button>
            <button value="confirm" data-role="confirm" class="inline-flex items-center justify-center px-gutter-lg py-2.5 rounded bg-primary text-on-primary hover:bg-charcoal active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change cursor-pointer">
              <span class="font-label text-label-lg"></span>
            </button>
          </footer>
        </form>`;
      document.body.appendChild(dialogEl);
    }
    dialogEl.querySelector('[data-role="title"]').textContent = title;
    dialogEl.querySelector('[data-role="message"]').textContent = message;
    dialogEl.querySelector('[data-role="confirm"] span').textContent = confirmLabel || 'Confirm';
    dialogEl.returnValue = '';
    return new Promise((resolve) => {
      dialogEl.addEventListener('close', () => resolve(dialogEl.returnValue === 'confirm'), { once: true });
      dialogEl.showModal();
    });
  }

  /** Wires a "clear history" button with confirmation. */
  function bindClearHistory(button, onConfirmed) {
    if (!button) return;
    button.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Clear Game History?',
        message: 'All recorded games will be removed. Scores are not affected. This cannot be undone.',
        confirmLabel: 'Clear History',
      });
      if (ok) onConfirmed();
    });
  }

  TTT.ui = {
    ROUTES, winnerTitle, modeLabel, playerOLabel, pad2, formatDateTime,
    sounds, initSoundToggle, svgSymbol, drawWinLine, hideWinLine, WIN_LINE_COORDS,
    CARD_ACTIVE, CARD_IDLE, CARD_NEUTRAL, renderHistory, confirmAction, bindClearHistory,
  };
})(window);
