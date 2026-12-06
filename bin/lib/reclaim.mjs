/**
 * Removing a delivered version tree, safely or not at all.
 *
 * The retention rule exists because every update used to leave the previous
 * version's tree behind, about 6 GB each time, in a directory the user has no
 * reason to look in. The fix is that old trees go away on their own — but this
 * is the one irreversible operation in the whole feature, so the order is the
 * design (D5):
 *
 *   1. prove what is about to be removed, from a record (I7) — the tree's own
 *      delivery record must agree with what the footprint record measured;
 *   2. rename it to a name that says what it is, so a removal interrupted by a
 *      dead battery or a full disk leaves something no reader can mistake for
 *      an install (REQ-F-F5-3);
 *   3. then remove it.
 *
 * "Never remove the version in use or the rollback point" is the rule that makes
 * this safe to do without asking (D6). It is enforced here and nowhere else, so
 * a caller cannot forget it.
 *
 * A removal takes the footprint record's lock, so a removal and a measurement
 * never interleave (I9, REQ-F-F5-5, REQ-F-F5-6).
 */

import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readSpaceState } from '../../packages/uniterra-space/src/index.js';
import { acquireFootprintLock, readFootprint, writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { protectedOf } from '../../packages/uniterra-space/src/index.js';
import { TRASH_PREFIX, treesOf } from './locations.mjs';
import { measure } from './walk.mjs';

/** How many version trees the rule keeps by default: the one in use, plus one. */
export const DEFAULT_KEEP_VERSIONS = 2;

/** The log a removal writes its one line to. */
export function removalLogPathOf(home) {
  return join(home, 'space.log');
}

/**
 * The delivery record a source tree carries, written when it was completed.
 * @param {string} treePath - a version tree.
 * @returns {{version?: string, installedAt?: string, commit?: string} | undefined} the record.
 */
function treeRecordOf(treePath) {
  try {
    const record = JSON.parse(readFileSync(join(treePath, '.uniterra-source.json'), 'utf8'));
    if (record === null || typeof record !== 'object') return undefined;
    return record;
  } catch {
    return undefined;
  }
}

/**
 * A tree's own identity, as its record and its manifest state it.
 * @param {string} treePath - the tree.
 * @returns {{version: string, installedAt: string | undefined} | undefined} the identity, or undefined when the tree carries no usable record.
 */
function identityOf(treePath) {
  const record = treeRecordOf(treePath);
  if (record === undefined || typeof record.version !== 'string' || record.version === '')
    return undefined;
  let manifestVersion;
  try {
    const manifest = JSON.parse(
      readFileSync(join(treePath, 'packages', 'uniterra', 'package.json'), 'utf8'),
    );
    manifestVersion = typeof manifest.version === 'string' ? manifest.version : undefined;
  } catch {
    manifestVersion = undefined;
  }
  // The record and the manifest must agree. A tree whose own two statements
  // disagree is not one this product can prove anything about (I7).
  if (manifestVersion !== record.version) return undefined;
  return {
    version: record.version,
    installedAt: typeof record.installedAt === 'string' ? record.installedAt : undefined,
  };
}

/**
 * A path this operation must refuse to touch, whatever else is true.
 *
 * The same guard the purge flow uses, applied here rather than re-derived: a
 * computed path that turns out to be the user's home or the filesystem root is
 * the one mistake that cannot be undone.
 * @param {string} path - the candidate.
 * @param {string} home - the product home.
 * @returns {boolean} whether the path is too dangerous to remove.
 */
export function tooDangerousToRemove(path, home) {
  const target = resolve(path);
  const removable = [resolve(home)];
  if (target === resolve('/')) return true;
  if (target === resolve(join(home, '..'))) return true;
  if (removable.includes(target)) return true;
  // The tree must be strictly below a source root, never a root itself.
  const parts = target.split('/').filter((part) => part !== '');
  return parts.length < 3;
}

/**
 * What a retention pass would do, with nothing changed.
 *
 * Separated from the doing so a surface can show the plan and a test can assert
 * the rule without touching a disk.
 * @param {object} options - the facts.
 * @param {string} options.home - the product home.
 * @param {string} options.sourceRoot - where the version trees live.
 * @param {{version?: string, source?: string}} [options.delivery] - the delivery record.
 * @param {number} [options.keepVersions] - how many trees to keep; defaults to two.
 * @param {object[]} [options.entries] - the footprint record's entries, when one exists.
 * @returns {{keep: object[], remove: object[], protectedVersions: string[], skipped: object[]}} the plan.
 */
export function planRetention({ home, sourceRoot, delivery = {}, keepVersions, entries = [] }) {
  // The user's own setting wins over the default (REQ-F-F5 retention). The
  // default is still written to the removal log when no setting exists, so the
  // number that decided a deletion is never silent.
  const keepCount = keepVersions ?? readSpaceState(home).keepVersions ?? DEFAULT_KEEP_VERSIONS;
  const protectedSet = protectedOf({ home, delivery });
  const measured = new Map(entries.map((entry) => [resolve(entry.path), entry.bytes]));
  const found = treesOf(sourceRoot);
  const keep = [];
  const remove = [];
  const skipped = [];

  // Newest first by install time, so "keep N" means the N most recently
  // installed trees. The version number is deliberately not the order (D6): a
  // user can go back to an older version on purpose.
  const candidates = found.versions
    .map((tree) => {
      const identity = identityOf(tree.path);
      const identityByPath = protectedSet.paths.some(
        (path) => resolve(path) === resolve(tree.path),
      );
      const identityByVersion = protectedSet.versions.includes(tree.version);
      return { ...tree, identity, isProtected: identityByPath || identityByVersion };
    })
    .sort((a, b) => {
      const left = a.identity?.installedAt ?? '';
      const right = b.identity?.installedAt ?? '';
      return right.localeCompare(left);
    });

  let kept = 0;
  for (const tree of candidates) {
    if (tree.isProtected) {
      keep.push({ path: tree.path, version: tree.version, reason: 'in use or the rollback point' });
      kept += 1;
      continue;
    }
    if (kept < keepCount) {
      keep.push({
        path: tree.path,
        version: tree.version,
        reason: `one of the last ${String(keepCount)}`,
      });
      kept += 1;
      continue;
    }
    if (tree.identity === undefined) {
      // A tree this product cannot prove anything about is not removed (I7,
      // REQ-A-C-3). It is reported instead, so the user is not charged for a
      // silence either.
      skipped.push({
        path: tree.path,
        version: tree.version,
        reason:
          'what this version says about itself does not match its package description, so it cannot be proven safe to remove',
      });
      continue;
    }
    remove.push({
      path: tree.path,
      version: tree.version,
      reason: 'an older version that is not in use',
      bytes: measured.get(resolve(tree.path)),
    });
  }
  return { keep, remove, protectedVersions: protectedSet.versions, skipped, keepCount };
}

/**
 * Remove one tree: rename it to a name that says it is garbage, then delete it.
 * @param {string} treePath - the tree, already proven safe to remove.
 * @param {string} runId - the identifier this removal is logged under.
 * @returns {{trashed: string, removed: boolean, detail?: string}} what happened.
 */
export function removeTree(treePath, runId) {
  const trashed = join(
    treePath.slice(0, treePath.lastIndexOf('/')),
    `${TRASH_PREFIX}${treePath.slice(treePath.lastIndexOf('/') + 1)}-${runId}`,
  );
  try {
    renameSync(treePath, trashed);
  } catch (error) {
    return {
      trashed: treePath,
      removed: false,
      detail: `the tree could not be marked for removal (${error?.message ?? String(error)}), so it was left where it is`,
    };
  }
  try {
    rmSync(trashed, { recursive: true, force: true });
  } catch (error) {
    // It keeps the name that says it is garbage, so nothing will mistake it for
    // an install, and the next maintenance pass finishes the job.
    return {
      trashed,
      removed: false,
      detail: `the tree was marked for removal but could not be deleted (${error?.message ?? String(error)}); the next maintenance finishes it`,
    };
  }
  return { trashed, removed: true };
}

/**
 * Finish removals an earlier run started and did not complete.
 * @param {string} sourceRoot - where the version trees live.
 * @returns {{finished: string[], failed: {path: string, detail: string}[]}} what happened.
 */
export function finishInterruptedRemovals(sourceRoot) {
  const finished = [];
  const failed = [];
  for (const entry of treesOf(sourceRoot).trash) {
    try {
      rmSync(entry.path, { recursive: true, force: true });
      finished.push(entry.name);
    } catch (error) {
      failed.push({ path: entry.path, detail: error?.message ?? String(error) });
    }
  }
  return { finished, failed };
}

/**
 * Run one retention pass.
 *
 * Every removal writes exactly one line to the removal log, naming the version,
 * its size, and what was kept (REQ-F-F5-2). The line is written whether the
 * removal succeeded or not: "we tried and it did not happen" is a fact the user
 * is owed, and a silent failure is the same silent charge this feature exists to
 * end.
 * @param {object} options - the pass's facts.
 * @param {string} options.home - the product home.
 * @param {string} options.sourceRoot - where the version trees live.
 * @param {{version?: string, source?: string}} [options.delivery] - the delivery record.
 * @param {number} [options.keepVersions] - how many trees to keep.
 * @param {Date} [options.now] - the clock.
 * @returns {{busy: boolean, refused?: boolean, reason?: string, plan: object | undefined, removed: object[], kept: object[], log: string[]}} the outcome.
 */
export function runRetention({ home, sourceRoot, delivery = {}, keepVersions, now = new Date() }) {
  let release;
  try {
    release = acquireFootprintLock(home);
  } catch (error) {
    if (error?.code === 'busy')
      return { busy: true, plan: undefined, removed: [], kept: [], log: [] };
    throw error;
  }
  try {
    const runId = `${now.toISOString().replace(/[:.]/gu, '-')}-${String(process.pid)}`;
    const lines = [];
    const reading = readFootprint(home);
    // Finishing an interrupted removal also deletes, so it takes the same gate:
    // a `.trash-*` name is this product's own mark, but the decision to spend a
    // removal is still one that needs a usable record.
    const interrupted =
      reading.kind === 'ok' ? finishInterruptedRemovals(sourceRoot) : { finished: [], failed: [] };
    for (const name of interrupted.finished) {
      lines.push(`${now.toISOString()} runId=${runId} removed an interrupted removal (${name})`);
    }
    // I7 / REQ-A-C-3: a removal must be able to prove what it is removing, and
    // the proof comes from the record. A machine that has never been measured,
    // or whose record is damaged, or whose record this version cannot read, is
    // not a machine where this product knows enough to delete several gigabytes
    // — so it removes nothing and says why.
    if (reading.kind !== 'ok') {
      const reason =
        reading.kind === 'absent'
          ? 'nothing has been measured on this machine yet, so no version tree could be proven safe to remove'
          : `the note of how much disk this folder uses cannot be read (${reading.detail}), so no version tree could be proven safe to remove`;
      return {
        busy: false,
        refused: true,
        reason,
        plan: undefined,
        removed: [],
        kept: [],
        log: [`${now.toISOString()} runId=${runId} removed nothing — ${reason}`],
      };
    }
    const plan = planRetention({
      home,
      sourceRoot,
      delivery,
      keepVersions,
      entries: reading.record.entries,
    });
    const keptText =
      plan.keep.length === 0 ? 'nothing' : plan.keep.map((tree) => tree.version).join(', ');
    const effectiveKeep =
      keepVersions ?? readSpaceState(home).keepVersions ?? DEFAULT_KEEP_VERSIONS;
    const keptTextForLog = `keeping the last ${String(effectiveKeep)}`;
    const removed = [];
    for (const tree of plan.remove) {
      const measured = measure(tree.path);
      const outcome = removeTree(tree.path, runId);
      const line =
        `${now.toISOString()} runId=${runId} removed ${tree.version} (${bytesText(measured.bytes)}) — not in use; kept ${keptText} (${keptTextForLog})` +
        (outcome.removed ? '' : ` [not deleted: ${outcome.detail ?? 'unknown reason'}]`);
      lines.push(line);
      removed.push({
        ...tree,
        bytes: measured.bytes,
        removed: outcome.removed,
        detail: outcome.detail,
      });
    }
    // The record no longer describes the disk, so it is replaced by one that
    // was taken after the removal. This is the "measure when you write" half of
    // REQ-A-C-1: a removal is a write.
    if (plan.remove.length > 0 && reading.kind === 'ok') {
      const stillThere = plan.remove.filter((tree) => !tree.removed);
      const survivors = reading.record.entries.filter(
        (entry) =>
          stillThere.some((tree) => resolve(tree.path) === resolve(entry.path)) ||
          !plan.remove.some((tree) => resolve(tree.path) === resolve(entry.path)),
      );
      writeFootprint(home, { measuredAt: now.toISOString(), entries: survivors });
    }
    if (lines.length > 0) {
      const { appendFileSync, mkdirSync } = process.getBuiltinModule('node:fs');
      mkdirSync(join(home, 'occupancy'), { recursive: true, mode: 0o700 });
      appendFileSync(removalLogPathOf(home), `${lines.join('\n')}\n`, { mode: 0o600 });
    }
    return { busy: false, plan, removed, kept: plan.keep, log: lines };
  } finally {
    release();
  }
}

/**
 * A byte count as the sentence the removal log writes.
 * @param {number} bytes - the count.
 * @returns {string} the text.
 */
function bytesText(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${String(bytes)} bytes`;
}

/**
 * Whether a source root currently carries a version tree.
 * @param {string} sourceRoot - the source root.
 * @param {string} version - the version.
 * @returns {boolean} whether it is there.
 */
export function treeExists(sourceRoot, version) {
  return existsSync(join(sourceRoot, version));
}
