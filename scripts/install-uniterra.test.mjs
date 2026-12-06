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

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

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
  return manifest.members.find((member) => member.bundle === bundle);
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
  writeFileSync(
    join(dir, 'package.json'),
    `${JSON.stringify(
      {
        name: `dsh-profile-${name}`,
        private: true,
        dependencies,
        dsh: { profile: { bundles: [] } },
      },
      null,
      2,
    )}\n`,
  );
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
  writeFileSync(
    path,
    `#!${process.execPath}
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
writeFileSync(join(process.env.STUB_ROOT, 'pnpm-ran'), args.join(' '));
const { existsSync } = await import('node:fs');
const cwd = process.cwd();
const lockPath = join(cwd, 'pnpm-lock.yaml');
const wanted = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).dependencies ?? {};
if (existsSync(lockPath)) {
  // What pnpm really does with a lockfile: it resolves from it. A lockfile that
  // records a different version than package.json asks for is a mismatch it
  // refuses outright, and it never silently re-resolves.
  const text = readFileSync(lockPath, 'utf8');
  for (const [bundle, version] of Object.entries(wanted)) {
    const at = text.indexOf(bundle + ':');
    if (at < 0) continue;
    const block = text.slice(at, at + 200);
    const specifier = /specifier:\s*(\S+)/.exec(block);
    // A git dependency's specifier is a URL; pnpm compares the specifier it
    // records against the one package.json asks for, and resolves the version
    // from it. The stub compares the two the same way, so a lockfile written for
    // an older package does not match a package.json that now asks for a newer
    // one.
    if (specifier !== null && specifier[1] !== version) {
      process.stderr.write(' WARN  specifiers in the lockfile do not match specifiers in package.json\\n');
      process.stderr.write('  - ' + bundle + ' (lockfile: ' + specifier[1] + ', manifest: ' + version + ')\\n');
      process.exit(1);
    }
  }
}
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
// A real install rewrites the lockfile to the versions it resolved, which is how
// the profile stops asking for the old pin on the next run.
const lines = ["lockfileVersion: '9.0'", '', 'importers:', '', '  .:', '    dependencies:'];
for (const member of manifest.members) {
  if (member.origin !== 'third-party' || !(member.bundle in declared)) continue;
  lines.push('      ' + member.bundle + ':', '        specifier: ' + declared[member.bundle], '        version: ' + member.version);
}
lines.push('', 'packages:', '');
writeFileSync(join(process.cwd(), 'pnpm-lock.yaml'), lines.join('\\n') + '\\n');
process.stdout.write('reinstalled\\n');
`,
  );
  chmodSync(path, 0o755);
  return bins;
}

