/**
 * The IM bridge this product no longer bundles, and what to tell a user who set
 * it up before it was removed.
 *
 * `@xmanrui/dsh-im` used to be a bundled member, so a machine that has been in
 * use carries its connections. It is no longer loaded: `ds-bot` is the single IM
 * entry point, because two places to configure Discord is one place too many.
 *
 * Removing a bundle does not remove the data the user put into it. Leaving that
 * data on disk without a word would look exactly like the product having lost it,
 * so the first start after the change says what happened, where the data is, and
 * that it was not touched. The product does not delete it: that is the user's
 * decision, and it may be the only copy.
 *
 * This is deliberately NOT a diagnostic on every launch. It is one line, on the
 * first start after the change, recorded so it is not repeated forever.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The bundle that is no longer part of the product. */
const RETIRED_BUNDLE = 'dsh-im';

/** The record that says a user has already been told. */
const NOTICE_RECORD = 'retired-im-notice.json';

/**
 * Where the retired bridge kept the user's connections.
 * @param home - the product home.
 * @returns the directory's path.
 */
export function retiredImConfigOf(home) {
  return join(home, 'integrations', RETIRED_BUNDLE);
}

/**
 * Whether the user has already been told about the retired bridge.
 * @param home - the product home.
 * @returns whether the notice was shown.
 */
function alreadyTold(home) {
  try {
    const record = JSON.parse(readFileSync(join(home, NOTICE_RECORD), 'utf8'));
    return record?.schemaVersion === 1 && record?.bundle === RETIRED_BUNDLE;
  } catch {
    return false;
  }
}

/**
 * The line the first start prints when the retired bridge left data behind.
 *
 * A person reading it must come away with three facts: the second configuration
 * surface is gone, their own connections were not deleted, and where they are if
 * they want them.
 *
 * @param home - the product home.
 * @returns the line to print, or undefined when there is nothing to say.
 */
export function retiredImNoticeOf(home) {
  if (alreadyTold(home)) return undefined;
  const directory = retiredImConfigOf(home);
  if (!existsSync(directory)) return undefined;
  return (
    `uniterra: the old messaging bridge is no longer part of this product, so messages now go through the bot's own surfaces only. ` +
    `Your previous connections were left untouched in ${directory}.`
  );
}

/**
 * Record that the notice was shown, so the next start does not repeat it.
 *
 * Failing to record it is not worth failing a start over: the gateway is up, and
 * the worst case is the line appearing once more.
 *
 * @param home - the product home.
 */
export function markRetiredImNoticed(home) {
  try {
    writeFileSync(
      join(home, NOTICE_RECORD),
      `${JSON.stringify({ schemaVersion: 1, bundle: RETIRED_BUNDLE, noticedAt: new Date().toISOString() }, null, 2)}\n`,
      { mode: 0o600 },
    );
  } catch {
    // The start already succeeded; a repeated line is the only consequence.
  }
}
