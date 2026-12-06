#!/usr/bin/env node
/**
 * Install the two bundled profiles into a Harness home, or bring a home that
 * already has them back in line with `manifests/bundled.json`.
 *
 *   node scripts/install-uniterra.mjs                # $DSH_HOME, default ~/.uniterra
 *   node scripts/install-uniterra.mjs --home DIR     # an explicit Harness home
 *
 * A fresh machine has no profile at all, so the launcher answers
 * `profile "uniterra" does not exist` before any bundle is resolved. This is the
 * entry point that closes that gap for the two profiles the manifest declares:
 *
 *   1. `manifests/bundled.json` is read for the profile names and the members
 *      whose `origin` is `own` — the same authority `scripts/build-bundled.mjs`
 *      generates the profiles from, never a second list;
 *   2. a profile missing from the home is created from the generated
 *      `profiles/<name>/package.json`, together with the two files app-boot's
 *      `initProfile` would seed beside it — an empty user patch layer and the
 *      pnpm settings — because the installer writes that manifest itself, so
 *      dsh never initializes the profile and never writes them; a profile
 *      already installed is handed to `scripts/build-bundled.mjs --sync`, which
 *      owns every rewrite of an installed bundle list. This script reimplements
 *      none of that: an update of the list, a kept user-installed bundle and
 *      its version range, and the atomic write are the generator's;
 *   3. a profile this run creates has its declared third-party dependencies
 *      installed with the host's own install — `dsh plugin --profile <name>
 *      install`, which forwards to pnpm in the profile directory
 *      (`apps/cli/src/plugin.ts` and `packages/boot/plugin-manager`) — because
 *      the first start must already have every bundled member in place. The run
 *      is decided only by the bundles that are not on disk: every third-party
 *      member `manifests/bundled.json` declares for that profile, and the
 *      profile manifest declares in turn, must resolve under the profile's
 *      `node_modules`. `desktop` is reserved for the Electron application
 *      (`rejectElectronProfile` in `apps/cli/src/args.ts`), and every
 *      `dsh plugin --profile desktop …` is refused before pnpm starts, so that
 *      profile gets the invocation its forwarder would have run — `pnpm install`
 *      in the profile directory.
 *
 *      This install runs whenever the profile's tree is not what the manifest
 *      declares: for the profile this run creates, and for a profile an earlier
 *      run left behind whose declared bundles are absent or installed at
 *      another version. The product owns a clean start, so `install` and
 *      `update` reconcile an existing home instead of leaving it for the
 *      startup check to refuse — a stale skills pin and a stale launcher each
 *      refused a fresh `npx` delivery on 2026-12-03. Refusing a mismatch stays
 *      the check's job; making the home match is this step's.
 *   4. every own bundle this tree carries is linked from `packages/<bundle>`
 *      into `<profile>/node_modules/<bundle>`. `resolveBundleDir` in
 *      `@deepseek-ai/dsh-app-boot` (`packages/boot/app-boot/src/profile.ts`)
 *      resolves a bundle from the dsh installation first and from the profile
 *      directory second, so that link is what makes an own bundle reachable at
 *      boot. A path that already resolves to the repository package is left
 *      untouched, so a rerun writes nothing.
 *
 * An own bundle whose package this tree does not carry yet is reported as
 * skipped and never faked: a sibling task's package is missing, not the home's
 * problem, so the run still succeeds. The exit status is non-zero only when the
 * home cannot be made usable: an unreadable manifest, an unwritable home, an
 * environment record the home cannot honour, a link path already occupied by
 * something that is not that package, a failed sync, a bundle the first install
 * could not put on disk, or a link that does not resolve afterwards. Every path
 * this run created is removed on failure, in
 * reverse order, so a failed run leaves no half-installed profile and no
 * dangling link — except for a first install the registry could not complete,
 * which is reported as `profile-install-failed` and keeps the seeded profile: a
 * removed profile is not the usable-but-incomplete home that failure requires,
 * and the launcher's startup check refuses it honestly until the install is
 * finished with the command the failure prints (a re-run does not repair an
 * installed profile).
 *
 * Not this script's job: installing a package `manifests/bundled.json` does not
 * declare, putting a missing bundled member back on a profile that was already
 * installed (the startup check refuses that start instead), starting anything,
 * or judging compatibility with the running harness.
 *
 * See docs/history/decisions.md (D020 — own bundles resolve by symlink;
 * D024 — dependencies install on creation only).
 */

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Diagnostic prefix; `scripts/build-bundled.mjs` writes its own lines the same way. */
const label = '[install]';

/** Repository root: the tree whose `manifests/` and `packages/` this run reads. */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The single authority for profile names and bundled members. */
const manifestPath = join(repoRoot, 'manifests', 'bundled.json');

/** The generated profile manifests that seed a fresh home. */
const profileSourceRoot = join(repoRoot, 'profiles');

/** The workspace members an own bundle is linked from. */
const packagesRoot = join(repoRoot, 'packages');

/** The generator this script delegates every installed-list rewrite to. */
const generatorEntry = 'scripts/build-bundled.mjs';
const generatorPath = join(repoRoot, generatorEntry);

/** The host's launcher; `dsh plugin --profile <name> install` is the install path it owns. */
const launcherName = 'dsh';

/**
 * The launcher this run uses. An explicit `UNITERRA_DSH` — the CLI's resolved
 * launcher, or the one the remote entry built from this tree — wins over the
 * `dsh` an independent installation put on `PATH`: the remote entry runs on a
 * machine that has no `dsh` at all, so probing `PATH` there would refuse an
 * install this tree can carry out with its own launcher. A vendored
 * `lib/bin.js` is a script, not a binary the caller installed, so it is run on
 * this process's node; an executable named explicitly (`dsh`, or the bench's
 * shim) is run as it is.
 * @returns {{command: string, prefix: string[], display: string}} the invocation.
 */
function launcherInvocation() {
  const explicit = process.env.UNITERRA_DSH;
  if (typeof explicit !== 'string' || explicit === '') {
    return { command: launcherName, prefix: [], display: launcherName };
  }
  if (/\.(?:c|m)?js$/u.test(explicit)) {
    return { command: process.execPath, prefix: [explicit], display: explicit };
  }
  return { command: explicit, prefix: [], display: explicit };
}

/**
 * Profiles the launcher reserves for the Electron application.
 * `rejectElectronProfile` in `vendor/dsh-harness/apps/cli/src/args.ts` (lines 84
 * and 199) refuses `desktop` on every invocation but the Electron carrier's
 * own, so `dsh plugin --profile desktop …` exits before pnpm starts. That
 * profile is installed with the invocation its forwarder would have run:
 * `pnpm install` in the profile directory
 * (`vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:386`).
 */
const launcherReservedProfiles = new Set(['desktop']);

/** Directory under the Harness home holding every profile (app-boot's `PROFILES_DIR`). */
const profilesDirName = 'profiles';

/** The profile manifest filename (app-boot's profile reader). */
const profileManifestFilename = 'package.json';

