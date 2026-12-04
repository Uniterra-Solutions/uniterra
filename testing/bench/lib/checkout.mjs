/**
 * The checkout a desktop build would run in, and what it leaves on the machine.
 *
 * A benched machine normally carries no checkout: the `desktop` verb
 * (`packages/uniterra/src/desktop.js`) asks `locateRepository` for the
 * nearest ancestor of its own module directory, then of the launcher's
 * installation anchor, that carries `scripts/build-vendored-dsh.mjs` beside
 * `vendor/dsh-harness/`. On a scratch home the verb plugin is a copy under the
 * profile and the installation is the installed `dsh`, so neither search finds
 * one and the verb refuses. This module places one, which is what makes the
 * verb's second branch — and the three ways a build can end — samplable.
 *
 * Placed under the machine's scratch root:
 *
 *   scripts/build-vendored-dsh.mjs       the build entry the verb runs. It is a
 *                                        stand-in the bench writes, at the path
 *                                        the verb looks for: it reports that it
 *                                        ran, leaves the two launch artifacts
 *                                        when the sample says so, and ends the
 *                                        way the sample says — exit 0, exit a
 *                                        code, or kill itself with a signal.
 *   vendor/dsh-harness/package.json      the vendored tree's package, which is
 *                                        what makes the directory a checkout the
 *                                        verb accepts; its `start:desktop`
 *                                        script is the stand-in application the
 *                                        verb launches once the build is done.
 *   .../apps/desktop/lib/main.js         the two artifacts the launch entry
 *   .../apps/desktop-host/lib/index.js   requires, when the sample places them
 *                                        (what a finished build leaves).
 *   <home>/uniterra/desktop-build.json   the build's completion record, when the
 *                                        sample places one: a record of this
 *                                        checkout, one of another checkout, or a
 *                                        torn file the verb cannot use.
 *
 * The scratch root is the checkout's root because it is an ancestor of both
 * search starts — the profile's copy of the verb plugin and the home — which is
 * the relation the verb's search reads, not one invented here. The record's path
 * is the product's own (`buildRecordPath` in
 * `packages/uniterra/src/build-state.js`), mirrored so the machine carries it
 * where the verb looks.
 *
 * Nothing here decides whether a build succeeded. The entry really runs when the
 * verb runs it, and what is on the machine afterwards — the artifacts and the
 * record — is read back after each boot and reported as it is.
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fault } from './fault.mjs';

/** The build entry's path inside a checkout (the verb's `BUILD_ENTRY`). */
const buildEntryPath = join('scripts', 'build-vendored-dsh.mjs');

/** The vendored tree inside a checkout (the verb's `VENDORED_TREE`). */
const vendoredTreePath = join('vendor', 'dsh-harness');

/** The two files the launch entry requires (the verb's `LAUNCH_ARTIFACTS`). */
const artifactPaths = Object.freeze([
  join(vendoredTreePath, 'apps', 'desktop', 'lib', 'main.js'),
  join(vendoredTreePath, 'apps', 'desktop-host', 'lib', 'index.js'),
]);

/** The vendored tree's launch script (the verb's `LAUNCH_SCRIPT`). */
const launchScript = 'start:desktop';

/** The record's directory inside a home (the verb's `RECORD_DIRECTORY`). */
const recordDirectory = 'uniterra';

/** The record's filename inside that directory. */
const recordFilename = 'desktop-build.json';

/** The record format this reader understands (the verb's `RECORD_SCHEMA_VERSION`). */
const recordSchemaVersion = 1;

/** The stand-in vendored tree's name; nothing reads it, it keeps the package a package. */
const standInVendoredName = 'bench-stand-in-vendored-tree';

/** The text a placed artifact holds; nothing reads it, its presence is the fact. */
export const artifactContents = 'left by a desktop build the bench placed\n';

/**
 * The text of the stand-in build entry.
 * @param options - the artifacts and the ending the entry must produce.
 * @param options.artifacts - the absolute artifact paths, in the verb's order.
 * @param options.build - the normalised build description.
 * @returns the entry's source.
 */
