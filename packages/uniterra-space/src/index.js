/**
 * Space awareness, host half: the one question a launch asks about disk.
 *
 * A person will not go looking for a space overview, so the product is allowed to
 * say one sentence about disk when the window opens — and only one, and only
 * when the disk is genuinely tight. This half decides whether that sentence is
 * owed; the browser half draws it.
 *
 * The decision is not made here. It is made by the same four functions the
 * command line uses (`bin/lib/space.mjs`, `bin/lib/banner.mjs`), reading the same
 * record, so the window and the terminal cannot disagree about the numbers
 * (REQ-A-J-2). This module is the seam: it finds the home, asks, and serves the
 * answer.
 *
 * Two routes, both exact:
 *
 *   GET  /uniterra/space/banner   the decision and, when it is yes, its figures
 *   POST /uniterra/space/dismiss  the person said "not now"
 *
 * Neither route deletes anything, and showing the banner changes no byte
 * (REQ-F-F6-3).
 */

import {
  bannerOf,
  bannerVerdictOf,
  dismissBanner,
  readSpaceState,
  recordShown,
} from './banner.js';
import { sizeText } from './footprint.js';
import { unmeasuredTextOf } from './overview.js';
import { spaceModelOf } from './space.js';

/**
 * What the command line reads from this package, and nothing more.
 *
 * The decision is made here, beside the route that serves it, and the command is
 * one of two callers — so both frontends ask the same file about the same record
 * and cannot disagree (REQ-A-J-2). The command's own half, parsing arguments and
 * printing, stays in `bin/`: this list is deliberately the minimum that keeps a
 * second copy of the rules from growing in the command.
 *
 * A symbol added here is a promise to `bin/lib/*.mjs`; a symbol not here is
 * private to the package.
 */
export {
  FOOTPRINT_SCHEMA_VERSION,
  acquireFootprintLock,
  ageText,
  footprintPathOf,
  freshnessOf,
  readFootprint,
  sizeText,
  writeFootprint,
} from './footprint.js';
export {
  footnoteOf,
  footprintBytesOf,
  groupsOf,
  offersOf,
  overviewTextOf,
  reclaimableBytesOf,
  unmeasuredTextOf,
} from './overview.js';
export {
  FREE_FRACTION_THRESHOLD,
  SHOWN_LIMIT,
  bannerLinesOf,
  bannerOf,
  bannerVerdictOf,
  dismissBanner,
  readSpaceState,
  recordShown,
  spaceStatePathOf,
  thresholdOf,
  writeSpaceState,
} from './banner.js';
export {
  appendLaunch,
  launchLogPathOf,
  protectedOf,
  readLaunches,
  readUpdates,
  runningVersionsOf,
  timelineLineOf,
} from './launches.js';
export {
  RECLAIM_WORD,
  reclaimListingOf,
  reclaimPlanOf,
  reclaimRefusalLinesOf,
  reclaimVerdictOf,
} from './reclaim-space.js';
export { CliError } from './errors.js';
export {
  commandSpace,
  spaceJsonOf,
  spaceModelOf,
  volumeSpaceOf,
} from './space.js';

/** The plugin's name, used by the loader in diagnostics; equal to the package name. */
export const name = 'uniterra-space';

/** The launcher facts every read starts from. */
export const inject = ['profileContext'];

/** Where the window asks whether this launch owes a sentence. */
const BANNER_PATH = '/uniterra/space/banner';

/** Where the window says "not now". */
const DISMISS_PATH = '/uniterra/space/dismiss';

/**
 * One JSON response; the model is small and never cached, so a window reload
 * reads the record again.
 * @param body - the JSON-serializable body.
 * @param status - the HTTP status.
 * @returns the response.
 */
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * The decision this launch gets, or the reason it gets none.
 * @param home - the product home.
 * @returns the model the window renders.
 */
function bannerModelOf(home) {
  let model;
  try {
    model = spaceModelOf({ home });
  } catch (error) {
    // A headless call path with no home still has to answer, and it answers with
    // nothing to show rather than a failed page.
    return {
      status: 'refused',
      reason: `this window cannot read its disk use (${error?.message ?? String(error)})`,
      show: false,
    };
  }
  if (model.reading.kind !== 'ok') {
    // Never measured, or measured and damaged: no banner is owed, because a
    // banner reports a number and there is no number (I3). But the two readings
    // are different facts and the window has to say which (I8, REQ-F-F2-5): a
    // person whose record is damaged would otherwise be told to measure again
    // over a record that is broken.
    const notice = unmeasuredTextOf(model.reading);
    return {
      status: model.reading.kind === 'absent' ? 'unmeasured' : 'damaged',
      show: false,
      notice: { heading: notice.heading, detail: notice.detail, next: notice.command },
    };
  }
  const verdict = bannerVerdictOf({
    totalBytes: model.totalBytes,
    reclaimableBytes: model.reclaimableBytes,
    volume: model.volume,
    state: readSpaceState(home),
  });
  if (!verdict.show) return { status: 'quiet', show: false, reason: verdict.reason };
  const banner = bannerOf(
    { totalBytes: model.totalBytes, reclaimableBytes: model.reclaimableBytes },
    sizeText,
  );
  // Record that it was shown, so a person who never presses the button is not
  // asked again on the next launch (REQ-F-F6-1). Failing to record costs one
  // extra showing, never the banner.
  try {
    recordShown(home);
  } catch {
    // The banner is still owed to this launch.
  }
  return {
    status: 'show',
    show: true,
    reason: verdict.reason,
    // The figures the window quotes, so a reader can compare them with
    // `uniterra space` at the same moment (REQ-F-F6-1).
    totalBytes: model.totalBytes,
    reclaimableBytes: model.reclaimableBytes,
    measuredAt: model.record.measuredAt,
    title: banner.title,
    body: banner.body,
    takeALook: banner.takeALook,
    notNow: banner.notNow,
  };
}

/**
 * The plugin: answer the window, and record a dismissal.
 * @param ctx - the plugin context injected with `profileContext`.
 */
export function apply(ctx) {
  const home = ctx.profileContext?.home;
  if (typeof home !== 'string' || home === '') return;

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: BANNER_PATH,
          resource: async () => jsonResponse(bannerModelOf(home)),
        }),
      `${name}: banner route`,
    );

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: DISMISS_PATH,
          resource: async (request) => {
            if (request.method !== 'POST')
              return jsonResponse({ status: 'refused', reason: 'method' }, 405);
            let model;
            try {
              model = spaceModelOf({ home });
            } catch (error) {
              return jsonResponse(
                { status: 'failed', detail: error?.message ?? String(error) },
                502,
              );
            }
            if (model.reading.kind !== 'ok')
              return jsonResponse({ status: 'refused', reason: 'unmeasured' }, 409);
            try {
              // The footprint at dismissal is recorded with it, because "grew by
              // another 2 GB" cannot be computed without the number the person saw
              // (D7, REQ-F-F6-2).
              dismissBanner(home, { totalBytes: model.totalBytes });
            } catch (error) {
              return jsonResponse(
                { status: 'failed', detail: error?.message ?? String(error) },
                502,
              );
            }
            return jsonResponse({ status: 'ok', show: false });
          },
        }),
      `${name}: dismissal route`,
    );
  });
}
