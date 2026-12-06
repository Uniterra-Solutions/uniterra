/**
 * The line a first start prints about the messaging bridge that was removed.
 *
 * Two things are being held here. The user's own connections must still be on
 * disk afterwards — the product explains, it does not clean up after itself. And
 * the line must appear once rather than on every launch, because a notice that
 * never stops is a notice nobody reads.
 */

import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { markRetiredImNoticed, retiredImConfigOf, retiredImNoticeOf } from './retired-im.mjs';

/**
 * A scratch product home.
 * @returns the path.
 */
function scratchHome() {
  return mkdtempSync(join(tmpdir(), 'uniterra-retired-im-'));
}

test('nothing is said on a machine that never used the retired bridge', () => {
  assert.equal(retiredImNoticeOf(scratchHome()), undefined);
});

test('a machine carrying the retired bridge data is told once, and its data survives', () => {
  const home = scratchHome();
  const directory = retiredImConfigOf(home);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'connections.json'), '{"one":"discord"}');

  const notice = retiredImNoticeOf(home);
  assert.ok(notice !== undefined);
  assert.match(notice, /no longer part of this product/u);
  assert.match(notice, /left untouched/u);

  // The line names where the data is, so a person can go and look.
  assert.ok(notice.includes(directory));
  // Saying so must not remove anything.
  assert.equal(existsSync(join(directory, 'connections.json')), true);
  assert.deepEqual(readdirSync(directory), ['connections.json']);

  // Told once: the next start is quiet.
  markRetiredImNoticed(home);
  assert.equal(retiredImNoticeOf(home), undefined);
  assert.equal(existsSync(join(directory, 'connections.json')), true);
});

test('a damaged notice record means saying it again rather than staying silent', () => {
  const home = scratchHome();
  mkdirSync(retiredImConfigOf(home), { recursive: true });
  writeFileSync(join(home, 'retired-im-notice.json'), 'not json');
  // Silence would be the wrong failure here: the user has not been told.
  assert.ok(retiredImNoticeOf(home) !== undefined);
});

test('the retired bridge is gone from the manifest and from all three profiles', () => {
  // #71's first two criteria. The profiles are generated from the manifest, so a
  // hand edit there is the mistake this guards; a manifest entry is the other.
  // Both are asserted on the files the product actually ships with, not on a copy.
  const root = new URL('../..', import.meta.url).pathname;
  const manifest = readFileSync(join(root, 'manifests', 'bundled.json'), 'utf8');
  assert.equal(
    manifest.includes('xmanrui'),
    false,
    'the manifest still declares the retired bridge',
  );
  assert.equal(
    manifest.includes('im-bridge'),
    false,
    'the manifest still declares the im-bridge member',
  );
  for (const name of ['uniterra', 'desktop', 'gateway']) {
    const profile = readFileSync(join(root, 'profiles', name, 'package.json'), 'utf8');
    assert.equal(
      profile.includes('xmanrui'),
      false,
      `${name} still depends on or bundles the retired bridge`,
    );
    assert.equal(profile.includes('im-bridge'), false, `${name} still lists the im-bridge member`);
  }
});
