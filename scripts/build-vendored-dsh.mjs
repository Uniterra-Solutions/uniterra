#!/usr/bin/env node
/**
 * Build the vendored DeepSeek Harness source (vendor/dsh-harness).
 *
 * The vendored tree is upstream's monorepo, not a workspace member: it carries
 * its own pnpm-workspace.yaml and pnpm-lock.yaml, so it installs and builds
 * through its own lifecycle. This script is the one entry point for that
 * lifecycle, and it never touches the parent repository's Git config.
 *
 *   node scripts/build-vendored-dsh.mjs                  # install + full build
 *   node scripts/build-vendored-dsh.mjs --no-install     # keep the current install
 *   node scripts/build-vendored-dsh.mjs --host-only      # host libs only (fast loop)
 *
 * See vendor/dsh-harness/VENDOR.md for the pin ledger and the divergence log.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MINIMUM_NODE = [24, 9, 0];

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendoredRoot = join(repoRoot, 'vendor', 'dsh-harness');
const cliEntry = join(vendoredRoot, 'apps', 'cli', 'lib', 'bin.js');
const args = new Set(process.argv.slice(2));

function fail(message) {
  console.error('[vendor-dsh] ' + message);
  process.exit(1);
}

function nodeVersionAtLeast(minimum) {
  const current = process.versions.node.split('.').map(Number);
  for (let index = 0; index < minimum.length; index += 1) {
    if (current[index] > minimum[index]) return true;
    if (current[index] < minimum[index]) return false;
  }
  return true;
}

if (!existsSync(join(vendoredRoot, 'package.json'))) {
  fail('vendor/dsh-harness not found - the vendored DeepSeek Harness source tree is missing.');
}

if (!nodeVersionAtLeast(MINIMUM_NODE)) {
  fail(
    'vendor/dsh-harness requires Node >= ' +
      MINIMUM_NODE.join('.') +
      ' (upstream engines), but this process runs ' +
      process.versions.node +
      '. Switch Node (see .nvmrc) and re-run.',
  );
}

function run(command, description) {
  console.log('\n[vendor-dsh] ' + description);
  const result = spawnSync('pnpm', command, {
    cwd: vendoredRoot,
    env: { ...process.env, CI: '1' },
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    const code = result.status ?? 1;
    fail(description + ' failed (exit ' + String(code) + ')');
  }
}

if (!args.has('--no-install')) {
  run(['install', '--frozen-lockfile'], 'pnpm install --frozen-lockfile');
}

if (args.has('--host-only')) {
  run(['run', 'build:lib:host'], 'pnpm run build:lib:host (host libraries only)');
} else {
  run(['run', 'build'], 'pnpm run build (artifacts + aggregate checks)');
}

if (!existsSync(cliEntry)) {
  fail('expected CLI entry missing: ' + cliEntry);
}

console.log('\n[vendor-dsh] vendored CLI ready: ' + cliEntry);

const version = spawnSync(process.execPath, [cliEntry, '--version'], {
  cwd: vendoredRoot,
  encoding: 'utf8',
});
if (version.status === 0 && typeof version.stdout === 'string') {
  console.log('[vendor-dsh] cli --version: ' + version.stdout.trim());
} else {
  console.log('[vendor-dsh] cli --version did not run; inspect the build output above.');
}

// The two profile manifests under profiles/ are derived from
// manifests/bundled.json, so every build walks the manifest before it can be
// called complete; a manifest that names no bundle for a profile fails here.
console.log('\n[vendor-dsh] node scripts/build-bundled.mjs');
const bundled = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'build-bundled.mjs')], {
  cwd: repoRoot,
  stdio: 'inherit',
});
if (bundled.status !== 0) {
  fail('node scripts/build-bundled.mjs failed (exit ' + String(bundled.status ?? 1) + ')');
}
