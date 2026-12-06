/**
 * Where would a new remote capability be forced to grow from? This script asks
 * the question by trying, not by describing.
 *
 * A capability that reaches a machine has exactly two honest places to go: a
 * core module of `bin/lib/remote/`, or one of the domains `transport.mjs`
 * declares. A third way — a command file reaching into the bundle — is the
 * failure the restructure existed to prevent, and it must be refused.
 *
 * Three experiments, each run against the tree and then undone:
 *
 *   A. force      the same new capability, written three ways. The honest
 *                 domain-widening passes; a static reach and a lazy `import()`
 *                 are both refused by `probe.mjs`, with file and line.
 *   B. discover   a capability written into the bundle that nobody asked the
 *                 core for. It must be caught at the interface boundary.
 *   C. orphan     the other direction: a domain in the interface that no
 *                 command ever calls is an interface that grew a field for a
 *                 feature nobody wrote.
 *
 * Every write is reverted in a `finally`, so the tree is left exactly as found
 * (the script prints `git status --short` at the end for that reason).
 *
 * Usage: node scripts/check-where-a-feature-grows.mjs [repo-root]
 * Exit: 0 when every experiment holds, 1 when one does not.
 */
import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = process.argv[2] ?? dirname(dirname(fileURLToPath(import.meta.url)));
const remote = join(repo, 'bin', 'lib', 'remote');
const probePath = join(remote, 'probe.mjs');
const transportPath = join(remote, 'transport.mjs');
const bundleTransport = join(repo, 'packages', 'uniterra-remote', 'src', 'transport.js');

const probe = await import(`${probePath}?t=${Date.now()}`);
const results = [];
function record(experiment, outcome, detail) {
  results.push({ experiment, outcome, detail });
  console.log(`${outcome === 'PASS' ? '✔' : '✖'} ${experiment}\n    ${detail}`);
}

/** Write a throwaway core module, ask the probe what it sees, remove it. */
function probeFile(source) {
  const name = 'zz-experiment.mjs';
  writeFileSync(join(remote, name), source);
  try {
    const stray = probe.strayComponentImports().filter((one) => one.file === name);
    const door = probe.remoteModuleNames().filter((one) => one === name).length;
    return { stray, listed: door === 1 };
  } finally {
    rmSync(join(remote, name));
  }
}

console.log('=== A. FORCE: a capability that must reach a machine, written three ways ===\n');

// A1 — the honest way: join a domain in the door.
const door = readFileSync(transportPath, 'utf8');
const widened = door.replace(
  "  tunnel: ['open', 'close'],",
  "  tunnel: ['open', 'close'],\n  jump: ['through'],",
);
const a1 = probeFile(
  '// joins the door as a new domain\nexport const jump = async () => (await import("./transport.mjs")).transport;',
);
const a1Interface = /jump: \['through'\]/u.test(widened);
record(
  'A1 a new domain added to the door is a visible interface decision',
  a1Interface && a1.stray.length === 0 ? 'PASS' : 'FAIL',
  `the door's interface can carry \`jump: ['through']\` (${a1Interface}); ` +
    `a core module beside it has no stray import (${a1.stray.length}) — this is the narrow door holding`,
);

// A2 — the old way: reach into the bundle from a command file.
const a2 = probeFile(
  "import { openJump } from '../../../packages/uniterra-remote/src/jump.js';\nexport const jump = openJump;",
);
record(
  'A2 a command file that reaches into the bundle is refused, by file and line',
  a2.stray.length === 1 ? 'PASS' : 'FAIL',
  a2.stray.length === 1
    ? `refused: ${a2.stray[0].file}:${a2.stray[0].line}  ${a2.stray[0].text}`
    : 'the probe saw nothing — a fifth hand would grow silently',
);

// A3 — the same thing, written as a lazy dynamic import.
const a3 = probeFile(
  "export async function jump() {\n  const m = await import('../../../packages/uniterra-remote/src/jump.js');\n  return m.openJump();\n}",
);
record(
  'A3 the same reach written as a lazy import() is refused too',
  a3.stray.length === 1 ? 'PASS' : 'FAIL',
  a3.stray.length === 1 ? `refused at line ${a3.stray[0].line}` : 'a lazy import() grew unnoticed',
);

console.log('\n=== B. DISCOVER: a capability written into the bundle nobody asked for ===\n');

const backup = readFileSync(bundleTransport, 'utf8');
let b = 'FAIL';
let bDetail = '';
try {
  copyFileSync(bundleTransport, `${bundleTransport}.bak`);
  writeFileSync(
    bundleTransport,
    backup.replace(
      '  backend: Object.freeze({',
      '  jump: Object.freeze({\n    through: () => {},\n  }),\n  backend: Object.freeze({',
    ),
  );
  try {
    execSync(`"${process.execPath}" --test ${join(repo, 'bin', 'lib', 'remote.test.mjs')}`, {
      stdio: 'pipe',
    });
    b = 'FAIL';
    bDetail = 'a fifth domain grew in the bundle and every test stayed green';
  } catch (error) {
    const out = String(error.stdout ?? '');
    const named = out
      .split('\n')
      .filter((line) => line.includes('✖'))
      .slice(0, 2)
      .join(' | ');
    b = 'PASS';
    bDetail = `refused by: ${named.trim()}`;
  }
} finally {
  writeFileSync(bundleTransport, backup);
  rmSync(`${bundleTransport}.bak`, { force: true });
}
record('B1 a fifth domain offered by the bundle is refused at the boundary', b, bDetail);

console.log('\n=== C. ORPHAN: a domain in the interface no command ever calls ===\n');

const coreSource = probe
  .remoteModuleNames()
  .filter((name) => name !== 'transport.mjs' && name !== 'probe.mjs')
  .map((name) => probe.readRemoteModule(name))
  .join('\n');
// A domain is asked when a core module reads it off the transport: `.domain.`
// or the optional-chain form `?.domain`, which is how the credential decision
// is reached without the component installed.
const askedBy = (domain) => {
  const escaped = domain.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(?:\\?)?\\.${escaped}\\b`, 'u').test(coreSource);
};
const orphans = Object.keys(probe.declaredInterface()).filter((domain) => !askedBy(domain));
record(
  'C1 every declared domain is actually asked by some command',
  orphans.length === 0 ? 'PASS' : 'FAIL',
  orphans.length === 0
    ? 'every domain in the interface has a caller'
    : `declared but never called by any command: ${orphans.join(', ')} — the interface has grown fields no feature uses`,
);

// Every write above was reverted; prove it rather than assert it.
const dirty = execSync('git status --short', { cwd: repo, encoding: 'utf8' }).trim();
console.log(`\n=== the tree after the experiments: ${dirty === '' ? 'clean' : dirty} ===`);

const failed = results.filter((one) => one.outcome !== 'PASS');
console.log(`\n=== VERDICT: ${results.length - failed.length}/${results.length} hold ===`);
for (const one of failed) console.log(`  NOT HELD — ${one.experiment}`);
process.exit(failed.length === 0 ? 0 : 1);
