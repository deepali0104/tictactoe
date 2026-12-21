/**
 * Backend API client. The only file that talks to the server.
 *
 * Every function resolves with the response's `data` object, or rejects with an
 * ApiError whose `kind` tells the UI what went wrong:
 *   'network'  server unreachable      'timeout'  no answer in time
 *   'client'   4xx (has .code)         'server'   5xx
 *   'invalid_response' the server sent something that is not our JSON envelope
 */
(function (root) {
  'use strict';
  const { API_BASE_URL, REQUEST_TIMEOUT_MS } = root.TTT_CONFIG;

  class ApiError extends Error {
    constructor(message, { kind, status = 0, code = null, details = null } = {}) {
      super(message);
      this.name = 'ApiError';
      this.kind = kind;
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }

  async function request(method, path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const init = { method, headers: { Accept: 'application/json' }, signal: controller.signal };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(API_BASE_URL + path, init);
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        throw new ApiError('The game server took too long to respond.', { kind: 'timeout' });
      }
      throw new ApiError('Cannot reach the game server.', { kind: 'network' });
    }

    let payload;
    try {
      payload = await res.json();
    } catch (err) {
      payload = undefined;
    } finally {
      clearTimeout(timer);
    }

    const validEnvelope = payload && typeof payload === 'object' && typeof payload.success === 'boolean';
    if (!validEnvelope) {
      throw new ApiError('The game server sent an unexpected response.', { kind: 'invalid_response', status: res.status });
    }
    if (!res.ok || payload.success === false) {
      const e = payload.error || {};
      throw new ApiError(e.message || `Request failed (${res.status}).`, {
        kind: res.status >= 500 ? 'server' : 'client',
        status: res.status,
        code: e.code || null,
        details: e.details || null,
      });
    }
    if (!payload.data || typeof payload.data !== 'object') {
      throw new ApiError('The game server sent an unexpected response.', { kind: 'invalid_response', status: res.status });
    }
    return payload.data;
  }

  const enc = encodeURIComponent;
  const query = (params) => {
    const q = Object.entries(params).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${enc(k)}=${enc(v)}`);
    return q.length ? `?${q.join('&')}` : '';
  };

  root.TTT = root.TTT || {};
  root.TTT.api = {
    ApiError,
    baseUrl: API_BASE_URL,

    checkHealth: () => request('GET', '/health'),

    /** @returns {Promise<{ game }>} */
    createGame: (mode) => request('POST', '/games', { mode }),
    /** @returns {Promise<{ game }>} */
    getGame: (id) => request('GET', `/games/${enc(id)}`),
    /** Human move. In AI mode the response also contains the computer's reply. @returns {Promise<{ game, moves }>} */
    makeMove: (id, position, player) => request('POST', `/games/${enc(id)}/move`, { position, player }),
    /** Starts a fresh game in the same mode. @returns {Promise<{ game }>} (new id) */
    restartGame: (id) => request('POST', `/games/${enc(id)}/restart`),

    /** @returns {Promise<{ scores }>} one mode, or { friend, ai } when mode is omitted */
    getScores: (mode) => request('GET', `/scores${query({ mode })}`),
    resetScores: (mode) => request('POST', '/scores/reset', mode ? { mode } : {}),

    /** @returns {Promise<{ history, total, limit, offset }>} */
    getGameHistory: ({ mode, limit, offset } = {}) => request('GET', `/history${query({ mode, limit, offset })}`),
    clearGameHistory: () => request('DELETE', '/history'),
  };
})(window);
