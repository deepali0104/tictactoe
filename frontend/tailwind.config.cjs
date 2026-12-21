/**
 * Tailwind CLI config for the production build. The theme itself is the Stitch
 * design-token config in js/tailwind.config.js (also used by the CDN in dev), so
 * dev and production share one source of truth.
 */
const stitchConfig = require('./js/tailwind.config.js');

module.exports = {
  ...stitchConfig,
  // Classes are also built in JS template strings (ui.js, game.js), so scan those too.
  content: ['./index.html', './game.html', './results.html', './js/**/*.js'],
  plugins: [require('@tailwindcss/forms'), require('@tailwindcss/container-queries')],
};
