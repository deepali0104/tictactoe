/**
 * Game session: the rules that sit between the pure engine, persistence and the UI.
 *
 *  - who may move right now (human vs AI turn locking)
 *  - scheduling the AI move and cancelling it on restart / mode switch
 *  - recording each finished game exactly once
 *  - saving the in-progress round so a refresh resumes it
 *
 * No DOM access; the page controller subscribes with onChange / onFinish.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const engine = isNode ? require('./game-engine.js') : root.TTT.engine;
  const api = factory(engine);
  if (isNode) module.exports = api;
  else (root.TTT = root.TTT || {}).session = api;
})(typeof self !== 'undefined' ? self : this, function (engine) {
  'use strict';

  const AI_PLAYER = engine.PLAYER_O;
  const DEFAULT_AI_DELAY = 420; // ms; short "thinking" pause so the AI move is readable

  /** Rebuilds an engine state from a saved (validated, unfinished) board. */
  function stateFromBoard(mode, board) {
    const base = engine.initializeGame(mode);
    const x = board.filter((v) => v === 'X').length;
    const o = board.filter((v) => v === 'O').length;
    return Object.assign(base, {
      board: board.slice(),
      currentPlayer: x > o ? engine.PLAYER_O : engine.PLAYER_X,
      moveCount: x + o,
    });
  }

  /**
   * @param {object} opts
   * @param {'friend'|'ai'} opts.mode
   * @param {object} opts.store       storage.createStore() instance
   * @param {object} [opts.timers]    { setTimeout, clearTimeout } (injectable for tests)
   * @param {number} [opts.aiDelay]
   * @param {Function} [opts.onChange] called with a snapshot after every state change
   * @param {Function} [opts.onFinish] called once per finished game with (snapshot, historyEntry)
   */
  function createSession(opts) {
    const store = opts.store;
    const timers = opts.timers || {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
    };
    const aiDelay = Number.isFinite(opts.aiDelay) ? opts.aiDelay : DEFAULT_AI_DELAY;
    const onChange = opts.onChange || function () {};
    const onFinish = opts.onFinish || function () {};

    let mode = engine.isValidMode(opts.mode) ? opts.mode : engine.MODES.FRIEND;
    let game = engine.initializeGame(mode);
    let aiTimer = null;
    // Incremented on every new round. A scheduled AI move only runs if the
    // round it was scheduled for is still the current one.
    let roundToken = 0;
    let recorded = false;
    let lastEntry = null;

    const isAiTurn = () => mode === engine.MODES.AI && game.currentPlayer === AI_PLAYER && !game.isOver;

    function snapshot() {
      return {
        mode,
        game,
        scores: store.getScores(mode),
        history: store.getHistory(),
        aiThinking: aiTimer !== null,
        canHumanMove: !game.isOver && !isAiTurn(),
        lastEntry,
      };
    }

    function emit() { onChange(snapshot()); }

    function cancelAi() {
      if (aiTimer !== null) {
        timers.clearTimeout(aiTimer);
        aiTimer = null;
      }
    }

    function scheduleAi() {
      if (!isAiTurn() || aiTimer !== null) return;
      const token = roundToken;
      aiTimer = timers.setTimeout(() => {
        aiTimer = null;
        // Round was restarted / mode switched / game ended meanwhile: do nothing.
        if (token !== roundToken || !isAiTurn()) return;
        const index = engine.getComputerMove(game.board, AI_PLAYER);
        if (index !== -1) applyMove(index);
      }, aiDelay);
    }

    /** Applies a move for whoever's turn it is. Returns true when the move was accepted. */
    function applyMove(index) {
      const next = engine.makeMove(game, index);
      if (next === game) return false;
      game = next;

      if (game.isOver) {
        finishRound();
      } else {
        store.saveCurrentGame(mode, game.board);
        scheduleAi();
      }
      emit();
      return true;
    }

    /** Records the finished game once, no matter how often it is called. */
    function finishRound() {
      if (recorded) return;
      recorded = true;
      cancelAi();
      lastEntry = store.recordGame(mode, game.board);
      // Notify after the state change has been emitted.
      const token = roundToken;
      Promise.resolve().then(() => {
        if (token === roundToken) onFinish(snapshot(), lastEntry);
      });
    }

    function newRound() {
      cancelAi();
      roundToken += 1;
      recorded = false;
      lastEntry = null;
      game = engine.resetGame({ mode });
      store.clearCurrentGame();
    }

    return {
      /** Starts the session, resuming a saved unfinished round unless `fresh` is set. */
      start(startOpts) {
        const fresh = Boolean(startOpts && startOpts.fresh);
        store.setLastMode(mode);
        cancelAi();
        roundToken += 1;
        recorded = false;
        lastEntry = null;
        const saved = fresh ? null : store.getCurrentGame(mode);
        if (saved) {
          game = stateFromBoard(mode, saved.board);
        } else {
          game = engine.initializeGame(mode);
          store.clearCurrentGame();
        }
        scheduleAi(); // resumes the AI if the page was refreshed on its turn
        emit();
      },

      /** Human click on a cell. Ignored on the AI's turn or after the game ended. */
      playHumanMove(index) {
        if (game.isOver || isAiTurn() || aiTimer !== null) return false;
        return applyMove(index);
      },

      /** Restart / Play Again: clears the board, keeps scores, Player X starts. */
      restart() { newRound(); emit(); },

      /** Reset Scores: zeroes the current mode's scoreboard and starts a clean round. */
      resetScores() {
        store.resetScores(mode);
        newRound();
        emit();
      },

      switchMode(newMode) {
        if (!engine.isValidMode(newMode) || newMode === mode) return;
        mode = newMode;
        store.setLastMode(mode);
        newRound();
        emit();
      },

      clearHistory() { store.clearHistory(); emit(); },

      getSnapshot: snapshot,
      getMode: () => mode,
      destroy() { cancelAi(); roundToken += 1; },
    };
  }

  return { createSession, stateFromBoard, AI_PLAYER, DEFAULT_AI_DELAY };
});
