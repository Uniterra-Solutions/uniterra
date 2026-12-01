#!/usr/bin/env node
/**
 * Generate the bundled profiles from the bundled manifest.
 *
 * `manifests/bundled.json` is the single authority for which plugins are
 * bundled, at which version, for which profile and in which load order. This
 * script is the only writer of the derived plugin lists:
 *
 *   profiles/uniterra/cordis.patch.yml          # the terminal entry
 *   profiles/uniterra-desktop/cordis.patch.yml  # the desktop entry
 *
 *   node scripts/build-bundled.mjs                    # regenerate both profiles
 *   node scripts/build-bundled.mjs --sync --home DIR  # also update an installed home
 *
 * `--sync` reads the profiles already installed under DIR and removes the
 * bundled rows the manifest no longer owns. Nothing outside the managed block
 * is touched, so plugins the user installed keep their rows.
 *
 * Installing, starting and judging compatibility are not part of this script:
 * the build writes the list, the startup check judges it.
 *
 * See .plan/01-12-2026/bundled-vs-user-installed-plugins/tasks/T02-manifest.md.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(repoRoot, 'manifests', 'bundled.json');
const profileRoot = join(repoRoot, 'profiles');
const patchFilename = 'cordis.patch.yml';

/** The sentinel for a workspace member: its own package.json carries the real version. */
const workspaceVersion = '0.0.0-workspace';

