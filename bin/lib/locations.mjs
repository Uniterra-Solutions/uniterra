/**
 * Where this product puts things, and what each place is for.
 *
 * One list, in one place, because the total the user is shown has to equal the
 * sum of this list and nothing else (I1). A surface that adds a location of its
 * own produces a total that is plausible and wrong.
 *
 * Every location is one of five kinds, and the kind is what makes the
 * "in use" / "reclaimable" split honest:
 *
 *   in-use          deleting it breaks the running product (D1: the application
 *                   bundle is here, and is never offered for removal);
 *   rebuildable     build output; rebuilt without a network;
 *   download-cache  fetched once; fetched again on the next build;
 *   archive         the delivery archive; never used after it is unpacked;
 *   trash           a tree already marked for removal.
 *
 * The list is bound to a home and a source root at call time, because both are
 * overridable (`DSH_HOME`, `UNITERRA_SOURCE_DIR`) and a reading that silently
 * measured the wrong home would be worse than a reading that failed.
 */

import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { sourceRootOf } from './paths.mjs';

/** The version-tree directory prefix a tree is renamed to before it is removed. */
export const TRASH_PREFIX = '.trash-';

/** The build output a packaging run leaves inside a delivered tree. */
const DESKTOP_BUILD = join('vendor', 'dsh-harness', 'apps', 'desktop', '.desktop-build');

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   path: string,
 *   kind: 'in-use' | 'rebuildable' | 'download-cache' | 'archive' | 'trash',
 *   detail?: string,
 *   excludes?: string[],
 * }} Location
 */

/**
 * The source root this run uses: the same resolution the installer uses, so the
 * record and the installer never disagree about where the trees are.
 * @param {Record<string, string>} env - the environment.
 * @returns {string} the absolute directory.
 */
export function sourceRootFor(env) {
  return sourceRootOf(env);
}

/**
 * The version trees a source root currently holds, split into the live ones and
 * the ones already marked as trash.
 * @param {string} sourceRoot - the source root.
 * @returns {{versions: {version: string, path: string}[], trash: {name: string, path: string}[]}} what is there.
 */
export function treesOf(sourceRoot) {
  let names;
  try {
    names = readdirSync(sourceRoot);
  } catch {
    return { versions: [], trash: [] };
  }
  const versions = [];
  const trash = [];
  for (const name of names) {
    const path = join(sourceRoot, name);
    if (name.startsWith(TRASH_PREFIX)) {
      trash.push({ name, path });
      continue;
    }
    if (name.startsWith('.')) continue;
    if (!existsSync(join(path, 'packages', 'uniterra', 'package.json'))) continue;
    versions.push({ version: name, path });
  }
  return { versions, trash };
}

/**
 * The build output inside one delivered tree, which is the largest reclaimable
 * thing this product leaves behind.
 * @param {string} treePath - a version tree.
 * @returns {Location[]} the build output's locations.
 */
function buildOutputOf(treePath, version) {
  const base = join(treePath, DESKTOP_BUILD);
  return [
    {
      id: `build-output/${version}`,
      label: 'Build output',
      path: join(base, 'targets'),
      kind: 'rebuildable',
      detail: 'rebuilt on the next package build, about 2.5 minutes, no download',
    },
    {
      id: `package-store/${version}`,
      label: 'Package cache',
      path: join(base, 'pnpm-store'),
      kind: 'download-cache',
      detail: 'about 803 MB fetched again on the next build',
    },
    {
      id: `download-cache/${version}`,
      label: 'Download cache',
      path: join(base, 'downloads'),
      kind: 'download-cache',
      detail: 'about 234 MB fetched again on the next build',
    },
  ];
}

/**
 * Every location this product owns on this machine.
 *
 * The order is the order the overview presents: what is in use first, then what
 * can be reclaimed, then what was already marked for removal.
 * @param {{home: string, env: Record<string, string>, userHome: string, applicationPath?: string}} options - the facts that bound the list.
 * @returns {Location[]} the locations.
 */
