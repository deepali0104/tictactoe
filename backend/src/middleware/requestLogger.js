/**
 * One structured (JSON) log line per request: method, path, status, duration.
 * Request bodies, headers and query strings are never logged.
 */
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  // Capture now: mounted routers rewrite req.path before 'finish' fires.
  const pathOnly = req.originalUrl.split('?')[0];
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    if (pathOnly === '/api/health' && res.statusCode === 200) return; // keep health-check noise out
    console.log(JSON.stringify({
      t: new Date().toISOString(),
      method: req.method,
      path: pathOnly,
      status: res.statusCode,
      ms: Math.round(ms * 10) / 10,
    }));
  });
  next();
}

module.exports = { requestLogger };