/** The user's own patch layer inside a profile (app-boot's `PROFILE_PATCH_FILENAME`). */
const profilePatchFilename = 'cordis.patch.yml';

/** The pnpm settings app-boot writes beside a profile manifest. */
const profileWorkspaceFilename = 'pnpm-workspace.yaml';

/**
 * The user patch layer `initProfile` seeds: an empty top-level patch list,
 * because an empty or comments-only file parses to `null` and fails boot.
 * Mirrored verbatim from `PROFILE_PATCH_TEMPLATE` in
 * `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts` (lines 174-178).
 */
const PROFILE_PATCH_TEMPLATE = `# Your patch layer for this dsh profile, applied after every bundle layer:
# a top-level YAML array of loader patch entries (id-targeted config
# overrides, disables, and insert lists; \`!!js\` expressions allowed).
[]
`;

/**
 * The pnpm settings `initProfile` seeds. Hoisted linking is what gives an
 * out-of-tree plugin a flat `node_modules` whose missing peers (cordis and
 * friends) are supplied by the runtime resolution, so every plugin shares the
 * installation's single cordis instance instead of a duplicate; pnpm >=10 reads
 * its settings from `pnpm-workspace.yaml`, not `.npmrc`.
 * Mirrored verbatim from `PROFILE_PNPM_WORKSPACE` in
 * `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts` (lines 180-189).
 */
const PROFILE_PNPM_WORKSPACE = `packages:
  - .

nodeLinker: hoisted
autoInstallPeers: false
`;

/** The directory a profile resolves its declared packages from. */
const modulesDirName = 'node_modules';

/** The directory name of the home this product owns; never `.dsh`, which belongs to a dsh the user installed. */
const homeDirName = '.uniterra';

/** The directory under the product home that holds the provisioned environment (the plan's contract). */
const runtimeDirName = 'runtime';

/** The environment's record: written last, deleted first, and the only claim of configured-ness. */
const environmentRecordFilename = 'record.json';

/**
 * The environment's PATH entry directory inside `runtime/`. The shell repeats
 * this one string, because it must find the entry without reading the record;
 * this step is the second reader, and the record names no path entry because it
 * is derived from the home.
 */
const environmentBinDirName = 'bin';

/** The record schema this installer understands; another number is a different record. */
const environmentSchemaVersion = 1;

/** Paths this run created, in creation order, so a failed run removes exactly those. */
const created = { dirs: [], files: [], links: [] };

/** Print a failure, undo this run, and leave with a non-zero status. */
function abort(message) {
  console.error(label + ' ' + message);
  rollback();
  process.exit(1);
}

/** Print an input error and leave with a non-zero status; no path is touched before this point. */
function fail(message) {
  console.error(label + ' ' + message);
  process.exit(1);
}

/**
 * Report a first install that could not put a created profile's declared
 * dependencies on disk, name it, and leave with a non-zero status. This is the
 * one failure that does not roll back: the seeded profile is exactly what the
 * printed command finishes, and a home that says it is incomplete is honest,
 * while a removed profile would not be usable at all.
 */
function installFailed(message) {
  console.error(label + ' profile-install-failed: ' + message);
  console.error(
    label +
      ' the profile is left in place and incomplete (nothing was rolled back): fix the cause named above, ' +
      "then finish its install with the host's own install ('dsh plugin --profile <name> install', or 'pnpm " +
      "install' in the launcher-reserved desktop profile directory) — a re-run of this command reconciles a " +
      'profile that already exists, so the same command is the one to run again',
  );
  process.exit(1);
}

/**
 * Remove every path this run created, newest first: links, then manifests, then
 * directories. A directory holding anything this run did not create is kept,
 * because deleting it would delete someone else's content.
 */
function rollback() {
  let links = 0;
  let files = 0;
  let dirs = 0;
  for (const path of [...created.links].reverse()) {
    try {
      unlinkSync(path);
      links += 1;
    } catch (error) {
      if (error.code !== 'ENOENT')
        console.error(label + ' could not remove link ' + path + ' (' + error.code + ')');
    }
  }
  for (const path of [...created.files].reverse()) {
    try {
      unlinkSync(path);
      files += 1;
    } catch (error) {
      if (error.code !== 'ENOENT')
        console.error(label + ' could not remove ' + path + ' (' + error.code + ')');
    }
  }
  for (const path of [...created.dirs].reverse()) {
    try {
      rmdirSync(path);
      dirs += 1;
    } catch (error) {
      // A kept directory is one this run created and then filled with content it
      // did not create; anything else is a filesystem fault worth naming.
      if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') {
        console.error(label + ' could not remove directory ' + path + ' (' + error.code + ')');
      }
    }
  }
  if (links + files + dirs > 0) {
    console.error(
      label +
        ' rolled back ' +
        String(links) +
        ' link(s), ' +
        String(files) +
        ' file(s) and ' +
        String(dirs) +
        ' director(ies): a failed run leaves no half-installed profile',
    );
  }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Read the bundled manifest far enough to know which profiles exist and which
 * members are ours. The generator validates the manifest in full before it
 * writes a profile; this reader only refuses a manifest it cannot act on.
 * @returns {{ profiles: string[], members: { bundle: string, version: string, origin: string, profiles: string[] }[] }}
 *   the declared profile names and every member with its bundle, origin and profiles.
 */
function readManifest() {
  if (!existsSync(manifestPath)) {
    fail('manifest missing: ' + manifestPath);
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    fail('manifest is not valid JSON: ' + manifestPath + ' (' + error.message + ')');
  }
  if (!isPlainObject(parsed)) {
    fail('manifest must be a JSON object: ' + manifestPath);
  }
  const { profiles, members } = parsed;
  if (!Array.isArray(profiles) || profiles.length === 0) {
    fail('manifest "profiles" must be a non-empty list of profile names');
  }
  for (const name of profiles) {
    if (typeof name !== 'string' || name.trim() === '') {
      fail('manifest "profiles" must hold non-empty names, got ' + JSON.stringify(name));
    }
  }
  if (!Array.isArray(members) || members.length === 0) {
    fail('manifest "members" must be a non-empty list');
  }
  const read = [];
  for (const [index, entry] of members.entries()) {
    const at = 'manifest members[' + String(index) + ']';
    if (!isPlainObject(entry)) {
      fail(at + ' must be an object');
    }
    const bundle = entry.bundle;
    if (typeof bundle !== 'string' || bundle.trim() === '') {
      fail(at + ': "bundle" must be a non-empty package name, got ' + JSON.stringify(bundle));
    }
    if (
      entry.origin !== 'own' &&
      entry.origin !== 'third-party' &&
      entry.origin !== 'installation'
    ) {
      fail(
        at +
          ' (' +
          JSON.stringify(bundle) +
          '): "origin" must be "own", "third-party" or "installation", got ' +
          JSON.stringify(entry.origin),
      );
    }
    if (typeof entry.version !== 'string' || entry.version.trim() === '') {
      fail(
        at +
          ' (' +
          JSON.stringify(bundle) +
          '): "version" must be the one version this delivery pins',
      );
    }
    if (!Array.isArray(entry.profiles) || entry.profiles.length === 0) {
      fail(
        at +
          ' (' +
          JSON.stringify(bundle) +
          '): "profiles" must be a non-empty list of profile names',
      );
    }
    for (const profileName of entry.profiles) {
      if (!profiles.includes(profileName)) {
        fail(
          at +
            ' (' +
            JSON.stringify(bundle) +
            '): profile ' +
            JSON.stringify(profileName) +
            ' is not declared in "profiles"',
        );
      }
    }
    read.push({
      bundle,
      version: entry.version,
      origin: entry.origin,
      profiles: [...entry.profiles],
    });
  }
  return { profiles: [...profiles], members: read };
}

