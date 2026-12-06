/**
 * The writer half of the footprint record: the only code in this feature that
 * walks the disk to add up what the product occupies.
 *
 * It is a separate module for a structural reason, not a stylistic one. The
 * presenting surfaces must never measure (REQ-A-C-1), and "must never" is worth
 * nothing if it is only a habit. So the functions that read a directory live
 * here, and `space.mjs` — the module every surface goes through — does not
 * import this file at all. A test walks the import graph from the presenting
 * module and fails if this one is reachable from it.
 *
 * That covers the case a behavioural test cannot: code that walks the disk and
 * throws the result away changes no output, so nothing observable moves. The
 * import graph does move.
 *
 * Writers call this at the moment they write — an install, a package, a removal,
 * or a person asking for a fresh measurement — which is the whole point of the
 * record (D2).
 */

import { homedir } from 'node:os';

import { acquireFootprintLock, readFootprint, writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { boundLocationsOf } from './locations.mjs';
import { measure } from './walk.mjs';

/**
 * Measure every location the product owns on this machine and write the record.
 * @param {object} options - the measurement's facts.
 * @param {string} options.home - the product home.
 * @param {Record<string, string>} [options.env] - the environment that resolves paths.
 * @param {Date} [options.now] - the clock reading recorded as the measurement time.
 * @param {(line: string) => void} [options.report] - where progress goes.
 * @param {string} [options.applicationPath] - the installed application, when a caller knows it.
 * @param {AbortSignal} [options.signal] - stops the measurement part way.
 * @returns {{record: object, written: boolean, reason?: string, interrupted?: boolean}} the measurement.
 */
export function measureFootprint({
  home,
  env = process.env,
  now = new Date(),
  report = () => {},
  applicationPath,
  signal,
}) {
  const locations = boundLocationsOf({ home, env, userHome: homedir(), applicationPath });
  report(
    `measuring ${String(locations.length)} locations (this takes a few seconds and changes nothing)`,
  );
  const entries = [];
  for (const location of locations) {
    // A measurement is allowed to take tens of seconds, so it is allowed to be
    // stopped (PRD §3.1). An interrupted one writes nothing: the record keeps
    // the last complete value it had, never half of a new one.
    if (signal?.aborted === true) {
      return {
        record: readFootprint(home).record,
        written: false,
        reason: 'the measurement was stopped, so the last complete measurement is still in use',
        interrupted: true,
      };
    }
    const measured = measure(
      location.path,
      location.excludes === undefined ? {} : { excludes: location.excludes },
    );
    if (measured.entries === 0 && measured.bytes === 0) continue;
    entries.push({
      id: location.id,
      label: location.label,
      path: location.path,
      kind: location.kind,
      ...(location.detail === undefined ? {} : { detail: location.detail }),
      // The record keeps what this entry does not count, so a later measurement
      // of the same record does not count those bytes a second time (I1).
      ...(location.excludes === undefined ? {} : { excludes: location.excludes }),
      bytes: measured.bytes,
      entries: measured.entries,
      measuredAt: measured.measuredAt,
    });
  }
  const record = { measuredAt: now.toISOString(), entries };
  let release;
  try {
    release = acquireFootprintLock(home);
  } catch (error) {
    if (error?.code === 'busy') {
      return { record: readFootprint(home).record, written: false, reason: error.message };
    }
    throw error;
  }
  try {
    // A record this version does not understand is never overwritten (I8). The
    // measurement is still computed, and the caller says where it went.
    const existing = readFootprint(home);
    if (existing.kind === 'unknown-version') {
      return { record, written: false, reason: existing.detail };
    }
    writeFootprint(home, record);
    return { record, written: true };
  } finally {
    release();
  }
}
