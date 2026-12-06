/**
 * The installed copy's verdict and the replacement's order.
 *
 * The bug these tests pin: a destination that is a directory but not a bundle
 * was reported as another product's application, so `uniterra desktop` refused
 * every later start instead of putting a copy there. The same tests keep the
 * replacement from consuming the installed copy before the new one exists — the
 * mechanism that can produce such a directory in the first place.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PRODUCT_IDENTIFIER } from './brand.js';
import { installApplication, installedAppState } from './install-app.js';

/** A record that names one publication; only its presence matters to the verdict. */
const RECORD = {
  productName: 'uniterra',
  identifier: PRODUCT_IDENTIFIER,
  version: '0.2.2-rc.5',
  shellDigest: 'digest',
  repository: '/checkout',
  appPath: '/checkout/published/uniterra.app',
  publishedAt: '2026-12-05T14:44:13.500Z',
  installedPath: '',
  installedFrom: '',
};

/**
 * A scratch directory, removed after the test even when it failed.
 * @param {import('node:test').TestContext} context - the test.
 * @returns {string} the directory.
 */
function scratch(context) {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-install-app-'));
  context.after(() => {
    spawnSync('/usr/bin/chflags', ['-R', 'nouchg', root], { encoding: 'utf8' });
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

/**
 * Write a readable application bundle.
 * @param {string} path - the `.app` directory.
 * @param {string} identifier - its bundle identifier.
 * @param {string} marker - a file inside its resources.
 */
function writeBundle(path, identifier, marker) {
  mkdirSync(join(path, 'Contents', 'MacOS'), { recursive: true });
  mkdirSync(join(path, 'Contents', 'Resources'), { recursive: true });
  writeFileSync(
    join(path, 'Contents', 'Info.plist'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0"><dict>',
      `  <key>CFBundleIdentifier</key><string>${identifier}</string>`,
      '  <key>CFBundleName</key><string>uniterra</string>',
      '  <key>CFBundleDisplayName</key><string>uniterra</string>',
      '  <key>CFBundleShortVersionString</key><string>0.2.2-rc.5</string>',
      '  <key>CFBundleExecutable</key><string>uniterra</string>',
      '</dict></plist>',
      '',
    ].join('\n'),
  );
  writeFileSync(join(path, 'Contents', 'MacOS', 'uniterra'), '#!/bin/sh\nexit 0\n', {
    mode: 0o755,
  });
  writeFileSync(join(path, 'Contents', 'Resources', marker), `${marker}\n`);
}

test("a destination that is not a bundle is damaged, not another product's", (context) => {
  const root = scratch(context);
  const destination = join(root, 'Applications', 'uniterra.app');
  mkdirSync(
    join(destination, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules'),
    { recursive: true },
  );
  const state = installedAppState({
    record: RECORD,
    recordPath: join(root, 'record.json'),
    destination,
  });
  assert.equal(state.installed, false);
  assert.equal(state.foreign, false);
  assert.equal(state.damaged, true);
});

test('a destination that is not there is neither installed nor damaged', (context) => {
  const root = scratch(context);
  const state = installedAppState({
    record: RECORD,
    recordPath: join(root, 'record.json'),
    destination: join(root, 'uniterra.app'),
  });
  assert.equal(state.installed, false);
  assert.equal(state.foreign, false);
  assert.equal(state.damaged, false);
});

test('a readable bundle carrying another identifier is still foreign', {
  skip: process.platform !== 'darwin',
}, (context) => {
  const root = scratch(context);
  const destination = join(root, 'uniterra.app');
  writeBundle(destination, 'com.example.other', 'keep.the-other-product');
  const state = installedAppState({
    record: RECORD,
    recordPath: join(root, 'record.json'),
    destination,
  });
  assert.equal(state.foreign, true);
  assert.equal(state.damaged, false);
  assert.match(state.detail, /com\.example\.other/u);
});

test('a damaged destination is replaced instead of refused', {
  skip: process.platform !== 'darwin',
}, (context) => {
  const root = scratch(context);
  const published = join(root, 'published', 'uniterra.app');
  const destination = join(root, 'Applications', 'uniterra.app');
  writeBundle(published, PRODUCT_IDENTIFIER, 'published.copy');
  mkdirSync(
    join(destination, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules'),
    { recursive: true },
  );
  const recordPath = join(root, 'record.json');
  const outcome = installApplication({
    publishedPath: published,
    destination,
    recordPath,
    record: RECORD,
  });
  assert.equal(outcome.ok, true);
  assert.equal(existsSync(join(destination, 'Contents', 'Info.plist')), true);
  assert.equal(existsSync(join(destination, 'Contents', 'Resources', 'published.copy')), true);
});

test('a replacement that cannot delete the old copy still installs the new one', {
  skip: process.platform !== 'darwin',
}, (context) => {
  const root = scratch(context);
  const published = join(root, 'published', 'uniterra.app');
  const destination = join(root, 'Applications', 'uniterra.app');
  writeBundle(published, PRODUCT_IDENTIFIER, 'new.copy');
  writeBundle(destination, PRODUCT_IDENTIFIER, 'old.copy');
  const immovable = join(
    destination,
    'Contents',
    'Resources',
    'app.asar.unpacked',
    'dsh',
    'node_modules',
  );
  mkdirSync(immovable, { recursive: true });
  spawnSync('/usr/bin/chflags', ['uchg', immovable], { encoding: 'utf8' });
  const recordPath = join(root, 'record.json');
  const outcome = installApplication({
    publishedPath: published,
    destination,
    recordPath,
    record: RECORD,
  });
  assert.equal(outcome.ok, true);
  // The installed copy is the new application, not a half-deleted directory.
  assert.equal(existsSync(join(destination, 'Contents', 'Info.plist')), true);
  assert.equal(existsSync(join(destination, 'Contents', 'Resources', 'new.copy')), true);
  assert.equal(existsSync(join(destination, 'Contents', 'Resources', 'old.copy')), false);
});