/**
 * Read one generated profile manifest: the bytes to seed a fresh home with and
 * the bundle list it declares.
 * @param profileName - the profile to read.
 * @returns {{ text: string, bundles: string[] }} the file text and its bundle list.
 */
function readProfileSource(profileName) {
  const path = join(profileSourceRoot, profileName, profileManifestFilename);
  if (!existsSync(path)) {
    fail('generated profile manifest missing: ' + path + ' (run: node ' + generatorEntry + ')');
  }
  const text = readFileSync(path, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    fail('generated profile manifest is not valid JSON: ' + path + ' (' + error.message + ')');
  }
  const bundles = parsed?.dsh?.profile?.bundles;
  if (
    !Array.isArray(bundles) ||
    !bundles.every((name) => typeof name === 'string' && name !== '')
  ) {
    fail(path + ': "dsh.profile.bundles" must be a list of bundle package names');
  }
  return { text, bundles: [...bundles] };
}

/**
 * Read the workspace members this tree carries, by package name. A directory
 * without a readable manifest is not a package and is not mapped; the manifest
 * decides which names matter, so a stray directory stays invisible.
 * @returns {Map<string, string>} package name to absolute package directory.
 */
function ownPackageDirs() {
  const members = new Map();
  if (!existsSync(packagesRoot)) {
    return members;
  }
  for (const entry of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(packagesRoot, entry.name);
    const name = packageNameAt(dir);
    if (name !== undefined) members.set(name, dir);
  }
  return members;
}

/**
 * The `name` a package at one directory declares.
 * @param dir - absolute package directory.
 * @returns {string | undefined} the name, or `undefined` when the manifest is
 *   absent, unreadable, not JSON, or carries no string name.
 */
function packageNameAt(dir) {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, profileManifestFilename), 'utf8'));
    return typeof manifest?.name === 'string' && manifest.name !== '' ? manifest.name : undefined;
  } catch {
    return undefined;
  }
}

/** Expand a leading `~`, `~/` or `~\` against the operating-system home. */
function expandHomePath(path) {
  if (path === '~') return homedir();
  if (path.startsWith('~/') || path.startsWith('~\\')) return join(homedir(), path.slice(2));
  return path;
}

/**
 * The Harness home to install into: an explicit `--home` wins, then a non-blank
 * `$DSH_HOME` (what `bin/uniterra` exports), then `~/.uniterra` — this product's
 * own home, never the `~/.dsh` an independent dsh owns; `~` expands, absolute.
 * @param configured - the `--home` value, or `undefined` when the flag was absent.
 * @returns {string} the absolute home directory (which may not exist yet).
 */
function resolveHome(configured) {
  if (configured !== undefined) return resolve(expandHomePath(configured));
  const fromEnv = process.env.DSH_HOME;
  const selected =
    fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : join(homedir(), homeDirName);
  return resolve(expandHomePath(selected));
}

/** Whether one absolute path is the other or lies below it. */
function isInside(parent, child) {
  return child === parent || child.startsWith(parent + sep);
}

/**
 * Create one directory and every missing ancestor, recording each created
 * directory so a failed run can remove exactly them.
 * @param dir - absolute directory that must exist afterwards.
 */
function ensureDir(dir) {
  const missing = [];
  let current = resolve(dir);
  while (!existsSync(current)) {
    missing.push(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  for (const path of missing.reverse()) {
    try {
      mkdirSync(path);
    } catch (error) {
      abort('cannot create directory ' + path + ': ' + error.message);
    }
    created.dirs.push(path);
  }
}

/**
 * Seed the two files app-boot's `initProfile` writes beside a profile manifest:
 * the user's own patch layer and the pnpm settings. This is only called for a
 * profile this run created — the manifest here is the installer's, so dsh never
 * initializes the profile and never writes them. A file already present is
 * never touched, so even a directory that only lacked its manifest keeps the
 * patch layer it already had, byte for byte.
 * @param dir - absolute profile directory this run created.
 * @returns {string[]} the filenames seeded, in write order.
 */
function seedProfileFiles(dir) {
  const seeded = [];
  for (const [filename, template] of [
    [profilePatchFilename, PROFILE_PATCH_TEMPLATE],
    [profileWorkspaceFilename, PROFILE_PNPM_WORKSPACE],
  ]) {
    const path = join(dir, filename);
    if (existsSync(path)) continue;
    try {
      writeFileSync(path, template);
    } catch (error) {
      abort('cannot write ' + path + ': ' + error.message);
    }
    created.files.push(path);
    seeded.push(filename);
  }
  return seeded;
}

/**
 * The path one bundle must be reachable from inside a profile.
 * @param profileDir - absolute profile directory.
 * @param bundle - the bundle package name, possibly scoped.
 * @returns {string} the absolute package path under the profile's `node_modules`.
 */
function packagePathIn(profileDir, bundle) {
  return join(profileDir, modulesDirName, ...bundle.split('/'));
}

/**
 * The package names one profile manifest declares, across every direct
 * dependency field — the set the host's install reads as `directDependencies`
 * in `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts`
 * (lines 257-261). An unreadable manifest declares nothing here: the sync that
 * precedes this read has already refused a profile the generator cannot parse.
 * @param profileDir - absolute profile directory.
 * @returns {string[]} the declared package names, in field and declaration order.
 */
function declaredDependencyNames(profileDir) {
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(profileDir, profileManifestFilename), 'utf8'));
  } catch {
    return [];
  }
  const names = [];
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const declared = manifest?.[field];
    if (isPlainObject(declared)) names.push(...Object.keys(declared));
  }
  return names;
}

/**
 * The third-party bundled members one profile declares but this home does not
 * resolve on disk. Only a member both `manifests/bundled.json` and the profile
 * manifest declare can make an install run: an own bundle is linked rather than
 * installed, and a user-installed dependency is absent from the bundled
 * manifest, so neither is this run's to install.
 *
 * What the answer means depends on the profile, and the caller decides: on a
 * profile this run creates it is the work the first install has to do; on an
 * already-installed profile it is the refusal the startup check will make, and
 * this installer repairs nothing.
 * @param plan - the profile to inspect.
 * @param members - every bundled member, with its origin and profiles.
 * @returns {string[]} the bundles an install would have to put on disk.
 */
