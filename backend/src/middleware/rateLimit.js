/**
 * Fixed-window rate limiter per client IP, kept in memory (no dependencies).
 * Fine for a single instance; with several instances use a shared store instead.
 * Requires `trust proxy` to be set correctly so req.ip is the real client (Render: 1 hop).
 */
const WINDOW_MS = 60_000;

function createRateLimiter({ limitPerMinute, skip = () => false }) {
  if (!limitPerMinute) return (req, res, next) => next(); // 0 = disabled
  const hits = new Map(); // ip -> { count, resetAt }

  // Forget old windows so memory stays bounded.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) if (entry.resetAt <= now) hits.delete(ip);
  }, WINDOW_MS);
  sweeper.unref();

  return function rateLimit(req, res, next) {
    if (skip(req)) return next();
    const now = Date.now();
    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + WINDOW_MS };
      hits.set(key, entry);
    }
    entry.count += 1;
    const remaining = Math.max(0, limitPerMinute - entry.count);
    res.set('RateLimit-Limit', String(limitPerMinute));
    res.set('RateLimit-Remaining', String(remaining));
    res.set('RateLimit-Reset', String(Math.ceil((entry.resetAt - now) / 1000)));
    if (entry.count > limitPerMinute) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } });
    }
    next();
  };
}

module.exports = { createRateLimiter };