/** The pinned-version shape the manifest accepts; ranges and tags are rejected. */
const pinnedVersion = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Delimiters of the region this script owns inside a profile patch file. */
const blockBegin = '# bundled:begin';
const blockEnd = '# bundled:end';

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
 * Read and validate the manifest, or stop on the first entry that is not
 * usable. No field has a default: a missing field is a broken manifest, not a
 * manifest to guess at.
 * @returns {{ profileNames: string[], startupCheck: string, members: object[] }}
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

  const profileNames = parsed.profiles;
  if (!Array.isArray(profileNames) || profileNames.length === 0) {
    fail('manifest "profiles" must be a non-empty list of profile names');
  }
  for (const [index, name] of profileNames.entries()) {
    requireString(name, 'manifest profiles[' + String(index) + ']', 'name');
    if (profileNames.indexOf(name) !== index) {
      fail('manifest profiles: duplicate profile name ' + JSON.stringify(name));
    }
  }

  const startupCheck = requireString(parsed.startupCheck, 'manifest', 'startupCheck');

  if (!Array.isArray(parsed.members) || parsed.members.length === 0) {
    fail('manifest "members" must be a non-empty list');
  }

  const seenIds = new Set();
  const seenNames = new Set();
  const seenOrders = new Set();
  const members = [];

  for (const [index, entry] of parsed.members.entries()) {
    if (!isPlainObject(entry)) {
      fail('manifest members[' + String(index) + '] must be an object');
    }
    const id = requireString(entry.id, 'manifest members[' + String(index) + ']', 'id');
    const where = 'manifest member ' + JSON.stringify(id);

    for (const field of ['id', 'name', 'version', 'origin', 'order', 'profiles']) {
      if (!(field in entry)) {
        fail(where + ': missing field "' + field + '"');
      }
    }

    const name = requireString(entry.name, where, 'name');
    const version = requireString(entry.version, where, 'version');
    if (version !== workspaceVersion && !pinnedVersion.test(version)) {
      fail(
        where +
          ': "version" must be a pinned version or "' +
          workspaceVersion +
          '", got ' +
          JSON.stringify(version),
      );
    }

    const origin = requireString(entry.origin, where, 'origin');
    if (origin !== 'own' && origin !== 'third-party') {
      fail(where + ': "origin" must be "own" or "third-party", got ' + JSON.stringify(origin));
    }
    if (origin === 'third-party') {
      if (version === workspaceVersion) {
        fail(where + ': a third-party member must pin a published version, not "' + workspaceVersion + '"');
      }
      const source = requireString(entry.source, where, 'source');
      if (!/^https:\/\//.test(source)) {
        fail(where + ': "source" must be the https URL the pinned version came from');
      }
    }

    if (!Number.isInteger(entry.order)) {
      fail(where + ': "order" must be an integer, got ' + JSON.stringify(entry.order));
    }
    const order = entry.order;

    if (!Array.isArray(entry.profiles) || entry.profiles.length === 0) {
      fail(where + ': "profiles" must be a non-empty list of profile names');
    }
    const memberProfiles = [];
    for (const profileName of entry.profiles) {
      if (typeof profileName !== 'string' || !profileNames.includes(profileName)) {
        fail(
          where +
            ': profile ' +
            JSON.stringify(profileName) +
            ' is not declared in "profiles" (' +
            profileNames.join(', ') +
            ')',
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
    if (seenNames.has(name)) {
      fail('manifest: duplicate member name ' + JSON.stringify(name));
    }
    if (seenOrders.has(order)) {
      fail('manifest: duplicate load order ' + String(order) + ' (member ' + JSON.stringify(id) + ')');
    }
    seenIds.add(id);
    seenNames.add(name);
    seenOrders.add(order);

    members.push({ id, name, version, origin, order, profiles: memberProfiles });
  }

  const startup = members.find(member => member.id === startupCheck);
  if (startup === undefined) {
    fail('manifest: startupCheck ' + JSON.stringify(startupCheck) + ' names no member');
  }
  const lowest = members.reduce(
    (low, member) => (member.order < low.order ? member : low),
    members[0],
  );
  if (lowest.id !== startupCheck) {
    fail(
      'manifest: the startup check must carry the lowest load order, but ' +
        JSON.stringify(lowest.id) +
        ' does',
    );
  }

  return { profileNames, startupCheck, members };
}

/** One YAML scalar holding a package name; single-quoted, quote-escaped. */
function yamlString(value) {
  return "'" + value.replaceAll("'", "''") + "'";
}

/**
 * Render the managed block for one profile: one `insert` list whose rows are
 * the profile's bundled members, ordered by the manifest's load order.
 * @param {object[]} rows
 */
function renderBlock(rows) {
  const lines = [blockBegin, '- insert:'];
  for (const row of rows) {
    lines.push('    - id: ' + row.id);
    lines.push('      name: ' + yamlString(row.name));
  }
  lines.push(blockEnd);
  return lines.join('\n') + '\n';
}

/** The file header of a freshly generated profile patch. */
function renderHeader(profileName) {
  return (
    '# Generated by scripts/build-bundled.mjs — do not edit this file.\n' +
    '#\n' +
    '# The bundled plugin list of the ' +
    profileName +
    ' profile, in the load order\n' +
    '# manifests/bundled.json declares. That manifest is the single authority for\n' +
    '# which plugins are bundled and at which version; this file is derived from it.\n' +
    '# Add or remove a bundled plugin there, then run `node scripts/build-bundled.mjs`.\n' +
    '#\n' +
    '# The block between the markers belongs to the generator. Rebuilding this file\n' +
    '# replaces it whole; when an installed copy is updated with --sync, every row\n' +
    '# outside the block is kept as it is.\n'
  );
}

/**
 * Find the managed block in an existing patch file.
 * @param {string} text
 * @returns {{ head: string, tail: string, names: string[] } | null} null when the
 *   file carries no managed block yet.
 */
function readBlock(text) {
  const lines = text.split('\n');
  const beginIndex = lines.findIndex(line => line.trim() === blockBegin);
  const endIndex = lines.findIndex(line => line.trim() === blockEnd);
  if (beginIndex === -1 && endIndex === -1) {
    return null;
  }
  if (beginIndex === -1 || endIndex === -1 || endIndex < beginIndex) {
    fail('a profile patch carries half a managed block (' + blockBegin + ' / ' + blockEnd + ')');
  }
  const names = [];
  for (const line of lines.slice(beginIndex + 1, endIndex)) {
    const match = /^\s+name:\s*'(.*)'\s*$/.exec(line);
    if (match !== null) {
      names.push(match[1].replaceAll("''", "'"));
    }
  }
  return {
    head: lines.slice(0, beginIndex).join('\n') + (beginIndex === 0 ? '' : '\n'),
    tail: lines.slice(endIndex + 1).join('\n'),
    names,
  };
}

/** Write a file so a reader never sees a half-written patch. */
function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = path + '.tmp';
  writeFileSync(temporary, text);
  renameSync(temporary, path);
}

/**
 * Write one profile's plugin list, or update an installed copy in place.
 * @param {string} profileName
 * @param {object[]} rows
 * @param {string | null} installedHome
 */
function writeProfile(profileName, rows, installedHome) {
  const block = renderBlock(rows);
  const header = renderHeader(profileName);
  const repoPath = join(profileRoot, profileName, patchFilename);
  const written = header + block;
  writeAtomic(repoPath, written);
  console.log(
    '[bundled] profiles/' + profileName + '/' + patchFilename + ': ' + String(rows.length) + ' rows',
  );

  if (installedHome === null) {
    return;
  }

  const installedPath = join(installedHome, 'profiles', profileName, patchFilename);
  if (!existsSync(installedPath)) {
    console.log('[bundled] installed ' + installedPath + ': absent, nothing to update');
    return;
  }

  const existing = readFileSync(installedPath, 'utf8');
  const previous = readBlock(existing);
  const currentNames = new Set(rows.map(row => row.name));
  const removed = [];
  const kept = [];
  for (const name of previous === null ? [] : previous.names) {
    if (currentNames.has(name)) {
      kept.push(name);
    } else {
      removed.push(name);
    }
  }

  const next =
    previous === null
      ? written + (existing.startsWith('\n') || existing === '' ? '' : '\n') + existing
      : previous.head + block + previous.tail;
  writeAtomic(installedPath, next);

  console.log(
    '[bundled] installed ' +
      installedPath +
      ': kept ' +
      String(kept.length) +
      ' bundled row(s), removed ' +
      String(removed.length) +
      ' stale bundled row(s)' +
      (removed.length === 0 ? '' : ' [' + removed.join(', ') + ']') +
      (previous === null
        ? ', every existing row kept (the file carried no managed block)'
        : ', rows outside the managed block untouched'),
  );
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

const { profileNames, members } = readManifest();
console.log(
  '[bundled] ' +
    'manifests/bundled.json: ' +
    String(members.length) +
    ' members, ' +
    String(profileNames.length) +
    ' profiles (' +
    profileNames.join(', ') +
    ')',
);

const planned = profileNames.map(profileName => ({
  profileName,
  rows: members
    .filter(member => member.profiles.includes(profileName))
    .sort((left, right) => left.order - right.order),
}));
// Every profile is checked before the first file is written, so a broken
// manifest leaves the previous plugin lists in place rather than half replaced.
for (const { profileName, rows } of planned) {
  if (rows.length === 0) {
    fail(
      'profile ' +
        JSON.stringify(profileName) +
        ' has no bundled member — every declared profile needs at least one',
    );
  }
}
for (const { profileName, rows } of planned) {
  writeProfile(profileName, rows, installedHome);
}
