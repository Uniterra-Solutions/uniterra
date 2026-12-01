#!/usr/bin/env node
/**
 * Generate both bundled profiles from the bundled manifest.
 *
 * `manifests/bundled.json` is the single authority for which bundles are
 * bundled, at which version, for which profile and in which load order. A
 * profile is composed by app-boot from its `package.json` alone: `dsh.profile`
 * names the ordered bundle packages, and each bundle package supplies its own
 * `dsh.bundle.patch` plugin rows. This script writes those manifests:
 *
 *   profiles/uniterra/package.json  # the terminal entry
 *   profiles/desktop/package.json   # the desktop entry the Electron app boots
 *
 *   node scripts/build-bundled.mjs                    # regenerate both profiles
 *   node scripts/build-bundled.mjs --sync --home DIR  # also update an installed home
 *
 * Only a third-party bundle becomes a dependency: the out-of-tree package pnpm
 * installs into the profile, at the pinned version. A member the installation
 * carries (`origin: "installation"` — the base layer and the web surface) is
 * resolved from the installation, and an own bundle is resolved from the
 * profile's own `node_modules`, which `scripts/install-uniterra.mjs` fills with
 * a symlink to this tree's `packages/<bundle>` on every start; both stay out of
 * `dependencies`. That list is a surface we do not control — the plugin market's
 * Installed tab lists every dependency of a profile and offers to remove it — so
 * a bundled member must never be one.
 *
 * `--sync` reads the profiles already installed under DIR and rewrites their
 * bundle lists from the manifest: a bundle the manifest no longer carries is
 * removed, a bundle the user installed stays. What the previous run owned is
 * recorded in the profile manifest itself, under `uniterra.bundled` — a field
 * app-boot does not read — so a bundle of ours and a bundle of the user's
 * cannot be confused after an update. A `dependencies` entry on a member that
 * resolves without one is dropped as well, so a home written by an earlier
 * release loses the `file:` links it used to carry. A rerun on an unchanged
 * tree writes nothing. Each write goes through a per-run temporary file in the
 * target directory and a rename, so two `--sync` runs against the same home
 * never share a temporary and both land whole.
 *
 * Installing, starting and judging compatibility are not part of this script:
 * the build writes the list, the startup check judges it.
 *
 * See .plan/01-12-2026/bundled-vs-user-installed-plugins/tasks/T02-manifest.md.
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** How this generator names itself in the profiles it writes. */
const generatorEntry = 'scripts/build-bundled.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(repoRoot, 'manifests', 'bundled.json');
const profileRoot = join(repoRoot, 'profiles');
const profileManifestFilename = 'package.json';

/** The manifest format this script reads; a different number is a different schema. */
const schemaVersion = 2;

/** The version a workspace member pins: its own package.json carries the real one. */
const workspaceVersion = '0.0.0-workspace';

/** The pinned-version shape the manifest accepts; ranges, tags and protocols are rejected. */
const pinnedVersion = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** The base layer every profile starts from, carried by the installation, never by the profile. */
const baseBundle = '@deepseek-ai/dsh-base';

/** Fields a member may carry; anything else is a typo the manifest must not swallow. */
const memberFields = ['id', 'bundle', 'version', 'origin', 'source', 'order', 'profiles'];

/** Where a profile manifest records the bundle list this generator owns. */
const recordField = 'uniterra';

function fail(message) {
  console.error('[bundled] ' + message);
  process.exit(1);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value, where, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(where + ': "' + field + '" must be a non-empty string, got ' + JSON.stringify(value));
  }
  return value;
}

/**
 * Read one list of bundle package names, rejecting a value no profile could hold.
 * @param value - the parsed JSON value at `where`.
 * @param where - the file and field the value came from, for the failure message.
 * @param field - the field name, for the failure message.
 * @returns {string[]} the names, in file order.
 */
