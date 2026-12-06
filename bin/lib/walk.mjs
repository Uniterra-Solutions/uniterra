/**
 * Walking a tree to add up its size.
 *
 * This is the only place in the feature that lists directories to count bytes,
 * and it lives in its own module so that "a presenting path never measures" can
 * be a structural fact rather than a habit. `footprint.mjs` — which every
 * presenting surface imports to read the record — does not reach this file, and
 * a test walks the import graph to prove it.
 *
 * Writers call it at the moment they write: an install, a package, a removal, or
 * a person asking for a fresh measurement (D2, REQ-A-C-1).
 */

import { lstatSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * One directory's size, measured now.
 *
 * This is the measurement a writer takes at the moment it writes; it is never
 * called from a read path (REQ-A-C-1). A path that is gone measures zero, and a
 * path this user may not enter is counted as zero entries rather than failing
 * the whole measurement.
 * @param {string} path - the directory or file.
 * @param {{excludes?: string[]}} [options] - paths inside it that another entry counts.
 * @returns {{bytes: number, entries: number, measuredAt: string}} the measurement.
 */
export function measure(path, { excludes = [] } = {}) {
  const measuredAt = new Date().toISOString();
  let stats;
  try {
    stats = statSync(path);
  } catch {
    return { bytes: 0, entries: 0, measuredAt };
  }
  if (!stats.isDirectory()) return { bytes: stats.size, entries: 1, measuredAt };
  // A path inside `path` that another entry already counts is skipped here, so
  // no byte is counted twice and the total stays a partition of the disk
  // (I1, REQ-F-F2-2).
  const skipped = new Set(excludes.map((excluded) => resolve(excluded)));
  let bytes = 0;
  let entries = 0;
  const pending = [path];
  while (pending.length > 0) {
    const current = pending.pop();
    let dirents;
    try {
      dirents = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dirent of dirents) {
      const child = join(current, dirent.name);
      if (skipped.has(resolve(child))) continue;
      entries += 1;
      if (dirent.isDirectory()) {
        pending.push(child);
        continue;
      }
      if (!dirent.isFile()) continue;
      let childStats;
      try {
        childStats = lstatSync(child);
      } catch {
        continue;
      }
      bytes += childStats.size;
    }
  }
  return { bytes, entries, measuredAt };
}
