/**
 * The backend a packaged launch attaches to.
 *
 * The CLI owns the gateway's lifetime, but a launch from Finder or the Dock has
 * no CLI. This module closes that gap without giving the shell a second writer:
 * it reads the same owner-only record the CLI reads, attaches when the recorded
 * gateway still answers for it, and otherwise starts the product's own gateway —
 * the `gateway` profile of the bundled dsh — under the same start lock the CLI
 * takes, leaving the record, the lock and the log in the same places. The
 * gateway outlives the window: nothing here stops it.
 */

import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { desktopNodeEnvironment } from './node-environment.ts'
import { DesktopRemoteHost, probeGatewayRecord, readGatewayRecord, type GatewayRecord } from './remote-host.ts'

/** The paths one home's gateway owns; the CLI resolves the same three from it. */
export interface GatewayPaths {
  readonly directory: string
  readonly statePath: string
  readonly launchPath: string
  readonly lockPath: string
  readonly logPath: string
}

/**
 * Resolve the gateway's paths under the product home.
 * @param home - the product home.
 * @returns the directory, record, launch fact, lock and log paths.
 */
export function gatewayPaths(home: string): GatewayPaths {
  const directory = join(home, 'gateway')
  return {
    directory,
    statePath: join(directory, 'state.json'),
    launchPath: join(directory, 'launch.json'),
    lockPath: join(directory, 'start.lock'),
    logPath: join(directory, 'gateway.log'),
  }
}

/**
 * Whether a process id names a live process.
 * @param pid - the process id.
 * @returns true when the process exists and may be signalled.
 */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** The last lines of a log, for a refusal that has to name what the gateway said. */
function logTail(path: string, lines = 12): string {
  try {
    return readFileSync(path, 'utf8').trimEnd().split('\n').slice(-lines).join('\n')
  } catch {
    return ''
  }
}

/**
 * The gateway this home already records, when it is still the process that wrote it.
 * @param paths - the gateway's paths.
 * @param home - the product home this shell owns.
 * @returns the record, or undefined when there is nothing to attach to.
 */
async function attachable(paths: GatewayPaths, home: string): Promise<GatewayRecord | undefined> {
  let record: GatewayRecord
  try {
    record = readGatewayRecord(paths.statePath)
  } catch {
    return undefined
  }
  if (record.home !== home || !isAlive(record.pid)) return undefined
  try {
    await probeGatewayRecord(record)
    return record
  } catch {
    return undefined
  }
}

/**
 * Take the one start lock for this home, as the CLI takes it.
 * @param paths - the gateway's paths.
 * @returns the release, or undefined when another live process holds it.
 */
function acquireStartLock(paths: GatewayPaths): (() => void) | undefined {
  mkdirSync(paths.directory, { recursive: true, mode: 0o700 })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const descriptor = openSync(paths.lockPath, 'wx', 0o600)
      writeFileSync(descriptor, String(process.pid))
      closeSync(descriptor)
      return () => { rmSync(paths.lockPath, { force: true }) }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      let holder = 0
      try { holder = Number(readFileSync(paths.lockPath, 'utf8').trim()) } catch { holder = 0 }
      if (Number.isSafeInteger(holder) && holder > 0 && isAlive(holder)) return undefined
      rmSync(paths.lockPath, { force: true })
    }
  }
  return undefined
}

/**
 * Wait until this home's record names a gateway that answers for it.
 * @param paths - the gateway's paths.
 * @param home - the product home this shell owns.
 * @param pid - the process this shell started, or undefined to accept whichever process published.
 * @param timeoutMs - how long to wait.
 * @returns the record, or undefined when the budget ran out.
 */
async function waitForGateway(paths: GatewayPaths, home: string, pid: number | undefined, timeoutMs: number): Promise<GatewayRecord | undefined> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    // A starter this shell launched that is already gone cannot publish an address
    // later; report that at once instead of waiting out the budget.
    if (pid !== undefined && !isAlive(pid)) return undefined
    try {
      const record = readGatewayRecord(paths.statePath)
      if (record.home === home && (pid === undefined || record.pid === pid) && isAlive(record.pid)) {
        await probeGatewayRecord(record)
        return record
      }
    } catch {
      // No usable record yet, which is the expected state while the profile loads.
    }
    if (Date.now() >= deadline) return undefined
    await new Promise(resolve => setTimeout(resolve, 150))
  }
}

/** What ensuring a backend produced. */
export interface GatewayAttachment {
  /** The record path the attaching host reads. */
  readonly statePath: string
  /** Whether this shell started the gateway, rather than finding it running. */
  readonly started: boolean
}

/**
 * A home this application cannot start a backend from.
 *
 * The refusal is raised before a spawn when the home carries no product
 * environment record or no gateway profile, and after a spawn that never
 * published an address. Its sentence tells the person the one action that
 * repairs the home, so the fatal dialog is actionable instead of a bare
 * "gateway exited".
 */
export class GatewayHomeUnavailable extends Error {
  /** The refusal code the dialog and tests name. */
  readonly code = 'home-unavailable'

  /**
   * @param home - the home this launch owns.
   * @param detail - what is wrong and what repairs it.
   */
  constructor(readonly home: string, detail: string) {
    super(`home-unavailable: cannot start the backend from ${home}: ${detail}`)
    this.name = 'GatewayHomeUnavailable'
  }
}

