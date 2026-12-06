/**
 * The deleting half of reclaiming: the only code in the space feature that
 * removes what can be reclaimed and re-measures afterwards.
 *
 * Split from `reclaim-space.mjs` for the same structural reason the measuring
 * module is split from `space.mjs`: the presenting module must not be able to
 * reach a walker, and this file walks. Keeping the plan (a pure read of the
 * record) apart from the execution (a removal and a fresh measurement) makes
 * that reachability a fact a test can check.
 */

import { rmSync } from 'node:fs';

import { acquireFootprintLock, readFootprint, writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { measure } from './walk.mjs';

/**
 * Remove what the plan holds, one item at a time, proving each from the record.
 *
 * The record is rewritten after the removal with the removed entries gone and a
 * fresh measurement of what is left, because a removal is a write (REQ-A-C-1):
 * a record that still counted deleted bytes would report a number the disk no
 * longer has.
 * @param {object} options - the reclaim.
 * @param {string} options.home - the product home.
 * @param {object[]} options.items - the plan's items, already shown and confirmed.
 * @param {Date} [options.now] - the clock.
 * @returns {{removed: object[], kept: object[], bytes: number, busy?: boolean}} what happened.
 */
export function reclaimItems({ home, items, now = new Date() }) {
  let release;
  try {
    release = acquireFootprintLock(home);
  } catch (error) {
    if (error?.code === 'busy') return { removed: [], kept: [], bytes: 0, busy: true };
    throw error;
  }
  try {
    const reading = readFootprint(home);
    if (reading.kind !== 'ok') {
      return {
        removed: [],
        kept: items,
        bytes: 0,
        refused: true,
        reason: 'the note of how much disk this folder uses stopped being readable before anything was removed',
      };
    }
    const removed = [];
    const kept = [];
    const gone = new Set();
    for (const item of items) {
      // Prove it is still what the listing said, from the record (I7).
      const known = reading.record.entries.find((entry) => entry.id === item.id);
      if (
        known === undefined ||
        (known.kind !== 'rebuildable' &&
          known.kind !== 'download-cache' &&
          known.kind !== 'archive')
      ) {
        kept.push({ ...item, reason: 'the note of how much disk this folder uses no longer lists this as removable' });
        continue;
      }
      try {
        rmSync(item.path, { recursive: true, force: true });
        removed.push({ ...item, bytes: known.bytes });
        gone.add(item.id);
      } catch (error) {
        kept.push({ ...item, reason: error?.message ?? String(error) });
      }
    }
    const survivors = reading.record.entries.filter((entry) => !gone.has(entry.id));
    const remeasured = survivors.map((entry) => {
      const measured = measure(
        entry.path,
        entry.excludes === undefined ? {} : { excludes: entry.excludes },
      );
      return { ...entry, bytes: measured.bytes, entries: measured.entries };
    });
    writeFootprint(home, { measuredAt: now.toISOString(), entries: remeasured });
    return {
      removed,
      kept,
      bytes: removed.reduce((sum, item) => sum + item.bytes, 0),
    };
  } finally {
    release();
  }
}
