/**
 * The tidy-up an update owes the machine, paid on the start that follows it.
 *
 * D4 says an old version is removed when the update is done **and** the new
 * version has been started at least once. An update cannot wait for that start —
 * it finishes before anyone launches the app — so it leaves a note, and the
 * first successful start of the new version pays it.
 *
 * The note is a file, not a flag in memory: the process that updates and the
 * process that starts minutes or days later are different processes, and the
 * person between them may have rebooted.
 *
 * Paying it is best-effort and quiet: a start that cannot tidy never fails,
 * because the product being up is worth more than a gigabyte.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The note's path inside the product home.
 * @param {string} home - the product home.
 * @returns {string} the absolute path.
 */
export function pendingTidyPathOf(home) {
  return join(home, 'occupancy', 'pending-tidy.json');
}

/**
 * Leave a note that this version still owes a tidy-up.
 * @param {string} home - the product home.
 * @param {{version: string, at?: Date, reason?: string}} note - what is owed.
 */
export function notePendingTidy(home, note) {
  const directory = join(home, 'occupancy');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = pendingTidyPathOf(home);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  const body = {
    version: note.version,
    at: (note.at ?? new Date()).toISOString(),
    ...(note.reason === undefined ? {} : { reason: note.reason }),
  };
  try {
    writeFileSync(temporary, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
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
 * Read the note, if there is one.
 * @param {string} home - the product home.
 * @returns {{version: string, at: string, reason?: string} | undefined} the note.
 */
export function readPendingTidy(home) {
  const path = pendingTidyPathOf(home);
  if (!existsSync(path)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof parsed?.version !== 'string' || parsed.version === '') return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

/**
 * Drop the note, whether it was paid or replaced.
 * @param {string} home - the product home.
 */
export function clearPendingTidy(home) {
  rmSync(pendingTidyPathOf(home), { force: true });
}

/**
 * What this start owes, if anything.
 *
 * The note is honoured only by a start of the version that left it: an older
 * version that happens to start must not pay a newer version's debt, because the
 * trees it would remove are the ones the newer delivery needs.
 * @param {object} options - the facts.
 * @param {string} options.home - the product home.
 * @param {string} options.version - the version that has just started.
 * @returns {{owes: boolean, note?: object, reason?: string}} the verdict.
 */
export function tidyOwedBy({ home, version }) {
  const note = readPendingTidy(home);
  if (note === undefined) return { owes: false, reason: 'nothing was left owed by an update' };
  if (note.version !== version) {
    return {
      owes: false,
      note,
      reason: `the note belongs to ${note.version}, and ${version} has started`,
    };
  }
  return { owes: true, note };
}
