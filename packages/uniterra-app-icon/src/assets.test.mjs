import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { packagingAssets } from './assets.js';

test('the packaging assets are the artwork this bundle ships', () => {
  const { macIcon, smallIcon } = packagingAssets();
  assert.match(macIcon, /assets\/uniterra\.icns$/);
  assert.match(smallIcon, /assets\/icon\.png$/);
  // The four-byte signatures, not the file names, are what the packaging tools read.
  assert.equal(readFileSync(macIcon).subarray(0, 4).toString('latin1'), 'icns');
  assert.equal(readFileSync(smallIcon).subarray(1, 4).toString('latin1'), 'PNG');
});
