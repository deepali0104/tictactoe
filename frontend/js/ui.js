/**
 * Shared presentation helpers for the Stitch pages: navigation, labels, sound,
 * board symbols, winning-line drawing, history list, confirm dialog and toasts.
 * No game rules live here: winners, lines and moves always come from the API.
 */
(function (root) {
  'use strict';
  const TTT = root.TTT;

  /* ---------- Navigation ---------- */
  const ROUTES = {
    dashboard: 'index.html',
    game: (mode, gameId) => `game.html?mode=${encodeURIComponent(mode)}${gameId ? `&game=${encodeURIComponent(gameId)}` : ''}`,
    results: (gameId) => `results.html?game=${encodeURIComponent(gameId)}`,
  };
  const isMode = (m) => m === 'friend' || m === 'ai';

  /* ---------- Labels ---------- */
  function winnerTitle(winner, mode) {
    if (winner === null || winner === undefined) return "It's a Draw!";
    if (winner === 'X') return 'Player X Wins!';
    return mode === 'ai' ? 'Computer Wins!' : 'Player O Wins!';
  }
  const modeLabel = (mode) => (mode === 'ai' ? 'AI Mode' : '2 Players');
  const playerOLabel = (mode) => (mode === 'ai' ? 'Computer (O)' : 'Player O');
  const pad2 = (n) => String(Number.isFinite(n) ? n : 0).padStart(2, '0');
  const RESULT_TEXT = { win: 'Win', loss: 'Loss', draw: 'Draw' };

  function formatDateTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Sound (UI preference only, kept in localStorage) ---------- */
  const SOUND_KEY = 'ttt_sound';
  let soundEnabled = true;
  let audioCtx = null;
  try { soundEnabled = root.localStorage.getItem(SOUND_KEY) !== 'false'; } catch (e) { /* storage blocked */ }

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
    } catch (e) { /* audio unavailable */ }
  }
  const sounds = {
    move: (player) => playTone(player === 'X' ? 440 : 392, 0.08),
    win: () => playTone(587.33, 0.22),
    draw: () => playTone(330, 0.2),
    click: () => playTone(520, 0.05),
    error: () => playTone(220, 0.12),
  };

  function initSoundToggle() {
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
      try { root.localStorage.setItem(SOUND_KEY, String(soundEnabled)); } catch (e) { /* ignore */ }
      render();
      sounds.click();
    });
    render();
  }

  /* ---------- Board ---------- */
  function svgSymbol(mark, extraClass) {
    const cls = `w-12 h-12 sm:w-14 sm:h-14 ${extraClass || ''}`.trim();
    if (mark === 'X') return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round"><line x1="16" y1="16" x2="48" y2="48"/><line x1="48" y1="16" x2="16" y2="48"/></svg>`;
    if (mark === 'O') return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="7.5"><circle cx="32" cy="32" r="17"/></svg>`;
    return '';
  }

  /** Overlay coordinates (300×300 viewBox) for a winning line given by the server as [a, b, c]. */
  function lineCoords(cells) {
    const center = (i) => [50 + 100 * (i % 3), 50 + 100 * Math.floor(i / 3)];
    const [x1, y1] = center(cells[0]);
    const [x2, y2] = center(cells[cells.length - 1]);
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ext = 25; // extend past the cell centres
    const dx = ((x2 - x1) / len) * ext;
    const dy = ((y2 - y1) / len) * ext;
    return [x1 - dx, y1 - dy, x2 + dx, y2 + dy].map((n) => Math.round(n));
  }

  function drawWinLine(svg, bg, fg, cells) {
    if (!Array.isArray(cells) || cells.length !== 3) { hideWinLine(svg, fg); return; }
    const [x1, y1, x2, y2] = lineCoords(cells);
    const len = Math.hypot(x2 - x1, y2 - y1);
    [bg, fg].forEach((el) => {
      el.setAttribute('x1', x1); el.setAttribute('y1', y1);
      el.setAttribute('x2', x2); el.setAttribute('y2', y2);
    });
    fg.style.strokeDasharray = String(len);
    fg.style.strokeDashoffset = String(len);
    svg.removeAttribute('hidden'); // <svg> has no .hidden property; use the attribute
    requestAnimationFrame(() => requestAnimationFrame(() => { fg.style.strokeDashoffset = '0'; }));
  }

  function hideWinLine(svg, fg) {
    svg.setAttribute('hidden', '');
    fg.style.strokeDashoffset = '';
    fg.style.strokeDasharray = '';
  }

  /* ---------- Scoreboard card classes (from the Stitch screens) ---------- */
  const CARD_ACTIVE = 'h-full p-gutter-md rounded-lg bg-surface border-2 border-primary flex flex-col justify-between gap-gutter-sm transition-colors duration-state-change';
  const CARD_IDLE = 'h-full p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-gutter-sm transition-colors duration-state-change';

  /* ---------- History list ---------- */
  const LI_LIGHT = 'p-gutter-md rounded bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm';
  const LI_DARK = 'p-gutter-md rounded bg-primary text-on-primary flex items-center justify-between gap-gutter-sm';

  function historyMessage(listEl, title, subtitle) {
    listEl.innerHTML = `<li class="${LI_LIGHT}">
        <div class="flex flex-col gap-gutter-xs">
          <span class="font-label text-label-lg text-on-surface" data-design-text-token="label-lg">${escapeHtml(title)}</span>
          <span class="font-body text-body-md text-on-surface-variant" data-design-text-token="body-md">${escapeHtml(subtitle)}</span>
        </div>
      </li>`;
  }

  /** Renders API history entries. `highlightGameId` gets the dark "latest" style. */
  function renderHistory(listEl, countEl, history, total, highlightGameId) {
    countEl.textContent = String(total);
    if (history.length === 0) {
      historyMessage(listEl, 'No games yet', 'Finished games will appear here.');
      return;
    }
    listEl.innerHTML = history.map((h) => {
      const dark = highlightGameId && h.gameId === highlightGameId;
      const parts = [`Game ${h.id}`, modeLabel(h.mode)];
      if (h.mode === 'ai' && RESULT_TEXT[h.result]) parts.push(RESULT_TEXT[h.result]);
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
            <span class="font-mono text-mono-md ${monoCls} tabular-nums" data-design-text-token="mono-md">${Number.isInteger(h.moves) ? `${h.moves} moves` : ''}</span>
            <time datetime="${escapeHtml(h.createdAt)}" class="font-mono text-label-sm ${subCls} tabular-nums">${escapeHtml(formatDateTime(h.createdAt))}</time>
          </div>
        </li>`;
    }).join('');
  }

  /* ---------- Toasts (errors / connection status) ---------- */
  let toastHost = null;
  /**
   * Shows a message in the design's dark pill style.
   * @param {string} message
   * @param {{ actionLabel?: string, onAction?: Function, sticky?: boolean, id?: string }} [opts]
   */
  function toast(message, opts = {}) {
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.className = 'fixed bottom-gutter-lg left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-gutter-sm w-[calc(100%-32px)] max-w-md pointer-events-none';
      toastHost.setAttribute('role', 'status');
      toastHost.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastHost);
    }
    if (opts.id) dismissToast(opts.id);
    const el = document.createElement('div');
    el.className = 'toast-enter pointer-events-auto w-full flex items-center justify-between gap-gutter-md px-gutter-md py-3 rounded bg-primary text-on-primary border border-charcoal';
    if (opts.id) el.dataset.toastId = opts.id;
    el.innerHTML = `<span class="flex items-center gap-gutter-sm min-w-0">
        <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">error</span>
        <span class="font-body text-body-md" data-design-text-token="body-md"></span>
      </span>`;
    el.querySelector('[data-design-text-token]').textContent = message;
    if (opts.actionLabel && opts.onAction) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shrink-0 inline-flex items-center px-gutter-md py-1.5 rounded bg-surface text-on-surface hover:bg-surface-container font-label text-label-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-surface';
      btn.textContent = opts.actionLabel;
      btn.addEventListener('click', () => { el.remove(); opts.onAction(); });
      el.appendChild(btn);
    }
    toastHost.appendChild(el);
    if (!opts.sticky) setTimeout(() => el.remove(), 4500);
    return el;
  }
  function dismissToast(id) {
    if (!toastHost) return;
    toastHost.querySelectorAll(`[data-toast-id="${id}"]`).forEach((n) => n.remove());
  }

  /** Human-readable text for an ApiError. */
  function errorMessage(err) {
    if (!err || err.name !== 'ApiError') return 'Something went wrong.';
    if (err.kind === 'network') return `Can't reach the game server at ${TTT.api.baseUrl}. Is the backend running?`;
    // On Windows a stopped server on "localhost" often shows up as a timeout rather than a refusal.
    if (err.kind === 'timeout') return `The game server at ${TTT.api.baseUrl} is not responding. Is the backend running?`;
    if (err.kind === 'invalid_response') return 'The game server sent an unexpected response.';
    if (err.kind === 'server') return 'The game server had a problem. Please try again.';
    return err.message;
  }

  /* ---------- Confirm dialog ---------- */
  let dialogEl = null;
  function confirmAction({ title, message, confirmLabel }) {
    if (typeof HTMLDialogElement === 'undefined') return Promise.resolve(root.confirm(`${title}\n\n${message}`));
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

  /** Clear-history button: confirm, call the API, then `onCleared()`. */
  function bindClearHistory(button, onCleared) {
    if (!button) return;
    button.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Clear Game History?',
        message: 'All recorded games will be removed. Scores are not affected. This cannot be undone.',
        confirmLabel: 'Clear History',
      });
      if (!ok) return;
      button.disabled = true;
      try {
        await TTT.api.clearGameHistory();
        onCleared();
      } catch (err) {
        button.disabled = false;
        toast(errorMessage(err));
      }
    });
  }

  TTT.ui = {
    ROUTES, isMode, winnerTitle, modeLabel, playerOLabel, pad2, formatDateTime,
    sounds, initSoundToggle, svgSymbol, lineCoords, drawWinLine, hideWinLine,
    CARD_ACTIVE, CARD_IDLE, renderHistory, historyMessage, toast, dismissToast, errorMessage,
    confirmAction, bindClearHistory,
  };
})(window);