function missingBundles(plan, members) {
  const declared = declaredDependencyNames(plan.dir);
  return members
    .filter(
      (member) =>
        member.origin === 'third-party' &&
        member.profiles.includes(plan.name) &&
        declared.includes(member.bundle),
    )
    .map((member) => member.bundle)
    .filter(
      (bundle) => !existsSync(join(packagePathIn(plan.dir, bundle), profileManifestFilename)),
    );
}

/**
 * The version a profile has one declared bundle installed at, read from the
 * package the profile resolves it to; `undefined` when nothing is there.
 * @param plan - the profile to read.
 * @param bundle - the bundle package name.
 * @returns {string | undefined} the installed version.
 */
function installedVersionAt(plan, bundle) {
  try {
    const manifest = JSON.parse(
      readFileSync(join(packagePathIn(plan.dir, bundle), profileManifestFilename), 'utf8'),
    );
    return isPlainObject(manifest) && typeof manifest.version === 'string'
      ? manifest.version
      : undefined;
  } catch {
    return undefined;
  }
}

/** The lockfile pnpm keeps beside a profile's manifest. */
const lockfileName = 'pnpm-lock.yaml';

/**
 * The versions a profile's lockfile records for its declared dependencies.
 *
 * Read from the lockfile's `importers` entry for the profile itself — the
 * `specifier` pnpm resolved — rather than from `packages`, which also lists
 * transitive dependencies a repair must not touch.
 *
 * A lockfile that cannot be read is `undefined`: the caller treats an unreadable
 * lockfile as one that must be regenerated, because a repair that cannot prove
 * the lockfile agrees with the manifest cannot rely on pnpm trusting it.
 * @param profileDir - the profile directory.
 * @returns {Record<string, string> | undefined} bundle name to version, or
 *   `undefined` when there is no lockfile or it cannot be parsed.
 */
