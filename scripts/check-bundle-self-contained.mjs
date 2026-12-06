/**
 * Is each bundle whole on its own, or whole only because it sits inside this
 * repository? The install symlinks a bundle into the profile, so from inside
 * the repository `../../../bin/lib/…` always resolves — a reverse import grows
 * silently and no test in the tree can see it.
 *
 * So this script does not read the tree to decide. It copies each bundle's
 * shipping surface out of the repository into a temporary directory, and asks,
 * there, where every import of the package would land. A relative path out of
 * the package lands on a sister package or on nothing at all, and either way it
 * is not this bundle's.
 *
 * Dependencies still resolve: a `node_modules` holding the repository's sits
 * beside the copied tree, so `ssh2` is found rather than reading as a reach. A
 * `node_modules` shadows no relative path out of a package, so it cannot hide
 * one — which is exactly the distinction between "a dependency is not
 * installed" and "this bundle is not whole".
 *
 * Every entry is loaded for real — the main file and every string subpath of
 * `exports` — because a reach behind a condition is not found by loading the
 * entry alone. A load that fails for a reason with nothing to do with paths (a
 * native addon that is not there, a directory import, a missing global) is
 * printed as it happens and does not count against the bundle; only a path that
 * leaves the package counts.
 *
 * What is already broken is listed, never hidden:
 * `scripts/bundle-self-contained-exemptions.tsv`, one bundle per line,
 * `bundle <TAB> reason <TAB> date`. The list exists to be watched, so it may
 * only get shorter: a line whose bundle is whole now is a line to delete.
 *
 * Usage: node scripts/check-bundle-self-contained.mjs [repo-root]
 * Exit: 0 every bundle is whole or listed; 1 a bundle is not whole and is not
 *       listed; 2 a listed bundle is whole (delete the line), or the list itself
 *       is malformed.
 */
import { execFile, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

const EXIT_OK = 0;
const EXIT_DIRTY = 1;
const EXIT_LIST = 2;

const repo = resolve(process.argv[2] ?? dirname(dirname(fileURLToPath(import.meta.url))));
const packagesDir = join(repo, 'packages');
const listPath = join(repo, 'scripts', 'bundle-self-contained-exemptions.tsv');
const probePath = join(dirname(fileURLToPath(import.meta.url)), 'bundle-self-contained-probe.mjs');
const repoNodeModules = join(repo, 'node_modules');

// —— the list ——

function readList() {
  if (!existsSync(listPath)) return { entries: [], problems: [] };
  const entries = [];
  const problems = [];
  readFileSync(listPath, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (line.trim() === '' || line.trim().startsWith('#')) return;
      const fields = line.split('\t');
      if (fields.length < 3 || fields[1].trim() === '' || fields[2].trim() === '') {
        problems.push(`line ${index + 1}: wanted \`bundle<TAB>reason<TAB>date\`, got: ${line.trim()}`);
        return;
      }
      entries.push({ bundle: fields[0].trim(), reason: fields[1].trim(), date: fields[2].trim() });
    });
  return { entries, problems };
}

// —— the bundles ——

function bundlesOf() {
  const names = readdirSync(packagesDir, { withFileTypes: true })
    .filter((one) => one.isDirectory() && one.name !== 'node_modules')
    .map((one) => one.name)
    .sort();
  const out = [];
  for (const name of names) {
    const dir = join(packagesDir, name);
    const manifestPath = join(dir, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (manifest.dsh?.bundle?.patch === undefined) continue;
    out.push({ name: manifest.name ?? name, dir, manifest });
  }
  return out;
}

/** Where a load starts: the main file, then every string target of `exports`. */
function loadTargets(bundle) {
  const targets = [];
  const add = (path, kind) => {
    if (typeof path !== 'string' || path.includes('*')) return;
    targets.push({ rel: path, kind });
  };
  add(bundle.manifest.main, 'main');
  const root = bundle.manifest.exports;
  if (typeof root === 'string') add(root, 'exports["."]');
  else if (root !== null && typeof root === 'object') {
    for (const [subpath, value] of Object.entries(root)) {
      if (!subpath.startsWith('./')) continue;
      if (typeof value === 'string') add(value, subpath);
      else if (value !== null && typeof value === 'object') {
        for (const [condition, target] of Object.entries(value)) add(target, `${subpath} · ${condition}`);
      }
    }
  }
  const seen = new Set();
  return targets.filter((one) => (seen.has(one.rel) ? false : seen.add(one.rel)));
}

/**
 * Copy the package's shipping surface: the manifest, the files it points at,
 * and the patch that makes it a bundle. A test is not shipped and may reach
 * into the repository on purpose.
 */
function isolate(bundle, scratch) {
  const parent = join(scratch, 'repo');
  const root = join(parent, 'packages', bundle.name);
  const carried = new Set(['package.json', ...loadTargets(bundle).map((one) => one.rel)]);
  for (const one of readdirSync(bundle.dir, { withFileTypes: true })) {
    if (one.isFile() && /^cordis\.patch\.ya?ml$/u.test(one.name)) carried.add(one.name);
  }
  for (const one of carried) {
    const from = join(bundle.dir, one);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(join(root, one)), { recursive: true });
    cpSync(from, join(root, one), { recursive: true });
  }
  const beside = join(parent, 'node_modules');
  if (existsSync(repoNodeModules) && !existsSync(beside)) symlinkSync(repoNodeModules, beside, 'dir');
  return { root };
}

