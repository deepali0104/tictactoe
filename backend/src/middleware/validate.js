/**
 * Request validation. Each validator returns the cleaned value or throws a 400 AppError.
 * Only known fields are read from requests; everything else is ignored.
 */
const { isValidMode, isPlayer } = require('../utils/board');
const { badRequest } = require('../utils/errors');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

function gameId(req) {
  const id = req.params.id;
  if (typeof id !== 'string' || !UUID_RE.test(id)) throw badRequest('INVALID_GAME_ID', 'Game id must be a UUID.');
  return id.toLowerCase();
}

function mode(value, { required }) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest('INVALID_MODE', "mode is required: 'friend' or 'ai'.");
    return undefined;
  }
  if (!isValidMode(value)) throw badRequest('INVALID_MODE', "mode must be 'friend' or 'ai'.");
  return value;
}

function createGameBody(req) {
  return { mode: mode(body(req).mode, { required: true }) };
}

function moveBody(req) {
  const { position, player } = body(req);
  if (typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position > 8) {
    throw badRequest('INVALID_POSITION', 'position must be an integer from 0 to 8.');
  }
  if (!isPlayer(player)) throw badRequest('INVALID_PLAYER', "player must be 'X' or 'O'.");
  return { position, player };
}

function intParam(value, { name, min, max, fallback }) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(String(value)) || n < min || n > max) {
    throw badRequest('INVALID_QUERY', `${name} must be an integer from ${min} to ${max}.`);
  }
  return n;
}

function historyQuery(req, maxLimit) {
  return {
    mode: mode(req.query.mode, { required: false }),
    limit: intParam(req.query.limit, { name: 'limit', min: 1, max: maxLimit, fallback: 50 }),
    offset: intParam(req.query.offset, { name: 'offset', min: 0, max: 1e9, fallback: 0 }),
  };
}

module.exports = { gameId, mode, createGameBody, moveBody, historyQuery, UUID_RE };
