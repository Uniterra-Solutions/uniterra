import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { isProductHome, resolveProductHome } from '../src/product-home.ts'

const bases: string[] = []

function base(): string {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-product-home-'))
  bases.push(directory)
  return directory
}

function prepared(home: string): string {
  mkdirSync(join(home, 'runtime'), { recursive: true })
  writeFileSync(join(home, 'runtime', 'record.json'), '{"schemaVersion":1}\n')
  return home
}

afterEach(() => {
  for (const directory of bases.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('product home resolution', () => {
  it('defaults to the product directory when no home is inherited', () => {
    expect(resolveProductHome({}, '.uniterra', '/Users/owner')).toEqual({ home: '/Users/owner/.uniterra' })
    expect(resolveProductHome({ DSH_HOME: '   ' }, '.uniterra', '/Users/owner')).toEqual({ home: '/Users/owner/.uniterra' })
  })

  it('accepts a home this product prepared, so a custom home still works', () => {
    const home = prepared(join(base(), 'work-home'))
    expect(isProductHome(home)).toBe(true)
    expect(resolveProductHome({ DSH_HOME: home }, '.uniterra', '/Users/owner'))
      .toEqual({ home: home })
  })

  it('declines another installation home instead of writing into it', () => {
    const foreign = join(base(), '.dsh')
    mkdirSync(join(foreign, 'sessions'), { recursive: true })
    expect(isProductHome(foreign)).toBe(false)
    expect(resolveProductHome({ DSH_HOME: foreign }, '.uniterra', '/Users/owner'))
      .toEqual({ home: '/Users/owner/.uniterra', ignored: foreign })
  })

  it('treats the explicit default home as the product home even before it is prepared', () => {
    expect(resolveProductHome({ DSH_HOME: '/Users/owner/.uniterra' }, '.uniterra', '/Users/owner'))
      .toEqual({ home: '/Users/owner/.uniterra' })
  })

  it('resolves a relative inherited home before judging it', () => {
    const scratch = base()
    const previous = process.cwd()
    process.chdir(scratch)
    try {
      expect(resolveProductHome({ DSH_HOME: 'scratch-home' }, '.uniterra', '/Users/owner'))
        .toEqual({ home: '/Users/owner/.uniterra', ignored: join(realpathSync(scratch), 'scratch-home') })
    } finally {
      process.chdir(previous)
    }
  })
})
