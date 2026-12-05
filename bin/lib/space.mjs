/**
 * `uniterra space` — what this product occupies, in the three categories a
 * person can act on, read from the footprint record and never from a scan.
 *
 * The command has two halves and they are deliberately different:
 *
 *   look (default)  reads the record, judges freshness with one cheap check per
 *                   location, and prints. It writes nothing (REQ-F-F2-3): a
 *                   "just looking" command that writes fails on a read-only
 *                   disk, and it leaves a trace the user did not ask for.
 *   measure         walks the known locations once, at the user's request,
 *                   which is the only moment a walk is acceptable (REQ-F-F2-1).
 *
 * Three readings the command must never blur (I8): never measured, recorded but
 * damaged, and measured. Only the last one carries a size.
 */

import { homedir } from 'node:os';

import { CliError } from './errors.mjs';
import {
  acquireFootprintLock, ageText, freshnessOf, measure, readFootprint, sizeText, writeFootprint,
} from './footprint.mjs';
import {
  footprintBytesOf, groupsOf, overviewTextOf, reclaimableBytesOf, unmeasuredTextOf,
} from './overview.mjs';
import { boundLocationsOf } from './locations.mjs';

/** How fresh a reading has to be before the command says it is stale. */
const STALE_AFTER_MS = 10 * 60 * 1000;

/**
 * Free space on the volume a path lives on, when the platform reports it.
 *
 * `statfsSync` is one call with no walk, so the banner can ask "is this disk
 * nearly full" without paying for a scan.
 * @param {string} path - a path on the volume.
 * @returns {{free: number, total: number} | undefined} the space, or undefined when the platform cannot say.
 */
export function volumeSpaceOf(path) {
  const { statfsSync } = process.getBuiltinModule('node:fs');
  if (typeof statfsSync !== 'function') return undefined;
  let space;
  try {
    space = statfsSync(path);
  } catch {
    return undefined;
  }
  const free = Number(space.bavail) * Number(space.bsize);
  const total = Number(space.blocks) * Number(space.bsize);
  if (!Number.isFinite(free) || !Number.isFinite(total) || total <= 0) return undefined;
  return { free, total };
}

/**
 * Measure every location the product owns on this machine and write the record.
 *
 * This is the writer half of REQ-A-C-1: the one place a walk happens outside an
 * install, a package or a removal. It takes the single writer's lock, so a
 * second measurement while one runs is refused rather than interleaved (I9).
 * @param {object} options - the measurement's facts.
 * @param {string} options.home - the product home.
 * @param {Record<string, string>} [options.env] - the environment that resolves paths.
 * @param {Date} [options.now] - the clock reading recorded as the measurement time.
 * @param {(line: string) => void} [options.report] - where progress goes.
 * @returns {{record: object, written: boolean, reason?: string}} the measurement.
 */
