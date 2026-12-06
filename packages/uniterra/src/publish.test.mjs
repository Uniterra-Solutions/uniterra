/**
 * The publication gate: which packaged bundles may be recorded as this product's
 * application, and which are refused by name.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PRODUCT_IDENTIFIER, PRODUCT_NAME } from './brand.js';
import { hasUpdateFeed } from './bundle.js';
import { buildProvenance, judgePackagedBundle } from './publish.js';

/** The release commit a delivered tree's record carries. */
const COMMIT = '24aa3979e3d1e80dba503ef508ddb7aad1cef274';

/** The facts a bundle this product packaged declares. */
const FACTS = {
  identifier: PRODUCT_IDENTIFIER,
  name: PRODUCT_NAME,
  displayName: PRODUCT_NAME,
  version: '1.0.0',
  executable: 'uniterra',
};

/**
 * Create a minimal `.app` directory with an executable and an optional feed.
 * @param options.feed - whether electron-builder's app-update.yml is present.
 * @returns the bundle directory.
 */
function packagedBundle({ feed = false } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-bundle-'));
  mkdirSync(join(directory, 'Contents', 'MacOS'), { recursive: true });
  writeFileSync(join(directory, 'Contents', 'MacOS', 'uniterra'), '');
  if (feed) {
    mkdirSync(join(directory, 'Contents', 'Resources'), { recursive: true });
    writeFileSync(
      join(directory, 'Contents', 'Resources', 'app-update.yml'),
      'provider: generic\n',
    );
  }
  return directory;
}

/** The executable path the facts name. */
function executableOf(directory) {
  return join(directory, 'Contents', 'MacOS', 'uniterra');
}

test('a bundle this product packaged may be recorded', () => {
  const directory = packagedBundle();
  try {
    assert.equal(hasUpdateFeed(directory), false);
    assert.equal(
      judgePackagedBundle({
        appPath: directory,
        facts: FACTS,
        executable: executableOf(directory),
      }),
      undefined,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a bundle that kept another identity is refused', () => {
  const directory = packagedBundle();
  try {
    const refusal = judgePackagedBundle({
      appPath: directory,
      facts: { ...FACTS, identifier: 'com.example.other' },
      executable: executableOf(directory),
    });
    assert.equal(refusal.reason, 'package-failed');
    assert.match(refusal.detail, /com\.example\.other/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a bundle whose display name is the product but whose name is empty may be recorded', () => {
  const directory = packagedBundle();
  try {
    const refusal = judgePackagedBundle({
      appPath: directory,
      facts: { ...FACTS, name: '', displayName: PRODUCT_NAME },
      executable: executableOf(directory),
    });
    assert.equal(refusal, undefined);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a bundle with no version or no executable is refused', () => {
  const directory = packagedBundle();
  try {
    assert.equal(
      judgePackagedBundle({
        appPath: directory,
        facts: { ...FACTS, version: '' },
        executable: executableOf(directory),
      }).reason,
      'package-failed',
    );
    assert.equal(
      judgePackagedBundle({
        appPath: directory,
        facts: { ...FACTS, executable: 'missing' },
        executable: join(directory, 'Contents', 'MacOS', 'missing'),
      }).reason,
      'package-failed',
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a bundle carrying an app-side update feed is refused', () => {
  const directory = packagedBundle({ feed: true });
  try {
    assert.equal(hasUpdateFeed(directory), true);
    const refusal = judgePackagedBundle({
      appPath: directory,
      facts: FACTS,
      executable: executableOf(directory),
    });
    assert.equal(refusal.reason, 'app-update-feed');
    assert.match(refusal.detail, /app-update\.yml/u);
    assert.match(refusal.detail, /this product's CLI owns updates/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a delivered tree names the commit the packaging entry must record', () => {
  assert.deepEqual(buildProvenance({ recordedCommit: COMMIT }), {
    DSH_DESKTOP_BUILD_COMMIT: COMMIT,
    DSH_DESKTOP_BUILD_DIRTY: '0',
    DSH_CLIENT_COMMIT_HASH: COMMIT,
  });
});

test('a checkout passes no recorded commit, so the packaging entry reads Git', () => {
  assert.deepEqual(buildProvenance({}), {});
});
