/**
 * The machine: a Harness home with one profile whose plugin set the sample
 * describes, prepared through the app's own install path and then varied.
 *
 * The home is always made by `scripts/install-uniterra.mjs` — the same entry
 * point `uniterra` and the first run use — so the bench does not re-implement
 * home setup: the installer seeds both profiles from the generated manifests,
 * syncs each installed bundle list with `manifests/bundled.json`, and links the
 * own bundles this tree carries.
 *
 * On top of that home the bench places the members the sample names. The only
 * profile fields it writes are the two an installation writes: `dependencies`
 * (a plugin is on the machine) and `dsh.profile.bundles` (it is selected). It
 * never writes `uniterra.startupCheck` — a plugin's disabled state is produced by
 * really booting the app and is read back afterwards.
 */

import { spawnSync } from 'node:child_process';
import { installerPath } from './bundled-manifest.mjs';
import { fault } from './fault.mjs';
import {
  profileDir,
  profileManifestPath,
  readDependencies,
  readProfileManifest,
  selectBundles,
  selectedBundles,
  writeDependencies,
  writeProfileManifest,
} from './profile-manifest.mjs';
import { placeMember, removeMember } from './placement.mjs';

/** How much installer output one step keeps in the result. */
const installerOutputLimit = 4000;

/**
 * The last characters of a command's output, so a long installer run stays
 * readable in a sample result without losing what failed at the end.
 * @param text - the captured output.
 * @returns at most `installerOutputLimit` characters, from the end.
 */
function tail(text) {
  const trimmed = String(text ?? '').trimEnd();
  return trimmed.length <= installerOutputLimit ? trimmed : '…' + trimmed.slice(-installerOutputLimit);
}

/**
 * Make a home usable through the app's own install path.
 * @param home - the absolute Harness home.
 * @param steps - the sample's step log to append to.
 * @throws {import('./fault.mjs').BenchFault} when the installer cannot make the home usable:
 *   that is the bench failing to prepare a machine, not the application failing.
 */
export function installHome(home, steps) {
  const result = spawnSync(process.execPath, [installerPath, '--home', home], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, DSH_HOME: home },
  });
  const detail = {
    command: process.execPath + ' ' + installerPath + ' --home ' + home,
    exitCode: result.status,
    signal: result.signal,
    output: tail(String(result.stdout ?? '') + String(result.stderr ?? '')),
  };
  steps.push({ kind: 'install', detail: 'scripts/install-uniterra.mjs --home ' + home, ...detail });
  if (result.error !== undefined) {
    throw fault('machine-not-prepared', 'the app\'s installer could not be run, so no machine was made: ' + result.error.message, detail);
  }
  if (result.status !== 0) {
    throw fault(
      'machine-not-prepared',
      'the app\'s installer failed (exit ' + String(result.status) + '), so the machine cannot be used: ' +
        'scripts/install-uniterra.mjs --home ' + home,
      detail,
    );
  }
}

/**
 * Place one complete machine state on the home: every declared member of the
 * profile at the version the sample names (or absent), every user-installed
 * plugin, and the profile's selection.
 *
 * A user-installed plugin the state does not name is uninstalled: its package
 * path, its dependency and its selection are removed, the way a user removal
 * leaves the machine. The check's record is not touched; the next boot rebuilds
 * it from the machine.
 * @param options - the machine and the state to place.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @param options.state - the normalised state (`{ members, user }`).
 * @param options.phase - `A` or `B`, for the result.
 * @param steps - the sample's step log to append to.
 * @returns {{ phase: string, members: object[], selected: string[] }} what the machine holds.
 */
export function placeState({ home, profile, state, phase }, steps) {
  const dir = profileDir(home, profile);
  const path = profileManifestPath(home, profile);
  const manifest = readProfileManifest(path);
  const dependencies = readDependencies(manifest);
  const named = new Set([...state.members.map(member => member.bundle), ...state.user.map(member => member.bundle)]);

  for (const name of Object.keys(dependencies)) {
    if (named.has(name)) continue;
    const removedPath = removeMember(dir, name);
    delete dependencies[name];
    steps.push({
      kind: 'place',
      detail: (removedPath ? 'uninstalled ' : 'forgot ') + name + ': the state does not name it',
    });
  }
  for (const member of state.user) {
    dependencies[member.bundle] = member.version;
  }

  const placements = state.members.map(member => placeMember(dir, member));
  for (const member of state.user) {
    placements.push(placeMember(dir, member));
  }

  const selected = [];
  for (const member of [...state.members, ...state.user]) {
    if (member.composed) selected.push(member.bundle);
  }
  selectBundles(manifest, selected);
  writeDependencies(manifest, dependencies);
  writeProfileManifest(path, manifest);

  steps.push({
    kind: 'place',
    detail: 'state ' + phase + ': ' + String(placements.filter(entry => entry.present).length) + ' member(s) on the machine, ' +
      String(placements.filter(entry => !entry.present).length) + ' absent, ' + String(selected.length) + ' selected',
  });
  return { phase, members: placements, selected };
}

/**
 * Move the machine to a second state, then optionally run the app's own install
 * phase — what an update does to a home: the generated bundle list is synced in,
 * a member the manifest no longer carries leaves, a user-installed plugin stays.
 * @param options - the machine and the advance.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @param options.advance - the normalised advance (`{ set, install }`).
 * @param steps - the sample's step log to append to.
 * @returns {{ phase: string, members: object[], selected: string[] } | null} the second
 *   state when the advance names one, else `null`.
 */
export function advanceMachine({ home, profile, advance }, steps) {
  let placed = null;
  if (advance.set !== null) {
    placed = placeState({ home, profile, state: advance.set, phase: 'B' }, steps);
  }
  if (advance.install) {
    installHome(home, steps);
  }
  return placed;
}

/**
 * Do what the user does with a disabled plugin: keep it, or remove it.
 *
 * Keeping writes nothing — that is the whole of the decision, and the state the
 * boot already persisted stands. Removing is the user's own removal: the package
 * leaves the machine and its dependency and selection are dropped. The check's
 * record is not touched; the next boot rebuilds it, which is where the result of
 * this action becomes observable.
 * @param options - the machine and the action.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @param options.userAction - `{ bundle, do }`.
 * @param steps - the sample's step log to append to.
 * @returns {{ bundle: string, do: string, writes: string[] }} what the action wrote.
 */
export function performUserAction({ home, profile, userAction }, steps) {
  const dir = profileDir(home, profile);
  const path = profileManifestPath(home, profile);
  if (userAction.do === 'keep') {
    steps.push({ kind: 'user-action', detail: 'kept ' + userAction.bundle + ': nothing is written' });
    return { bundle: userAction.bundle, do: 'keep', writes: [] };
  }
  const manifest = readProfileManifest(path);
  const dependencies = readDependencies(manifest);
  removeMember(dir, userAction.bundle);
  delete dependencies[userAction.bundle];
  writeDependencies(manifest, dependencies);
  selectBundles(manifest, selectedBundles(manifest).filter(name => name !== userAction.bundle));
  writeProfileManifest(path, manifest);
  const writes = [
    'node_modules/' + userAction.bundle,
    'dependencies.' + userAction.bundle,
    'dsh.profile.bundles',
  ];
  steps.push({ kind: 'user-action', detail: 'removed ' + userAction.bundle + ': ' + writes.join(', ') + '; the state record is left for the next boot to rebuild' });
  return { bundle: userAction.bundle, do: 'remove', writes };
}