export function measureFootprint({ home, env = process.env, now = new Date(), report = () => {}, applicationPath }) {
  const locations = boundLocationsOf({ home, env, userHome: homedir(), applicationPath });
  report(`measuring ${String(locations.length)} locations (this takes a few seconds and changes nothing)`);
  const entries = [];
  for (const location of locations) {
    const measured = measure(location.path);
    if (measured.entries === 0 && measured.bytes === 0) continue;
    entries.push({
      id: location.id,
      label: location.label,
      path: location.path,
      kind: location.kind,
      detail: location.detail,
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

/**
 * Build the model every surface renders, from the record and nothing else.
 * @param {object} options - the reading's facts.
 * @param {string} options.home - the product home.
 * @param {Record<string, string>} [options.env] - the environment that resolves paths.
 * @param {Date} [options.now] - the clock.
 * @returns {object} the model.
 */
export function spaceModelOf({ home, env = process.env, now = new Date(), applicationPath }) {
  const reading = readFootprint(home);
  const locations = boundLocationsOf({ home, env, userHome: homedir(), applicationPath });
  if (reading.kind !== 'ok') {
    return {
      home,
      reading,
      paths: locations.map(location => location.path),
      totalBytes: 0,
      reclaimableBytes: 0,
      groups: [],
      age: '',
      anyStale: false,
      oldVersions: 0,
      volume: volumeSpaceOf(home),
    };
  }
  const record = reading.record;
  const groups = groupsOf(record);
  const anyStale = record.entries.some(entry => !freshnessOf(entry).fresh)
    || now.getTime() - Date.parse(record.measuredAt) > STALE_AFTER_MS;
  return {
    home,
    reading,
    record,
    paths: locations.map(location => location.path),
    groups,
    totalBytes: footprintBytesOf(record),
    reclaimableBytes: reclaimableBytesOf(record),
    age: ageText(record.measuredAt, now),
    anyStale,
    oldVersions: record.entries
      .filter(entry => entry.kind === 'trash')
      .reduce((sum, entry) => sum + entry.bytes, 0),
    volume: volumeSpaceOf(home),
  };
}

/**
 * The model as JSON, for an agent that must answer without parsing prose
 * (REQ-F-F2-1, REQ-A-J-2).
 * @param {object} model - the model.
 * @returns {object} the JSON body.
 */
export function spaceJsonOf(model) {
  const base = {
    command: 'space',
    schemaVersion: 1,
    home: model.home,
    covers: model.paths,
    state: model.reading.kind,
  };
  if (model.reading.kind !== 'ok') {
    const text = unmeasuredTextOf(model.reading);
    return {
      ...base,
      measuredAt: null,
      totalBytes: null,
      reclaimableBytes: null,
      categories: null,
      message: text.heading,
      detail: text.detail,
      next: text.command,
      ...(model.volume === undefined ? {} : { volume: model.volume }),
    };
  }
  return {
    ...base,
    measuredAt: model.record.measuredAt,
    stale: model.anyStale,
    totalBytes: model.totalBytes,
    reclaimableBytes: model.reclaimableBytes,
    categories: model.groups.map(group => ({
      key: group.key,
      title: group.title,
      bytes: group.bytes,
      items: group.entries.map(entry => ({
        id: entry.id,
        label: entry.label,
        path: entry.path,
        kind: entry.kind,
        bytes: entry.bytes,
        ...(entry.detail === undefined ? {} : { detail: entry.detail }),
      })),
    })),
    ...(model.volume === undefined ? {} : { volume: model.volume }),
  };
}

/**
 * The number of things a reader can act on, for a command that tried to look
 * at a record it cannot read.
 * @param {object} reading - the record reading.
 * @returns {number} the exit status.
 */
function exitFor(reading) {
  return reading.kind === 'ok' ? 0 : 1;
}

/**
 * `uniterra space [--json] [--refresh]`
 * @param {object} options - the command's facts.
 * @param {string[]} options.args - the arguments after `space`.
 * @param {string} options.home - the product home.
 * @param {(text: string) => void} options.stdout - where the answer goes.
 * @param {(text: string) => void} options.stderr - where a refusal goes.
 * @param {Record<string, string>} [options.env] - the environment.
 * @returns {{status: number}} the command's exit status.
 */
export function commandSpace({ args, home, stdout, stderr, env = process.env, applicationPath }) {
  const json = args.includes('--json');
  const refresh = args.includes('--refresh');
  const unknown = args.filter(argument => !['--json', '--refresh', '--details'].includes(argument));
  if (unknown.length > 0) {
    throw new CliError('unknown-option', `\`space\` does not take ${unknown.join(' ')}`, {
      hint: 'run `uniterra help space` for the options',
    });
  }
  if (refresh) {
    const outcome = measureFootprint({
      home,
      env,
      applicationPath,
      report: line => { if (!json) stderr(`${line}\n`); },
    });
    if (!outcome.written && outcome.reason !== undefined) {
      // A record from another schema, or another writer: say why, and still
      // report what happened rather than claiming a fresh measurement.
      stderr(`uniterra: ${outcome.reason}\n`);
    }
  }
  const model = spaceModelOf({ home, env, applicationPath });
  if (json) {
    stdout(`${JSON.stringify(spaceJsonOf(model), null, 2)}\n`);
    return { status: exitFor(model.reading) };
  }
  stdout(overviewTextOf(model));
  return { status: exitFor(model.reading) };
}