/** The parts of a prepared home the gateway start reads; both are written by the product's installer. */
const PREPARED_HOME_PARTS = [
  join('runtime', 'record.json'),
  join('profiles', 'gateway', 'package.json'),
] as const

/**
 * Name the parts of a prepared home that are missing.
 * @param home - the home this launch owns.
 * @returns the missing parts, relative to the home.
 */
function missingPreparedParts(home: string): string[] {
  return PREPARED_HOME_PARTS.filter(part => !existsSync(join(home, part)))
}

/**
 * Ensure a gateway for this home and report the record to attach to.
 * @param options.home - the product home.
 * @param options.version - the product version the record reports.
 * @param options.node - the Electron executable, run in Node mode.
 * @param options.entry - the bundled dsh CLI entry.
 * @param options.timeoutMs - how long to wait for a start, including another starter's.
 * @returns the record path and whether this shell started the gateway.
 */
export async function ensureGateway(options: {
  readonly home: string
  readonly version: string
  readonly node: string
  readonly entry: string
  readonly timeoutMs?: number
}): Promise<GatewayAttachment> {
  const { home, version, node, entry, timeoutMs = 180_000 } = options
  const paths = gatewayPaths(home)
  if (await attachable(paths, home) !== undefined) return { statePath: paths.statePath, started: false }
  // A home the product never prepared has no gateway to start. Naming the missing
  // parts here refuses in a moment, instead of waiting out the start budget for a
  // process that cannot load the profile.
  const missing = missingPreparedParts(home)
  if (missing.length > 0) {
    throw new GatewayHomeUnavailable(home,
      `the home is not prepared (${missing.join(', ')} missing); run \`uniterra install\` in Terminal once, then open the application again`)
  }
  if (!existsSync(entry)) {
    throw new GatewayHomeUnavailable(home, `the bundled gateway entry ${entry} is missing; reinstall the application`)
  }
  const release = acquireStartLock(paths)
  if (release === undefined) {
    // Another starter — the CLI, or a second shell — owns this home's start; attach to what it publishes.
    if (await waitForGateway(paths, home, undefined, timeoutMs) !== undefined) return { statePath: paths.statePath, started: false }
    throw new Error('desktop: another process is starting this home\'s gateway and did not publish an address in time')
  }
  try {
    // The other starter may have finished between the reading above and the lock.
    if (await attachable(paths, home) !== undefined) return { statePath: paths.statePath, started: false }
    // The bundle reads this one launch fact and removes it; the record stays the gateway's to write.
    writeFileSync(paths.launchPath, `${JSON.stringify({ schemaVersion: 1, version })}\n`, { mode: 0o600 })
    const log = openSync(paths.logPath, 'a', 0o600)
    let child
    try {
      child = spawn(node, [entry, '--profile', 'gateway', '--no-open', '--host', '127.0.0.1', '--port', '0'], {
        cwd: home,
        env: desktopNodeEnvironment(node, undefined, process.env),
        // Detached and unreferenced: the backend serves this window and the browser, and closing
        // the window must not stop it.
        detached: true,
        stdio: ['ignore', log, log],
      })
    } finally {
      closeSync(log)
    }
    child.unref()
    const pid = child.pid
    if (pid === undefined) throw new GatewayHomeUnavailable(home, 'the gateway process could not be started; run `uniterra install` in Terminal once, then open the application again')
    const record = await waitForGateway(paths, home, pid, timeoutMs)
    if (record !== undefined) return { statePath: paths.statePath, started: true }
    const exited = !isAlive(pid)
    if (!exited) {
      try { process.kill(pid, 'SIGTERM') } catch { /* it exited meanwhile */ }
    }
    const tail = logTail(paths.logPath, 4)
    throw new GatewayHomeUnavailable(home, `the gateway ${exited ? 'exited before it published an address' : `did not publish an address within ${String(Math.round(timeoutMs / 1000))}s`}`
      + `${tail === '' ? '' : `:\n${tail}`}`
      + '\nrun `uniterra install` in Terminal once, then open the application again')
  } finally {
    release()
  }
}

/**
 * A host that attaches to this home's gateway, discovered or started when the
 * backend controller first asks it to start.
 */
export class EnsuredGatewayHost {
  #attaching: Promise<DesktopRemoteHost> | undefined

  /**
   * @param ensure - resolves the record path, starting a gateway when the home has none.
   */
  constructor(private readonly ensure: () => Promise<string>) {}

  #host(): Promise<DesktopRemoteHost> {
    this.#attaching ??= this.ensure().then(statePath => new DesktopRemoteHost(statePath))
    return this.#attaching
  }

  /** Attach, once the gateway is up. */
  async start(): Promise<{ url: string; injections: readonly unknown[] }> {
    return (await this.#host()).start()
  }

  /** Nothing to stop: the gateway outlives this window. */
  async stop(_requireGraceful = false): Promise<void> {
    if (this.#attaching === undefined) return
    await (await this.#attaching.catch(() => undefined))?.stop()
  }

  /** Refused exactly as the attach host refuses it. */
  async updateTasks(action: 'inspect' | 'lock' | 'unlock'): Promise<boolean> {
    return (await this.#host()).updateTasks(action)
  }

  /** Unknown, so the shell asks before quitting. */
  async inspectQuit() {
    return (await this.#host()).inspectQuit()
  }

  /** No local file resource is authorized by a gateway this shell does not own. */
  async resolveDragResource(address: string, signal?: AbortSignal) {
    return (await this.#host()).resolveDragResource(address, signal)
  }
}
