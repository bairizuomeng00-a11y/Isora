import { app, powerMonitor } from 'electron';
import path from 'node:path';
import { UpdateMonitor } from '../shared/core-update';
import { checkLatestRelease } from './mihomo-manager';
import { readJSON, saveJSON } from './sessions';
import { send } from './trust';

const file = () => path.join(app.getPath('userData'), 'data', 'mihomo-update.json');
export const coreUpdates = new UpdateMonitor(checkLatestRelease, (state) => {
  if (!state.checking && state.version && !state.failed) {
    try {
      saveJSON(file(), { version: state.version, checkedAt: state.checkedAt });
    } catch {
      /* A read-only cache must not block browsing. */
    }
  }
  send('coreUpdate', state);
});
export function startUpdateChecks() {
  coreUpdates.start(readJSON(file(), {}));
  const wake = () => coreUpdates.wake();
  powerMonitor.on('resume', wake);
  app.on('activate', wake);
  app.once('before-quit', () => {
    coreUpdates.stop();
    powerMonitor.off('resume', wake);
    app.off('activate', wake);
  });
}
