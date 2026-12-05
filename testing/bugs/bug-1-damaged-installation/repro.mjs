#!/usr/bin/env node
/**
 * BUG-1 — `uniterra desktop` refuses forever when the installed path is a
 * directory that is not a bundle.
 *
 * The user report is a terminal transcript: a publication is recorded, the verb
 * skips packaging ("using it without packaging"), then refuses
 * `foreign-application: no Info.plist at <dest>/Contents/Info.plist. Nothing was
 * replaced.` and exits 1. The destination on the reporting machine was a tree of
 * five empty directories (Contents/Resources/app.asar.unpacked/dsh/node_modules),
 * born at 21:19:01 — the shape of an interrupted installation, not another
 * product's bundle.
 *
 * This file is the pinned reproducer and the search record. It runs the product's
 * own `runDesktopVerb` (from a copy of `packages/uniterra/src` placed in a scratch
 * delivery, so `locateRepository` finds the scratch checkout) against a scratch
 * home, a scratch `HOME` and a small stand-in published bundle. It writes only
 * under a temporary directory.
 *
 *   node testing/bugs/bug-1-damaged-installation/repro.mjs
 *     exit 0 — the product repaired the damaged destination, installed, opened,
 *              and still refused a readable foreign bundle
 *     exit 1 — the bug is present (or the product no longer refuses the foreign
 *              bundle: the negative control failed)
 *
 *   node testing/bugs/bug-1-damaged-installation/repro.mjs --search
 *     enumerates the declared destination space and prints each state's outcome;
 *     this is the search record, not a gate.
 */

import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPOSITORY = join(HERE, '..', '..', '..')
const PACKAGE_SOURCE = join(REPOSITORY, 'packages', 'uniterra', 'src')
const PACKAGE_MANIFEST = join(REPOSITORY, 'packages', 'uniterra', 'package.json')

/** The publication timestamp the record carries; fixed so a run replays. */
const PUBLISHED_AT = '2026-12-05T14:44:13.500Z'

/** The clock the verb records; fixed so a run replays. */
const NOW = '2026-12-05T14:50:00.000Z'

/** The product identity the scratch publication carries. */
const PRODUCT_IDENTIFIER = 'com.uniterra.desktop'

/** The bundle version the scratch publication declares. */
const APPLICATION_VERSION = '0.2.2-rc.5'

/**
 * The destination contents the search declares. Each name is one machine state
 * the product can meet at `~/Applications/uniterra.app`; the report's machine is
 * `report-skeleton`.
 */
const STATES = [
  'absent',
  'report-skeleton',
  'empty-directory',
  'contents-without-plist',
  'unreadable-plist',
  'foreign-bundle',
  'our-bundle-current',
  'our-bundle-stale',
]

/**
 * One application bundle's `Info.plist`, in the XML form `plutil` reads.
 * @param {object} facts - the bundle facts to declare.
 * @returns {string} the plist document.
 */
function plistOf({ identifier, name, displayName, version, executable }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0"><dict>',
    `  <key>CFBundleIdentifier</key><string>${identifier}</string>`,
    `  <key>CFBundleName</key><string>${name}</string>`,
    `  <key>CFBundleDisplayName</key><string>${displayName}</string>`,
    `  <key>CFBundleShortVersionString</key><string>${version}</string>`,
    `  <key>CFBundleExecutable</key><string>${executable}</string>`,
    '</dict></plist>',
    '',
  ].join('\n')
}

/**
 * Write a readable application bundle, as the packaging run would.
 * @param {string} path - the `.app` directory.
 * @param {object} facts - its declared identity.
 * @param {string} marker - a file whose survival proves nothing replaced it.
 */
