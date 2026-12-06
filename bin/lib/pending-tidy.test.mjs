/**
 * D4 as a conjunction, shown on the machines that make the difference visible.
 *
 * The condition is "the update is done AND the new version has started at
 * least once". A test that let a machine with no history tidy up was asserting
 * the opposite, so these cases are written around the two halves separately:
 * nothing to start, and a start that belongs to another version.
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { appendLaunch, readLaunches } from '../../packages/uniterra-space/src/index.js';
import {
  clearPendingTidy,
  notePendingTidy,
  pendingTidyPathOf,
  readPendingTidy,
  tidyOwedBy,
} from './pending-tidy.mjs';
import { retentionMayRun } from './update.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-pending-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function home() {
  counter += 1;
  const path = join(scratch, `h${String(counter)}`);
  mkdirSync(path, { recursive: true });
  return path;
}

/** Record one successful start. */
function start(h, version, at) {
  appendLaunch(h, { version, source: `/src/${version}`, at: new Date(at) });
}

describe('the update half of D4', () => {
  it('does not remove anything when the new version has not started', () => {
    const h = home();
    start(h, '1.0.1', '2026-12-04T00:00:00.000Z');
    const verdict = retentionMayRun({
      launches: { current: { version: '1.0.1' } },
      version: '1.0.2',
    });
    assert.equal(verdict.mayRun, false);
    assert.match(verdict.reason, /has not been started yet/u);
    void h;
  });

  it('removes once the new version has started', () => {
    const verdict = retentionMayRun({
      launches: { current: { version: '1.0.2' } },
      version: '1.0.2',
    });
    assert.equal(verdict.mayRun, true);
  });
});

describe('the note an update leaves behind', () => {
  it('is written for the version that owes it', () => {
    const h = home();
    notePendingTidy(h, { version: '1.0.2', at: new Date('2026-12-05T00:00:00.000Z') });
    const note = readPendingTidy(h);
    assert.equal(note.version, '1.0.2');
    assert.equal(note.at, '2026-12-05T00:00:00.000Z');
  });

  it('is paid by a start of that version', () => {
    const h = home();
    notePendingTidy(h, { version: '1.0.2' });
    const owed = tidyOwedBy({ home: h, version: '1.0.2' });
    assert.equal(owed.owes, true);
  });

  it('is not paid by a start of another version', () => {
    // An older version that happens to start must not remove the trees the
    // newer delivery needs.
    const h = home();
    notePendingTidy(h, { version: '1.0.2' });
    const owed = tidyOwedBy({ home: h, version: '1.0.1' });
    assert.equal(owed.owes, false);
    assert.match(owed.reason, /belongs to 1\.0\.2/u);
    assert.equal(
      existsSync(pendingTidyPathOf(h)),
      true,
      'the note waits for the version that owes it',
    );
  });

  it('is nothing owed when no update left one', () => {
    assert.equal(tidyOwedBy({ home: home(), version: '1.0.2' }).owes, false);
  });

  it('is cleared once paid', () => {
    const h = home();
    notePendingTidy(h, { version: '1.0.2' });
    clearPendingTidy(h);
    assert.equal(readPendingTidy(h), undefined);
  });

  it('is not read from a torn file', () => {
    const h = home();
    mkdirSync(join(h, 'occupancy'), { recursive: true });
    writeFileSync(pendingTidyPathOf(h), '{"version":');
    assert.equal(readPendingTidy(h), undefined);
  });
});

describe('the start that pays it', () => {
  it('a machine upgraded into this feature cannot tidy until it has started once', () => {
    // No history at all: the note is what carries the debt forward, and the
    // gate refuses until a start of the new version is recorded.
    const h = home();
    assert.deepEqual(readLaunches(h), []);
    const verdict = retentionMayRun({ launches: { current: undefined }, version: '1.0.2' });
    assert.equal(verdict.mayRun, false);
    notePendingTidy(h, { version: '1.0.2', reason: verdict.reason });
    assert.equal(tidyOwedBy({ home: h, version: '1.0.2' }).owes, true);
    // And once that start happens, the gate opens.
    start(h, '1.0.2', '2026-12-05T00:00:00.000Z');
    const after = retentionMayRun({
      launches: { current: { version: '1.0.2' } },
      version: '1.0.2',
    });
    assert.equal(after.mayRun, true);
  });

  it('writes the note where an uninstall would take it with the home', () => {
    const h = home();
    notePendingTidy(h, { version: '1.0.2' });
    assert.match(pendingTidyPathOf(h), /occupancy/u);
    assert.equal(readFileSync(pendingTidyPathOf(h), 'utf8').includes('1.0.2'), true);
  });
});
