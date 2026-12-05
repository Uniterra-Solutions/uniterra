/**
 * Which machine the window shows, and what it says when the connection drops.
 *
 * These are the two decisions that decide whether a person can tell where they
 * are working and what happened to their work. Both are pure functions of the
 * record and of an event, so they are tested without a window: what is shown must
 * follow the record exactly, and a dropped connection must never look like lost
 * work.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DROP_RETRY_DELAYS_MS, dropNotice, machineTargetOrRefusal, MachineRecordUnreadable, readMachineRecord, resolveMachineTarget } from '../src/remote-switch.ts'

const homes: string[] = []

function home(): string {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-remote-switch-'))
  homes.push(directory)
  return directory
}

function record(at: string, body: unknown): string {
  writeFileSync(join(at, 'remote.json'), JSON.stringify(body))
  return at
}

afterEach(() => {
  for (const directory of homes.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('which machine the window shows', () => {
  it('is this computer when nothing has been set up', () => {
    // A user who only uses this machine must see no change at all.
    expect(resolveMachineTarget(home())).toEqual({ kind: 'local' })
  })

  it('is this computer when no machine is chosen', () => {
    const at = record(home(), {
      schemaVersion: 1,
      current: null,
      connections: [{ name: 'workshop', localPort: 51_000 }],
    })
    expect(resolveMachineTarget(at)).toEqual({ kind: 'local' })
  })

  it('names the chosen machine and points at this computer loopback', () => {
    const at = record(home(), {
      schemaVersion: 1,
      current: 'workshop',
      connections: [{ name: 'workshop', localPort: 51_000 }, { name: 'attic', localPort: 51_002 }],
    })
    // The tunnel carries it; the window's own target is loopback, which is what
    // keeps the host adapter's rule intact.
    expect(resolveMachineTarget(at)).toEqual({ kind: 'remote', name: 'workshop', url: 'http://127.0.0.1:51000/' })
  })

  it('falls back to this computer when the chosen machine is gone', () => {
    // A stale name must not become a window that cannot open.
    const at = record(home(), { schemaVersion: 1, current: 'vanished', connections: [] })
    expect(resolveMachineTarget(at)).toEqual({ kind: 'local' })
  })

  it('never reads a damaged record as "no machines"', () => {
    const at = home()
    writeFileSync(join(at, 'remote.json'), '{"schemaVersion":1,"current":"work')
    expect(readMachineRecord(at)).toEqual({ kind: 'unreadable' })
    // A damaged list is its own answer, not "this computer". Showing this
    // computer would present a machine the person did not choose, with nothing
    // on screen saying their list could not be read.
    expect(resolveMachineTarget(at)).toEqual({ kind: 'unreadable' })
    expect(resolveMachineTarget(at)).not.toEqual({ kind: 'local' })
  })

  it('tells a damaged record apart from no record at all', () => {
    // The two states need different words on screen, so the decision has to
    // distinguish them: absent is the ordinary first-run state, unreadable is a
    // fault that has to be reported.
    const empty = home()
    expect(resolveMachineTarget(empty)).toEqual({ kind: 'local' })

    const damaged = home()
    writeFileSync(join(damaged, 'remote.json'), 'not json at all')
    expect(resolveMachineTarget(damaged)).toEqual({ kind: 'unreadable' })
  })

  it('treats a record from a version it cannot judge as unreadable, not as this computer', () => {
    const at = record(home(), { schemaVersion: 2, current: 'workshop', connections: [] })
    expect(resolveMachineTarget(at)).toEqual({ kind: 'unreadable' })
  })

  it('refuses to start on a damaged list instead of silently showing this computer', () => {
    // The launch path uses this one, so the damage reaches the person as a named
    // refusal rather than as a window that looks fine and shows the wrong machine.
    const damaged = home()
    writeFileSync(join(damaged, 'remote.json'), '{"schemaVersion":1,')
    expect(() => machineTargetOrRefusal(damaged)).toThrow(MachineRecordUnreadable)
    expect(() => machineTargetOrRefusal(damaged)).toThrow(/remote-list-unreadable/u)
    // And it still says what it was doing and that nothing was overwritten.
    expect(() => machineTargetOrRefusal(damaged)).toThrow(/left as it was/u)
  })

  it('starts on this computer when there is no list at all', () => {
    // The refusal must be reserved for damage: a first run is not a fault.
    expect(machineTargetOrRefusal(home())).toEqual({ kind: 'local' })
  })

  it('refuses a record from a version it cannot judge', () => {
    const at = record(home(), { schemaVersion: 2, current: 'workshop', connections: [] })
    expect(readMachineRecord(at)).toEqual({ kind: 'unreadable' })
  })
})

describe('what the window says when the connection drops', () => {
  it('says the work is still on that machine, and offers both actions', () => {
    const notice = dropNotice({ name: 'workshop' })
    expect(notice.sentence).toContain('workshop')
    expect(notice.sentence).toContain('你的工作還在那台機器上')
    expect(notice.actions).toEqual(['重新連線', '切回本機'])
    expect(notice.retrying).toBe(false)
  })

  it('backs off 1, 2, 4, 8 and 16 seconds and then stops', () => {
    expect(DROP_RETRY_DELAYS_MS).toEqual([1_000, 2_000, 4_000, 8_000, 16_000])
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const notice = dropNotice({ name: 'workshop', attempt })
      expect(notice.retrying).toBe(true)
      expect(notice.exhausted).toBe(false)
      expect(notice.retryInMs).toBe(DROP_RETRY_DELAYS_MS[attempt - 1])
    }
    // After the fifth attempt there is no sixth: stopping is what tells the
    // person it is not coming back by itself.
    const exhausted = dropNotice({ name: 'workshop', attempt: 6 })
    expect(exhausted.exhausted).toBe(true)
    // And it is NOT also retrying: a notice that says both tells the person to
    // wait for a retry that is never scheduled, and offers no delay to wait for.
    expect(exhausted.retrying).toBe(false)
    expect(exhausted.retryInMs).toBeUndefined()
  })

  it('never reports retrying and exhausted at the same time', () => {
    // The two states are exclusive for every attempt number, including the ones
    // past the end of the schedule and the ones that are not numbers.
    for (const attempt of [-1, 0, 1, 2, 3, 4, 5, 6, 7, 100, 1.5, Number.NaN]) {
      const notice = dropNotice({ name: 'workshop', attempt })
      expect(notice.retrying && notice.exhausted).toBe(false)
      // A retry in progress always says how long to wait.
      if (notice.retrying) expect(notice.retryInMs).toBeTypeOf('number')
    }
    expect(dropNotice({ name: 'workshop' }).retrying || dropNotice({ name: 'workshop' }).exhausted).toBe(false)
  })
})

describe('the trust boundary a tunnel must not widen', () => {
  it('refuses a tunnel address that is not this computer', async () => {
    // The whole design keeps the remote machine looking local. If this ever
    // accepted a remote address, the tunnel would be the one path that widened
    // the shell's rule that it talks only to loopback.
    const { DesktopRemoteHost } = await import('../src/remote-host.ts')
    expect(() => DesktopRemoteHost.forTunnel('http://192.0.2.10:51000/')).toThrow(/not a loopback address/u)
    expect(() => DesktopRemoteHost.forTunnel('http://10.1.2.3:1/')).toThrow(/not a loopback address/u)
  })

  it('accepts a loopback tunnel and reports it as the window address', async () => {
    const { DesktopRemoteHost } = await import('../src/remote-host.ts')
    const host = DesktopRemoteHost.forTunnel('http://127.0.0.1:51000/')
    // No process id to confirm and no boot injections to read: the tunnel is not
    // a record the CLI published, so readiness is the address it carries.
    await expect(host.start()).resolves.toEqual({ url: 'http://127.0.0.1:51000/', injections: [] })
  })
})

describe('the window reads the record by the same rules as the CLI', () => {
  // The record has one owner (`packages/uniterra/src/remote-record.js`) but two
  // readers: the CLI, and this window. `remote-switch.ts` says the two agree "by
  // construction rather than by discipline" — this test is that claim made
  // checkable. It fails the moment one reader accepts a record the other rejects,
  // which is the split truth #73 forbids.
  // Resolved from this file rather than written as a relative specifier: the
  // owner lives outside the vendored tree, in the product workspace.
  const OWNER = new URL('../../../../../packages/uniterra/src/remote-record.js', import.meta.url).href

  /** One record body, written where a product home keeps it. */
  function written(body: unknown): string {
    const directory = home()
    writeFileSync(join(directory, 'remote.json'), typeof body === 'string' ? body : JSON.stringify(body))
    return directory
  }

  const plain = {
    schemaVersion: 1,
    current: 'workshop',
    connections: [{
      name: 'workshop',
      host: '203.0.113.17',
      port: 22,
      user: 'builder',
      auth: { kind: 'key', keyPath: '~/.ssh/id_ed25519', credentialRef: null },
      localPort: 51_000,
      remotePort: 51_001,
      remoteHome: '~/.uniterra',
      hostKeyFingerprint: null,
      addedAt: '2026-12-06T00:00:00.000Z',
    }],
  }

  const cases: { what: string, body: unknown, usable: boolean }[] = [
    { what: 'a record the CLI writes', body: plain, usable: true },
    { what: 'a record with nothing current', body: { ...plain, current: null }, usable: true },
    { what: 'torn JSON', body: '{"schemaVersion": 1, "current":', usable: false },
    { what: 'JSON that is not an object', body: '[]', usable: false },
    { what: '"null"', body: 'null', usable: false },
    { what: 'a newer format', body: { ...plain, schemaVersion: 2 }, usable: false },
    { what: 'a record with no schema version', body: { current: null, connections: [] }, usable: false },
  ]

  for (const one of cases) {
    it(`agrees with the CLI on ${one.what}`, async () => {
      const { readRemoteRecord } = await import(OWNER)
      const directory = written(one.body)
      const fromCli = readRemoteRecord({ home: directory })
      const fromWindow = readMachineRecord(directory)
      const cliUsable = fromCli.kind === 'ok'
      const windowUsable = fromWindow.kind === 'ok'
      expect({ cli: cliUsable, window: windowUsable }).toEqual({ cli: one.usable, window: one.usable })
      if (one.usable) {
        // Same current machine, read by both.
        expect(fromWindow.record?.current ?? null).toBe(fromCli.record?.current ?? null)
      }
    })
  }
})
