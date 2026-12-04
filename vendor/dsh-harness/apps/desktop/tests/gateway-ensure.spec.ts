import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { GatewayHomeUnavailable, ensureGateway } from '../src/gateway-ensure.ts'

const homes: string[] = []

function home(): string {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-gateway-ensure-'))
  homes.push(directory)
  return directory
}

/** Write the two records a prepared home carries and return the gateway entry path. */
function preparedHome(directory: string): string {
  mkdirSync(join(directory, 'runtime'), { recursive: true })
  writeFileSync(join(directory, 'runtime', 'record.json'), '{"schemaVersion":1}\n')
  mkdirSync(join(directory, 'profiles', 'gateway'), { recursive: true })
  writeFileSync(join(directory, 'profiles', 'gateway', 'package.json'), '{"name":"dsh-profile-gateway"}\n')
  return join(directory, 'gateway-entry.mjs')
}

afterEach(() => {
  for (const directory of homes.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('ensuring this home\'s gateway', () => {
  it('refuses an unprepared home at once and names what repairs it', async () => {
    const directory = home()
    const started = Date.now()
    const failure = await ensureGateway({
      home: directory, version: '1.0.0', node: process.execPath,
      entry: join(directory, 'gateway-entry.mjs'), timeoutMs: 180_000,
    }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(GatewayHomeUnavailable)
    expect(failure).toMatchObject({ code: 'home-unavailable', home: directory })
    expect((failure as Error).message).toContain('home-unavailable')
    expect((failure as Error).message).toContain('runtime/record.json')
    expect((failure as Error).message).toContain('profiles/gateway/package.json')
    expect((failure as Error).message).toContain('uniterra install')
    expect(Date.now() - started).toBeLessThan(1_000)
    // The refusal precedes the start lock and the launch fact, so the home is untouched.
    expect(existsSync(join(directory, 'gateway'))).toBe(false)
  })

  it('refuses a prepared home whose bundled entry is missing', async () => {
    const directory = home()
    const failed = await ensureGateway({
      home: directory, version: '1.0.0', node: process.execPath,
      entry: preparedHome(directory), timeoutMs: 180_000,
    }).catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(GatewayHomeUnavailable)
    expect((failed as Error).message).toContain('reinstall the application')
  })

  it('reports a gateway that exits before publishing instead of waiting out the budget', async () => {
    const directory = home()
    const entry = preparedHome(directory)
    writeFileSync(entry, 'console.error("boot exploded")\nprocess.exit(7)\n')
    const started = Date.now()
    const failed = await ensureGateway({
      home: directory, version: '1.0.0', node: process.execPath, entry, timeoutMs: 180_000,
    }).catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(GatewayHomeUnavailable)
    expect((failed as Error).message).toContain('exited before it published an address')
    expect((failed as Error).message).toContain('uniterra install')
    expect((failed as Error).message).toContain('boot exploded')
    expect(Date.now() - started).toBeLessThan(5_000)
  })
})
