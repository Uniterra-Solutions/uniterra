/**
 * The update command's rules, with every effect injected.
 *
 * An update brings the home in line with this delivery and, when a publication
 * is recorded, replaces the installed application as well: the first desktop
 * start owns the first publication, and update owns every later one. The order
 * matters — the gateway is back before the (possibly minutes-long) repackage, so
 * a slow application refresh does not leave the backend down — and a refresh
 * failure is named only after the home has already been synced, so the next step
 * is `uniterra install --app` rather than a second update.
 *
 * An update is also the one moment this product has to be honest about disk
 * (REQ-F-F4-1..F4-3): it says what the update will cost before it writes
 * anything substantial, and what actually changed when it finishes. The number
 * after is measured rather than estimated, and a failed update says what it left
 * behind rather than pretending nothing happened.
 *
 * The retention rule runs at the end of an update, and only when the new version
 * has already been started once (D4). Deleting several gigabytes on the boot
 * path would tie the most fragile moment to the most irreversible action; an
 * update is the moment the user already expected something to change on disk.
 *
 * The module is separate from the entry so a unit test can assert the decision
 * and the order without a real home, a real gateway or a real launcher.
 */

import { CliError } from '../../packages/uniterra-space/src/index.js';
import { sizeText } from '../../packages/uniterra-space/src/index.js';
import { measure } from './walk.mjs';

/** What one update costs on disk, as the sentence the user reads. */
function costTextOf(plan) {
  const parts = [];
  if (plan.oldBytes > 0)
    parts.push(`the old version's ${sizeText(plan.oldBytes)} will be removed afterwards`);
  if (plan.blocking > 0)
    parts.push(
      `${String(plan.blocking)} tree${plan.blocking === 1 ? '' : 's'} cannot be proven safe to remove and will be left alone`,
    );
  if (parts.length === 0) return 'no version tree will be removed by this update';
  return parts.join('; ');
}

/**
 * Bring the home in line with this delivery.
 * @param {object} options - the update's facts and effects.
 * @param {string} options.home - the product home.
 * @param {string} options.root - the installation root.
 * @param {string} options.version - the product version recorded by a restarted gateway.
 * @param {(destination: string) => boolean} options.runningApplication - whether an installed application is running.
 * @param {() => string} options.installedAppPath - the canonical installed application path.
 * @param {(home: string) => Promise<{kind: string, state?: {origin: string}, detail?: string}>} options.readGateway - the backend record reading.
 * @param {(root: string, home: string) => number} options.prepareHome - the installer sync.
 * @param {(options: {home: string}) => Promise<unknown>} options.stopGateway - stops the recorded backend.
 * @param {(options: {root: string, home: string, version: string, host: string, port: number}) => Promise<unknown>} options.startGateway - starts one backend.
 * @param {(path: string) => {kind: string}} options.readAppRecord - reads the publication record.
 * @param {(home: string) => string} options.appRecordPath - the publication record path.
 * @param {() => number} options.refreshApplication - publishes and installs a recorded application; returns its exit code.
 * @param {(line: string) => void} options.stdout - where the command's own lines go.
 * @param {() => {plan?: object}} [options.planRetention] - what the retention rule would remove, asked before anything is written.
 * @param {() => {busy: boolean, removed?: object[], log?: string[]}} [options.runRetention] - the retention pass, run at the end.
 * @param {(path: string) => {bytes: number}} [options.measureAt] - a measurement, for the net-change sentence.
 * @param {string} [options.sourceRoot] - where the version trees live, for the net-change sentence.
 * @returns {Promise<{refreshed: boolean, retention?: object, netChange?: object}>} what the update did.
 */
