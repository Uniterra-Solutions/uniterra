/**
 * The staging, asserted against a checkout it did not choose.
 *
 * The happy path cannot be asserted in a unit test: only the real Electron
 * package's `Electron.app` is a template the launcher will copy, and copying it
 * is the launcher's job. What this file asserts is the staging's own arithmetic
 * on a checkout shaped like the real one — which file the `Info.plist` names,
 * what is written there, what is removed, and what a second run does — plus the
 * two refusals a caller reads.
 *
 * The fixture is built in a temporary directory per test: a vendored desktop
 * manifest, an installed `electron` package whose entry names a fake
 * `Electron.app`, that app's `Info.plist` and icon file, and the development
 * application bundle the launcher would have created. macOS only: the icon name
 * is read with `plutil`, the same tool the staging uses.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { stage } from './stage.js'

/** This bundle's own icon, which every assertion below expects to appear. */
const ICON = readFileSync(join(dirname(dirname(fileURLToPath(import.meta.url))), 'assets', 'uniterra.icns'))

const PLATFORM_SKIP = process.platform === 'darwin' ? false : 'the staging is macOS only (plutil, Electron.app)'

/** One temporary checkout root, removed after its tests. */
let root

before(() => { root = mkdtempSync(join(tmpdir(), 'uniterra-app-icon-')) })
after(() => { rmSync(root, { recursive: true, force: true }) })

/**
 * Write one file, creating its directory.
 * @param path - the file's absolute path.
 * @param content - its text or bytes.
 */
function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

/**
 * An XML `Info.plist` that names one icon file.
 * @param iconFile - the `CFBundleIconFile` value.
 * @returns the plist's text.
 */
function plist(iconFile) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>dev.test.fixture</string>
  <key>CFBundleIconFile</key><string>${iconFile}</string>
</dict></plist>
`
}

/**
 * Build a checkout whose vendored desktop holds one installed electron package.
 * @param checkout - the temporary checkout root.
 * @param options.iconFile - the icon file name the template's plist names.
 * @param options.templateIcon - the bytes the template's icon currently carries.
 * @param options.developmentIcon - the bytes the development bundle's icon carries; absent, no bundle.
 * @returns the paths the assertions use.
 */
function fixture(checkout, { iconFile = 'electron.icns', templateIcon = 'the electron default', developmentIcon } = {}) {
  const desktop = join(checkout, 'vendor', 'dsh-harness', 'apps', 'desktop')
  write(join(desktop, 'package.json'), JSON.stringify({ name: 'dsh-desktop', private: true }))
  const electron = join(desktop, 'node_modules', 'electron')
  write(join(electron, 'package.json'), JSON.stringify({ name: 'electron', version: '0.0.0', main: 'index.js' }))
  write(join(electron, 'index.js'), `module.exports = require('node:path').join(__dirname, 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron')\n`)
  const template = join(electron, 'dist', 'Electron.app')
  write(join(template, 'Contents', 'Info.plist'), plist(iconFile))
  write(join(template, 'Contents', 'Resources', `${iconFile.endsWith('.icns') ? iconFile : `${iconFile}.icns`}`), templateIcon)
  const development = join(desktop, '.desktop-build', 'development', 'Harness Dev.app')
  if (developmentIcon !== undefined) {
    write(join(development, 'Contents', 'Info.plist'), plist('electron.icns'))
    write(join(development, 'Contents', 'Resources', 'electron.icns'), developmentIcon)
  }
  return { template, development, templateIcon: join(template, 'Contents', 'Resources', `${iconFile.endsWith('.icns') ? iconFile : `${iconFile}.icns`}`) }
}

test('patches the template and removes a development bundle that carries another icon', { skip: PLATFORM_SKIP }, () => {
  const checkout = join(root, 'patches')
  const { template, development, templateIcon } = fixture(checkout, { developmentIcon: 'another icon' })

  const result = stage({ repositoryRoot: checkout })

  assert.equal(result.changed, true)
  assert.match(result.detail, /patched the Electron template at .*electron\.icns/)
  assert.match(result.detail, /removed the development application bundle at .*Harness Dev\.app/)
  assert.deepEqual(readFileSync(templateIcon), ICON)
  assert.equal(existsSync(development), false)
  assert.equal(existsSync(join(template, 'Contents', 'Info.plist')), true, 'the plist itself is untouched')
})

test('reads the icon file name from the plist, with or without the .icns suffix', { skip: PLATFORM_SKIP }, () => {
  const checkout = join(root, 'suffix')
  const { template } = fixture(checkout, { iconFile: 'AppIcon' })

  const result = stage({ repositoryRoot: checkout })

  assert.equal(result.changed, true)
  assert.deepEqual(readFileSync(join(template, 'Contents', 'Resources', 'AppIcon.icns')), ICON)
})

test('writes nothing and reports nothing changed when the icon is already carried', { skip: PLATFORM_SKIP }, () => {
  const checkout = join(root, 'idempotent')
  fixture(checkout, { templateIcon: ICON })
  const first = stage({ repositoryRoot: checkout })
  assert.equal(first.changed, false)
  assert.match(first.detail, /already carries this bundle's icon/)

  const before = statSync(join(checkout, 'vendor', 'dsh-harness', 'apps', 'desktop', 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'Resources', 'electron.icns')).mtimeMs
  const second = stage({ repositoryRoot: checkout })
  const after = statSync(join(checkout, 'vendor', 'dsh-harness', 'apps', 'desktop', 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'Resources', 'electron.icns')).mtimeMs
  assert.equal(second.changed, false)
  assert.equal(after, before, 'the second run left the icon file alone')
})

test('removes a development bundle that names no readable icon', { skip: PLATFORM_SKIP }, () => {
  const checkout = join(root, 'broken-development')
  const { development } = fixture(checkout, { templateIcon: ICON })
  write(join(development, 'Contents', 'Info.plist'), '<plist version="1.0"><dict/></plist>')

  const result = stage({ repositoryRoot: checkout })

  assert.equal(result.changed, true)
  assert.equal(existsSync(development), false)
})

test('refuses a checkout with no vendored desktop, naming the path', { skip: PLATFORM_SKIP }, () => {
  const checkout = join(root, 'no-vendored-desktop')
  mkdirSync(checkout, { recursive: true })

  assert.throws(() => stage({ repositoryRoot: checkout }), /the checkout carries no vendored desktop at .*apps\/desktop\/package\.json/)
})

test('refuses a request without a checkout root', { skip: PLATFORM_SKIP }, () => {
  assert.throws(() => stage({}), /stage needs the absolute path of the checkout/)
})

test('the staged icon is the bundle\'s own artwork, not a placeholder', { skip: PLATFORM_SKIP }, () => {
  // The file the bundle ships must be a real .icns the platform can read, not
  // just bytes: `plutil` does not read .icns, so `sips` is the reader here.
  const rendered = execFileSync('/usr/bin/sips', ['-g', 'pixelWidth', join(dirname(dirname(fileURLToPath(import.meta.url))), 'assets', 'uniterra.icns')], { encoding: 'utf8' })
  assert.match(rendered, /pixelWidth: 1024/)
})