/**
 * A launcher that can run a script: the running Node when it is one, otherwise
 * the application's own runtime (the profile ships Uniterra with an embedded
 * Node, and `node` is not always on the path).
 */
function launcherFor() {
  const candidates = [process.execPath];
  if (typeof process.env.UNITERRA_NODE === 'string' && process.env.UNITERRA_NODE !== '') candidates.push(process.env.UNITERRA_NODE);
  const home = process.env.HOME ?? '';
  for (const version of ['24.21.0', '23.0.0', '22.0.0']) candidates.push(join(home, '.uniterra', 'runtime', 'node', version, 'bin', 'node'));
  for (const one of candidates) {
    if (spawnSync(one, ['-e', ''], { stdio: 'ignore' }).status === 0) return one;
  }
  throw new Error(`no Node launcher found (tried ${candidates.join(', ')})`);
}

/** Is `path` the copy, or below it? Segment by segment, so `…/iso2` is not `…/iso`. */
function insideCopy(copy, path) {
  if (typeof path !== 'string' || path === '') return false;
  return path === copy || path.startsWith(copy + sep);
}

async function probeBundle(bundle, scratch, launcher) {
  const { root } = isolate(bundle, scratch);
  const targets = loadTargets(bundle);
  const args = targets.map((one) => `${one.kind}=${pathToFileURL(join(root, one.rel)).href}`);
  const { stdout } = await run(launcher, [probePath, root, ...args], { maxBuffer: 16 * 1024 * 1024 });
  const answer = JSON.parse(stdout);
  const shown = (rel) => String(rel).split(sep).join('/');
  const reaches = [];
  const seen = new Set();
  for (const one of answer.written) {
    if (one.leaves !== true) continue;
    const key = shown(one.file) + ' ' + one.specifier;
    if (seen.has(key)) continue;
    seen.add(key);
    reaches.push({ at: shown(one.file) + ':' + one.line, specifier: one.specifier });
  }
  return { outcomes: answer.outcomes, reaches, walked: answer.walked };
}

// —— run ——

const { entries: listed, problems } = readList();
const bundles = bundlesOf();
const scratch = mkdtempSync(join(tmpdir(), 'bundle-self-contained-'));
const results = [];
const launcher = launcherFor();

console.log(`=== bundle self-contained — ${bundles.length} bundle(s), started with ${launcher} ===`);
console.log(`    each copied to ${join(scratch, 'repo', 'packages')} — outside the repository, where a symlinked profile is not\n`);

try {
  for (const bundle of bundles) {
    const answer = await probeBundle(bundle, scratch, launcher);
    const listedHere = listed.find((one) => one.bundle === bundle.name);
    const whole = answer.reaches.length === 0;
    results.push({ bundle: bundle.name, whole, listedHere, answer });
    console.log(bundle.name);
    console.log(
      `  ${answer.walked} module(s) read — ` +
        answer.outcomes.map((one) => `${one.kind} ${one.outcome === 'PASS' ? 'loads' : `fails ${one.outcome}`}`).join(' · '),
    );
    console.log('');
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

const newDirty = results.filter((one) => !one.whole && one.listedHere === undefined);
const stale = results.filter((one) => one.whole && one.listedHere !== undefined);
const known = results.filter((one) => !one.whole && one.listedHere !== undefined);
for (const one of listed) {
  if (!bundles.some((bundle) => bundle.name === one.bundle)) {
    problems.push(`the list names "${one.bundle}", which is not a bundle under packages/`);
  }
}

const verdict = problems.length > 0 || stale.length > 0 ? EXIT_LIST : newDirty.length > 0 ? EXIT_DIRTY : EXIT_OK;
const wholeCount = results.filter((one) => one.whole).length;
console.log(`=== VERDICT: ${wholeCount} whole, ${known.length} listed, ${newDirty.length} new ===`);
for (const one of known) console.log(`  listed      ${one.bundle} (${one.listedHere.date}) — ${one.listedHere.reason}`);
for (const one of newDirty) {
  console.log(`  ✖ not listed ${one.bundle} — not whole, and nothing says why`);
  for (const reach of one.answer.reaches) console.log(`        ${reach.at}  '${reach.specifier}'`);
}
for (const one of stale) console.log(`  ✖ stale line ${one.bundle} is whole now — delete its line from ${relative(repo, listPath)}`);
for (const one of problems) console.log(`  ✖ the list   ${one}`);
process.exit(verdict);
