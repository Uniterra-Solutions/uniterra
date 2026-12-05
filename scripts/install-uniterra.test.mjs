/**
 * The install step makes a home that already exists match the delivery, instead
 * of leaving it for the startup check to refuse. A profile outlives the
 * delivery that made it: its skills are pinned at a version an earlier manifest
 * chose, and its own bundles are links into an earlier tree. This test builds
 * such a home, with a stub launcher standing in for `dsh plugin install` (no
 * registry, no network), and reads back what the installer did: it ran the
 * install for the profile that was behind, left the profile that was already
 * right alone, and relinked the own bundle that pointed at the other tree.
 */

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const manifestPath = join(repoRoot, 'manifests', 'bundled.json');
const installer = join(repoRoot, 'scripts', 'install-uniterra.mjs');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

/** A package directory carrying one package's manifest. */
function writePackage(directory, name, version) {
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'package.json'), `${JSON.stringify({ name, version }, null, 2)}\n`);
}

/** The pin the manifest declares for one bundle, or `undefined`. */
function memberOf(bundle) {
  return manifest.members.find(member => member.bundle === bundle);
}

/** Write one profile manifest declaring every third-party member of that profile. */
function writeProfile(home, name) {
  const dir = join(home, 'profiles', name);
  const dependencies = {};
  for (const member of manifest.members) {
    if (member.origin !== 'third-party' || !member.profiles.includes(name)) continue;
    dependencies[member.bundle] = member.spec ?? member.version;
    writePackage(join(dir, 'node_modules', member.bundle), member.bundle, member.version);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({
    name: `dsh-profile-${name}`,
    private: true,
    dependencies,
    dsh: { profile: { bundles: [] } },
  }, null, 2)}\n`);
  writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - .\n');
  writeFileSync(join(dir, 'cordis.patch.yml'), '[]\n');
  return dir;
}

/**
 * The stub `pnpm`: it reproduces what the real one does, which is the point.
 *
 * A plain `pnpm install` answers "Already up to date" whenever its own records
 * agree with package.json, even though `node_modules` still holds an older
 * package — that is the defect this file's stale case exists for. `--force` is
 * the flag that makes it look at the tree. The stub keeps that behaviour rather
 * than being friendly, because a friendly stub is what let the bug through.
 * @param {string} directory - where to write the binary and its marker.
 * @return {string} the bin directory to put on PATH.
 */
function writePnpmStub(directory) {
  const bins = join(directory, 'bin');
  mkdirSync(bins, { recursive: true });
  const path = join(bins, 'pnpm');
  writeFileSync(path, `#!${process.execPath}
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
writeFileSync(join(process.env.STUB_ROOT, 'pnpm-ran'), args.join(' '));
if (!args.includes('--force')) {
  // What pnpm prints when its lockfile and modules manifest say the tree is
  // current: nothing installed, exit 0.
  process.stdout.write('Already up to date\\n');
  process.exit(0);
}
// --force re-checks the tree, so the declared versions are actually installed.
const manifest = JSON.parse(readFileSync(process.env.STUB_MANIFEST, 'utf8'));
const declared = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')).dependencies ?? {};
for (const member of manifest.members) {
  if (member.origin !== 'third-party' || !(member.bundle in declared)) continue;
  const pkg = join(process.cwd(), 'node_modules', member.bundle);
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: member.bundle, version: member.version }, null, 2) + '\\n');
}
process.stdout.write('reinstalled\\n');
`);
  chmodSync(path, 0o755);
  return bins;
}

/** The stub launcher: it answers `-V`, and its install writes the pinned packages. */
function writeStub(directory) {
  const path = join(directory, 'stub.mjs');
  writeFileSync(path, `import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args[0] === '-V') {
  process.stdout.write('stub 0.0.0\\n');
  process.exit(0);
}
const home = process.env.DSH_HOME;
const profile = args[args.indexOf('--profile') + 1];
writeFileSync(process.env.STUB_MARKER, args.join(' '));
const manifest = JSON.parse(readFileSync(process.env.STUB_MANIFEST, 'utf8'));
const dir = join(home, 'profiles', profile);
const declared = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).dependencies ?? {};
for (const member of manifest.members) {
  if (member.origin !== 'third-party' || !(member.bundle in declared)) continue;
  // What the host install really does: a plain pnpm install. It restores a
  // package that is absent, and leaves one that is present at another version
  // alone, because its own records say the tree is current.
  const pkg = join(dir, 'node_modules', member.bundle);
  if (existsSync(join(pkg, 'package.json'))) continue;
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: member.bundle, version: member.version }, null, 2) + '\\n');
}
`);
  return path;
}

test('an existing profile is reconciled with the manifest, and an own bundle from another tree is relinked', () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-reconcile-'));
  const home = join(root, 'home');
  const marker = join(root, 'stub-ran');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);

    // The two states a home outlives a delivery by.
    const skill = memberOf('pdd-software-development');
    writePackage(join(home, 'profiles', 'uniterra', 'node_modules', 'pdd-software-development'), 'pdd-software-development', '1.18.2');
    const otherTree = join(root, 'other-tree', 'uniterra');
    writePackage(otherTree, '@uniterra-solutions/uniterra', memberOf('@uniterra-solutions/uniterra').version);
    const link = join(home, 'profiles', 'uniterra', 'node_modules', '@uniterra-solutions', 'uniterra');
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(otherTree, link);

    const stub = writeStub(root);
    const bins = writePnpmStub(root);
    const run = spawnSync(process.execPath, [installer, '--home', home], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        DSH_HOME: home,
        UNITERRA_DSH: stub,
        STUB_MARKER: marker,
        STUB_MANIFEST: manifestPath,
        STUB_ROOT: root,
        PATH: `${bins}:${process.env.PATH ?? ''}`,
      },
    });
    assert.equal(run.status, 0, run.stderr || run.stdout);

    // The profile that was behind ran an install that can actually repair it.
    // The launcher's forwarder runs a plain `pnpm install`, which answers
    // "Already up to date" when its own records agree with package.json even
    // though the tree still holds the old package. A profile at the wrong
    // version therefore takes the direct invocation — the same `pnpm install`
    // the forwarder would have run, with the flag that makes it look at the tree.
    assert.match(run.stdout, /pdd-software-development 1\.18\.2 -> [0-9.]+/u);
    assert.match(run.stdout, /reconcile finished; every declared bundle resolves at the pinned version/u);
    assert.equal(existsSync(join(root, 'pnpm-ran')), true, 'no install actually ran for the profile that was behind');
    assert.match(readFileSync(join(root, 'pnpm-ran'), 'utf8'), /--force/u, 'the install must be able to repair a stale tree');
    assert.equal(
      JSON.parse(readFileSync(join(home, 'profiles', 'uniterra', 'node_modules', 'pdd-software-development', 'package.json'), 'utf8')).version,
      skill.version,
    );

    // A profile that was already right is not installed again.
    assert.match(run.stdout, /profiles\/desktop: already installed; declared dependencies present at the pinned versions, no install run/u);

    // The own bundle now resolves to this delivery, not to the other tree.
    assert.equal(realpathSync(link), realpathSync(join(repoRoot, 'packages', 'uniterra')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a missing declared bundle is restored with the invocation the launcher forwarder would have run', () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-missing-'));
  const home = join(root, 'home');
  const marker = join(root, 'pnpm-ran');
  const bin = join(root, 'bin');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);
    const missing = memberOf('dshmarket');
    rmSync(join(home, 'profiles', 'uniterra', 'node_modules', 'dshmarket'), { recursive: true, force: true });

    // The launcher refuses to run its forwarder when a declared bundle does not
    // resolve, so this profile must get `pnpm install` itself. The shim below is
    // the pnpm the installer finds on PATH.
    const pnpmStub = join(root, 'pnpm-stub.mjs');
    writeFileSync(pnpmStub, `import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const manifest = JSON.parse(readFileSync(process.env.STUB_MANIFEST, 'utf8'));
