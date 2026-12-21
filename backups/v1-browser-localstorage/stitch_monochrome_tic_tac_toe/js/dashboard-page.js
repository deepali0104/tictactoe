/**
 * Main Dashboard controller (main_dashboard/code.html).
 * The two mode cards are plain links to the game screen (?mode=friend|ai&new=1);
 * this script only wires the shared sound toggle.
 */
(function (root) {
  'use strict';
  const { storage, ui } = root.TTT;
  ui.initSoundToggle(storage.getBrowserStore());
})(window);
