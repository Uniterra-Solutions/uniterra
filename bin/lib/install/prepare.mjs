/**
 * The install as every profile-needing command performs it: run the installer
 * that makes the home usable, with this run's own launcher named to it.
 *
 * This is the install state machine's one outward step, and it lives here
 * rather than beside the gateway lifecycle because the gateway never performs
 * it: the gateway's states and transitions are complete without this function
 * (A-007 — an accident must not live where it does not belong). The callers are
 * the six commands in `bin/uniterra` and `updateProduct`.
 */

import { CliError } from '../errors.mjs';
import { childEnvironment, launcherOf } from '../paths.mjs';
import { runInherit } from '../process.mjs';

/**
 * Run the installer that makes the home usable. Every command that needs a
 * profile runs it first; `help`, `status` and `logs` never do.
 * @param {string} root - the installation root.
 * @param {string} home - the product home.
 * @returns {number} the installer's status.
 */
export function prepareHome(root, home) {
  // The installer delegates a profile's dependency install to the launcher, so
  // it must be the very launcher this run will boot. Naming it explicitly keeps
  // the installer and the start on one installation even when PATH also carries
  // an independent `dsh` — the installer never gets to prefer a different one
  // than the process that will run the profiles (`launcherOf` in paths.mjs).
  const launcher = launcherOf(root, home);
  const explicit = { UNITERRA_DSH: launcher.args.length > 0 ? launcher.args[0] : launcher.command };
  const result = runInherit(process.execPath, [`${root}/scripts/install-uniterra.mjs`], {
    cwd: root,
    env: childEnvironment(home, explicit),
  });
  if (result.error !== undefined) {
    throw new CliError('installer-failed', 'uniterra could not prepare its own folder.');
  }
  return result.status ?? 1;
}
