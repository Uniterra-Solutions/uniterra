/**
 * The product's declared identity: the values the packaging run publishes.
 *
 * The version and title below are read from the same package manifest the CLI
 * reads, so a delivery cannot ship a bundle whose About panel names a version
 * the product never published.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PRODUCT_NAME, PRODUCT_VERSION, packagingEnvironment } from './brand.js';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('the product version is the package version this delivery publishes', () => {
  assert.equal(PRODUCT_VERSION, manifest.version);
});

test('the packaging environment names the product and its version', () => {
  const environment = packagingEnvironment({
    macIcon: '/icons/mac.icns',
    smallIcon: '/icons/small.png',
  });
  assert.equal(environment.DSH_DESKTOP_BRAND_PRODUCT_VERSION, PRODUCT_VERSION);
  assert.equal(environment.DSH_DESKTOP_BRAND_PRODUCT_NAME, PRODUCT_NAME);
  assert.equal(environment.DSH_CLIENT_TITLE, PRODUCT_NAME);
});
