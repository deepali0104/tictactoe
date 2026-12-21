/**
 * Main Dashboard (index.html). The mode cards are plain links to game.html?mode=…;
 * this script wires the sound toggle and warns early if the backend is down.
 */
(function (root) {
  'use strict';
  const { api, ui } = root.TTT;
  ui.initSoundToggle();

  async function checkServer() {
    try {
      await api.checkHealth();
      ui.dismissToast('health');
    } catch (err) {
      ui.toast(ui.errorMessage(err), { id: 'health', sticky: true, actionLabel: 'Retry', onAction: checkServer });
    }
  }
  checkServer();
})(window);