function writeBundle(path, facts, marker) {
  mkdirSync(join(path, 'Contents', 'MacOS'), { recursive: true })
  mkdirSync(join(path, 'Contents', 'Resources'), { recursive: true })
  writeFileSync(join(path, 'Contents', 'Info.plist'), plistOf(facts))
  writeFileSync(join(path, 'Contents', 'MacOS', facts.executable), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  writeFileSync(join(path, 'Contents', 'Resources', marker), `${marker}\n`)
}

/**
 * Put the declared state at one destination path.
 * @param {string} state - one of `STATES`.
 * @param {string} destination - the `.app` path.
 */
function placeState(state, destination) {
  switch (state) {
    case 'absent':
      return
    case 'report-skeleton':
      // The reporting machine, byte for byte: five empty directories.
      mkdirSync(join(destination, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules'), { recursive: true })
      return
    case 'empty-directory':
      mkdirSync(destination, { recursive: true })
      return
    case 'contents-without-plist':
      mkdirSync(join(destination, 'Contents', 'Resources'), { recursive: true })
      return
    case 'unreadable-plist':
      mkdirSync(join(destination, 'Contents'), { recursive: true })
      writeFileSync(join(destination, 'Contents', 'Info.plist'), 'this is not a property list\n')
      return
    case 'foreign-bundle':
      writeBundle(destination, {
        identifier: 'com.example.other', name: 'other', displayName: 'other', version: '9.9.9', executable: 'other',
      }, 'keep.the-other-product')
      return
    case 'our-bundle-current':
    case 'our-bundle-stale':
      writeBundle(destination, {
        identifier: PRODUCT_IDENTIFIER, name: 'uniterra', displayName: 'uniterra', version: APPLICATION_VERSION, executable: 'uniterra',
      }, 'installed.copy')
      return
    default:
      throw new Error(`unknown state ${state}`)
  }
}

/**
 * Build one scratch machine: a delivery carrying this bundle's source, a product
 * home with a publication record, and a user home with the declared destination.
 *
 * The package source is copied rather than imported from the checkout so
 * `locateRepository` resolves the scratch delivery, the same seam the launcher
 * provides on a real installation.
 * @param {string} state - the destination state.
 * @param {boolean} [recordSaysInstalled] - whether the record names an installed copy.
 * @returns {Promise<object>} the machine and the code under test.
 */
async function makeMachine(state, recordSaysInstalled = state === 'our-bundle-current') {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-bug-1-'))
  const home = join(root, 'home')
  const userHome = join(root, 'user')
  const tools = join(root, 'tools')
  const delivery = join(root, 'delivery')
  const openLog = join(root, 'open.log')

  mkdirSync(join(delivery, 'packages', 'uniterra', 'src'), { recursive: true })
  for (const name of readdirSync(PACKAGE_SOURCE)) {
    if (name.endsWith('.js')) copyFileSync(join(PACKAGE_SOURCE, name), join(delivery, 'packages', 'uniterra', 'src', name))
  }
  copyFileSync(PACKAGE_MANIFEST, join(delivery, 'packages', 'uniterra', 'package.json'))
  mkdirSync(join(delivery, 'scripts'), { recursive: true })
  writeFileSync(join(delivery, 'scripts', 'build-vendored-dsh.mjs'), '// the scratch delivery is already built\n')
  mkdirSync(join(delivery, 'vendor', 'dsh-harness'), { recursive: true })
  writeFileSync(join(delivery, 'vendor', 'dsh-harness', 'package.json'), '{ "name": "dsh-harness", "private": true }\n')
  for (const artifact of [
    join(delivery, 'vendor', 'dsh-harness', 'apps', 'desktop', 'lib', 'main.js'),
    join(delivery, 'vendor', 'dsh-harness', 'apps', 'desktop-host', 'lib', 'index.js'),
  ]) {
    mkdirSync(dirname(artifact), { recursive: true })
    writeFileSync(artifact, '// the scratch shell\n')
  }

  mkdirSync(tools, { recursive: true })
  writeFileSync(
    join(tools, 'open'),
    ['#!/bin/sh', `printf '%s\\n' "$*" >> ${JSON.stringify(openLog)}`, 'exit 0', ''].join('\n'),
    { mode: 0o755 },
  )

  const { locateRepository, packagedAppPath } = await import(pathToFileURL(join(delivery, 'packages', 'uniterra', 'src', 'repository.js')).href)
  const repository = locateRepository(join(delivery, 'packages', 'uniterra', 'package.json'))
  if (repository === undefined) throw new Error('the scratch delivery is not a repository')
  const publishedPath = packagedAppPath(repository, 'uniterra')
  writeBundle(publishedPath, {
    identifier: PRODUCT_IDENTIFIER, name: 'uniterra', displayName: 'uniterra', version: APPLICATION_VERSION, executable: 'uniterra',
  }, 'published.copy')

  const destination = join(userHome, 'Applications', 'uniterra.app')
  placeState(state, destination)

  const recordPath = join(home, 'uniterra', 'desktop-app.json')
  mkdirSync(dirname(recordPath), { recursive: true })
  writeFileSync(recordPath, `${JSON.stringify({
    schemaVersion: 1,
    productName: 'uniterra',
    identifier: PRODUCT_IDENTIFIER,
    version: APPLICATION_VERSION,
    shellDigest: createHash('sha256').update(readFileSync(repository.artifacts[0])).digest('hex'),
    repository: repository.root,
    appPath: publishedPath,
    publishedAt: PUBLISHED_AT,
    installedPath: recordSaysInstalled ? destination : '',
    installedFrom: recordSaysInstalled ? PUBLISHED_AT : '',
  }, null, 2)}\n`)

  const runtime = {
    ready: Promise.resolve(),
    environment: () => ({ PATH: `${tools}:${process.env.PATH ?? ''}`, DSH_HOME: home }),
  }
  const icon = {
    assets: () => ({ macIcon: join(publishedPath, 'Contents', 'Resources', 'published.copy'), smallIcon: join(publishedPath, 'Contents', 'Resources', 'published.copy') }),
  }
  const { runDesktopVerb } = await import(pathToFileURL(join(delivery, 'packages', 'uniterra', 'src', 'desktop.js')).href)

  return { root, home, userHome, destination, publishedPath, recordPath, openLog, repository, runtime, icon, runDesktopVerb }
}

/**
 * Run the verb on one machine and read back what it did.
 * @param {object} machine - the scratch machine.
 * @returns {Promise<object>} the outcome the search records.
 */
async function runMachine(machine) {
  const stdout = []
  const stderr = []
  const code = await machine.runDesktopVerb({
    profile: { home: machine.home, installAnchor: join(machine.repository.root, 'packages', 'uniterra', 'package.json') },
    runtime: machine.runtime,
    icon: machine.icon,
    stdout: { write: text => stdout.push(String(text)) },
    stderr: { write: text => stderr.push(String(text)) },
    now: NOW,
    home: machine.userHome,
  })
  const read = (path) => {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return undefined
    }
  }
  const record = JSON.parse(read(machine.recordPath) ?? 'null')
  return {
    code,
    stdout: stdout.join(''),
    stderr: stderr.join(''),
    record,
    installedPlistExists: existsSync(join(machine.destination, 'Contents', 'Info.plist')),
    installedMarker: existsSync(join(machine.destination, 'Contents', 'Resources', 'published.copy')),
    foreignMarker: existsSync(join(machine.destination, 'Contents', 'Resources', 'keep.the-other-product')),
    openLog: read(machine.openLog) ?? '',
    asides: readdirSync(join(machine.userHome, 'Applications')).filter(name => name.startsWith('uniterra.app.damaged') || name.startsWith('uniterra.app.previous')),
  }
}

/** The exact sentence the user reported, for the destination of one machine. */
function refusalOf(destination) {
  return `foreign-application: no Info.plist at ${join(destination, 'Contents', 'Info.plist')}. Nothing was replaced.`
}

/**
 * Remove one scratch machine, clearing an immutable directory first if a case
 * made one. A temporary tree is the only thing this touches.
 * @param {string} root - the scratch root.
 */
function removeMachine(root) {
  try {
    rmSync(root, { recursive: true, force: true })
    return
  } catch {
    spawnSync('chflags', ['-R', 'nouchg', root], { encoding: 'utf8' })
    rmSync(root, { recursive: true, force: true })
  }
}

/**
 * The report's mechanism, without a race: the replacement deletes the installed
 * copy before the new one is moved into place. A directory that cannot be
 * removed makes that deletion fail deterministically, so the machine state a
 * killed or failed install produces can be read here.
 * @returns {Promise<string[]>} the problems this case found.
 */
async function replacementFailure() {
  const problems = []
  const machine = await makeMachine('our-bundle-current')
  // Name another publication, so the verb replaces the installed copy.
  const record = JSON.parse(readFileSync(machine.recordPath, 'utf8'))
  writeFileSync(machine.recordPath, `${JSON.stringify({ ...record, installedFrom: '2026-12-05T00:00:00.000Z' }, null, 2)}\n`)
  const immovable = join(machine.destination, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules')
  mkdirSync(immovable, { recursive: true })
  spawnSync('/usr/bin/chflags', ['uchg', immovable], { encoding: 'utf8' })
  const failed = await runMachine(machine)
  spawnSync('/usr/bin/chflags', ['nouchg', immovable], { encoding: 'utf8' })
  const survived = existsSync(join(machine.destination, 'Contents', 'Info.plist'))
  if (!survived) {
    problems.push(`BUG PRESENT: the replacement deleted the installed copy and did not install the new one (${failed.stderr.trim()})`)
  }
  removeMachine(machine.root)
  return problems
}

/**
 * The pinned case and the negative control.
 * @returns {Promise<number>} the exit code.
 */
async function pinned() {
  const problems = []
  const damaged = await makeMachine('report-skeleton')
  const refused = await runMachine(damaged)
  if (refused.code === 1 && refused.stderr.includes(refusalOf(damaged.destination))) {
    problems.push(`BUG PRESENT: ${refusalOf(damaged.destination)}`)
  } else if (refused.code !== 0) {
    problems.push(`the verb ended ${refused.code} for an unexpected reason: ${refused.stderr.trim()}`)
  }
  if (refused.code === 0) {
    if (!refused.installedPlistExists || !refused.installedMarker) problems.push('the verb reported success but no application is installed at the destination')
    if (refused.record?.installedPath !== damaged.destination) problems.push(`the record does not name the installed copy (${String(refused.record?.installedPath)})`)
    if (refused.asides.length !== 0) problems.push(`a replacement left ${refused.asides.length} directory beside the destination`)
    if (!refused.openLog.includes(damaged.destination)) problems.push('the installed application was not opened')
  }

  removeMachine(damaged.root)

  const control = await makeMachine('foreign-bundle', false)
  const foreign = await runMachine(control)
  if (foreign.code !== 1 || !foreign.stderr.includes('foreign-application: the bundle at')) {
    problems.push('the negative control failed: a readable bundle carrying another identifier was not refused')
  }
  if (!foreign.foreignMarker) problems.push('the negative control failed: the other product\'s bundle was replaced')

  for (const line of refused.stdout.trim().split('\n').filter(Boolean)) process.stdout.write(`  stdout | ${line}\n`)
  for (const line of refused.stderr.trim().split('\n').filter(Boolean)) process.stdout.write(`  stderr | ${line}\n`)

  problems.push(...await replacementFailure())
  removeMachine(control.root)

  if (problems.length === 0) {
    process.stdout.write('BUG-1 pin: green — the damaged destination was repaired and a foreign bundle is still refused.\n')
    return 0
  }
  for (const problem of problems) process.stdout.write(`  problem | ${problem}\n`)
  process.stdout.write('BUG-1 pin: red — the bug is present.\n')
  return 1
}

/**
 * The search: enumerate the declared destination space, one fresh machine each,
 * and print the outcome. No seed, one run per state, eight states.
 * @returns {Promise<number>} always 0; this prints the record, it does not gate.
 */
async function search() {
  const results = []
  for (const state of STATES) {
    const machine = await makeMachine(state)
    const outcome = await runMachine(machine)
    const refused = /Nothing was replaced\./u.test(outcome.stderr)
    results.push({
      state,
      code: outcome.code,
      outcome: outcome.code === 0
        ? (outcome.openLog === '' ? 'installed, not opened' : 'installed and opened')
        : (refused ? 'refused: nothing was replaced' : 'refused: other'),
      ladder: {
        start: true,
        reachedInstalledAppState: outcome.stdout.includes('using it without packaging') || outcome.stdout.includes('packaging it from this checkout first'),
        reachedForeignArm: refused,
        raisedFingerprint: outcome.stderr.includes(refusalOf(machine.destination)),
      },
      stderr: outcome.stderr.trim().split('\n').filter(Boolean),
      damagedKept: outcome.asides.length,
    })
    removeMachine(machine.root)
  }
  process.stdout.write(`${JSON.stringify({ bug: 'BUG-1', strategy: 'enumeration', seed: null, budget: STATES.length, states: STATES, results }, null, 2)}\n`)
  return 0
}

const exitCode = process.argv.includes('--search') ? await search() : await pinned()
process.exitCode = exitCode