/** The stub launcher: it answers `-V`, and its install writes the pinned packages. */
function writeStub(directory) {
  const path = join(directory, 'stub.mjs');
  writeFileSync(
    path,
    `import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
`,
  );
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
    writePackage(
      join(home, 'profiles', 'uniterra', 'node_modules', 'pdd-software-development'),
      'pdd-software-development',
      '1.18.2',
    );
    const otherTree = join(root, 'other-tree', 'uniterra');
    writePackage(
      otherTree,
      '@uniterra-solutions/uniterra',
      memberOf('@uniterra-solutions/uniterra').version,
    );
    const link = join(
      home,
      'profiles',
      'uniterra',
      'node_modules',
      '@uniterra-solutions',
      'uniterra',
    );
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
    assert.match(
      run.stdout,
      new RegExp(
        `pdd-software-development 1\\.18\\.2 -> ${skill.version.replace(/\\./gu, '\\.')}`,
        'u',
      ),
    );
    assert.match(
      run.stdout,
      /reconcile finished; every declared bundle resolves at the pinned version/u,
    );
    assert.equal(
      existsSync(join(root, 'pnpm-ran')),
      true,
      'no install actually ran for the profile that was behind',
    );
    assert.match(
      readFileSync(join(root, 'pnpm-ran'), 'utf8'),
      /--force/u,
      'the install must be able to repair a stale tree',
    );
    assert.equal(
      JSON.parse(
        readFileSync(
          join(
            home,
            'profiles',
            'uniterra',
            'node_modules',
            'pdd-software-development',
            'package.json',
          ),
          'utf8',
        ),
      ).version,
      skill.version,
    );

    // A profile that was already right is not installed again.
    assert.match(
      run.stdout,
      /profiles\/desktop: already installed; declared dependencies present at the pinned versions, no install run/u,
    );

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
    rmSync(join(home, 'profiles', 'uniterra', 'node_modules', 'dshmarket'), {
      recursive: true,
      force: true,
    });

    // The launcher refuses to run its forwarder when a declared bundle does not
    // resolve, so this profile must get `pnpm install` itself. The shim below is
    // the pnpm the installer finds on PATH.
    const pnpmStub = join(root, 'pnpm-stub.mjs');
    writeFileSync(
      pnpmStub,
      `import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
`,
    );
    mkdirSync(bin, { recursive: true });
    const pnpmShim = join(bin, 'pnpm');
    writeFileSync(
      pnpmShim,
      `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(pnpmStub)} "$@"\n`,
    );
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
        PATH: [bin, process.env.PATH]
          .filter((entry) => typeof entry === 'string' && entry !== '')
          .join(':'),
      },
    });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /1 declared bundle\(s\) not installed \(dshmarket\)/u);
    assert.match(run.stdout, /running 'pnpm install'/u);
    assert.match(
      readFileSync(marker, 'utf8'),
      /pnpm install --config\.confirmModulesPurge=false --force/u,
    );
    assert.equal(
      JSON.parse(
        readFileSync(
          join(home, 'profiles', 'uniterra', 'node_modules', 'dshmarket', 'package.json'),
          'utf8',
        ),
      ).version,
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
    writePackage(
      join(home, 'profiles', 'uniterra', 'node_modules', skill.bundle),
      skill.bundle,
      older,
    );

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
    assert.match(
      run.stdout,
      new RegExp(`${skill.bundle} ${older} -> ${skill.version.replaceAll('.', '\\.')}`, 'u'),
    );

    // The assertion the bug was hiding behind: what is on disk afterwards.
    const installed = JSON.parse(
      readFileSync(
        join(home, 'profiles', 'uniterra', 'node_modules', skill.bundle, 'package.json'),
        'utf8',
      ),
    ).version;
    assert.equal(
      installed,
      skill.version,
      `the profile still holds ${installed}; the install reported success without repairing it`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * A profile whose lockfile records the version the *previous* delivery pinned.
 *
 * This is what an old home looks like: pnpm wrote a lockfile when the last
 * installer ran, and it still names the older package. pnpm resolves from that
 * file, so left alone the repair installs the old version again — and under
 * `--frozen-lockfile` it refuses instead.
 * @param {string} dir - the profile directory.
 * @param {Record<string, string>} versions - bundle name to the version the lockfile records.
 */
function writeLockfile(dir, versions) {
  const lines = ["lockfileVersion: '9.0'", '', 'importers:', '', '  .:', '    dependencies:'];
  for (const [bundle, version] of Object.entries(versions)) {
    lines.push(`      ${bundle}:`, `        specifier: ${version}`, `        version: ${version}`);
  }
  lines.push('', 'packages:', '');
  writeFileSync(join(dir, 'pnpm-lock.yaml'), `${lines.join('\n')}\n`);
}

/**
 * The profile manifest's declared dependencies, as the installer reads them.
 * @param {string} dir - the profile directory.
 * @returns {Record<string, string>} the declared dependencies.
 */
function declaredOf(dir) {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).dependencies ?? {};
}

test('a peer-carrying dependency is not a lockfile disagreement with its own pin', () => {
  // pnpm writes the resolved identity, `5.10.0(debug@4.4.3)`, into the lockfile
  // because a package's resolution includes what its peers resolved to. The
  // manifest pins a version, not that identity. Reading the suffix as part of the
  // version makes every peer-carrying dependency look like a moved pin, so the
  // profile is torn down and reinstalled on every run — and on the CI image,
  // where pnpm resolves a peer the local store does not, the first install then
  // reports itself unfinished.
  const root = mkdtempSync(join(tmpdir(), 'uniterra-peersuffix-'));
  const home = join(root, 'home');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);
    const dir = join(home, 'profiles', 'uniterra');
    const skill = memberOf('pdd-software-development');
    writePackage(join(dir, 'node_modules', skill.bundle), skill.bundle, skill.version);
    writeLockfile(dir, { [skill.bundle]: `${skill.version}(debug@4.4.3)` });

    const run = runInstaller(root, home);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.equal(
      run.stdout.includes('locked at another version'),
      false,
      `a peer suffix was read as a moved pin: ${run.stdout}`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** Run the installer over one home with the stub launcher and stub pnpm. */
function runInstaller(root, home) {
  const stub = writeStub(root);
  const bins = writePnpmStub(root);
  return spawnSync(process.execPath, [installer, '--home', home], {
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
}

test('a home whose tree is right but whose lockfile records an older pin is repaired', () => {
  // The case `--force` alone cannot fix, isolated from every other one: the
  // installed package is already at the version the manifest pins, so nothing is
  // stale and nothing is missing — but the lockfile still records what the
  // previous delivery wanted. pnpm resolves from that file, so a later install
  // on this profile would put the old version back, and under
  // `--frozen-lockfile` it refuses the profile outright.
  const root = mkdtempSync(join(tmpdir(), 'uniterra-oldhome-'));
  const home = join(root, 'home');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);
    const dir = join(home, 'profiles', 'uniterra');
    const skill = memberOf('pdd-software-development');
    const older = '1.18.2';
    assert.notEqual(older, skill.version);
    // The tree is already correct; only the lockfile is from the older delivery.
    writePackage(join(dir, 'node_modules', skill.bundle), skill.bundle, skill.version);
    writeLockfile(dir, { [skill.bundle]: older });

    const run = runInstaller(root, home);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    // Named as a lockfile disagreement, which is the state this case isolates:
    // the tree is already right, so nothing here is "stale" or "missing".
    assert.match(
      run.stdout,
      new RegExp(
        `locked at another version \\(${skill.bundle} ${older.replaceAll('.', '\\.')} ->`,
        'u',
      ),
      `the lockfile disagreement was not reported: ${run.stdout}`,
    );
    // And the lockfile itself no longer records the old pin.
    const locked = readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf8');
    assert.equal(
      locked.includes(`specifier: ${older}`),
      false,
      'the lockfile still asks for the old version',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an old home whose lockfile and manifest both lag behind is brought to the manifest version', () => {
  // Older still: the profile's own package.json names the old pin too, so the
  // lockfile agrees with it. The generator's sync rewrites package.json to the
  // new pin; the lockfile then disagrees with it, and that disagreement is what
  // this case needs the repair to notice.
  const root = mkdtempSync(join(tmpdir(), 'uniterra-oldhome-'));
  const home = join(root, 'home');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);
    const dir = join(home, 'profiles', 'uniterra');
    const skill = memberOf('pdd-software-development');
    const older = '1.18.2';
    // Rewind package.json to the older pin, and give the lockfile the same one.
    const manifestOf = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    manifestOf.dependencies[skill.bundle] = older;
    writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifestOf, null, 2)}\n`);
    writePackage(join(dir, 'node_modules', skill.bundle), skill.bundle, older);
    writeLockfile(dir, { [skill.bundle]: older });

    const run = runInstaller(root, home);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const installed = JSON.parse(
      readFileSync(join(dir, 'node_modules', skill.bundle, 'package.json'), 'utf8'),
    ).version;
    assert.equal(installed, skill.version, `the profile still holds ${installed}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a profile whose lockfile already agrees is not made to reinstall', () => {
  // The other half of the rule: the check must not turn every install into a
  // full reinstall. A home that is already right runs no install at all.
  const root = mkdtempSync(join(tmpdir(), 'uniterra-agreed-'));
  const home = join(root, 'home');
  try {
    for (const name of manifest.profiles) writeProfile(home, name);
    for (const name of manifest.profiles) {
      const dir = join(home, 'profiles', name);
      const declared = declaredOf(dir);
      const locked = {};
      for (const [bundle, wanted] of Object.entries(declared)) locked[bundle] = wanted;
      writeLockfile(dir, locked);
    }
    const run = runInstaller(root, home);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.equal(
      existsSync(join(root, 'pnpm-ran')),
      false,
      'a home that already agrees must not be reinstalled',
    );
    assert.match(
      run.stdout,
      /already installed; declared dependencies present at the pinned versions, no install run/u,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
