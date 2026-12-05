/** A gateway this shell attaches to: the record the CLI publishes, and the health answer it gives. */

import { readFileSync } from 'node:fs'
import type { DesktopQuitInspection } from './host-process.ts'

/** The subset of the gateway's owner-only record this shell trusts. */
export interface GatewayRecord {
  readonly pid: number
  readonly home: string
  readonly origin: string
  readonly url: string
  readonly injections: readonly unknown[]
  readonly startedAt: string
  readonly version: string
}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1'
}

/**
 * Read and validate the record the gateway published.
 * @param statePath - the record path under the product home.
 * @returns the record.
 */
export function readGatewayRecord(statePath: string): GatewayRecord {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(statePath, 'utf8'))
  } catch (error) {
    throw new Error(`desktop: cannot read the gateway record at ${statePath}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`desktop: the gateway record at ${statePath} is not an object`)
  }
  const candidate = parsed as Record<string, unknown>
  const { pid, home, origin: originText, url, injections, startedAt, version } = candidate
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) {
    throw new Error(`desktop: the gateway record at ${statePath} names no process`)
  }
  if (typeof home !== 'string' || typeof originText !== 'string' || typeof url !== 'string') {
    throw new Error(`desktop: the gateway record at ${statePath} names no address`)
  }
  if (!Array.isArray(injections)) throw new Error(`desktop: the gateway record at ${statePath} carries no boot injections`)
  if (typeof startedAt !== 'string' || typeof version !== 'string') {
    throw new Error(`desktop: the gateway record at ${statePath} is incomplete`)
  }
  let origin: URL
  try {
    origin = new URL(originText)
  } catch {
    throw new Error(`desktop: the gateway record names an invalid origin ${JSON.stringify(originText)}`)
  }
  // This version attaches to a loopback backend only; a remote address would be
  // a different trust decision this shell has not been given.
  if (!isLoopback(origin.hostname)) throw new Error(`desktop: the gateway at ${origin.hostname} is not a loopback address`)
  return { pid, home, origin: originText, url, injections, startedAt, version }
}

/**
 * Ask the gateway whether it is still the process its record names.
 * @param record - the record to confirm.
 * @returns completion once the gateway answered for that record.
 */
export async function probeGatewayRecord(record: GatewayRecord): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${record.origin}/uniterra/gateway/health`, {
      signal: AbortSignal.timeout(2_000),
      headers: { accept: 'application/json' },
    })
  } catch (error) {
    throw new Error(`desktop: the gateway at ${record.origin} is not reachable: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!response.ok) throw new Error(`desktop: the gateway at ${record.origin} answered ${String(response.status)}`)
  const body = await response.json() as { pid?: unknown; startedAt?: unknown }
  if (body.pid !== record.pid || body.startedAt !== record.startedAt) {
    throw new Error(`desktop: the address ${record.origin} no longer belongs to the gateway this shell was told to attach to`)
  }
}

/**
 * A backend this shell did not start. It reports readiness, and owns no stop.
 * Operations that need the Host process's private IPC answer conservatively:
 * an update is refused, a quit inspection is unknown (the shell asks), and a
 * file drag has no local resource. Those are named limits of the split, not
 * silent successes.
 */
export class DesktopRemoteHost {
  readonly #record: GatewayRecord
  readonly #attaches: boolean

  /**
   * @param source - the gateway record's path, or a record this class built.
   */
  constructor(source: string | GatewayRecord) {
    if (typeof source === 'string') {
      this.#record = readGatewayRecord(source)
      this.#attaches = true
    } else {
      this.#record = source
      this.#attaches = false
    }
  }

  /**
   * Attach to a tunnel this computer's loopback exposes.
   *
   * A remote machine is reached through a tunnel the CLI owns, which terminates
   * on this computer's own loopback, so the address built here must still pass the
   * same loopback rule as a record read from disk. Going round that rule for a
   * tunnel would be the one way this feature could widen the shell's trust
   * boundary, and it does not.
   *
   * @param url - the address the tunnel answers on.
   * @returns the host.
   */
  static forTunnel(url: string): DesktopRemoteHost {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new Error(`desktop: the tunnel named an invalid address ${JSON.stringify(url)}`)
    }
    if (!isLoopback(parsed.hostname)) {
      throw new Error(`desktop: the tunnel at ${parsed.hostname} is not a loopback address`)
    }
    return new DesktopRemoteHost({ pid: 0, home: '', origin: url, url, injections: [], startedAt: '', version: '' })
  }

  /**
   * Confirm the gateway still answers for this record, then report readiness.
   * @returns the address and boot injections the Web document needs.
   */
  async start(): Promise<{ url: string; injections: readonly unknown[] }> {
    // A tunnel is not a record the CLI published: there is no process id to
    // compare and no boot injections to read. Connecting through it proves the
    // path, which is exactly what the CLI did before handing it over.
    if (this.#attaches) await probeGatewayRecord(this.#record)
    return { url: this.#record.url, injections: this.#record.injections }
  }

  /** The gateway belongs to the CLI; closing this shell detaches and stops nothing. */
  async stop(_requireGraceful = false): Promise<void> {}

  /** Refuse an update handoff: an update would replace a backend this shell does not own. */
  async updateTasks(_action: 'inspect' | 'lock' | 'unlock'): Promise<boolean> {
    throw new Error('desktop update: the backend is owned by the CLI; update it with `uniterra update`')
  }

  /** Unknown, so the shell asks before quitting rather than claiming no work is running. */
  async inspectQuit(): Promise<DesktopQuitInspection> {
    throw new Error('desktop quit: the external gateway cannot report the work this window would interrupt')
  }

  /** No local file resource is authorized by a gateway this shell did not start. */
  async resolveDragResource(_address: string, _signal?: AbortSignal): Promise<
    { readonly path: string; readonly sha256: string; readonly size: number } | null
  > {
    return null
  }
}
