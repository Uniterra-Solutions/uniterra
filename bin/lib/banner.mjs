/**
 * The one calm sentence the product is allowed to say about disk on its own.
 *
 * A person will not go looking for a space overview; the whole reason the disk
 * fills unnoticed is that nothing ever asks them to look. But a product that
 * speaks too often teaches people to ignore it, so this module is deliberately
 * narrow:
 *
 *   - it speaks only on launch, and only when the disk is genuinely tight
 *     (D8: the footprint crossed its threshold, or the volume is nearly full);
 *   - it speaks once per crossing, and a person who says "not now" is not asked
 *     again for thirty days unless the footprint grew by another 2 GB
 *     (REQ-F-F6-2, I6);
 *   - saying it, or dismissing it, changes nothing on disk (REQ-F-F6-3).
 *
 * The dismissal lives in the user's own file, never in the file another owner
 * rewrites on every start (D7, REQ-A-J-1). It records the footprint at the
 * moment of dismissal, because "grew by another 2 GB" cannot be computed
 * without the number the person was looking at.
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The foot print above which a machine is worth mentioning, in bytes (8 GB). */
export const FOOTPRINT_THRESHOLD = 8 * 1024 ** 3;

/** The reclaimable amount below which mentioning it is not worth it (2 GB). */
export const RECLAIMABLE_THRESHOLD = 2 * 1024 ** 3;

/** The free-space fraction below which a machine is short of space (15%). */
export const FREE_FRACTION_THRESHOLD = 0.15;

/** How long a person who said "not now" is left alone, in milliseconds (30 days). */
export const QUIET_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

/** How much growth ends the quiet period early, in bytes (2 GB). */
export const GROWTH_THRESHOLD = 2 * 1024 ** 3;

/**
 * How many times the banner may appear before it stops asking on its own.
 *
 * REQ-F-F6-1 says once, and forbids it appearing within five opens. A person who
 * never presses "not now" would otherwise see it on every launch, which is the
 * failure the requirement names: the banner becomes noise and is learned past.
 */
export const SHOWN_LIMIT = 1;

/** The preference file this module owns, beside the record and nothing else's. */
export function spaceStatePathOf(home) {
  return join(home, 'occupancy', 'space.json');
}

/**
 * Read the preference file. A file that cannot be read is treated as "never
 * dismissed": the cost of asking once too often is small, and the cost of
 * silently never asking is the failure this feature exists to fix.
 * @param {string} home - the product home.
 * @returns {{dismissedAt?: string, footprintAtDismissal?: number}} the preferences.
 */
