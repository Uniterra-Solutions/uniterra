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
 * The module is separate from the entry so a unit test can assert the decision
 * and the order without a real home, a real gateway or a real launcher.
 */

import { CliError } from './errors.mjs'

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
 * @returns {Promise<{refreshed: boolean}>} whether a recorded application was refreshed.
 */
export async function updateProduct({
  home, root, version,
  runningApplication, installedAppPath,
  readGateway, prepareHome, stopGateway, startGateway,
  readAppRecord, appRecordPath,
  refreshApplication, stdout,
}) {
  if (runningApplication(installedAppPath())) {
    throw new CliError('app-running', 'the desktop application is running; quit it before updating', {
      hint: 'quit the application from its menu, then run `uniterra update` again',
    })
  }
  const before = await readGateway(home)
  if (before.kind === 'unverified') {
    throw new CliError('gateway-unverified', before.detail)
  }
  let wasRunning = false
  let address
  if (before.kind === 'running') {
    wasRunning = true
    address = new URL(before.state.origin)
    await stopGateway({ home })
  }
  const prepared = prepareHome(root, home)
  if (prepared !== 0) {
    throw new CliError('update-failed', `the home at ${home} could not be synced (installer exit ${String(prepared)})`)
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
    })
    stdout(`uniterra: gateway restarted at ${address.origin}`)
  }
  // The first publication belongs to the first desktop start; update replaces
  // only an application that was published before.
  const refreshed = readAppRecord(appRecordPath(home)).kind === 'ok'
  if (refreshed) {
    const code = refreshApplication()
    if (code !== 0) {
      throw new CliError('app-update-failed', 'the home was updated, but the desktop application could not be replaced', {
        hint: 'run `uniterra install --app` to retry the application',
      })
    }
    stdout('uniterra: the desktop application was replaced from this delivery')
  }
  stdout('uniterra: home is in line with this delivery')
  return { refreshed }
}