export function boundLocationsOf({ home, env, userHome, applicationPath }) {
  const sourceRoot = sourceRootFor(env);
  const locations = [];

  // The application the user opens every day (D1): in use, never offered.
  const app = applicationPath ?? join(userHome, 'Applications', 'uniterra.app');
  locations.push({
    id: 'application',
    label: 'Application',
    path: app,
    kind: 'in-use',
    detail: 'the app you open; uninstall removes it, nothing in this view does',
  });

  // The running version's environment and the user's own data.
  locations.push(
    { id: 'runtime', label: 'Runtime', path: join(home, 'runtime'), kind: 'in-use' },
    { id: 'electron', label: 'Electron', path: join(home, 'electron'), kind: 'in-use' },
    {
      id: 'profiles',
      label: 'Settings and data',
      path: join(home, 'profiles'),
      kind: 'in-use',
      detail: 'your conversations, plugins and settings; about 950 MB of it is rebuildable',
    },
    { id: 'sessions', label: 'Conversations', path: join(home, 'sessions'), kind: 'in-use' },
    { id: 'storages', label: 'Storages', path: join(home, 'storages'), kind: 'in-use' },
  );

  // The delivered trees: each version's build output, then each version itself.
  const { versions, trash } = treesOf(sourceRoot);
  // A tree is counted as two disjoint pieces, never as a tree plus the pieces
  // inside it: the build output that can be reclaimed, and everything else in
  // the tree, which is what an install actually is. Counting the whole tree and
  // its build output would report the same bytes twice and make the total larger
  // than the disk (I1, REQ-F-F2-2).
  for (const tree of versions) {
    const output = buildOutputOf(tree.path, tree.version);
    for (const location of output) locations.push(location);
    locations.push({
      id: `tree/${tree.version}`,
      label: `Source ${tree.version}`,
      path: tree.path,
      kind: 'in-use',
      // The reclaimable pieces are counted on their own, so this entry counts
      // everything except them.
      excludes: output.map((location) => location.path),
      detail: 'a delivered version; the retention rule removes the ones that are no longer in use',
    });
  }

  // The delivery archive beside the trees (K10): never used after unpacking.
  for (const tree of versions) {
    const archive = join(sourceRoot, `uniterra-${tree.version}.tar.gz`);
    if (!existsSync(archive)) continue;
    locations.push({
      id: `archive/${tree.version}`,
      label: `Install archive ${tree.version}`,
      path: archive,
      kind: 'archive',
      detail: 'never used after it was unpacked',
    });
  }
  // The bounded cache an unpacked archive is parked in (REQ-F-F1-5): one place,
  // one size, instead of an extra file beside every version.
  const archiveCache = join(sourceRoot, '.archives');
  if (existsSync(archiveCache)) {
    locations.push({
      id: 'archive-cache',
      label: 'Install archives',
      path: archiveCache,
      kind: 'archive',
      detail: 'kept only so a reinstall of the same version need not download it again',
    });
  }

  // Trees already renamed for removal, which belong to no version (F5).
  for (const entry of trash) {
    locations.push({
      id: `trash/${entry.name}`,
      label: `Removal in progress ${entry.name.slice(TRASH_PREFIX.length)}`,
      path: entry.path,
      kind: 'trash',
      detail:
        'already marked for removal; an interrupted removal is finished on the next maintenance',
    });
  }
  return locations;
}

/**
 * The locations whose bytes this product should count, in the order it presents
 * them, resolved from an environment and a home.
 * @param {object} options - the binding facts.
 * @returns {string[]} the absolute paths, for the footnote a user reconciles against.
 */
export function coveredPathsOf({ home, env, userHome }) {
  return boundLocationsOf({ home, env, userHome })
    .filter((location) => location.kind !== 'trash')
    .map((location) => resolve(location.path));
}
