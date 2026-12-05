/**
 * Reclaiming what can be reclaimed: the one action that is the point of the
 * whole feature, and the one that deletes.
 *
 * The rules are the reason this is a module of its own rather than a branch in
 * `space`:
 *
 *   - every item is listed with its path and its size before anything is
 *     removed, and nothing is removed without an explicit confirmation
 *     (REQ-F-F3-1);
 *   - the two kinds are two actions, never one: build output costs time off the
 *     network, download cache costs a download (D3, REQ-F-F3-4);
 *   - the application bundle is never offered (D1, I2), and neither is anything
 *     the record calls in use or left over;
 *   - a removal proves each item from the record before touching it (I7,
 *     REQ-A-C-3), and takes the single writer's lock (I9).
 *
 * What it deletes is exactly what the listing showed: the listing is built from
 * the same plan the removal walks, so "it deleted something I did not see"
 * cannot happen by construction.
 */

import { rmSync } from 'node:fs';

import { acquireFootprintLock, measure, readFootprint, writeFootprint } from './footprint.mjs';
import { offersOf } from './overview.mjs';

/** The words that confirm a reclaim, matching the word the user is shown. */
export const RECLAIM_WORD = 'REMOVE';

/**
 * The kinds a reclaim may take, and the sentence each costs.
 * @returns {{id: 'rebuildable' | 'download', title: string, offer: string}[]} the two actions.
 */
export function reclaimKinds() {
  return [
    { id: 'rebuildable', title: 'Build output', offer: 'the next package build takes about 2.5 minutes longer; no download is needed' },
    { id: 'download', title: 'Download cache', offer: 'the next package build downloads about 234 MB of Electron plus 803 MB of packages again' },
  ];
}

/**
 * The items a reclaim would remove, from the record and nothing else.
 * @param {object} options - the facts.
 * @param {string} options.home - the product home.
 * @param {'rebuildable' | 'download' | 'all'} [options.what] - which kind to take.
 * @returns {{ok: boolean, reason?: string, items: object[], bytes: number}} the plan.
 */
export function reclaimPlanOf({ home, what = 'all' }) {
  const reading = readFootprint(home);
  if (reading.kind !== 'ok') {
    // The same gate as the retention rule: this product deletes only what it can
    // prove from a record it can read (I7, REQ-A-C-3).
    return {
      ok: false,
      reason: reading.kind === 'absent'
        ? 'nothing has been measured on this machine yet, so there is nothing it can prove is safe to remove'
        : `the footprint record cannot be used, so nothing can be proven safe to remove`,
      items: [],
      bytes: 0,
    };
  }
  const offers = offersOf(reading.record);
  const chosen = what === 'rebuildable'
    ? offers.rebuildable
    : what === 'download'
      ? offers.download
      : [...offers.rebuildable, ...offers.download];
  const items = chosen.map(entry => ({
    id: entry.id,
    label: entry.label,
    path: entry.path,
    kind: entry.kind,
    bytes: entry.bytes,
  }));
  return { ok: true, items, bytes: items.reduce((sum, item) => sum + item.bytes, 0) };
}

/**
 * The listing a person reads before confirming.
 * @param {object[]} items - the plan's items.
 * @param {(bytes: number) => string} sizeText - how to write a size.
 * @returns {string[]} the lines.
 */
export function reclaimListingOf(items, sizeText) {
  if (items.length === 0) return ['There is nothing that can be removed right now.'];
  const total = items.reduce((sum, item) => sum + item.bytes, 0);
  const width = Math.max(...items.map(item => item.path.length));
  const lines = [`This will delete ${sizeText(total)}:`];
  for (const item of items) {
    lines.push(`  ${item.path.padEnd(width)}  ${sizeText(item.bytes).padStart(9)}  ${item.label}`);
  }
  for (const kind of reclaimKinds()) {
    if (!items.some(item => (kind.id === 'rebuildable' ? item.kind === 'rebuildable' : item.kind === 'download-cache'))) continue;
    lines.push(`  After it, ${kind.offer}.`);
  }
  lines.push('Nothing you are using is in this list.');
  return lines;
}

/**
 * Whether a reclaim may proceed.
 * @param {object} options - how it was invoked.
 * @param {boolean} options.terminal - whether a terminal is attached.
 * @param {boolean} options.confirmedFlag - whether the explicit flag was given.
 * @param {string} [options.answer] - what the user typed.
 * @returns {{proceed: boolean, reason?: 'cancelled' | 'needs-confirmation'}} the verdict.
 */
export function reclaimVerdictOf({ terminal, confirmedFlag, answer }) {
  if (confirmedFlag) return { proceed: true };
  if (!terminal) return { proceed: false, reason: 'needs-confirmation' };
  if ((answer ?? '').trim() !== RECLAIM_WORD) return { proceed: false, reason: 'cancelled' };
  return { proceed: true };
}

/**
 * The sentence a reclaim that did not run prints.
 * @param {'cancelled' | 'needs-confirmation'} reason - why.
 * @param {string[]} listing - the listing to print under it.
 * @returns {string[]} the lines.
 */
export function reclaimRefusalLinesOf(reason, listing) {
  const head = reason === 'cancelled'
    ? ['Cancelled. Nothing was deleted.']
    : ['This would delete everything above, so it needs a confirmation this terminal cannot ask for. Nothing was deleted.'];
  return [...head, ...listing];
}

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
      return { removed: [], kept: items, bytes: 0, refused: true, reason: 'the record stopped being usable before anything was removed' };
    }
    const removed = [];
    const kept = [];
    const gone = new Set();
    for (const item of items) {
      // Prove it is still what the listing said, from the record (I7).
      const known = reading.record.entries.find(entry => entry.id === item.id);
      if (known === undefined || (known.kind !== 'rebuildable' && known.kind !== 'download-cache' && known.kind !== 'archive')) {
        kept.push({ ...item, reason: 'the record no longer lists this as removable' });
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
    const survivors = reading.record.entries.filter(entry => !gone.has(entry.id));
    const remeasured = survivors.map(entry => {
      const measured = measure(entry.path, entry.excludes === undefined ? {} : { excludes: entry.excludes });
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
