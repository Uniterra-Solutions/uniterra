/**
 * What the publication hands the packaging run.
 *
 * The run executes on the environment service, so the only way to see its
 * environment is the value `publishApplication` passes to `runtime.environment`.
 * A delivered tree has no Git, and the run must carry the commit the delivery
 * recorded or the vendored entry refuses it; a checkout must not carry a
 * recorded commit, because its own Git is the authority there.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PRODUCT_NAME } from './brand.js';
import { publishApplication } from './publish.js';

/** The commit a delivery record carries. */
const COMMIT = '24aa3979e3d1e80dba503ef508ddb7aad1cef274';

/**
 * A checkout-shaped repository and the real files the publication inspects.
 * @param recordedCommit - the delivery's commit, or undefined for a Git checkout.
 * @returns the repository, the icon service, and a cleanup.
 */
function fixture(recordedCommit) {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-publish-run-'));
  const vendoredRoot = join(root, 'vendor', 'dsh-harness');
  const packagingOutput = join(root, 'out');
  const icons = join(root, 'icons');
  for (const directory of [vendoredRoot, packagingOutput, icons]) {
    // The paths only have to be directories: the run exits before it reads them.
    mkdirSync(directory, { recursive: true });
  }
  const macIcon = join(icons, 'mac.icns');
  const smallIcon = join(icons, 'small.png');
  writeFileSync(macIcon, 'icns');
  writeFileSync(smallIcon, 'png');
  writeFileSync(join(root, 'shell.js'), '// shell\n');
  return {
    repository: {
      root,
      vendoredRoot,
      packagingScript: join('scripts', 'package-target.ts'),
      packagingTarget: 'mac-arm64',
      packagingOutput,
      artifacts: [join(root, 'shell.js')],
      ...(recordedCommit === undefined ? {} : { recordedCommit }),
    },
    icon: { assets: () => ({ macIcon, smallIcon }) },
    home: join(root, 'home'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

/**
 * Run the publication with a launcher that exits 1, capturing the environment.
 * @param recordedCommit - the delivery's commit, or undefined for a Git checkout.
 * @returns the captured environment and the publication's answer.
 */
function publishOnce(recordedCommit) {
  const { repository, icon, home, cleanup } = fixture(recordedCommit);
  const captured = [];
  const runtime = {
    packageManager: { command: '/bin/sh', args: ['-c', 'exit 1'] },
    environment: (extra) => {
      captured.push(extra);
      return Object.fromEntries(
        Object.entries(extra).map(([name, value]) => [name, String(value)]),
      );
    },
  };
  try {
    const result = publishApplication({
      home,
      repository,
      runtime,
      icon,
      now: '2026-12-05T00:00:00.000Z',
    });
    return { captured, result };
  } finally {
    cleanup();
  }
}

test('a delivered tree hands the packaging run the commit it recorded', () => {
  const { captured, result } = publishOnce(COMMIT);
  assert.equal(captured.length, 1);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'package-failed');
  assert.equal(result.detail, 'the packaging run ended with exit 1');
  const environment = captured[0];
  assert.equal(environment.DSH_DESKTOP_BUILD_COMMIT, COMMIT);
  assert.equal(environment.DSH_DESKTOP_BUILD_DIRTY, '0');
  assert.equal(environment.DSH_CLIENT_COMMIT_HASH, COMMIT);
  assert.equal(environment.DSH_DESKTOP_BRAND_PRODUCT_NAME, PRODUCT_NAME);
});

test('a checkout hands no recorded commit, so the run reads its own Git', () => {
  const { captured } = publishOnce(undefined);
  const environment = captured[0];
  assert.equal(environment.DSH_DESKTOP_BUILD_COMMIT, undefined);
  assert.equal(environment.DSH_DESKTOP_BUILD_DIRTY, undefined);
  assert.equal(environment.DSH_CLIENT_COMMIT_HASH, undefined);
  assert.equal(environment.DSH_DESKTOP_BRAND_PRODUCT_NAME, PRODUCT_NAME);
});