function buildEntrySource({ artifacts, build }) {
  const lines = [
    '#!/usr/bin/env node',
    '/**',
    ' * This checkout\'s build entry, as the bench places it: the file the `desktop`',
    ' * verb runs, at the path the verb looks for. It stands in for the real',
    ' * `scripts/build-vendored-dsh.mjs` (which installs and builds the vendored',
    ' * tree, and is not what this machine is about): it reports that it ran, leaves',
    ' * the two launch artifacts when the sample says it does, and ends the way the',
    ' * sample says it ends.',
    ' */',
    "import { mkdirSync, writeFileSync } from 'node:fs';",
    "import { dirname } from 'node:path';",
    "process.stdout.write('uniterra-desktop-build: the stand-in build entry ran in ' + process.cwd() + '\\n');",
    "process.stdout.write('uniterra-desktop-build: node ' + process.version + ' at ' + process.execPath + '\\n');",
    "process.stdout.write('uniterra-desktop-build: env electron=' + String(process.env.ELECTRON_RUN_AS_NODE ?? '') + ' store=' + String(process.env.npm_config_store_dir ?? '') + '\\n');",
  ];
  if (build.produces === 'artifacts') {
    lines.push('for (const file of ' + JSON.stringify(artifacts) + ') {');
    lines.push('  mkdirSync(dirname(file), { recursive: true });');
    lines.push('  writeFileSync(file, ' + JSON.stringify(artifactContents) + ');');
    lines.push('}');
    lines.push("process.stdout.write('uniterra-desktop-build: wrote the two launch artifacts\\n');");
  } else {
    lines.push("process.stdout.write('uniterra-desktop-build: wrote no launch artifact\\n');");
  }
  if (build.outcome === 'signal') {
    lines.push('process.kill(process.pid, ' + JSON.stringify(build.signal) + ');');
  } else {
    lines.push('process.exit(' + String(build.outcome === 'ok' ? 0 : build.status) + ');');
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * The text of the stand-in desktop application the vendored tree launches.
 * @returns its source.
 */
function desktopLaunchSource() {
  return [
    '#!/usr/bin/env node',
    '/**',
    ' * The vendored tree\'s `start:desktop` target, as the bench places it: a',
    ' * stand-in application. It opens no window — the bench renders none — and ends',
    ' * with code 0, so the verb reports the launch and ends the start with it.',
    ' */',
    "process.stdout.write('uniterra-desktop: the stand-in desktop application started (no window; the bench renders none)\\n');",
    'process.exit(0);',
    '',
  ].join('\n');
}

/**
 * The vendored tree's package, which is what makes a directory a checkout the
 * verb accepts, and which carries the launch script the verb runs afterwards.
 * @returns the package, ready to serialise.
 */
function standInVendoredPackage() {
  return {
    name: standInVendoredName,
    version: '0.0.0',
    private: true,
    description: 'The vendored tree as the bench places it: enough of a checkout for the desktop verb to build in, and a stand-in start:desktop to launch',
    scripts: { [launchScript]: 'node desktop-launch.mjs' },
  };
}

/**
 * The absolute artifact paths of one checkout.
 * @param root - the checkout's absolute root.
 * @returns the two paths, in the verb's order.
 */
function artifactsOf(root) {
  return artifactPaths.map(relative => join(root, relative));
}

/**
 * The build's completion record path for one home.
 * @param home - the absolute Harness home.
 * @returns the absolute path of `<home>/uniterra/desktop-build.json`.
 */
export function buildRecordPath(home) {
  return join(home, recordDirectory, recordFilename);
}

/**
 * Write the record a sample places before the first boot.
 * @param options - the machine and the record to place.
 * @param options.home - the absolute Harness home.
 * @param options.root - the checkout's absolute root.
 * @param options.entry - the checkout's build entry path.
 * @param options.of - `this-checkout`, `foreign`, or `unreadable`.
 * @returns the record's absolute path.
 */
function placeRecord({ home, root, entry, of }) {
  const file = buildRecordPath(home);
  mkdirSync(dirname(file), { recursive: true });
  if (of === 'unreadable') {
    // A torn write: the file exists, and no reader can use it. The verb reports
    // its own sentence for that and builds again.
    writeFileSync(file, '{ "schemaVersion": ' + String(recordSchemaVersion) + ', "repository": ');
    return file;
  }
  const repository = of === 'foreign' ? join(root, 'another-checkout') : root;
  writeFileSync(
    file,
    JSON.stringify({ schemaVersion: recordSchemaVersion, repository, entry, completedAt: new Date().toISOString() }, undefined, 2) + '\n',
  );
  return file;
}

/**
 * Place one sample's checkout on a machine, and the record it names.
 * @param options - the machine and the checkout description.
 * @param options.machine - the sample's scratch machine.
 * @param options.checkout - the normalised `checkout` description.
 * @param steps - the sample's step log to append to.
 * @returns {{
 *   root: string, buildEntry: string, vendoredRoot: string,
 *   build: object,
 *   artifacts: { placed: 'present' | 'absent', files: string[] },
 *   record: null | { of: string, file: string },
 * }} what the machine now carries.
 * @throws {import('./fault.mjs').BenchFault} when the checkout cannot be written.
 */
export function placeCheckout({ machine, checkout }, steps) {
  // The verb finds the checkout by walking up from its own module directory,
  // which Node has already resolved to its real path, so the root a record must
  // name is the real one: on a macOS scratch directory under `/var` (a symlink
  // to `/private/var`) the two spellings are different strings, and a record
  // naming the unresolved one would belong to "another checkout".
  const root = realpathSync(machine.root);
  const buildEntry = join(root, buildEntryPath);
  const vendoredRoot = join(root, vendoredTreePath);
  const files = artifactsOf(root);
  /** Write one file of the checkout, naming it if the machine refuses it. */
  const write = (path, text) => {
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    } catch (error) {
      throw fault('machine-not-prepared', 'the checkout could not be placed at ' + root + ': ' + path + ' cannot be written', {
        path,
        message: error.message,
      });
    }
  };

  write(buildEntry, buildEntrySource({ artifacts: files, build: checkout.build }));
  write(join(vendoredRoot, 'package.json'), JSON.stringify(standInVendoredPackage(), undefined, 2) + '\n');
  write(join(vendoredRoot, 'desktop-launch.mjs'), desktopLaunchSource());
  if (checkout.artifacts === 'present') {
    for (const file of files) write(file, artifactContents);
  }

  const record = checkout.record === null
    ? null
    : { of: checkout.record.of, file: placeRecord({ home: machine.home, root, entry: buildEntry, of: checkout.record.of }) };

  const ending = checkout.build.outcome === 'ok'
    ? 'exit 0'
    : checkout.build.outcome === 'exit'
      ? 'exit ' + String(checkout.build.status)
      : 'signal ' + checkout.build.signal;
  steps.push({
    kind: 'checkout',
    detail: 'placed a checkout at ' + root + ': build entry ends ' + ending + ', ' +
      (checkout.build.produces === 'artifacts' ? 'leaves the two launch artifacts' : 'leaves no launch artifact') + ', ' +
      (record === null ? 'no build record' : 'build record: ' + record.of),
  });

  return {
    root,
    buildEntry,
    vendoredRoot,
    build: { ...checkout.build },
    artifacts: { placed: checkout.artifacts, files },
    record,
  };
}

/**
 * Read back what a checkout left on the machine after one boot: the build's
 * completion record, and whether the two launch artifacts are there.
 * @param options - the machine and the checkout it carries.
 * @param options.home - the absolute Harness home.
 * @param options.checkout - the sample-level `checkout` result.
 * @returns {{ checkout: string, buildEntry: string, record: object, artifacts: { file: string, present: boolean }[] }}
 *   the record as it is on disk, and each artifact's presence.
 */
export function readDesktopBuild({ home, checkout }) {
  const file = buildRecordPath(home);
  const artifacts = checkout.artifacts.files.map(artifact => ({ file: artifact, present: existsSync(artifact) }));
  const absent = {
    file,
    kind: 'absent',
    schemaVersion: null,
    repository: null,
    entry: null,
    completedAt: null,
  };
  /** The result for a record the bench cannot parse. */
  const unusable = why => ({ checkout: checkout.root, buildEntry: checkout.buildEntry, record: { ...absent, kind: 'unreadable', why }, artifacts });

  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { checkout: checkout.root, buildEntry: checkout.buildEntry, record: absent, artifacts };
    return unusable('the build record cannot be read: ' + String(error));
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return unusable('the build record is not valid JSON: ' + error.message);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return unusable('the build record must hold a JSON object');
  }
  return {
    checkout: checkout.root,
    buildEntry: checkout.buildEntry,
    record: {
      file,
      kind: 'object',
      schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : null,
      repository: typeof parsed.repository === 'string' ? parsed.repository : null,
      entry: typeof parsed.entry === 'string' ? parsed.entry : null,
      completedAt: typeof parsed.completedAt === 'string' ? parsed.completedAt : null,
    },
    artifacts,
  };
}
