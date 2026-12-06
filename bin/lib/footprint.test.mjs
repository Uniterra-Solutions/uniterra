/**
 * The footprint record's invariants, proven without a real machine.
 *
 * Four things this file exists to prove, because each of them is a promise the
 * product makes to a person rather than a fact about a file:
 *
 *   - a look never measures (REQ-A-C-1, REQ-F-F2-3);
 *   - "never measured" and "measured and damaged" are told apart (I8);
 *   - a record this version does not understand is refused and left alone
 *     (I8, REQ-F-F2-6);
 *   - a second writer is refused rather than queued (I9, REQ-F-F5-6).
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  acquireFootprintLock,
  ageText,
  FOOTPRINT_SCHEMA_VERSION,
  footprintPathOf,
  freshnessOf,
  readFootprint,
  sizeText,
  writeFootprint,
} from '../../packages/uniterra-space/src/index.js';
import { measure } from './walk.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-footprint-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** A fresh product home under the scratch directory. */
let counter = 0;
function home() {
  counter += 1;
  const path = join(scratch, `home-${String(counter)}`);
  mkdirSync(path, { recursive: true });
  return path;
}

/** A directory holding `files` files of `bytes` bytes each. */
function tree(name, files, bytes) {
  const path = join(scratch, name);
  rmSync(path, { recursive: true, force: true });
  mkdirSync(path, { recursive: true });
  for (let index = 0; index < files; index += 1) {
    writeFileSync(join(path, `f${String(index)}.bin`), 'x'.repeat(bytes));
  }
  return path;
}

describe('the footprint record', () => {
  it('says a machine has never been measured rather than reporting zero', () => {
    const reading = readFootprint(home());
    assert.equal(reading.kind, 'absent');
  });

  it('round-trips a measurement', () => {
    const productHome = home();
    writeFootprint(productHome, {
      measuredAt: '2026-12-05T00:00:00.000Z',
      entries: [
        {
          id: 'app',
          label: 'Application',
          path: '/tmp/x',
          kind: 'in-use',
          bytes: 1024,
          entries: 3,
          measuredAt: '2026-12-05T00:00:00.000Z',
        },
      ],
    });
    const reading = readFootprint(productHome);
    assert.equal(reading.kind, 'ok');
    assert.equal(reading.record.schemaVersion, FOOTPRINT_SCHEMA_VERSION);
    assert.equal(reading.record.entries[0].bytes, 1024);
  });

  it('calls a truncated record corrupt, not unmeasured', () => {
    const productHome = home();
    mkdirSync(join(productHome, 'occupancy'), { recursive: true });
    writeFileSync(footprintPathOf(productHome), '{"schemaVersion":1,"entries":[{"id":"a"');
    const reading = readFootprint(productHome);
    assert.equal(reading.kind, 'corrupt');
    assert.match(reading.detail, /is not readable as saved data/u);
  });

  it('calls a record with a missing field corrupt', () => {
    const productHome = home();
    mkdirSync(join(productHome, 'occupancy'), { recursive: true });
    writeFileSync(
      footprintPathOf(productHome),
      JSON.stringify({ schemaVersion: 1, measuredAt: 'x', entries: [{ id: 'a' }] }),
    );
    assert.equal(readFootprint(productHome).kind, 'corrupt');
  });

  it('refuses a record from a later release and leaves every byte of it alone', () => {
    const productHome = home();
    mkdirSync(join(productHome, 'occupancy'), { recursive: true });
    const body =
      '{\n  "schemaVersion": 99,\n  "measuredAt": "2030-01-01T00:00:00.000Z",\n  "entries": [],\n  "somethingNew": true\n}\n';
    writeFileSync(footprintPathOf(productHome), body);
    const reading = readFootprint(productHome);
    assert.equal(reading.kind, 'unknown-version');
    assert.equal(reading.version, 99);
    assert.equal(readFileSync(footprintPathOf(productHome), 'utf8'), body);
  });

  it('never measures on a read path', () => {
    const productHome = home();
    const reading = readFootprint(productHome);
    assert.equal(reading.kind, 'absent');
    // A read that measured would have created the directory to hold its result.
    assert.equal(readFootprint(productHome).kind, 'absent');
  });
});

describe('measuring', () => {
  it('counts the bytes and the entries of a tree', () => {
    const path = tree('measured', 4, 100);
    const measured = measure(path);
    assert.equal(measured.bytes, 400);
    assert.equal(measured.entries, 4);
  });

  it('measures a path that is gone as nothing, rather than failing', () => {
    const measured = measure(join(scratch, 'never-existed'));
    assert.equal(measured.bytes, 0);
    assert.equal(measured.entries, 0);
  });

  it('calls a tree nothing has written to since it was measured fresh', () => {
    const path = tree('fresh', 3, 10);
    // The tree is complete before it is measured, which is the only order in
    // which "measured" means what it says.
    const measured = measure(path);
    const entry = {
      path,
      bytes: measured.bytes,
      entries: measured.entries,
      measuredAt: measured.measuredAt,
    };
    assert.equal(freshnessOf(entry).fresh, true);
  });

  it('calls a tree written to after it was measured stale', () => {
    const path = tree('stale', 3, 10);
    const measured = measure(path);
    const later = new Date(Date.now() + 2000);
    writeFileSync(join(path, 'added.bin'), 'x');
    utimesSync(path, later, later);
    const entry = {
      path,
      bytes: measured.bytes,
      entries: measured.entries,
      measuredAt: measured.measuredAt,
    };
    assert.equal(freshnessOf(entry).fresh, false);
    assert.match(freshnessOf(entry).detail, /changed since it was measured/u);
  });

  it('calls a tree that is gone stale and says so', () => {
    const path = tree('removed', 1, 10);
    const measured = measure(path);
    rmSync(path, { recursive: true, force: true });
    const verdict = freshnessOf({
      path,
      bytes: measured.bytes,
      entries: measured.entries,
      measuredAt: measured.measuredAt,
    });
    assert.equal(verdict.fresh, false);
    assert.match(verdict.detail, /no longer there/u);
  });
});

describe('the single writer', () => {
  it('grants the lock once and refuses a second holder', () => {
    const productHome = home();
    const release = acquireFootprintLock(productHome);
    try {
      assert.throws(() => acquireFootprintLock(productHome), /already updating/u);
    } finally {
      release();
    }
  });

  it('grants the lock again after it is released', () => {
    const productHome = home();
    const release = acquireFootprintLock(productHome);
    release();
    const again = acquireFootprintLock(productHome);
    again();
  });

  it('replaces a lock whose holder is gone', () => {
    const productHome = home();
    mkdirSync(join(productHome, 'occupancy'), { recursive: true });
    // No process carries pid 2^31 - 1 on any supported platform.
    writeFileSync(join(productHome, 'occupancy', 'footprint.lock'), String(2 ** 31 - 1));
    const release = acquireFootprintLock(productHome);
    release();
  });
});

describe('the words a person reads', () => {
  it('writes a size in the unit a person expects', () => {
    assert.equal(sizeText(0), '0 B');
    assert.equal(sizeText(1536), '1.5 KB');
    assert.equal(sizeText(5.9 * 1024 ** 3), '5.9 GB');
  });

  it('writes an age in the words a person uses', () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    assert.equal(ageText('2026-12-05T11:59:30.000Z', now), 'just now');
    assert.equal(ageText('2026-12-05T11:50:00.000Z', now), '10 minutes ago');
    assert.equal(ageText('2026-12-05T09:00:00.000Z', now), '3 hours ago');
    assert.equal(ageText('2026-12-03T12:00:00.000Z', now), '2 days ago');
  });
});