const dir = process.cwd();
const declared = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).dependencies ?? {};
for (const member of manifest.members) {
  if (member.origin !== 'third-party' || !(member.bundle in declared)) continue;
  const pkg = join(dir, 'node_modules', member.bundle);
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: member.bundle, version: member.version }, null, 2) + '\\n');
}
writeFileSync(process.env.STUB_MARKER, 'pnpm ' + process.argv.slice(2).join(' '));
`);
    mkdirSync(bin, { recursive: true });
    const pnpmShim = join(bin, 'pnpm');
    writeFileSync(pnpmShim, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(pnpmStub)} "$@"\n`);
    chmodSync(pnpmShim, 0o755);

    const stub = writeStub(root);
    const run = spawnSync(process.execPath, [installer, '--home', home], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        DSH_HOME: home,
        UNITERRA_DSH: stub,
        STUB_MARKER: marker,
        STUB_MANIFEST: manifestPath,
        PATH: [bin, process.env.PATH].filter(entry => typeof entry === 'string' && entry !== '').join(':'),
      },
    });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /1 declared bundle\(s\) not installed \(dshmarket\)/u);
    assert.match(run.stdout, /running 'pnpm install'/u);
    assert.match(readFileSync(marker, 'utf8'), /pnpm install --config\.confirmModulesPurge=false --force/u);
    assert.equal(
      JSON.parse(readFileSync(join(home, 'profiles', 'uniterra', 'node_modules', 'dshmarket', 'package.json'), 'utf8')).version,
      missing.version,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * The bug CI found, reproduced and repaired.
 *
 * A home left behind by an earlier delivery holds a bundle at the older version
 * while its own `package.json` already names the newer one. `pnpm install` reads
 * its lockfile and modules manifest, finds them agreeing with `package.json`, and
 * answers "Already up to date" without touching the tree — so the profile still
 * refuses to start, and the installer reports a failure it never actually tried
 * to fix. The stub `pnpm` below keeps exactly that behaviour, so this case fails
 * unless the installer passes a flag that makes pnpm look at the tree.
 */
test('a profile whose bundle sits at an older version is actually brought to the pinned one', () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-stale-'));
  const home = join(root, 'home');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);
    // The state a home outlives a delivery by: the manifest pins one version,
    // and the tree still holds the one the previous delivery installed.
    const skill = memberOf('pdd-software-development');
    const older = '1.18.2';
    assert.notEqual(older, skill.version, 'the fixture must disagree with the manifest');
    writePackage(join(home, 'profiles', 'uniterra', 'node_modules', skill.bundle), skill.bundle, older);

    const stub = writeStub(root);
    const bins = writePnpmStub(root);
    const run = spawnSync(process.execPath, [installer, '--home', home], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        DSH_HOME: home,
        UNITERRA_DSH: stub,
        STUB_MARKER: join(root, 'stub-ran'),
        STUB_MANIFEST: manifestPath,
        STUB_ROOT: root,
        PATH: `${bins}:${process.env.PATH ?? ''}`,
      },
    });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, new RegExp(`${skill.bundle} ${older} -> ${skill.version.replaceAll('.', '\\.')}`, 'u'));

    // The assertion the bug was hiding behind: what is on disk afterwards.
    const installed = JSON.parse(readFileSync(
      join(home, 'profiles', 'uniterra', 'node_modules', skill.bundle, 'package.json'),
      'utf8',
    )).version;
    assert.equal(
      installed,
      skill.version,
      `the profile still holds ${installed}; the install reported success without repairing it`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
