/**
 * The one sentence about disk the product is allowed to say on its own.
 *
 * A banner that speaks too often becomes noise a person learns to ignore, so
 * the rules are narrow and each is asserted: the threshold needs both a size and
 * something removable, a refusal is respected for thirty days, growth ends the
 * quiet period, and dismissing changes nothing on disk.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  bannerOf,
  bannerVerdictOf,
  dismissBanner,
  FREE_FRACTION_THRESHOLD,
  readSpaceState,
  recordShown,
  SHOWN_LIMIT,
  spaceStatePathOf,
  thresholdOf,
  writeSpaceState,
} from '../../packages/uniterra-space/src/index.js';

const GB = 1024 ** 3;
const scratch = mkdtempSync(join(tmpdir(), 'uniterra-banner-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function home() {
  counter += 1;
  const path = join(scratch, `h${String(counter)}`);
  mkdirSync(path, { recursive: true });
  return path;
}

describe('when it may speak at all', () => {
  it('stays quiet when too little is removable, however large the footprint', () => {
    assert.equal(
      thresholdOf({ totalBytes: 40 * GB, reclaimableBytes: 1 * GB, volume: undefined }).speak,
      false,
    );
  });

  it('speaks when the footprint is large and enough is removable', () => {
    assert.equal(
      thresholdOf({ totalBytes: 9 * GB, reclaimableBytes: 3 * GB, volume: undefined }).speak,
      true,
    );
  });

  it('speaks when the disk is nearly full even if the footprint is not large', () => {
    const volume = { free: 0.1, total: 1 };
    assert.equal(thresholdOf({ totalBytes: 5 * GB, reclaimableBytes: 3 * GB, volume }).speak, true);
  });

  it('stays quiet on a huge disk where 9 GB is nothing', () => {
    const volume = { free: 0.8, total: 1 };
    assert.equal(
      thresholdOf({ totalBytes: 6 * GB, reclaimableBytes: 1 * GB, volume }).speak,
      false,
    );
  });

  it('uses a free-space fraction of fifteen percent', () => {
    assert.equal(FREE_FRACTION_THRESHOLD, 0.15);
    const justAbove = { free: 0.16, total: 1 };
    const justBelow = { free: 0.14, total: 1 };
    assert.equal(
      thresholdOf({ totalBytes: 5 * GB, reclaimableBytes: 3 * GB, volume: justAbove }).speak,
      false,
    );
    assert.equal(
      thresholdOf({ totalBytes: 5 * GB, reclaimableBytes: 3 * GB, volume: justBelow }).speak,
      true,
    );
  });
});

describe('a person who said not now', () => {
  const loud = { totalBytes: 9 * GB, reclaimableBytes: 3 * GB, volume: undefined };

  it('is not asked again within thirty days', () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const verdict = bannerVerdictOf({
      ...loud,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now,
    });
    assert.equal(verdict.show, false);
  });

  it('is asked again after thirty days', () => {
    const now = new Date('2027-01-10T12:00:00.000Z');
    const verdict = bannerVerdictOf({
      ...loud,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now,
    });
    assert.equal(verdict.show, true);
    assert.match(verdict.reason, /thirty days/u);
  });

  it('is asked again when the footprint grew by another 2 GB', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    const verdict = bannerVerdictOf({
      totalBytes: 11.5 * GB,
      reclaimableBytes: 3 * GB,
      volume: undefined,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now,
    });
    assert.equal(verdict.show, true);
    assert.match(verdict.reason, /grew/u);
  });

  it('is not asked again for growth below 2 GB', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    const verdict = bannerVerdictOf({
      totalBytes: 10 * GB,
      reclaimableBytes: 3 * GB,
      volume: undefined,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now,
    });
    assert.equal(verdict.show, false);
  });

  it('is asked when there was no dismissal at all', () => {
    const verdict = bannerVerdictOf({
      ...loud,
      state: {},
      now: new Date('2026-12-05T12:00:00.000Z'),
    });
    assert.equal(verdict.show, true);
  });
});

describe('saying not now', () => {
  it('records the moment and the footprint the person was looking at', () => {
    const h = home();
    dismissBanner(h, { totalBytes: 9 * GB }, new Date('2026-12-05T12:00:00.000Z'));
    const state = readSpaceState(h);
    assert.equal(state.dismissedAt, '2026-12-05T12:00:00.000Z');
    assert.equal(state.footprintAtDismissal, 9 * GB);
  });

  it('keeps the setting it does not own', () => {
    const h = home();
    writeSpaceState(h, { keepVersions: 3 });
    dismissBanner(h, { totalBytes: 9 * GB }, new Date('2026-12-05T12:00:00.000Z'));
    assert.equal(readSpaceState(h).keepVersions, 3);
  });

  it('changes no size on disk: only the preference file is written', () => {
    const h = home();
    const before = readdirSyncSafe(h);
    dismissBanner(h, { totalBytes: 9 * GB });
    const after = readdirSyncSafe(h);
    assert.deepEqual(after, [...before, 'occupancy'].sort());
    // Nothing outside the occupancy directory was created or touched.
    const created = after.filter((name) => !before.includes(name));
    assert.deepEqual(created, ['occupancy']);
  });

  it("lives in the user's own file, not in the backend's state record", () => {
    const h = home();
    dismissBanner(h, { totalBytes: 9 * GB });
    const path = spaceStatePathOf(h);
    assert.match(path, /occupancy/u);
    assert.equal(path.includes('gateway'), false);
    assert.equal(path.endsWith('space.json'), true);
    assert.equal(readFileSync(path, 'utf8').includes('token'), false);
  });
});

describe('what it says', () => {
  it('states the footprint and the removable part, and offers two choices', () => {
    const banner = bannerOf(
      { totalBytes: 9.4 * GB, reclaimableBytes: 5.2 * GB },
      (bytes) => `${(bytes / GB).toFixed(1)} GB`,
    );
    assert.match(banner.title, /uniterra is using 9\.4 GB/u);
    assert.match(banner.body, /5\.2 GB/u);
    assert.equal(banner.takeALook, 'Take a look');
    assert.equal(banner.notNow, 'Not now');
  });
});

/**
 * The names in a directory, sorted, without failing when it is empty.
 * @param {string} path - the directory.
 * @returns {string[]} the names.
 */