export async function updateProduct({
  home,
  root,
  version,
  runningApplication,
  installedAppPath,
  readGateway,
  prepareHome,
  stopGateway,
  startGateway,
  readAppRecord,
  appRecordPath,
  refreshApplication,
  stdout,
  planRetention,
  runRetention,
  measureAt = measure,
  sourceRoot,
}) {
  if (runningApplication(installedAppPath())) {
    throw new CliError(
      'app-running',
      'Close the uniterra window before updating. Your work will not be lost.',
      {
        hint: 'close the window from its menu, then run `uniterra update` again',
      },
    );
  }
  const before = await readGateway(home);
  if (before.kind === 'unverified') {
    throw new CliError('gateway-unverified', before.detail);
  }
  // What this update will do to the disk, said before anything substantial is
  // written so the user can still stop (REQ-F-F4-1).
  const beforeBytes = sourceRoot === undefined ? undefined : measureAt(sourceRoot).bytes;
  let plan;
  if (planRetention !== undefined) {
    try {
      const planned = planRetention();
      plan = planned.plan;
    } catch {
      plan = undefined;
    }
  }
  if (plan !== undefined) {
    const oldBytes = plan.remove.reduce((sum, tree) => sum + (tree.bytes ?? 0), 0);
    stdout(
      `uniterra: this update works inside the space it already uses; afterwards ${costTextOf({ oldBytes, blocking: plan.skipped.length })}.`,
    );
  } else {
    stdout('uniterra: this update replaces the current version in place.');
  }
  let wasRunning = false;
  let address;
  if (before.kind === 'running') {
    wasRunning = true;
    address = new URL(before.state.origin);
    await stopGateway({ home });
  }
  const prepared = prepareHome(root, home);
  if (prepared !== 0) {
    // A failed update says what it left on disk rather than claiming nothing
    // happened (REQ-F-F4-3).
    const afterBytes = sourceRoot === undefined ? undefined : measureAt(sourceRoot).bytes;
    const left =
      beforeBytes === undefined || afterBytes === undefined
        ? 'the version trees were not measured, so this update cannot say what it left behind'
        : `the version trees now occupy ${sizeText(afterBytes)}`;
    throw new CliError(
      'update-failed',
      `uniterra could not finish this update. ${left}. Run \`uniterra update\` again, or \`uniterra doctor\` to see what is wrong. Your conversations and settings are unchanged.`,
    );
  }
  // Restart first: a repackage can take minutes, and the backend must not be
  // down for the whole of it.
  if (wasRunning && address !== undefined) {
    await startGateway({
      root,
      home,
      version,
      host: address.hostname,
      port: Number(address.port || (address.protocol === 'https:' ? 443 : 80)),
    });
    stdout(`uniterra: gateway restarted at ${address.origin}`);
  }
  // The first publication belongs to the first desktop start; update replaces
  // only an application that was published before.
  const refreshed = readAppRecord(appRecordPath(home)).kind === 'ok';
  if (refreshed) {
    const code = refreshApplication();
    if (code !== 0) {
      throw new CliError(
        'app-update-failed',
        'uniterra was updated, but the desktop application could not be replaced. Your conversations and settings are unchanged. Run `uniterra install --app` to retry the application.',
        {
          hint: 'run `uniterra install --app` to retry the application',
        },
      );
    }
    stdout('uniterra: the desktop application was replaced from this delivery');
  }
  stdout('uniterra: uniterra is up to date with this delivery');
  // Only now, with the new version in place and already started once, does the
  // old tree go (D4, REQ-F-F5-7).
  let retention;
  if (runRetention !== undefined) {
    retention = runRetention();
    if (retention.busy === true) {
      stdout(
        'uniterra: another maintenance pass is running, so no old version was removed this time',
      );
    } else if (Array.isArray(retention.removed) && retention.removed.length > 0) {
      for (const tree of retention.removed) {
        stdout(
          tree.removed === true
            ? `uniterra: removed version ${tree.version} (${sizeText(tree.bytes ?? 0)}) — it was not in use`
            : `uniterra: could not remove version ${tree.version}: ${tree.detail ?? 'unknown reason'}; it will be finished later`,
        );
      }
    }
  }
  // The net change, measured on both sides (REQ-F-F4-2).
  let netChange;
  if (sourceRoot !== undefined && beforeBytes !== undefined) {
    const afterBytes = measureAt(sourceRoot).bytes;
    netChange = { before: beforeBytes, after: afterBytes, delta: afterBytes - beforeBytes };
    const sign = netChange.delta <= 0 ? '-' : '+';
    stdout(
      `uniterra: update finished. Net disk change: ${sign}${sizeText(Math.abs(netChange.delta))} (source trees ${sizeText(netChange.before)} before, ${sizeText(netChange.after)} now)`,
    );
  }
  return {
    refreshed,
    ...(retention === undefined ? {} : { retention }),
    ...(netChange === undefined ? {} : { netChange }),
  };
}

/**
 * Whether the retention rule may run against a delivery: the new version must
 * already have been started once (D4, REQ-F-F5-7).
 *
 * A detached helper rather than a branch inside `updateProduct`, because the
 * decision is about the user's history and deserves to be testable on its own.
 * @param {{launches: {current?: {version: string}} | undefined, version: string}} facts - the history and this delivery.
 * @returns {{mayRun: boolean, reason: string}} the verdict.
 */
export function retentionMayRun({ launches, version }) {
  // D4 is a conjunction: the update has happened AND the new version has been
  // started at least once. A machine with no start history at all satisfies
  // neither half, and saying "there is nothing to protect" would let an update
  // delete gigabytes on a version nobody has seen boot yet.
  if (launches?.current === undefined) {
    return {
      mayRun: false,
      reason: 'this machine has not been seen to start any version yet',
    };
  }
  if (launches.current.version !== version) {
    return {
      mayRun: false,
      reason: `the newest successful start was ${launches.current.version}, not ${version}, so this version has not been started yet`,
    };
  }
  return { mayRun: true, reason: 'the new version has been started' };
}