function lockfileVersions(profileDir) {
  let text;
  try {
    text = readFileSync(join(profileDir, lockfileName), 'utf8');
  } catch {
    // No lockfile at all: pnpm resolves from package.json, which is what this
    // installer wants, so there is nothing stale to repair.
    return {};
  }
  // The lockfile is YAML, and this reads the one shape pnpm writes for the
  // profile importer rather than parsing YAML in general: `importers:` then a
  // block per importer, each with `dependencies:` and, per dependency,
  // `specifier:`. A file that does not have that shape is treated as unusable.
  const versions = {};
  let inImporters = false;
  let inDependencies = false;
  let importerIndent;
  let dependencyIndent;
  let bundle;
  for (const raw of text.split('\n')) {
    if (raw.trim() === '') continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();
    if (line === 'importers:') {
      inImporters = true;
      continue;
    }
    if (!inImporters) continue;
    // Leaving the importers block: any other top-level key ends it.
    if (indent === 0) {
      inImporters = false;
      continue;
    }
    // The importer itself, two spaces in: `.` for the profile directory.
    if (importerIndent === undefined) {
      if (line.startsWith('.')) importerIndent = indent;
      continue;
    }
    if (line === 'dependencies:') {
      inDependencies = true;
      dependencyIndent = undefined;
      continue;
    }
    if (!inDependencies) continue;
    // A sibling block (`optionalDependencies:`) ends the dependencies block.
    if (indent <= importerIndent && line.endsWith(':')) {
      inDependencies = false;
      continue;
    }
    if (dependencyIndent === undefined) {
      if (!line.endsWith(':')) continue;
      dependencyIndent = indent;
      bundle = line
        .slice(0, -1)
        .trim()
        .replace(/^['"]|['"]$/gu, '');
      continue;
    }
    if (indent <= dependencyIndent) {
      inDependencies = false;
      continue;
    }
    // `version:` under a dependency is the version pnpm resolved, which is what
    // this comparison needs. `specifier:` is the request as written in
    // package.json, and for a git dependency that is a URL, not a version.
    const resolved = /^version:\s*['"]?([^'"\s]+)['"]?$/u.exec(line);
    // pnpm writes the peer suffix into the resolved version — `5.10.0(debug@4.4.3)`
    // — because a package's resolved identity includes what its peers resolved to.
    // The pin in the manifest names a version, not that identity, so the suffix is
    // stripped before the comparison or every peer-carrying dependency reads as a
    // pin that moved and the profile is reinstalled on every run.
    const bare = resolved === null ? undefined : resolved[1].replace(/\(.*$/u, '');
    if (bare !== undefined && bundle !== undefined) versions[bundle] = bare;
  }
  return versions;
}

/**
 * The declared third-party bundles whose locked version differs from what the
 * profile's manifest asks for.
 *
 * This is the state an old home is left in when a delivery changes a pin: the
 * manifest says the new version, the lockfile still records the one the previous
 * delivery wanted. pnpm resolves from the lockfile, so left alone it installs
 * the old package again; with `--frozen-lockfile` it refuses outright. Either
 * way the repair cannot succeed until the lockfile is regenerated.
 *
 * Only `third-party` members are considered, so an own bundle is never dragged
 * into a dependency install (`staleBundles` draws the same line).
 * @param plan - the profile to read.
 * @param members - every bundled member, with its origin and profiles.
 * @returns {{bundle: string, locked: string, declared: string}[]} the rows.
 */
function lockfileMismatches(plan, members) {
  const locked = lockfileVersions(plan.dir);
  if (locked === undefined) {
    // An unreadable lockfile cannot be shown to agree with the manifest.
    return [{ bundle: lockfileName, locked: 'unreadable', declared: 'regenerated' }];
  }
  const declared = declaredDependencyNames(plan.dir);
  const rows = [];
  for (const member of members) {
    if (member.origin !== 'third-party' || !member.profiles.includes(plan.name)) continue;
    if (!declared.includes(member.bundle)) continue;
    // The comparison is against the pin the manifest declares, because that is
    // the claim the profile has to end up holding. The string in the profile's
    // own package.json may be a git spec rather than a version, so it is not
    // what this asks about.
    const recorded = locked[member.bundle];
    // Absent from the lockfile means pnpm has never resolved it; that is the
    // missing case, not a pin that moved.
    if (recorded === undefined || recorded === member.version) continue;
    rows.push({ bundle: member.bundle, locked: recorded, declared: member.version });
  }
  return rows;
}

/**
 * The declared bundles a profile has at a version other than the one
 * `manifests/bundled.json` pins.
 *
 * This is the reading a home outlives its delivery by: a profile created by an
 * earlier version keeps the skills and third-party members that version
 * installed, while the manifest of the delivery now in the tree pins the new
 * ones. The startup check refuses such a profile by name
 * (`member-version-mismatch`), so the install step reconciles it instead of
 * letting the next start fail.
 * @param plan - the profile to read.
 * @param members - the manifest's validated members.
 * @returns {{bundle: string, installed: string, pinned: string}[]} the stale rows.
 */
function staleBundles(plan, members) {
  const declared = declaredDependencyNames(plan.dir);
  const stale = [];
  for (const member of members) {
    if (
      member.origin !== 'third-party' ||
      !member.profiles.includes(plan.name) ||
      !declared.includes(member.bundle)
    )
      continue;
    const installed = installedVersionAt(plan, member.bundle);
    if (installed === undefined || installed === member.version) continue;
    stale.push({ bundle: member.bundle, installed, pinned: member.version });
  }
  return stale;
}

/**
 * Prove the host's launcher answers on PATH, and read the version it reports.
 * The profile install is delegated to that launcher, so a launcher that is
 * absent or broken is named here rather than replaced by pnpm flags this
 * installer would have to invent. Probed only when a profile this run creates
 * has something to install, so a run that installs nothing also asks PATH for
 * nothing.
 * @returns {{ version: string } | undefined} the reported version, or
 *   `undefined` after naming why PATH has no launcher to delegate to.
 */
function findLauncher() {
  const launcher = launcherInvocation();
  const probe = spawnSync(launcher.command, [...launcher.prefix, '-V'], { encoding: 'utf8' });
  if (probe.error === undefined && probe.status === 0) {
    return { version: probe.stdout.trim(), display: launcher.display };
  }
  const reason =
    probe.error === undefined
      ? 'exit ' +
        String(probe.status) +
        (probe.stderr.trim() === '' ? '' : ': ' + probe.stderr.trim())
      : probe.error.message;
  console.error(
    label + ' the dsh launcher ' + launcher.display + ' did not answer "-V" (' + reason + ')',
  );
  return undefined;
}

/**
 * Run the host's own install for one profile this run created whose declared
 * bundles are missing, inheriting its streams so the user sees the run `dsh
 * plugin` prints. A launcher-reserved profile gets the invocation that
 * forwarder would have run: `pnpm install` in the profile directory. Never
 * called for a profile that was already installed: an install there would
 * repair exactly what the startup check must refuse.
 * @param plan - the profile to install.
 * @param work - what the profile's tree lacks: `missing` bundles and `stale`
 *   ones (installed at another version than the manifest pins).
 * @param home - the absolute Harness home this run resolved, handed to the
 *   launcher so it installs into the same home even when `--home` named it.
 */
function runProfileInstall(plan, work, home) {
  const reserved = launcherReservedProfiles.has(plan.name);
  const launcher = launcherInvocation();
  // The launcher's own forwarder refuses to run when a declared bundle does not
  // resolve from the profile (it cannot load the profile it is asked to install
  // into), and a missing bundle is exactly the state this step repairs. A
  // profile whose bundle sits at the wrong version resolves fine, so it used to
  // keep the forwarder — but the forwarder runs a plain `pnpm install`, which
  // answers "Already up to date" when its lockfile and modules record agree with
  // package.json even though the tree still holds the older package. The repair
  // then reported failure for something it had never actually attempted.
  //
  // Both states therefore take the invocation the forwarder would have run, so
  // this run can pass the flag that makes pnpm look at the tree. It is the same
  // `pnpm install` either way; only the caller changes.
  const direct =
    reserved || work.missing.length > 0 || work.stale.length > 0 || work.locked.length > 0;
  const command = direct
    ? 'pnpm install'
    : launcher.display + ' plugin --profile ' + plan.name + ' install';
  const because = reserved
    ? ' in the profile directory, because the launcher reserves the ' + plan.name + ' profile'
    : direct
      ? " in the profile directory, because the launcher's forwarder would run a plain install that cannot repair what this profile needs"
      : '';
  const reasons = [];
  if (work.missing.length > 0) {
    reasons.push(
      String(work.missing.length) +
        ' declared bundle(s) not installed (' +
        work.missing.join(', ') +
        ')',
    );
  }
  if (work.stale.length > 0) {
    reasons.push(
      String(work.stale.length) +
        ' at another version (' +
        work.stale
          .map((entry) => entry.bundle + ' ' + entry.installed + ' -> ' + entry.pinned)
          .join(', ') +
        ')',
    );
  }
  if (work.locked.length > 0) {
    reasons.push(
      String(work.locked.length) +
        ' locked at another version (' +
        work.locked
          .map((entry) => entry.bundle + ' ' + entry.locked + ' -> ' + entry.declared)
          .join(', ') +
        ')',
    );
  }
  const unaccounted = [
    ...work.missing,
    ...work.stale.map((entry) => entry.bundle),
    ...work.locked.map((entry) => entry.bundle),
  ].join(', ');
  console.log(
    label +
      ' ' +
      profilesDirName +
      '/' +
      plan.name +
      ': ' +
      reasons.join('; ') +
      "; running '" +
      command +
      "'" +
      because,
  );
  // `--config.confirmModulesPurge=false`: reconciling a profile whose modules
  // were installed by an earlier layout makes pnpm want to remove that
  // directory, and it asks a terminal first. The start this repair exists for
  // may be a detached one, so the run answers for the user instead of hanging.
  const confirmPurge = '--config.confirmModulesPurge=false';
  // What `pnpm install` checks is its own record, not the tree: a bundle that is
  // gone from a hoisted tree, or one the home left behind at an older version,
  // is invisible to it, and it answers "Already up to date" in under a second
  // while the tree still holds the wrong thing. `--force` makes the repair real
  // for both: it re-checks what is actually on disk instead of trusting the
  // lockfile and the modules manifest.
  //
  // It is scoped to exactly those two cases. A run with nothing stale and
  // nothing missing stays a plain `install`, so the ordinary start does not pay
  // for a full re-check; and `--force` was measured to leave a package the user
  // installed themselves (one no manifest declares) in place.
  const needsForce = work.missing.length > 0 || work.stale.length > 0 || work.locked.length > 0;
  // A lockfile that records an older pin than the manifest now asks for is the
  // one thing `--force` cannot repair: pnpm resolves from the lockfile, and
  // under `--frozen-lockfile` it refuses the mismatch outright. Removing it is
  // what makes pnpm resolve from package.json again, and it is done only when
  // the comparison actually found a difference — a profile whose lockfile (or
  // profile) agrees with the manifest is never touched here.
  if (work.locked.length > 0) {
    try {
      rmSync(join(plan.dir, lockfileName), { force: true });
    } catch (error) {
      installFailed(
        profilesDirName +
          '/' +
          plan.name +
          ': the lockfile records ' +
          work.locked.map((entry) => entry.bundle + ' at ' + entry.locked).join(', ') +
          ' but the manifest asks for ' +
          work.locked.map((entry) => entry.declared).join(', ') +
          ', and it could not be removed so pnpm can resolve again: ' +
          (error?.message ?? String(error)),
      );
    }
  }
  const installArgs = ['install', confirmPurge, ...(needsForce ? ['--force'] : [])];
  const result = direct
    ? spawnSync('pnpm', installArgs, { cwd: plan.dir, stdio: 'inherit' })
    : spawnSync(
        launcher.command,
        [...launcher.prefix, 'plugin', '--profile', plan.name, 'install', confirmPurge],
        {
          stdio: 'inherit',
          env: { ...process.env, DSH_HOME: home },
        },
      );
  if (result.error !== undefined) {
    installFailed(
      profilesDirName +
        '/' +
        plan.name +
        ": could not run '" +
        command +
        "': " +
        result.error.message +
        '; declared bundles not reconciled: ' +
        unaccounted,
    );
  }
  if (result.status !== 0) {
    installFailed(
      profilesDirName +
        '/' +
        plan.name +
        ": '" +
        command +
        "' failed (" +
        (result.status === null
          ? 'killed by ' + String(result.signal)
          : 'exit ' + String(result.status)) +
        '); declared bundles not reconciled: ' +
        unaccounted,
    );
  }
}

/**
 * Decide what to do with one own bundle of one profile, by inspecting the
 * existing path only: nothing is created, replaced or removed here.
 * @param profileDir - absolute profile directory.
 * @param bundle - the bundle package name.
 * @param packageDir - the repository package directory, or `undefined` when this tree does not carry it.
 * @returns {{ action: string, bundle: string, path: string, packageDir?: string, reason?: string }} the
 *   decision: `create`, `replace`, `present`, `present-other`, `remove-dangling`, `skip` or `conflict`.
 */
function planLink(profileDir, bundle, packageDir) {
  const path = packagePathIn(profileDir, bundle);
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry === undefined) {
    return packageDir === undefined
      ? { action: 'skip', bundle, path, reason: 'this tree carries no package named ' + bundle }
      : { action: 'create', bundle, path, packageDir };
  }
  if (entry.isSymbolicLink()) {
    const target = resolve(dirname(path), readlinkSync(path));
    if (!existsSync(target)) {
      if (!isInside(packagesRoot, target)) {
        return { action: 'conflict', bundle, path, reason: 'a dangling link to ' + target };
      }
      return packageDir === undefined
        ? {
            action: 'remove-dangling',
            bundle,
            path,
            reason: 'its package is no longer in this tree',
          }
        : {
            action: 'replace',
            bundle,
            path,
            packageDir,
            reason: 'it pointed at a package this tree no longer carries',
          };
    }
    if (packageNameAt(target) !== bundle) {
      return {
        action: 'conflict',
        bundle,
        path,
        reason: 'a link to ' + target + ', which is not ' + bundle,
      };
    }
    if (packageDir !== undefined && realpathSync(target) === realpathSync(packageDir)) {
      return { action: 'present', bundle, path, packageDir };
    }
    if (packageDir === undefined) {
      return { action: 'present-other', bundle, path, reason: 'already resolvable from ' + target };
    }
    // A link to another checkout or another delivery is exactly the state that
    // let a stale tree shadow a fresh one: the profile would load that tree's
    // bundle while this delivery is the one the home belongs to.
    return {
      action: 'replace',
      bundle,
      path,
      packageDir,
      remove: 'link',
      reason: 'it resolved from ' + target + ', not this tree',
    };
  }
  if (entry.isDirectory() && packageNameAt(path) === bundle) {
    if (packageDir !== undefined && realpathSync(path) === realpathSync(packageDir)) {
      return { action: 'present', bundle, path, packageDir };
    }
    if (packageDir === undefined) {
      return { action: 'present-other', bundle, path, reason: 'already installed at ' + path };
    }
    return {
      action: 'replace',
      bundle,
      path,
      packageDir,
      remove: 'tree',
      reason: 'it held ' + bundle + ' from elsewhere, not this tree',
    };
  }
  return {
    action: 'conflict',
    bundle,
    path,
    reason: 'occupied by something that is not a package named ' + bundle,
  };
}

/**
 * Judge the environment a home already claims, before this run is planned.
 *
 * The record is the environment bundle's only claim of configured-ness, and this
 * step has no provisioning and no repair (`REQ-A-J-2`): when the home carries a
 * record, the pieces it names must be present and answer for themselves, and a
 * piece that does not is refused as `environment-broken` before the launcher
 * starts (`REQ-F-F2-3`). This reads and spawns only; it writes and downloads
 * nothing.
 * @param home - absolute Harness home.
 * @returns {string | undefined} the refusal detail, or `undefined` when the home
 *   carries no record or the environment it describes still answers.
 */
function judgeEnvironment(home) {
  const recordPath = join(home, runtimeDirName, environmentRecordFilename);
  if (!existsSync(recordPath)) return undefined;
  let record;
  try {
    record = JSON.parse(readFileSync(recordPath, 'utf8'));
  } catch (error) {
    return recordPath + ' is not readable JSON (' + error.message + ')';
  }
  if (!isPlainObject(record)) return recordPath + ' is not a JSON object';
  if (record.schemaVersion !== environmentSchemaVersion) {
    return (
      recordPath +
      ' has schemaVersion ' +
      JSON.stringify(record.schemaVersion) +
      ', this installer understands ' +
      String(environmentSchemaVersion)
    );
  }
  const node = record.node;
  if (
    !isPlainObject(node) ||
    typeof node.version !== 'string' ||
    typeof node.root !== 'string' ||
    !isAbsolute(node.root)
  ) {
    return recordPath + ' names no node with an absolute "root" and a "version"';
  }
  const nodeBinary = join(node.root, 'bin', 'node');
  if (!existsSync(nodeBinary)) {
    return 'the recorded node binary is missing: ' + nodeBinary;
  }
  const probe = spawnSync(nodeBinary, ['--version'], { encoding: 'utf8' });
  if (probe.error !== undefined) {
    return (
      'the recorded node binary does not run: ' + nodeBinary + ' (' + probe.error.message + ')'
    );
  }
  if (probe.status !== 0) {
    return 'the recorded node binary failed --version: ' + nodeBinary;
  }
  const actual = (probe.stdout ?? '').trim().replace(/^v/, '');
  const expected = node.version.replace(/^v/, '');
  if (actual !== expected) {
    return (
      'the recorded node binary ' +
      nodeBinary +
      ' answers ' +
      JSON.stringify(actual) +
      ', not the recorded ' +
      JSON.stringify(node.version)
    );
  }
  const packageManager = record.packageManager;
  if (
    !isPlainObject(packageManager) ||
    typeof packageManager.command !== 'string' ||
    !isAbsolute(packageManager.command)
  ) {
    return recordPath + ' names no package manager with an absolute "command"';
  }
  if (!existsSync(packageManager.command)) {
    return 'the recorded package-manager command is missing: ' + packageManager.command;
  }
  // The path entry the shell's own test looks for: a record whose environment
  // still answers but whose entry is gone is a broken environment, and it is
  // caught here rather than after the launcher has already run on the machine's
  // node (`REQ-F-F2-3`, `REQ-F-F2-1`).
  const entry = join(home, runtimeDirName, environmentBinDirName, 'node');
  if (!existsSync(entry)) {
    return "the environment's path entry is missing: " + entry;
  }
  return undefined;
}

/**
 * Install both bundled profiles into one home.
 * @param home - absolute Harness home.
 */
function install(home) {
  const { profiles, members } = readManifest();
  const sources = new Map(profiles.map((name) => [name, readProfileSource(name)]));
  const ownPackages = ownPackageDirs();
  const ownMembers = members.filter((member) => member.origin === 'own');
  const profilesPath = join(home, profilesDirName);

  const tally = { installation: 0, own: 0, 'third-party': 0 };
  for (const member of members) tally[member.origin] += 1;
  console.log(
    label +
      ' manifests/bundled.json: ' +
      String(members.length) +
      ' members (' +
      String(tally.installation) +
      ' installation, ' +
      String(tally.own) +
      ' own, ' +
      String(tally['third-party']) +
      ' third-party), ' +
      String(profiles.length) +
      ' profiles (' +
      profiles.join(', ') +
      ')',
  );
  console.log(label + ' home: ' + home);
  if (existsSync(home) && !statSync(home).isDirectory()) {
    fail('home is not a directory: ' + home);
  }
  for (const name of profiles) {
    const dir = join(profilesPath, name);
    if (existsSync(dir) && !statSync(dir).isDirectory()) {
      fail('profile path is not a directory: ' + dir);
    }
  }

  // A home that carries an environment record is judged before any plan is
  // made: a broken environment is refused by name and never repaired
  // (`REQ-F-F2-3`), and this step provisions nothing (`REQ-A-J-2`).
  const environmentRefusal = judgeEnvironment(home);
  if (environmentRefusal !== undefined) {
    fail(
      'environment-broken: ' +
        environmentRefusal +
        ' — the environment has to be provisioned again, and this step does not repair it in place',
    );
  }

  // Every decision is taken before the first write, so a home this run cannot
  // make usable fails before it is touched at all.
  const plans = profiles.map((name) => {
    const dir = join(profilesPath, name);
    const manifest = join(dir, profileManifestFilename);
    return {
      name,
      dir,
      manifest,
      source: sources.get(name),
      installed: existsSync(manifest),
      links: ownMembers
        .filter((member) => member.profiles.includes(name))
        .map((member) => planLink(dir, member.bundle, ownPackages.get(member.bundle))),
    };
  });

  const conflicts = plans.flatMap((plan) =>
    plan.links
      .filter((link) => link.action === 'conflict')
      .map((link) => '  ' + link.path + ': ' + link.reason),
  );
  if (conflicts.length > 0) {
    abort(
      'a profile package path is occupied by something that is not that package, so the profile would look ' +
        'installed while resolving elsewhere:\n' +
        conflicts.join('\n'),
    );
  }

  // 1. Seed each profile that is absent; leave an installed profile alone.
  for (const plan of plans) {
    if (plan.installed) {
      console.log(
        label +
          ' profiles/' +
          plan.name +
          ': already installed, its bundle list is left to the generator',
      );
      continue;
    }
    ensureDir(plan.dir);
    try {
      writeFileSync(plan.manifest, plan.source.text);
    } catch (error) {
      abort('cannot write ' + plan.manifest + ': ' + error.message);
    }
    created.files.push(plan.manifest);
    const seeded = seedProfileFiles(plan.dir);
    console.log(
      label +
        ' profiles/' +
        plan.name +
        ': created from profiles/' +
        plan.name +
        '/' +
        profileManifestFilename +
        ' (' +
        String(plan.source.bundles.length) +
        ' bundles)' +
        (seeded.length === 0 ? '' : ', seeded ' + seeded.join(', ')),
    );
  }

  // 2. Reconcile every installed bundle list with the manifest. The generator
  //    owns this; it reports `unchanged` when there is nothing to write.
  const manifestsBefore = new Map(
    plans.map((plan) => [plan.manifest, readFileSync(plan.manifest, 'utf8')]),
  );
  console.log(label + ' syncing manifests/bundled.json into ' + home);
  const sync = spawnSync(process.execPath, [generatorPath, '--sync', '--home', home], {
    stdio: 'inherit',
  });
  if (sync.error !== undefined) {
    abort('could not run ' + generatorEntry + ': ' + sync.error.message);
  }
  if (sync.status !== 0) {
    abort(
      generatorEntry +
        ' --sync failed (' +
        (sync.status === null
          ? 'killed by ' + String(sync.signal)
          : 'exit ' + String(sync.status)) +
        '); no profile was made usable',
    );
  }
  const rewritten = plans.filter(
    (plan) => readFileSync(plan.manifest, 'utf8') !== manifestsBefore.get(plan.manifest),
  );
  for (const plan of rewritten) {
    console.log(label + ' profiles/' + plan.name + ': the sync rewrote its bundle list');
  }

  // 3. Reconcile every profile's declared dependencies with the manifest, with
  //    the host's own install. A profile this run created and a profile an
  //    earlier run left behind are the same question here: the home must carry
  //    the bundles this delivery declares, at the versions it pins, or the
  //    start is refused after the user already asked for one. The generator
  //    has just rewritten the dependency list; this step makes the tree under
  //    it match — an absent bundle is installed, and a bundle installed at
  //    another version (a skills pin that moved, a profile outliving the
  //    delivery that made it) is replaced. The startup check still owns the
  //    refusal; this step exists so that a home the user already has is not a
  //    reason for that refusal.
  const missingByProfile = new Map(plans.map((plan) => [plan.name, missingBundles(plan, members)]));
  const staleByProfile = new Map(plans.map((plan) => [plan.name, staleBundles(plan, members)]));
  const lockfileByProfile = new Map(
    plans.map((plan) => [plan.name, lockfileMismatches(plan, members)]),
  );
  const workOf = (plan) => ({
    missing: missingByProfile.get(plan.name),
    stale: staleByProfile.get(plan.name),
    locked: lockfileByProfile.get(plan.name),
  });
  const needsWork = (plan) => {
    const work = workOf(plan);
    return work.missing.length > 0 || work.stale.length > 0 || work.locked.length > 0;
  };
  const firstInstalls = plans.filter((plan) => !plan.installed);
  const needingInstall = plans.filter(needsWork);
  if (needingInstall.length > 0) {
    const launcher = findLauncher();
    if (launcher === undefined) {
      installFailed(
        'profiles/' +
          needingInstall.map((plan) => plan.name).join(', profiles/') +
          ' declare bundles that are not installed at the pinned version, and this run will not ' +
          're-implement the install without the dsh launcher',
      );
    }
    console.log(label + ' dsh launcher: ' + launcher.version + ' (' + launcher.display + ')');
  }
  let installActions = 0;
  for (const plan of plans) {
    const work = workOf(plan);
    const created = !plan.installed;
    if (!needsWork(plan)) {
      console.log(
        label +
          ' profiles/' +
          plan.name +
          ': ' +
          (created ? 'created' : 'already installed') +
          '; declared dependencies present at the pinned versions, no install run',
      );
      continue;
    }
    runProfileInstall(plan, work, home);
    const stillMissing = missingBundles(plan, members);
    if (stillMissing.length > 0) {
      installFailed(
        'profiles/' +
          plan.name +
          ': the install finished, but these declared bundles still do not resolve: ' +
          stillMissing.join(', '),
      );
    }
    const stillStale = staleBundles(plan, members);
    if (stillStale.length > 0) {
      installFailed(
        'profiles/' +
          plan.name +
          ': the install finished, but these declared bundles are still not at the ' +
          'version manifests/bundled.json pins: ' +
          stillStale
            .map((entry) => entry.bundle + ' ' + entry.installed + ' (pinned ' + entry.pinned + ')')
            .join(', '),
      );
    }
    // The lockfile is the third half of the same claim: an install that left it
    // recording an older pin has not finished, whatever it printed, because the
    // next install on this profile resolves from that file and puts the old
    // version back.
    const stillLocked = lockfileMismatches(plan, members);
    if (stillLocked.length > 0) {
      installFailed(
        'profiles/' +
          plan.name +
          ': the install finished, but the lockfile still records another version: ' +
          stillLocked
            .map(
              (entry) =>
                entry.bundle +
                ' ' +
                entry.locked +
                ' (the manifest asks for ' +
                entry.declared +
                ')',
            )
            .join(', '),
      );
    }
    installActions += 1;
    console.log(
      label +
        ' profiles/' +
        plan.name +
        ': ' +
        (created ? 'first install' : 'reconcile') +
        ' finished; every declared bundle resolves at the pinned version',
    );
  }

  // 4. Link the own bundles this tree carries; skip the ones it does not. The
  //    plan is taken again here, after step 3: an install rebuilds the profile's
  //    node_modules, so a decision read before it can name a path that no longer
  //    exists (or one the install just created). Step 0's plan is still the one
  //    that refuses a conflict before the first write.
  let linkActions = 0;
  let removedDangling = 0;
  const skipped = [];
  for (const plan of plans) {
    const buckets = { create: [], replace: [], present: [], other: [], removed: [], skip: [] };
    const links = ownMembers
      .filter((member) => member.profiles.includes(plan.name))
      .map((member) => planLink(plan.dir, member.bundle, ownPackages.get(member.bundle)));
    const conflicted = links.filter((link) => link.action === 'conflict');
    if (conflicted.length > 0) {
      abort(
        'a profile package path is occupied by something that is not that package, so the profile would look ' +
          'installed while resolving elsewhere:\n' +
          conflicted.map((link) => '  ' + link.path + ': ' + link.reason).join('\n'),
      );
    }
    for (const link of links) {
      switch (link.action) {
        case 'create':
        case 'replace': {
          if (link.action === 'replace') {
            // A link is unlinked; a copy of the package a profile installed from
            // somewhere else is a directory tree this run replaces with the
            // delivery's own link. `force` covers the path the install in step
            // 3 already removed or rebuilt.
            rmSync(link.path, { force: true, recursive: link.remove === 'tree' });
          }
          ensureDir(dirname(link.path));
          try {
            // An absolute target: a relative one would be resolved from the
            // directory's kernel-canonical path, which differs from its spelling
            // whenever the home sits under a symlinked root such as /tmp.
            symlinkSync(link.packageDir, link.path);
          } catch (error) {
            abort('cannot link ' + link.path + ': ' + error.message);
          }
          created.links.push(link.path);
          linkActions += 1;
          const resolved = realpathSync(link.path);
          if (resolved !== realpathSync(link.packageDir)) {
            abort('link ' + link.path + ' resolves to ' + resolved + ', not ' + link.packageDir);
          }
          buckets[link.action].push(link.bundle);
          break;
        }
        case 'remove-dangling':
          try {
            unlinkSync(link.path);
          } catch (error) {
            abort('cannot remove the dangling link ' + link.path + ': ' + error.message);
          }
          removedDangling += 1;
          buckets.removed.push(link.bundle);
          break;
        case 'present':
          buckets.present.push(link.bundle);
          break;
        case 'present-other':
          buckets.other.push(link.bundle);
          break;
        default:
          buckets.skip.push(link.bundle);
          skipped.push(link.bundle);
          break;
      }
    }
    const parts = [];
    if (buckets.create.length > 0) parts.push('linked [' + buckets.create.join(', ') + ']');
    if (buckets.replace.length > 0) parts.push('relinked [' + buckets.replace.join(', ') + ']');
    if (buckets.present.length > 0)
      parts.push('already linked [' + buckets.present.join(', ') + ']');
    if (buckets.other.length > 0)
      parts.push('resolvable elsewhere [' + buckets.other.join(', ') + ']');
    if (buckets.removed.length > 0)
      parts.push('removed a dangling link [' + buckets.removed.join(', ') + ']');
    if (buckets.skip.length > 0) parts.push(String(buckets.skip.length) + ' absent from this tree');
    console.log(
      label +
        ' profiles/' +
        plan.name +
        ': ' +
        (plan.installed ? 'installed' : 'created') +
        '; own bundles: ' +
        (parts.length === 0 ? 'none declared' : parts.join(', ')),
    );
  }

  if (skipped.length > 0) {
    console.log(
      label +
        ' own bundles this tree does not carry yet (skipped, not faked): ' +
        [...new Set(skipped)].join(', '),
    );
  }

  // The home is usable only when it now carries what the manifest declares, at
  // the version it pins — for the profile this run created and for the one an
  // earlier run left behind alike. Step 3 fails per profile; this is the one
  // reading over the finished home, so a bundle that survived a "successful"
  // install at the wrong version is still named instead of left for a start.
  const unpinned = [];
  for (const plan of plans) {
    for (const member of members) {
      if (member.origin !== 'third-party' || !member.profiles.includes(plan.name)) continue;
      const installed = installedVersionAt(plan, member.bundle);
      if (installed !== undefined && installed !== member.version) {
        unpinned.push(
          plan.name + '/' + member.bundle + ' ' + installed + ' (pinned ' + member.version + ')',
        );
      }
    }
  }
  if (unpinned.length > 0) {
    installFailed(
      'these declared bundles are still at another version after this run: ' + unpinned.join(', '),
    );
  }

  if (
    firstInstalls.length + linkActions + removedDangling + rewritten.length + installActions ===
    0
  ) {
    console.log(label + ' nothing changed: the home already matched manifests/bundled.json');
  }
  console.log(label + ' home usable: ' + home + ' (' + String(plans.length) + ' profiles)');
}

const argv = process.argv.slice(2);
let configuredHome;
for (let index = 0; index < argv.length; index += 1) {
  const argument = argv[index];
  if (argument !== '--home') {
    fail('unknown option ' + JSON.stringify(argument) + ' — accepted: --home DIR');
  }
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    fail('--home takes exactly one directory, got ' + JSON.stringify(value));
  }
  if (configuredHome !== undefined) {
    fail('--home given twice');
  }
  configuredHome = value;
  index += 1;
}

try {
  install(resolveHome(configuredHome));
} catch (error) {
  abort(error instanceof Error ? error.message : String(error));
}