function requireBundleList(value, where, field) {
  if (!Array.isArray(value)) {
    fail(where + ': "' + field + '" must be a list of bundle package names, got ' + JSON.stringify(value));
  }
  const names = [];
  for (const [index, name] of value.entries()) {
    if (typeof name !== 'string' || name.trim() === '') {
      fail(where + ': "' + field + '[' + String(index) + ']" must be a non-empty string, got ' + JSON.stringify(name));
    }
    if (names.includes(name)) {
      fail(where + ': "' + field + '" names ' + JSON.stringify(name) + ' twice');
    }
    names.push(name);
  }
  return names;
}

/**
 * The members of one profile in load order, base layer first.
 * @param members - validated manifest members.
 * @param profileName - the profile whose members are selected.
 * @returns {object[]} the selected members, ascending by `order`.
 */
function membersOf(members, profileName) {
  return members
    .filter(member => member.profiles.includes(profileName))
    .sort((left, right) => left.order - right.order);
}

/**
 * Read and validate the manifest. Every failure names the entry that caused it
 * and happens before the first file is written, so a broken manifest leaves the
 * previous profiles in place. No field has a default: a missing field is a
 * broken manifest, not a manifest to guess at.
 * @returns {{ profiles: string[], startupCheck: string, members: object[] }}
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
  if (parsed.schemaVersion !== schemaVersion) {
    fail(
      'manifest "schemaVersion" must be ' + String(schemaVersion) +
        ', got ' + JSON.stringify(parsed.schemaVersion) +
        ' — this generator reads the bundle-list format only',
    );
  }

  const profiles = parsed.profiles;
  if (!Array.isArray(profiles) || profiles.length === 0) {
    fail('manifest "profiles" must be a non-empty list of profile names');
  }
  for (const [index, name] of profiles.entries()) {
    requireString(name, 'manifest profiles[' + String(index) + ']', 'name');
    if (profiles.indexOf(name) !== index) {
      fail('manifest profiles: duplicate profile name ' + JSON.stringify(name));
    }
  }

  const startupCheck = requireString(parsed.startupCheck, 'manifest', 'startupCheck');

  if (!Array.isArray(parsed.members) || parsed.members.length === 0) {
    fail('manifest "members" must be a non-empty list');
  }

  const seenIds = new Set();
  const seenBundles = new Map();
  const seenOrders = new Map();
  const members = [];

  for (const [index, entry] of parsed.members.entries()) {
    const at = 'manifest members[' + String(index) + ']';
    if (!isPlainObject(entry)) {
      fail(at + ' must be an object');
    }
    const id = requireString(entry.id, at, 'id');
    const where = 'manifest member ' + JSON.stringify(id);

    for (const field of Object.keys(entry)) {
      if (!memberFields.includes(field)) {
        fail(
          where + ': unknown field ' + JSON.stringify(field) +
            ' (accepted: ' + memberFields.join(', ') + ')',
        );
      }
    }
    for (const field of ['bundle', 'version', 'origin', 'order', 'profiles']) {
      if (!(field in entry)) {
        fail(where + ': missing field "' + field + '"');
      }
    }

    const bundle = requireString(entry.bundle, where, 'bundle');
    if (bundle !== bundle.trim()) {
      fail(where + ': "bundle" is a package name; leading or trailing whitespace cannot resolve, got ' + JSON.stringify(bundle));
    }
    const version = requireString(entry.version, where, 'version');
    const origin = requireString(entry.origin, where, 'origin');

    if (origin === 'own') {
      if (version !== workspaceVersion) {
        fail(
          where + ': an own member pins "' + workspaceVersion + '" (its own package.json carries the real version), got ' +
            JSON.stringify(version),
        );
      }
    } else if (origin === 'third-party' || origin === 'installation') {
      if (version === workspaceVersion) {
        fail(
          where + ': a ' + origin + ' member pins the published version it is installed at, not "' +
            workspaceVersion + '"',
        );
      }
      if (!pinnedVersion.test(version)) {
        fail(
          where + ': "version" must be one pinned version, got ' + JSON.stringify(version),
        );
      }
    } else {
      fail(
        where + ': "origin" must be "own", "third-party" or "installation", got ' + JSON.stringify(origin),
      );
    }

    if (origin === 'third-party') {
      const source = requireString(entry.source, where, 'source');
      if (!/^https:\/\/\S+$/.test(source)) {
        fail(where + ': "source" must be the https URL the pinned version is published from, got ' + JSON.stringify(source));
      }
    } else if ('source' in entry) {
      fail(
        where + ': "source" belongs to a third-party member; a member of origin "' + origin +
          '" is carried by the installation, not fetched',
      );
    }

    if (!Number.isInteger(entry.order)) {
      fail(where + ': "order" must be an integer, got ' + JSON.stringify(entry.order));
    }

    if (!Array.isArray(entry.profiles) || entry.profiles.length === 0) {
      fail(where + ': "profiles" must be a non-empty list of profile names');
    }
    const memberProfiles = [];
    for (const profileName of entry.profiles) {
      if (typeof profileName !== 'string' || !profiles.includes(profileName)) {
        fail(
          where + ': profile ' + JSON.stringify(profileName) +
            ' is not declared in "profiles" (' + profiles.join(', ') + ')',
        );
      }
      if (memberProfiles.includes(profileName)) {
        fail(where + ': duplicate profile ' + JSON.stringify(profileName));
      }
      memberProfiles.push(profileName);
    }

    if (seenIds.has(id)) {
      fail('manifest: duplicate member id ' + JSON.stringify(id));
    }
    if (seenBundles.has(bundle)) {
      fail(
        'manifest: duplicate bundle ' + JSON.stringify(bundle) +
          ' (members ' + JSON.stringify(seenBundles.get(bundle)) + ' and ' + JSON.stringify(id) + ')',
      );
    }
    if (seenOrders.has(entry.order)) {
      fail(
        'manifest: duplicate load order ' + String(entry.order) +
          ' (members ' + JSON.stringify(seenOrders.get(entry.order)) + ' and ' + JSON.stringify(id) + ')',
      );
    }
    seenIds.add(id);
    seenBundles.set(bundle, id);
    seenOrders.set(entry.order, id);

    members.push({ id, bundle, version, origin, order: entry.order, profiles: memberProfiles });
  }

  // The installation carries more than the base layer — the web surface is one
  // of its bundles too — so the base layer is identified by its package, not by
  // being the only installation member, and then checked for its carrier.
  const baseMembers = members.filter(member => member.bundle === baseBundle);
  if (baseMembers.length !== 1) {
    fail(
      'manifest: exactly one member must be ' + JSON.stringify(baseBundle) +
        ' (the installation base layer), got ' + String(baseMembers.length) +
        (baseMembers.length === 0 ? '' : ' (' + baseMembers.map(member => member.id).join(', ') + ')'),
    );
  }
  const base = baseMembers[0];
  if (base.origin !== 'installation') {
    fail(
      'manifest member ' + JSON.stringify(base.id) + ': ' + JSON.stringify(baseBundle) +
        ' is carried by the dsh installation, so its origin must be "installation", got ' +
        JSON.stringify(base.origin),
    );
  }

  const startup = members.find(member => member.id === startupCheck);
  if (startup === undefined) {
    fail('manifest: startupCheck ' + JSON.stringify(startupCheck) + ' names no member');
  }

  for (const profileName of profiles) {
    const ordered = membersOf(members, profileName);
    const where = 'profile ' + JSON.stringify(profileName);
    if (ordered.length === 0) {
      fail(where + ' has no bundled member — every declared profile needs at least one');
    }
    if (!base.profiles.includes(profileName)) {
      fail(where + ' does not list the base layer ' + JSON.stringify(base.id) + '; every profile starts from it');
    }
    if (ordered[0].id !== base.id) {
      fail(
        where + ': the base layer ' + JSON.stringify(base.id) + ' must be the first bundle, but ' +
          JSON.stringify(ordered[0].id) + ' is',
      );
    }
    if (!startup.profiles.includes(profileName)) {
      fail(
        where + ' does not list the startup check ' + JSON.stringify(startupCheck) +
          '; the check has to load before the bundles it judges',
      );
    }
    if (ordered[1].id !== startup.id) {
      fail(
        where + ': the startup check ' + JSON.stringify(startupCheck) +
          ' must be the first bundle after the base layer, but ' + JSON.stringify(ordered[1].id) + ' is',
      );
    }
  }

  return { profiles, startupCheck, members };
}

/**
 * The derived bundle list of one profile.
 * @param profileName - the profile to plan.
 * @param members - validated manifest members.
 * @returns {{
 *   name: string, bundles: string[],
 *   dependencies: { bundle: string, version: string }[], notDependencies: string[],
 * }} the ordered bundle names, the dependency spec of each third-party bundle
 *   the profile installs (its pinned version), and the names of the members
 *   that must hold no dependency entry: the installation carries those, and the
 *   installer links the own ones into the profile's `node_modules`.
 */
