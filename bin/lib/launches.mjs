/**
 * The launch history: one line per successful start, appended and never
 * rewritten.
 *
 * The retention rule (D6, REQ-F-F5-4) can only keep "the version the user is
 * on plus the one before it" if something remembers which versions were started
 * and when. The delivery record names the last install, not the last launch, and
 * a directory name is not a time: a user who deliberately goes back to an older
 * version must keep the tree they are running.
 *
 * So this file is the authority for two questions and nothing else:
 *
 *   which version is being used           - the most recent successful start;
 *   which version is the rollback point   - the one before that.
 *
 * Losing this file costs the rollback point (PRD §2), which is why it is
 * append-only: a torn write can lose the last line, never the history above it,
 * and a reader skips a line it cannot parse rather than failing the whole file.
 */

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The history's path inside the product home. */
export function launchLogPathOf(home) {
  return join(home, 'occupancy', 'launches.jsonl');
}

/**
 * Record one successful start.
 * @param {string} home - the product home.
 * @param {{version: string, source: string, sourceRoot?: string, origin?: string, at?: Date}} launch - what was started, and by whom.
 */
export function appendLaunch(home, launch) {
  const directory = join(home, 'occupancy');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const line = JSON.stringify({
    at: (launch.at ?? new Date()).toISOString(),
    version: launch.version,
    source: launch.source,
    ...(launch.sourceRoot === undefined ? {} : { sourceRoot: launch.sourceRoot }),
    ...(launch.origin === undefined ? {} : { origin: launch.origin }),
  });
  appendFileSync(launchLogPathOf(home), `${line}\n`, { mode: 0o600 });
}

/**
 * Every launch the history records, oldest first.
 *
 * A line that cannot be read is skipped: a half-written last line is the shape
 * a crash leaves, and refusing the whole history over it would throw away the
 * rollback point the user already had.
 * @param {string} home - the product home.
 * @returns {{at: string, version: string, source: string}[]} the launches.
 */
export function readLaunches(home) {
  let text;
  try {
    text = readFileSync(launchLogPathOf(home), 'utf8');
  } catch {
    return [];
  }
  const launches = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof parsed?.at !== 'string' || typeof parsed?.version !== 'string') continue;
    if (typeof parsed?.source !== 'string' || parsed.source === '') continue;
    launches.push({ at: parsed.at, version: parsed.version, source: parsed.source });
  }
  return launches;
}

/**
 * The version in use and the version before it, as the history records them.
 *
 * "In use" is the most recent start. The rollback point is the most recent
 * start of a *different* version: starting the same version twice is not a
 * rollback point, and treating it as one would let the rule delete the only
 * other tree it was supposed to keep.
 * @param {string} home - the product home.
 * @returns {{current: {version: string, source: string} | undefined,
 *   rollback: {version: string, source: string} | undefined}} the two versions.
 */
export function runningVersionsOf(home) {
  const launches = readLaunches(home);
  for (let index = launches.length - 1; index >= 0; index -= 1) {
    const current = launches[index];
    const earlier = launches
      .slice(0, index)
      .reverse()
      .find((launch) => launch.source !== current.source);
    return { current, rollback: earlier };
  }
  return { current: undefined, rollback: undefined };
}

/**
 * The versions the retention rule must never remove, resolved to absolute
 * paths.
 *
 * Two sources are consulted and both are authoritative for their own question:
 * the launch history says which tree the user is running, and the delivery
 * record says which tree was installed last. A tree named by either is
 * protected — the cost of protecting one tree too many is a few gigabytes, and
 * the cost of removing one too few is a broken product.
 * @param {object} options - the facts.
 * @param {string} options.home - the product home.
 * @param {{version?: string, source?: string}} [options.delivery] - the delivery record.
 * @returns {{versions: string[], paths: string[], sources: string[]}} what is protected and why.
 */
export function protectedOf({ home, delivery = {} }) {
  const { current, rollback } = runningVersionsOf(home);
  const versions = [];
  const sources = [];
  const note = (version, source) => {
    if (version !== undefined && !versions.includes(version)) versions.push(version);
    if (source !== undefined && !sources.includes(source)) sources.push(source);
  };
  note(current?.version, current?.source);
  note(rollback?.version, rollback?.source);
  note(delivery.version, delivery.source);
  return { versions, sources, paths: sources };
}

/**
 * The updates this installation has completed, newest first.
 *
 * Only a completed update is a line on the timeline (REQ-F-F10-1): a failed or
 * cancelled one is not an update, and recording it as one would let a person
 * remember something that did not happen. The delivery record is written after
 * the installer returned zero, so its presence is what makes an update real.
 * @param {string} home - the product home.
 * @param {number} [limit] - how many to return.
 * @returns {{version: string, at: string}[]} the entries, newest first.
 */
export function readUpdates(home, limit = 3) {
  let record;
  try {
    record = JSON.parse(readFileSync(join(home, 'source.json'), 'utf8'));
  } catch {
    return [];
  }
  if (typeof record?.version !== 'string' || typeof record?.installedAt !== 'string') return [];
  const entries = [{ version: record.version, at: record.installedAt }];
  // Every earlier install this home recorded as a launch is a completed update:
  // a version that was started was one that finished installing.
  for (const launch of readLaunches(home).reverse()) {
    if (entries.some((entry) => entry.version === launch.version)) continue;
    entries.push({ version: launch.version, at: launch.at });
    if (entries.length >= limit) break;
  }
  return entries.slice(0, limit);
}

/**
 * The timeline as the one line a person reads.
 * @param {{version: string, at: string}[]} updates - newest first.
 * @param {Date} [now] - the clock.
 * @returns {string | undefined} the line, or undefined when there is nothing to say.
 */
export function timelineLineOf(updates, now = new Date()) {
  if (updates.length === 0) return undefined;
  const parts = updates.map((update) => `${update.version} (${whenText(update.at, now)})`);
  return `recent updates: ${parts.join('  <-  ')}`;
}

/**
 * A moment as the timeline writes it.
 * @param {string} iso - the moment.
 * @param {Date} now - the clock.
 * @returns {string} the text.
 */
function whenText(iso, now) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return 'at an unknown time';
  const days = Math.floor((Date.parse(now.toISOString()) - at.getTime()) / 86_400_000);
  if (days <= 0)
    return `today ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'yesterday';
  return `${String(days)} days ago`;
}
