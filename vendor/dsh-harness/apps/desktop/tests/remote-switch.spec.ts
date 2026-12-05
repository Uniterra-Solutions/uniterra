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
import { DROP_RETRY_DELAYS_MS, dropNotice, readMachineRecord, resolveMachineTarget } from '../src/remote-switch.ts'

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
    // The window falls back so it can open, but the damage is reported as damage
    // rather than being mistaken for an empty list.
    expect(resolveMachineTarget(at)).toEqual({ kind: 'local' })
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
    expect(dropNotice({ name: 'workshop', attempt: 6 }).exhausted).toBe(true)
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
