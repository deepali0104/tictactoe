/**
 * localStorage persistence for scores, history, the in-progress round,
 * the last finished game (read by the results screen) and the last mode.
 *
 * Everything lives under one key so a finished game is committed in a single
 * write (scores + history + last result together). Every read is validated:
 * missing, corrupted or tampered data falls back to safe defaults instead of
 * breaking the UI. If localStorage is unavailable (private mode, quota, file
 * permissions) an in-memory store is used so the game still works.
 */
(function (root, factory) {
  const engine = typeof module === 'object' && module.exports
    ? require('./game-engine.js')
    : root.TTT.engine;
  const api = factory(engine);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.TTT = root.TTT || {}).storage = api;
})(typeof self !== 'undefined' ? self : this, function (engine) {
  'use strict';

  const DATA_KEY = 'ttt_data_v1';
  const SOUND_KEY = 'ttt_sound'; // key already used by the Stitch prototype
  const MAX_HISTORY = 50;
  const MODES = [engine.MODES.FRIEND, engine.MODES.AI];

  function createMemoryBackend() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); },
    };
  }

  /** Returns a usable backend: the given one if it actually works, else memory. */
  function resolveBackend(backend) {
    try {
      if (backend) {
        const probe = '__ttt_probe__';
        backend.setItem(probe, '1');
        backend.removeItem(probe);
        return backend;
      }
    } catch (e) { /* fall through */ }
    return createMemoryBackend();
  }

  /* ---------- Validation helpers ---------- */

  const isCount = (n) => Number.isInteger(n) && n >= 0 && n <= 1e9;
  const isMark = (v) => v === 'X' || v === 'O' || v === null;

  function sanitizeScores(raw) {
    const s = engine.resetScores();
    if (!raw || typeof raw !== 'object') return s;
    for (const k of ['x', 'o', 'draws', 'games']) if (isCount(raw[k])) s[k] = raw[k];
    // Total games can never be lower than the results it is made of.
    s.games = Math.max(s.games, s.x + s.o + s.draws);
    return s;
  }

  function sanitizeBoard(raw) {
    if (!Array.isArray(raw) || raw.length !== 9) return null;
    const board = raw.map((v) => (v === undefined ? null : v));
    return board.every(isMark) ? board : null;
  }

  /** X moves first, so a legal board has #X === #O or #X === #O + 1. */
  function hasLegalMoveCounts(board) {
    const x = board.filter((v) => v === 'X').length;
    const o = board.filter((v) => v === 'O').length;
    return x === o || x === o + 1;
  }

  function sanitizeCurrentGame(raw) {
    if (!raw || typeof raw !== 'object' || !engine.isValidMode(raw.mode)) return null;
    const board = sanitizeBoard(raw.board);
    if (!board || !hasLegalMoveCounts(board)) return null;
    if (engine.checkGameOver(board).isOver) return null; // finished games are never resumed
    return { mode: raw.mode, board };
  }

  function sanitizeHistoryEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!isCount(raw.gameNumber) || raw.gameNumber < 1) return null;
    if (!engine.isValidMode(raw.mode)) return null;
    if (!(raw.winner === 'X' || raw.winner === 'O' || raw.winner === null)) return null;
    if (!Number.isFinite(raw.timestamp) || raw.timestamp <= 0) return null;
    const moves = isCount(raw.moves) && raw.moves >= 5 && raw.moves <= 9 ? raw.moves : null;
    const lineLabel = typeof raw.lineLabel === 'string' && raw.lineLabel.length <= 40 ? raw.lineLabel : '';
    return {
      gameNumber: raw.gameNumber,
      mode: raw.mode,
      winner: raw.winner,
      // Result is always re-derived from the winner so it cannot disagree with it.
      result: resultFor(raw.winner),
      lineLabel: raw.winner === null ? 'Full Board' : lineLabel,
      moves,
      timestamp: raw.timestamp,
    };
  }

  function sanitizeLastResult(raw) {
    if (!raw || typeof raw !== 'object' || !engine.isValidMode(raw.mode)) return null;
    const board = sanitizeBoard(raw.board);
    if (!board || !hasLegalMoveCounts(board)) return null;
    // Winner and line are recomputed from the board instead of trusted.
    const over = engine.checkGameOver(board);
    if (!over.isOver) return null;
    return {
      gameNumber: isCount(raw.gameNumber) && raw.gameNumber >= 1 ? raw.gameNumber : 1,
      mode: raw.mode,
      board,
      winner: over.winner,
      lineIndex: over.lineIndex,
      moves: board.filter(Boolean).length,
      timestamp: Number.isFinite(raw.timestamp) ? raw.timestamp : Date.now(),
    };
  }

  function defaultData() {
    return {
      version: 1,
      scores: { friend: engine.resetScores(), ai: engine.resetScores() },
      history: [],
      nextGameNumber: 1,
      lastMode: engine.MODES.FRIEND,
      currentGame: null,
      lastResult: null,
    };
  }

  /** Turns anything (including garbage) into a valid data object. */
  function sanitizeData(raw) {
    const data = defaultData();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return data;

    const scores = raw.scores && typeof raw.scores === 'object' ? raw.scores : {};
    for (const m of MODES) data.scores[m] = sanitizeScores(scores[m]);

    if (Array.isArray(raw.history)) {
      data.history = raw.history.map(sanitizeHistoryEntry).filter(Boolean).slice(0, MAX_HISTORY);
    }
    const highest = data.history.reduce((max, h) => Math.max(max, h.gameNumber), 0);
    data.nextGameNumber = Math.max(isCount(raw.nextGameNumber) ? raw.nextGameNumber : 1, highest + 1, 1);

    if (engine.isValidMode(raw.lastMode)) data.lastMode = raw.lastMode;
    data.currentGame = sanitizeCurrentGame(raw.currentGame);
    data.lastResult = sanitizeLastResult(raw.lastResult);
    return data;
  }

  /** Win / Loss / Draw from Player X's side (Player X is the human in AI mode). */
  function resultFor(winner) {
    if (winner === null) return 'draw';
    return winner === 'X' ? 'win' : 'loss';
  }

  function createStore(backendArg) {
    const backend = resolveBackend(backendArg);

    function read() {
      let raw = null;
      try {
        const text = backend.getItem(DATA_KEY);
        raw = text ? JSON.parse(text) : null;
      } catch (e) {
        raw = null; // corrupted JSON
      }
      return sanitizeData(raw);
    }

    function write(data) {
      try {
        backend.setItem(DATA_KEY, JSON.stringify(data));
        return true;
      } catch (e) {
        return false; // quota exceeded etc. The in-page state is still correct.
      }
    }

    /** Read-modify-write so other tabs' changes are not lost. */
    function update(mutator) {
      const data = read();
      const out = mutator(data);
      write(data);
      return out;
    }

    return {
      /** Full validated snapshot. Also rewrites storage if it was corrupted. */
      load() {
        const data = read();
        write(data);
        return data;
      },
      getScores(mode) {
        return read().scores[engine.isValidMode(mode) ? mode : engine.MODES.FRIEND];
      },
      getHistory() { return read().history; },
      getLastResult() { return read().lastResult; },
      getLastMode() { return read().lastMode; },
      setLastMode(mode) {
        if (!engine.isValidMode(mode)) return;
        update((d) => { d.lastMode = mode; });
      },

      /** In-progress round for `mode`, or null. */
      getCurrentGame(mode) {
        const g = read().currentGame;
        return g && g.mode === mode ? g : null;
      },
      saveCurrentGame(mode, board) {
        update((d) => { d.currentGame = sanitizeCurrentGame({ mode, board }); });
      },
      clearCurrentGame() {
        update((d) => { d.currentGame = null; });
      },

      /**
       * Commits a finished game in one write: score, history entry, last result,
       * and clears the in-progress round. Returns the history entry, or null when
       * the board is not actually finished (protects against bogus calls).
       */
      recordGame(mode, board) {
        const clean = sanitizeBoard(board);
        if (!engine.isValidMode(mode) || !clean) return null;
        const over = engine.checkGameOver(clean);
        if (!over.isOver) return null;

        return update((d) => {
          const timestamp = Date.now();
          const entry = {
            gameNumber: d.nextGameNumber,
            mode,
            winner: over.winner,
            result: resultFor(over.winner),
            lineLabel: over.isDraw ? 'Full Board' : engine.WINNING_LINES[over.lineIndex].label,
            moves: clean.filter(Boolean).length,
            timestamp,
          };
          d.scores[mode] = engine.recordScore(d.scores[mode], over.winner);
          d.history = [entry].concat(d.history).slice(0, MAX_HISTORY);
          d.nextGameNumber += 1;
          d.lastResult = {
            gameNumber: entry.gameNumber, mode, board: clean,
            winner: over.winner, lineIndex: over.lineIndex, moves: entry.moves, timestamp,
          };
          d.currentGame = null;
          return entry;
        });
      },

      resetScores(mode) {
        if (!engine.isValidMode(mode)) return;
        update((d) => { d.scores[mode] = engine.resetScores(); });
      },

      /** Clears history and restarts game numbering. Scores are kept. */
      clearHistory() {
        update((d) => { d.history = []; d.nextGameNumber = 1; });
      },

      /** Removes all game data (scores, history, rounds). Sound preference is kept. */
      resetAll() {
        try { backend.removeItem(DATA_KEY); } catch (e) { /* ignore */ }
      },

      getSoundEnabled() {
        try {
          const v = backend.getItem(SOUND_KEY);
          return v === null ? true : v === 'true';
        } catch (e) { return true; }
      },
      setSoundEnabled(enabled) {
        try { backend.setItem(SOUND_KEY, String(Boolean(enabled))); } catch (e) { /* ignore */ }
      },
    };
  }

  /** Browser default: real localStorage when it is accessible. */
  function getBrowserStore() {
    let ls = null;
    try { ls = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { ls = null; }
    return createStore(ls);
  }

  return { DATA_KEY, SOUND_KEY, MAX_HISTORY, createStore, getBrowserStore, sanitizeData, resultFor };
});