function readdirSyncSafe(path) {
  const { readdirSync } = process.getBuiltinModule('node:fs');
  try {
    return readdirSync(path).sort();
  } catch {
    return [];
  }
}

describe('it speaks a bounded number of times', () => {
  const loud = { totalBytes: 9 * GB, reclaimableBytes: 3 * GB, volume: undefined };
  const now = new Date('2026-12-05T12:00:00.000Z');

  it('shows once to a person who never answers, and then stops', () => {
    // REQ-F-F6-1: once, and not again within five opens. A banner that returns on
    // every launch is the "learned past" failure the requirement names.
    let state = {};
    const first = bannerVerdictOf({ ...loud, state, now });
    assert.equal(first.show, true);
    state = { shownCount: 1 };
    for (let open = 0; open < 5; open += 1) {
      assert.equal(bannerVerdictOf({ ...loud, state, now }).show, false);
    }
  });

  it('counts a showing', () => {
    const h = home();
    recordShown(h, now);
    assert.equal(readSpaceState(h).shownCount, 1);
    assert.equal(readSpaceState(h).lastShownAt, now.toISOString());
  });

  it('still speaks after thirty days have passed since a dismissal', () => {
    const later = new Date('2027-01-20T12:00:00.000Z');
    const verdict = bannerVerdictOf({
      ...loud,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now: later,
    });
    assert.equal(verdict.show, true);
  });
});

describe('the growth boundary', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');

  it('speaks when the footprint grew by exactly 2 GB', () => {
    // The requirement says "2 GB 以上", which includes 2.0.
    const verdict = bannerVerdictOf({
      totalBytes: 11 * GB,
      reclaimableBytes: 3 * GB,
      volume: undefined,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now,
    });
    assert.equal(verdict.show, true);
    assert.match(verdict.reason, /grew/u);
  });

  it('stays quiet just below 2 GB', () => {
    const verdict = bannerVerdictOf({
      totalBytes: 10.9 * GB,
      reclaimableBytes: 3 * GB,
      volume: undefined,
      state: { dismissedAt: '2026-12-01T12:00:00.000Z', footprintAtDismissal: 9 * GB },
      now,
    });
    assert.equal(verdict.show, false);
  });
});

describe('the showing limit is a decision, not an accident', () => {
  it('is one, which is what "once" means', () => {
    // REQ-F-F6-1 says the banner appears once. This test pins the constant
    // itself, so raising it is a decision someone makes and a test they have to
    // change, rather than a number that drifts.
    assert.equal(SHOWN_LIMIT, 1);
  });

  it('stops at exactly SHOWN_LIMIT showings, whatever that number is', () => {
    // The behavioural half, written against the constant rather than against 1:
    // a person who never answers is shown it SHOWN_LIMIT times and never again.
    const loud = { totalBytes: 9 * GB, reclaimableBytes: 3 * GB, volume: undefined };
    const now = new Date('2026-12-05T12:00:00.000Z');
    for (let shown = 0; shown < SHOWN_LIMIT; shown += 1) {
      assert.equal(
        bannerVerdictOf({ ...loud, state: { shownCount: shown }, now }).show,
        true,
        `showing ${String(shown + 1)} of ${String(SHOWN_LIMIT)} should still speak`,
      );
    }
    assert.equal(
      bannerVerdictOf({ ...loud, state: { shownCount: SHOWN_LIMIT }, now }).show,
      false,
      `showing ${String(SHOWN_LIMIT + 1)} should be silent`,
    );
  });

  it('the requirement allows at most five opens, and the limit is inside it', () => {
    // The requirement's own bound: once, and not again within five opens.
    assert.ok(SHOWN_LIMIT >= 1, 'it must be shown at least once');
    assert.ok(SHOWN_LIMIT <= 5, 'showing it more than five times would breach the requirement');
  });
});
