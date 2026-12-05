/**
 * Which machine the window is showing, and how it changes.
 *
 * Until this feature there was only ever one answer, so the shell decided once,
 * when it built its backend, and never asked again. A remote connection makes the
 * answer a choice, and a choice the user can change while the window is open. The
 * decision therefore moves from "when the window is built" to "whenever a backend
 * is started", which is already a factory the controller calls per start — so
 * switching is a stop, a change, and a start, with no second window and no second
 * application process.
 *
 * What this module does NOT own: the list of machines. That belongs to the
 * product bundle, which is the one place that reads it; this module reads the
 * same record through the same rules so the two surfaces agree by construction
 * rather than by discipline.
 *
 * The trust boundary is untouched. A remote machine is still reached through a
 * tunnel the CLI owns, which terminates on this computer's loopback, so the host
 * adapter's "loopback only" rule keeps holding and is not widened here.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** What the window should be pointed at. */
export type MachineTarget =
  | { readonly kind: 'local' }
  | { readonly kind: 'remote', readonly name: string, readonly url: string }

/** The record of machines, as this shell reads it. */
export interface MachineRecord {
  readonly current: string | null
  readonly connections: readonly { readonly name: string, readonly localPort: number }[]
}

/** The result of reading the record. */
export type MachineRecordRead =
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'ok', readonly record: MachineRecord }

/** A connection as it appears in the record, before validation. */
interface RawConnection {
  readonly name?: unknown
  readonly localPort?: unknown
}

/**
 * Read the record of machines from a product home.
 *
 * A damaged record is reported as damaged rather than as "no machines": a person
 * whose list cannot be read must not be shown this computer as though that were
 * their choice.
 *
 * @param home - the product home.
 * @returns the record, or the reason it could not be read.
 */
export function readMachineRecord(home: string): MachineRecordRead {
  let raw: string
  try {
    raw = readFileSync(join(home, 'remote.json'), 'utf8')
  } catch (error: unknown) {
    if ((error as { code?: string } | undefined)?.code === 'ENOENT') return { kind: 'absent' }
    return { kind: 'unreadable' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { kind: 'unreadable' }
  }
  const candidate = parsed as { schemaVersion?: unknown, current?: unknown, connections?: unknown } | null
  // A record from a newer version cannot be judged by this one, so it is not
  // guessed at either.
  if (candidate === null || typeof candidate !== 'object' || candidate.schemaVersion !== 1) return { kind: 'unreadable' }
  const connections = Array.isArray(candidate.connections) ? (candidate.connections as readonly RawConnection[]) : []
  return {
    kind: 'ok',
    record: {
      current: typeof candidate.current === 'string' ? candidate.current : null,
      connections: connections
        .filter((entry): entry is { name: string, localPort: number } =>
          typeof entry.name === 'string' && typeof entry.localPort === 'number' && Number.isSafeInteger(entry.localPort))
        .map(entry => ({ name: entry.name, localPort: entry.localPort })),
    },
  }
}

/**
 * Which machine the window should show, given the record.
 *
 * With no record, no current machine, or a current that names a machine no longer
 * listed, the answer is this computer: a user who has never used the feature must
 * see no change at all, and a stale name must not become a broken window.
 *
 * @param home - the product home.
 * @returns the target.
 */
export function resolveMachineTarget(home: string): MachineTarget {
  const read = readMachineRecord(home)
  if (read.kind !== 'ok') return { kind: 'local' }
  const { current, connections } = read.record
  if (current === null) return { kind: 'local' }
  const entry = connections.find(one => one.name === current)
  if (entry === undefined) return { kind: 'local' }
  // The tunnel listens on this computer's loopback, so the window's target stays
  // a loopback address and the host adapter's rule is satisfied unchanged.
  return { kind: 'remote', name: entry.name, url: `http://127.0.0.1:${String(entry.localPort)}/` }
}

/**
 * The environment variable a launch uses to hand the shell a gateway record.
 *
 * Named here so the machine decision and the record it is compared against cannot
 * drift apart.
 */
export const GATEWAY_STATE_VARIABLE = 'UNITERRA_GATEWAY_STATE'

/**
 * The retry schedule for a dropped session, in milliseconds.
 *
 * The sequence ends: retrying forever would hide the fact that the connection is
 * not coming back, and saying nothing during a retry is what makes a person think
 * the window has frozen.
 */
export const DROP_RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000] as const

/** What to show when the connection drops. */
export interface DropNotice {
  readonly sentence: string
  readonly retrying: boolean
  readonly attempt?: number
  readonly retryInMs?: number
  readonly exhausted: boolean
  readonly actions: readonly string[]
}

/**
 * What to show when the connection drops.
 *
 * The previously displayed content stays: it is not cleared, not reloaded, and no
 * navigation happens. The remote backend kept running, so the work is still there,
 * and telling the person that is the difference between a pause and a loss.
 *
 * @param options.name - the machine's name.
 * @param options.attempt - which retry is in progress, if any.
 * @returns the notice to overlay.
 */
export function dropNotice(options: { readonly name: string, readonly attempt?: number }): DropNotice {
  const { name, attempt } = options
  const retrying = typeof attempt === 'number' && Number.isSafeInteger(attempt) && attempt > 0
  return {
    // Kept here rather than in the renderer so the two windows cannot say
    // different things about the same event.
    sentence: `與 ${name} 的連線中斷了。你的工作還在那台機器上。`,
    retrying,
    ...(retrying ? { attempt, retryInMs: DROP_RETRY_DELAYS_MS[attempt - 1] } : {}),
    exhausted: retrying && attempt > DROP_RETRY_DELAYS_MS.length,
    actions: ['重新連線', '切回本機'],
  }
}
