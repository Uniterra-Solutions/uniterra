/**
 * What an installation does to the processes an older delivery left running.
 *
 * Installing a new delivery relinks the profiles under whatever is already
 * running. A gateway of the older delivery then serves client bundles the new
 * application's page no longer matches (the crash is a 404 on a `plugins/??…`
 * client script), and an application of the older delivery stays open against a
 * home that moved. The install therefore closes the home's processes first,
 * but only when the delivery is actually changing: a same-version repair must
 * not interrupt a session.
 *
 * The decision and the effects are separate so the rule can be tested without a
 * real home, a real gateway or a real application.
 */

import { CliError } from '../../packages/uniterra-space/src/index.js';

/**
 * Whether this installation replaces an older delivery on the home.
 *
 * A delivery is a version AND the tree it was installed from: an install that
 * only moves to another tree still relinks every profile, so it must close what
 * runs under them. The application's publication record names the tree the
 * installed copy was built from when it disagrees with this one.
 * @param {object} facts - what the home says about itself.
 * @param {{version?: string, source?: string}} facts.recorded - the `<home>/source.json` record.
 * @param {string} facts.root - this installation's tree.
 * @param {string} facts.version - this delivery's product version.
 * @param {string | undefined} facts.appRepository - the tree the installed application was published from.
 * @param {{kind: string, state?: {version?: string}}} facts.gateway - the gateway reading.
 * @returns {boolean} true when the home belongs to another delivery.
 */
export function deliveryChanged({ recorded, root, version, appRepository, gateway }) {
  if (recorded?.version !== undefined && recorded.version !== version) return true;
  if (recorded?.source !== undefined && recorded.source !== root) return true;
  if (appRepository !== undefined && appRepository !== root) return true;
  return gateway?.kind === 'running' && gateway.state?.version !== version;
}

/**
 * Close the gateway and the application an older delivery left running.
 *
 * Runs before the installer syncs the profiles. An unverified gateway is refused
 * by name instead of relinking under a process this run cannot inspect.
 * @param {object} options - the facts and the effects.
 * @param {string} options.home - the product home.
 * @param {string} options.root - this installation's tree.
 * @param {string} options.version - this delivery's product version.
 * @param {{version?: string, source?: string}} options.recorded - the delivery the home names.
 * @param {string | undefined} options.appRepository - the tree the installed application came from.
 * @param {(home: string) => Promise<object>} options.readGateway - reads the gateway record.
 * @param {(options: {home: string}) => Promise<unknown>} options.stopGateway - stops the recorded gateway.
 * @param {(destination: string) => boolean} options.runningApplication - whether the installed application runs.
 * @param {() => string} options.installedAppPath - the installed application's path.
 * @param {(destination: string) => Promise<unknown>} options.quitApplication - closes the application.
 * @param {(line: string) => void} options.stdout - where the command's lines go.
 * @returns {Promise<{closed: boolean}>} whether anything was closed.
 */
export async function closeOldProcesses({
  home,
  root,
  version,
  recorded,
  appRepository,
  readGateway,
  stopGateway,
  runningApplication,
  installedAppPath,
  quitApplication,
  stdout,
}) {
  const gateway = await readGateway(home);
  if (gateway.kind === 'unverified') throw new CliError('gateway-unverified', gateway.detail);
  if (!deliveryChanged({ recorded, root, version, appRepository, gateway }))
    return { closed: false };
  let closed = false;
  if (gateway.kind === 'running') {
    await stopGateway({ home });
    stdout(
      `uniterra: stopped the running gateway (${String(gateway.state?.version ?? 'unknown version')}) before installing ${version}`,
    );
    closed = true;
  }
  const destination = installedAppPath();
  if (runningApplication(destination)) {
    await quitApplication(destination);
    stdout(`uniterra: closed the running desktop application before installing ${version}`);
    closed = true;
  }
  return { closed };
}
