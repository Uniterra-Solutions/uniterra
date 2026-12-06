/**
 * Reading installed packages from disk.
 *
 * Presence and version are read from `package.json` files, and the patch files a
 * bundle declares are checked for existence on disk; no package is imported,
 * required, or executed. Resolution mirrors the host's own bundle
 * resolution: search the require paths of the installation anchor first, then
 * the profile directory, so an in-box bundle is always the copy the running
 * installation carries.
 */

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

/**
 * One read package manifest: a readable manifest (`ok`), no manifest at that
 * directory (`missing`), or a manifest that cannot be read or parsed
 * (`unreadable`, with the named reason).
 * @typedef {{ kind: 'ok', dir: string, path: string, manifest: Record<string, unknown> }
 *   | { kind: 'missing' }
 *   | { kind: 'unreadable', detail: string }} PackageRead
 */

/**
 * Locate a package directory through one anchor's require paths.
 * @param anchor - absolute path of a file inside the requiring package (its package.json).
 * @param packageName - the package name.
 * @returns the package directory, or undefined when this anchor cannot see it.
 */
function packageDirFromAnchor(anchor, packageName) {
  let searchPaths;
  try {
    searchPaths = createRequire(anchor).resolve.paths(packageName);
  } catch {
    return undefined;
  }
  if (searchPaths === null) return undefined;
  for (const searchPath of searchPaths) {
    const candidate = join(searchPath, packageName);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
  }
  return undefined;
}

/**
 * Locate a package directory through anchors in order.
 * @param packageName - the package name.
 * @param anchors - absolute manifest paths, highest precedence first; an absent anchor is skipped.
 * @returns the package directory, or undefined when no anchor can see it.
 */
export function resolvePackageDir(packageName, anchors) {
  for (const anchor of anchors) {
    if (anchor === undefined || !existsSync(anchor)) continue;
    const dir = packageDirFromAnchor(anchor, packageName);
    if (dir !== undefined) return dir;
  }
  return undefined;
}

/**
 * Read one package directory's manifest.
 * @param packageDir - the package directory.
 * @returns the read result; the manifest is validated only as a JSON object.
 */
export function readPackageManifest(packageDir) {
  const path = join(packageDir, 'package.json');
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'missing' };
    return { kind: 'unreadable', detail: `${path} cannot be read (${String(error)})` };
  }
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (error) {
    return { kind: 'unreadable', detail: `${path} is not valid JSON (${String(error)})` };
  }
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { kind: 'unreadable', detail: `${path} must hold a JSON object` };
  }
  return { kind: 'ok', dir: packageDir, path, manifest };
}

/**
 * The `dsh.bundle.patch` declaration of a manifest, as written.
 * @param manifest - a package manifest.
 * @returns the patch declaration, or undefined when the package declares no bundle.
 */
export function bundlePatchOf(manifest) {
  const bundle = manifest.dsh;
  if (bundle === null || typeof bundle !== 'object' || Array.isArray(bundle)) return undefined;
  const declaration = bundle.bundle;
  if (declaration === null || typeof declaration !== 'object' || Array.isArray(declaration))
    return undefined;
  return declaration.patch;
}

/**
 * The patch files a bundle declaration names, as written.
 *
 * The host accepts one path (`"patch": "./cordis.patch.yml"`) or an ordered list
 * of paths (`"patch": ["./cordis.patch.yml", "./presets/ptc.patch.yml"]`), and
 * resolves each one against the package directory
 * (`@deepseek-ai/dsh-app-boot`'s `bundlePatchPaths`). A declaration that is
 * neither a string nor a list of strings names no file this check could look
 * for, so it yields an empty list; `bundlePatchOf` still reports the declaration
 * itself, which is what separates "not a bundle" from "a bundle whose patch is
 * unusable".
 * @param manifest - a package manifest.
 * @returns the package-relative patch paths, or undefined when the package declares no bundle.
 */
export function bundlePatchFilesOf(manifest) {
  const patch = bundlePatchOf(manifest);
  if (patch === undefined) return undefined;
  if (typeof patch === 'string') return [patch];
  if (Array.isArray(patch) && patch.every((file) => typeof file === 'string')) return [...patch];
  return [];
}

/**
 * The manifest's own version string.
 * @param manifest - a package manifest.
 * @returns the version, or undefined when it is absent or not a string.
 */
export function versionOf(manifest) {
  return typeof manifest.version === 'string' && manifest.version.trim() !== ''
    ? manifest.version
    : undefined;
}
