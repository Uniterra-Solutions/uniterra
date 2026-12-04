import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readProductVersion } from '../src/product-version.ts'

const directories: string[] = []

function application(manifest: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-product-version-'))
  directories.push(directory)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'package.json'), manifest)
  return directory
}

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the product version a packaged application presents', () => {
  it('reads the packaged product version', () => {
    expect(readProductVersion(application('{"version":"0.2.2-rc.5","dshProductVersion":"0.24.0"}'), '0.2.2-rc.5'))
      .toBe('0.24.0')
  })

  it('falls back to the bundle version when the manifest predates the key', () => {
    expect(readProductVersion(application('{"version":"0.2.2-rc.5"}'), '0.2.2-rc.5')).toBe('0.2.2-rc.5')
    expect(readProductVersion(application('{"dshProductVersion":""}'), '0.2.2-rc.5')).toBe('0.2.2-rc.5')
  })

  it('falls back instead of failing when the manifest is missing or unreadable', () => {
    expect(readProductVersion(join(tmpdir(), 'no-such-application-directory'), '0.2.2-rc.5')).toBe('0.2.2-rc.5')
    expect(readProductVersion(application('not json'), '0.2.2-rc.5')).toBe('0.2.2-rc.5')
  })
})