export function readSpaceState(home) {
  try {
    const parsed = JSON.parse(readFileSync(spaceStatePathOf(home), 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return {};
    return {
      ...(typeof parsed.dismissedAt === 'string' ? { dismissedAt: parsed.dismissedAt } : {}),
      ...(Number.isSafeInteger(parsed.footprintAtDismissal)
        ? { footprintAtDismissal: parsed.footprintAtDismissal }
        : {}),
      ...(Number.isSafeInteger(parsed.shownCount) ? { shownCount: parsed.shownCount } : {}),
      ...(typeof parsed.lastShownAt === 'string' ? { lastShownAt: parsed.lastShownAt } : {}),
      ...(Number.isSafeInteger(parsed.keepVersions) ? { keepVersions: parsed.keepVersions } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Write the preference file atomically.
 * @param {string} home - the product home.
 * @param {object} state - the preferences to keep.
 */
export function writeSpaceState(home, state) {
  const directory = join(home, 'occupancy');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = spaceStatePathOf(home);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify({ schemaVersion: 1, ...state }, null, 2)}\n`, {
      mode: 0o600,
    });
    renameSync(temporary, path);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      /* the failure below is the one to report */
    }
    throw error;
  }
}

/**
 * Whether the footprint or the volume is tight enough to be worth one sentence.
 * @param {object} facts - the reading.
 * @param {number} facts.totalBytes - the footprint.
 * @param {number} facts.reclaimableBytes - what could be reclaimed.
 * @param {{free: number, total: number} | undefined} facts.volume - the volume, when the platform reports it.
 * @returns {{speak: boolean, reason: string}} the verdict.
 */
export function thresholdOf({ totalBytes, reclaimableBytes, volume }) {
  if (reclaimableBytes <= RECLAIMABLE_THRESHOLD) {
    return { speak: false, reason: 'there is not enough removable to be worth mentioning' };
  }
  if (totalBytes > FOOTPRINT_THRESHOLD) {
    return { speak: true, reason: 'the footprint is large and enough of it is removable' };
  }
  if (volume !== undefined && volume.total > 0) {
    const free = volume.free / volume.total;
    if (free < FREE_FRACTION_THRESHOLD) {
      return { speak: true, reason: 'this disk is nearly full and enough of it is removable' };
    }
  }
  return { speak: false, reason: 'the footprint is not large and the disk is not short' };
}

/**
 * Whether to show the banner, combining the threshold with what the person
 * already decided (REQ-F-F6-1, REQ-F-F6-2, I6).
 * @param {object} facts - the reading and the preferences.
 * @param {number} facts.totalBytes - the footprint.
 * @param {number} facts.reclaimableBytes - what could be reclaimed.
 * @param {{free: number, total: number} | undefined} facts.volume - the volume.
 * @param {{dismissedAt?: string, footprintAtDismissal?: number}} facts.state - the preferences.
 * @param {Date} [facts.now] - the clock.
 * @returns {{show: boolean, reason: string}} the verdict.
 */
export function bannerVerdictOf({ totalBytes, reclaimableBytes, volume, state, now = new Date() }) {
  const threshold = thresholdOf({ totalBytes, reclaimableBytes, volume });
  if (!threshold.speak) return { show: false, reason: threshold.reason };
  const shown = Number.isSafeInteger(state.shownCount) ? state.shownCount : 0;
  const dismissed = state.dismissedAt === undefined ? undefined : Date.parse(state.dismissedAt);

  if (dismissed !== undefined && Number.isFinite(dismissed)) {
    // A person who answered gets three ways back to being asked: the quiet
    // period ends, the footprint grew by another 2 GB, or the threshold was
    // crossed afresh below.
    if (now.getTime() - dismissed > QUIET_PERIOD_MS) {
      return { show: true, reason: 'thirty days have passed since it was dismissed' };
    }
    if (
      state.footprintAtDismissal !== undefined &&
      totalBytes - state.footprintAtDismissal >= GROWTH_THRESHOLD
    ) {
      return { show: true, reason: 'the footprint grew by another 2 GB since it was dismissed' };
    }
    return {
      show: false,
      reason: 'it was dismissed recently and the footprint has not grown much',
    };
  }

  // Nobody answered: it is shown a bounded number of times and then stops, so a
  // person who never presses the button is not asked on every launch (REQ-F-F6-1).
  if (shown >= SHOWN_LIMIT) {
    return { show: false, reason: 'it has been shown already and was not answered' };
  }
  return { show: true, reason: threshold.reason };
}

/**
 * The banner's two sentences and its two buttons.
 * @param {{totalBytes: number, reclaimableBytes: number}} facts - the numbers.
 * @param {(bytes: number) => string} sizeOf - how to write a size.
 * @returns {{title: string, body: string, takeALook: string, notNow: string}} the banner.
 */
export function bannerOf({ totalBytes, reclaimableBytes }, sizeOf) {
  return {
    title: `uniterra is using ${sizeOf(totalBytes)}`,
    body: `${sizeOf(reclaimableBytes)} of that is old versions or safely removable.`,
    takeALook: 'Take a look',
    notNow: 'Not now',
  };
}

/**
 * Record that the person said "not now", with the footprint they were looking at.
 * @param {string} home - the product home.
 * @param {{totalBytes: number}} facts - the numbers.
 * @param {Date} [now] - the clock.
 */
export function dismissBanner(home, { totalBytes }, now = new Date()) {
  const state = readSpaceState(home);
  writeSpaceState(home, {
    ...state,
    dismissedAt: now.toISOString(),
    footprintAtDismissal: totalBytes,
  });
}

/**
 * The banner decision as the two lines a log or a diagnostic quotes.
 * @param {{title: string, body: string}} banner - the banner.
 * @returns {string[]} the lines.
 */
export function bannerLinesOf(banner) {
  return [banner.title, banner.body];
}

/**
 * Record that the banner was shown, so it does not appear on every launch.
 *
 * Counted separately from a dismissal: a person who never answers is not
 * refusing, they simply have not looked, and the requirement caps the showing
 * either way.
 * @param {string} home - the product home.
 * @param {Date} [now] - the clock.
 */
export function recordShown(home, now = new Date()) {
  const state = readSpaceState(home);
  const shown = (Number.isSafeInteger(state.shownCount) ? state.shownCount : 0) + 1;
  writeSpaceState(home, { ...state, shownCount: shown, lastShownAt: now.toISOString() });
}

/**
 * Reset the count when the conditions change enough to be worth saying again.
 * @param {string} home - the product home.
 */
export function resetShown(home) {
  const state = readSpaceState(home);
  const { shownCount, lastShownAt, ...rest } = state;
  void shownCount;
  void lastShownAt;
  writeSpaceState(home, rest);
}