function planProfile(profileName, members) {
  const ordered = membersOf(members, profileName);
  return {
    name: profileName,
    bundles: ordered.map(member => member.bundle),
    dependencies: ordered
      .filter(member => member.origin === 'third-party')
      .map(member => ({ bundle: member.bundle, version: member.version })),
    notDependencies: ordered
      .filter(member => member.origin !== 'third-party')
      .map(member => member.bundle),
  };
}

/**
 * Render one profile manifest: the bundle list app-boot composes from, the
 * dependency specs (third-party pins only), and the record of which bundles
 * this generator owns.
 * @param plan - the derived plan of one profile.
 * @returns {string} the file text, 2-space JSON with a trailing newline.
 */
function renderProfile(plan) {
  const dependencies = {};
  for (const { bundle, version } of plan.dependencies) {
    dependencies[bundle] = version;
  }
  const manifest = {
    name: 'dsh-profile-' + plan.name,
    private: true,
    dependencies,
    dsh: { profile: { bundles: [...plan.bundles] } },
    [recordField]: { generatedBy: generatorEntry, bundled: [...plan.bundles] },
  };
  return JSON.stringify(manifest, undefined, 2) + '\n';
}

/** Write a file so a reader never sees a half-written manifest. */
function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  // Keep the mode of the file being replaced: dsh writes profile manifests 0600.
  const mode = existsSync(path) ? statSync(path).mode & 0o777 : undefined;
  // A per-run name in the target directory: concurrent writers must not share a
  // temporary, and a rename inside one directory is what makes the swap atomic.
  const temporary = path + '.' + String(process.pid) + '-' + randomUUID() + '.tmp';
  try {
    if (mode === undefined) {
      writeFileSync(temporary, text);
    } else {
      writeFileSync(temporary, text, { mode });
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Plan the update of one installed profile, reading it and computing the next
 * text without writing anything.
 * @param plan - the derived plan of the same profile name.
 * @param installedPath - the installed profile manifest to read.
 * @returns {{ absent: true, path: string } | {
 *   absent: false, path: string, text: string, changed: boolean,
 *   bundled: number, added: string[], removed: string[], keptUser: number,
 *   pruned: string[],
 * }} the pending write, or the fact that no profile is installed there.
 */
function planInstalled(plan, installedPath) {
  if (!existsSync(installedPath)) {
    return { absent: true, path: installedPath };
  }
  const text = readFileSync(installedPath, 'utf8');
  let installed;
  try {
    installed = JSON.parse(text);
  } catch (error) {
    fail('installed profile manifest is not valid JSON: ' + installedPath + ' (' + error.message + ')');
  }
  if (!isPlainObject(installed)) {
    fail('installed profile manifest must be a JSON object: ' + installedPath);
  }

  const previous = installed.dsh?.profile?.bundles === undefined
    ? []
    : requireBundleList(installed.dsh.profile.bundles, installedPath, 'dsh.profile.bundles');
  const recorded = installed[recordField]?.bundled === undefined
    ? []
    : requireBundleList(installed[recordField].bundled, installedPath, recordField + '.bundled');
  if (installed.dependencies !== undefined && !isPlainObject(installed.dependencies)) {
    fail('installed profile manifest "dependencies" must be an object: ' + installedPath);
  }

  const current = plan.bundles;
  const added = current.filter(name => !previous.includes(name));
  const removed = recorded.filter(name => !current.includes(name));
  const keptUser = previous.filter(name => !recorded.includes(name) && !current.includes(name));
  const dependencies = { ...installed.dependencies };
  // A member the installation carries or this tree carries must hold no entry:
  // an earlier release wrote own members as `file:` links, and that entry is
  // exactly what made our bundles removable from the plugin market.
  const pruned = plan.notDependencies.filter(name => dependencies[name] !== undefined);
  for (const name of removed) {
    delete dependencies[name];
  }
  for (const name of plan.notDependencies) {
    delete dependencies[name];
  }
  for (const { bundle, version } of plan.dependencies) {
    dependencies[bundle] = version;
  }
  const next = {
    ...installed,
    dependencies,
    dsh: { ...installed.dsh, profile: { ...installed.dsh?.profile, bundles: [...current, ...keptUser] } },
    [recordField]: { ...installed[recordField], generatedBy: generatorEntry, bundled: [...current] },
  };
  const nextText = JSON.stringify(next, undefined, 2) + '\n';
  return {
    absent: false,
    path: installedPath,
    text: nextText,
    changed: nextText !== text,
    bundled: current.length,
    added,
    removed,
    keptUser: keptUser.length,
    pruned,
  };
}

const argv = process.argv.slice(2);
const flags = new Set(argv.filter(argument => argument.startsWith('--')));
const values = argv.filter(argument => !argument.startsWith('--'));

for (const flag of flags) {
  if (flag !== '--sync' && flag !== '--home') {
    fail('unknown option ' + JSON.stringify(flag) + ' — accepted: --sync, --home DIR');
  }
}
const sync = flags.has('--sync');
if (sync !== flags.has('--home')) {
  fail('--sync and --home belong together: --sync --home DIR updates an installed Harness home');
}
if (values.length !== (sync ? 1 : 0)) {
  fail(
    sync
      ? '--home takes exactly one directory, got ' + JSON.stringify(values)
      : 'unexpected argument(s) ' + JSON.stringify(values),
  );
}
const installedHome = sync ? resolve(values[0]) : null;
if (installedHome !== null && !existsSync(installedHome)) {
  fail('--home directory does not exist: ' + installedHome);
}

const { profiles, members } = readManifest();
const plans = profiles.map(profileName => planProfile(profileName, members));
const installs = installedHome === null
  ? []
  : plans.map(plan => planInstalled(plan, join(installedHome, 'profiles', plan.name, profileManifestFilename)));

console.log(
  '[bundled] manifests/bundled.json: ' +
    String(members.length) +
    ' members, ' +
    String(profiles.length) +
    ' profiles (' + profiles.join(', ') + ')',
);

// Every profile and every installed copy is validated before the first write, so
// a broken input leaves the previous manifests in place rather than half replaced.
for (const plan of plans) {
  const path = join(profileRoot, plan.name, profileManifestFilename);
  const text = renderProfile(plan);
  const changed = !existsSync(path) || readFileSync(path, 'utf8') !== text;
  if (changed) {
    writeAtomic(path, text);
  }
  console.log(
    '[bundled] ' + path.slice(repoRoot.length + 1) + ': ' +
      (changed ? 'wrote' : 'unchanged,') + ' ' +
      String(plan.bundles.length) + ' bundles' +
      (plan.dependencies.length === 0
        ? ''
        : ', ' + String(plan.dependencies.length) + ' dependencies'),
  );
}

for (const install of installs) {
  if (install.absent) {
    console.log('[bundled] installed ' + install.path + ': absent, nothing to update');
    continue;
  }
  if (!install.changed) {
    console.log(
      '[bundled] installed ' + install.path + ': unchanged (' +
        String(install.bundled) + ' bundled, ' + String(install.keptUser) + ' user-installed kept)',
    );
    continue;
  }
  writeAtomic(install.path, install.text);
  console.log(
    '[bundled] installed ' + install.path + ': ' +
      String(install.bundled) + ' bundled' +
      (install.added.length === 0 ? '' : ', added [' + install.added.join(', ') + ']') +
      (install.removed.length === 0 ? '' : ', removed [' + install.removed.join(', ') + ']') +
      (install.pruned.length === 0 ? '' : ', pruned [' + install.pruned.join(', ') + ']') +
      ', ' + String(install.keptUser) + ' user-installed kept',
  );
}
