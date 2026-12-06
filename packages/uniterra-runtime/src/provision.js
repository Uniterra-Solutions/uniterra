/**
 * The provisioning of the environment, and the judgement of an environment
 * that already claims to be configured.
 *
 * The steps are the same on every platform: prepare the home's runtime
 * directories, take the lock, delete the record (the record claims
 * configured-ness, so it goes before the first step and comes back only after
 * the last one), fetch and verify the pinned Node distribution, fetch and
 * verify the pinned package manager, unpack both, wire the PATH entry, check
 * that both pieces run, and only then write the record.
 *
 * Everything is fetched with the Node built-ins — the global `fetch` for the
 * archives and for the package manager's registry document — and nothing is
 * installed by a package manager: the pnpm tarball is unpacked and reached
 * through a generated `sh` shim that execs the environment's node on the
 * unpacked entry. Every step that can fail throws a refusal that carries the
 * class the product spells everywhere and the step's name: a failed step ends
 * the start as `provision-failed`, and a record that the start can read but
 * cannot honour is refused as `environment-broken` and never repaired in place.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { environment } from './environment.js';
import {
  binDir,
  cacheDir,
  lockPath,
  NODE_ARCHIVE,
  NODE_ARCHIVE_DIR,
  NODE_DIST_URL,
  NODE_PLATFORM,
  NODE_PLATFORMS,
  NODE_VERSION,
  nodeBinary,
  nodeRoot,
  PNPM_REGISTRY_URL,
  PNPM_VERSION,
  pnpmPackageDir,
  pnpmRoot,
  pnpmShim,
  recordPath,
  runtimeRoot,
  storeDir,
  tmpDir,
} from './pin.js';
import { matchesPins, read, remove, SCHEMA_VERSION, write } from './record.js';

/** How long a lock may exist before another start treats it as abandoned. */
const LOCK_STALE_MS = 15 * 60 * 1000;

/** How long a start that meets a live lock waits for the environment. */
const LOCK_WAIT_MS = 15 * 60 * 1000;

/** How often a waiting start asks whether the environment is configured. */
const LOCK_POLL_MS = 250;

/** A download of the Node distribution takes minutes on a slow connection, not seconds. */
const DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000;

/** Unpacking the pinned archives is local disk work; this is a stuck-process bound. */
const UNPACK_TIMEOUT_MS = 5 * 60 * 1000;

/** A piece that does not answer `--version` within a minute does not run. */
const PIECE_TIMEOUT_MS = 60 * 1000;

/** The PATH entries the layout promises: every one of them must exist for a child. */
const PATH_ENTRIES = [
  ['node', ['..', 'node', NODE_VERSION, 'bin', 'node']],
  ['npm', ['..', 'node', NODE_VERSION, 'bin', 'npm']],
  ['npx', ['..', 'node', NODE_VERSION, 'bin', 'npx']],
  ['pnpm', ['..', 'pnpm', 'bin', 'pnpm']],
];

/**
 * One refusal. The message carries the class, the step and the direction the
 * user should take next, in that order, because every diagnostic the product
 * prints has to be actionable on its own.
 * @param kind - `provision-failed` or `environment-broken`.
 * @param step - the step's name, so the user knows what failed.
 * @param detail - what happened.
 * @param direction - what the user can do next.
 * @returns an error whose message contains all four.
 */
function refusal(kind, step, detail, direction) {
  const error = new Error(`${kind}: ${step}: ${detail} — ${direction}`);
  error.refusal = { kind, step, detail, direction };
  return error;
}

/**
 * The start's environment: configured and verified, or provisioned now.
 *
 * A record that names the pinned versions and whose pieces run resolves
 * `ready` with no network at all. A record for another version is a pin change,
 * not a broken environment: the pinned version is provisioned. A record the
 * start can read but whose pieces are missing or do not run is refused as
 * `environment-broken` — nothing is repaired in place (`PRD.md` §7 D6).
 * @param home - the product home.
 * @param options - `onLine` receives one diagnostic line per step; `fetcher`
 *   overrides the global `fetch` (a caller that supplies one supplies a
 *   download source, and the integrity check is what it is held to).
 * @returns `{ record, provisioned }`; `provisioned` is true when this start
 *   made the environment.
 */
export async function ensure(home, options = {}) {
  const onLine = options.onLine ?? (() => {});
  const recorded = read(home);
  if (recorded.invalid !== undefined) {
    throw refusal(
      'environment-broken',
      'record',
      recorded.invalid,
      'the environment has to be provisioned again; nothing was repaired',
    );
  }
  if (recorded.record !== undefined && matchesPins(recorded.record)) {
    assertConfigured(home, recorded.record);
    const saved = recorded.record;
    onLine(
      `uniterra-runtime: environment configured: node ${saved.node.version} at ${saved.node.root}, pnpm ${saved.packageManager.version} at ${saved.packageManager.command}`,
    );
    return { record: recorded.record, provisioned: false };
  }
  const result = await provision(home, options);
  if (result.provisioned === false) assertConfigured(home, result.record);
  return result;
}

/**
 * Provision the pinned environment, whether or not one is already there.
 *
 * A second start that meets the lock waits for the record rather than
 * provisioning twice, and observes the first start's failure by the record's
 * continued absence (`REQ-F-F1-3`). An interrupted provisioning leaves no
 * record, so the next start provisions again.
 * @param home - the product home.
 * @param options - `onLine` and `fetcher`, as in `ensure`.
 * @returns `{ record, provisioned }`.
 */
export async function provision(home, options = {}) {
  const fetcher = options.fetcher ?? globalThis.fetch;
  const onLine = options.onLine ?? (() => {});
  // The paths a person reads in a refusal. Kept as locals so the sentence is the
  // sentence: a reader of the message must not have to read a variable name.
  const settingsPath = recordPath(home);
  const nodeFolder = nodeRoot(home);
  const packageManagerCommand = pnpmShim(home);
  if (NODE_PLATFORMS.includes(NODE_PLATFORM) === false) {
    throw refusal(
      'provision-failed',
      'resolve the platform',
      `the pinned Node ${NODE_VERSION} has no distribution for ${NODE_PLATFORM}`,
      `the product provisions a POSIX environment (${NODE_PLATFORMS.join(', ')}); start on a supported platform`,
    );
  }
  prepare(home);
  const lock = await takeLock(home, onLine);
  if (lock.record !== undefined) {
    onLine('uniterra-runtime: another start provisioned the environment; using it');
    return { record: lock.record, provisioned: false };
  }
  try {
    // Re-read under the lock: a start that waited may have provisioned between
    // our first read and the lock, and its environment must not be deleted.
    const existing = read(home);
    if (existing.record !== undefined && matchesPins(existing.record)) {
      return { record: existing.record, provisioned: false };
    }
    try {
      remove(home);
    } catch (error) {
      throw refusal(
        'provision-failed',
        'delete the old environment settings',
        `cannot delete the old environment settings at ${settingsPath}: ${error.message}`,
        'check that the folder uniterra keeps its data in is writable and start again',
      );
    }
    emptyTmp(home, onLine);
    try {
      const nodeArchive = await fetchNode(home, fetcher, onLine);
      const pnpmTarball = await fetchPnpm(home, fetcher, onLine);
      installNode(home, nodeArchive, onLine);
      installPnpm(home, pnpmTarball, onLine);
      linkBin(home);
      checkPieces(home, onLine);
      const next = {
        schemaVersion: SCHEMA_VERSION,
        node: { version: NODE_VERSION, root: nodeRoot(home) },
        packageManager: { name: 'pnpm', version: PNPM_VERSION, command: pnpmShim(home) },
        completedAt: new Date().toISOString(),
      };
      // The record is the last step: everything above has run and been checked.
      try {
        write(home, next);
      } catch (error) {
        throw refusal(
          'provision-failed',
          'save the environment settings',
          `cannot save the environment settings to ${settingsPath}: ${error.message}`,
          'check that the folder uniterra keeps its data in is writable and start again',
        );
      }
      onLine(
        `uniterra-runtime: provisioned node ${NODE_VERSION} at ${nodeFolder} and pnpm ${PNPM_VERSION} at ${packageManagerCommand}` +
          ` in the folder uniterra keeps its data in`,
      );
      onLine(
        `uniterra-runtime: this start runs on node ${process.version}; every start after it runs on the provisioned node`,
      );
      return { record: next, provisioned: true };
    } finally {
      emptyTmp(home, onLine);
    }
  } finally {
    releaseLock(home, lock.fd);
  }
}

/**
 * Judge an environment the record claims is configured. The record's shape is
 * `record.js`'s; this is the truth of what it names: the PATH entry is there,
 * the node it names runs at the version it names, the package manager it names
 * runs at the version it names, and the store and cache are directories.
 * Anything else is `environment-broken` and is not repaired.
 * @param home - the product home.
 * @param record - a record `record.js` accepted.
 */
export function assertConfigured(home, record) {
  const broken = (piece, detail) =>
    refusal(
      'environment-broken',
      piece,
      detail,
      'the environment has to be provisioned again; nothing was repaired',
    );
  if (record.node.root !== nodeRoot(home)) {
    const savedFolder = record.node.root;
    const whereSheKeeps = nodeRoot(home);
    throw broken(
      'node',
      `the saved environment settings name the node folder ${savedFolder}, but this product keeps it at ${whereSheKeeps}`,
    );
  }
  const missing = missingBinEntries(home);
  if (missing.length > 0) {
    throw broken(
      'path entry',
      `${binDir(home)} does not carry ${missing.join(', ')}; a child would fall back to the machine's copy`,
    );
  }
  const node = join(record.node.root, 'bin', 'node');
  const nodeRun = runPiece(home, node, ['--version']);
  if (nodeRun.failed !== undefined) throw broken('node', nodeRun.failed);
  if (nodeRun.output !== `v${record.node.version}`) {
    throw broken(
      'node',
      `${node} answered ${JSON.stringify(nodeRun.output)}, not v${record.node.version}`,
    );
  }
  const pnpm = record.packageManager.command;
  const pnpmRun = runPiece(home, pnpm, ['--version']);
  if (pnpmRun.failed !== undefined) throw broken('pnpm', pnpmRun.failed);
  if (pnpmRun.output !== record.packageManager.version) {
    throw broken(
      'pnpm',
      `${pnpm} answered ${JSON.stringify(pnpmRun.output)}, not ${record.packageManager.version}`,
    );
  }
  for (const [piece, dir] of [
    ['store', storeDir(home)],
    ['cache', cacheDir(home)],
  ]) {
    if (isDirectory(dir) === false)
      throw broken(piece, `${dir} is not a directory; the environment's ${piece} is missing`);
  }
}

/**
 * Create the runtime directories the rest of the provisioning writes into.
 * @param home - the product home.
 */
function prepare(home) {
  for (const dir of [
    runtimeRoot(home),
    binDir(home),
    storeDir(home),
    cacheDir(home),
    tmpDir(home),
  ]) {
    try {
      mkdirSync(dir, { recursive: true });
    } catch (error) {
      throw refusal(
        'provision-failed',
        'prepare this installation’s data folder',
        `cannot create ${dir}: ${error.message}`,
        'check that the folder uniterra keeps its data in is writable and start again',
      );
    }
  }
}

/**
 * Take the provisioning lock, or wait for the start that holds it.
 *
 * The lock is a file created with the exclusive flag; its existence means a
 * provisioning is running. A start that meets it polls for the record: an
 * environment configured meanwhile is the answer, a lock that disappears
 * without a record means the other start failed and this one provisions. A
 * lock older than fifteen minutes is assumed abandoned and removed.
 * @param home - the product home.
 * @param onLine - receives the waiting diagnostic.
 * @returns `{ fd }` when this start owns the lock, `{ record }` when another
 *   start provisioned the environment while this one waited.
 */
async function takeLock(home, onLine) {
  const path = lockPath(home);
  const startedAt = Date.now();
  let waitingAnnounced = false;
  for (;;) {
    const fd = claimLock(home);
    if (fd !== undefined) return { fd };
    const stat = statSync(path, { throwIfNoEntry: false });
    if (stat !== undefined && Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
      onLine(`uniterra-runtime: removing a stale provisioning lock at ${path}`);
      rmSync(path, { force: true });
      continue;
    }
    const seen = read(home);
    if (seen.record !== undefined && matchesPins(seen.record)) return { record: seen.record };
    if (stat === undefined) continue;
    if (Date.now() - startedAt > LOCK_WAIT_MS) {
      throw refusal(
        'provision-failed',
        'wait for the provisioning lock',
        `another start has held ${path} for fifteen minutes`,
        'start again after that start ends; the saved settings will then say whether the environment was configured',
      );
    }
    if (waitingAnnounced === false) {
      onLine(
        `uniterra-runtime: another start is provisioning the environment (${path}); waiting for it`,
      );
      waitingAnnounced = true;
    }
    await sleep(LOCK_POLL_MS);
  }
}

/**
 * One attempt at the lock: the descriptor when the exclusive creation
 * succeeded, undefined when another start holds it, a refusal when the home
 * cannot carry a lock at all.
 * @param home - the product home.
 * @returns the lock's descriptor, or undefined when the lock is held elsewhere.
 */
function claimLock(home) {
  const path = lockPath(home);
  let fd;
  try {
    fd = openSync(path, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') return undefined;
    throw refusal(
      'provision-failed',
      'take the lock',
      `cannot create ${path}: ${error.message}`,
      'check that the folder uniterra keeps its data in is writable and start again',
    );
  }
  try {
    writeFileSync(
      fd,
      JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }) + '\n',
    );
  } catch (error) {
    closeSync(fd);
    rmSync(path, { force: true });
    throw refusal(
      'provision-failed',
      'take the lock',
      `cannot write ${path}: ${error.message}`,
      'check that the folder uniterra keeps its data in is writable and start again',
    );
  }
  return fd;
}

/**
 * Release our lock, and never another start's: a lock that went stale while we
 * held it may have been replaced, and its owner decides when it goes.
 * @param home - the product home.
 * @param fd - the lock's descriptor, or undefined when this start took none.
 */
function releaseLock(home, fd) {
  if (fd === undefined) return;
  closeSync(fd);
  const path = lockPath(home);
  try {
    const owner = JSON.parse(readFileSync(path, 'utf8'));
    if (owner.pid !== process.pid) return;
  } catch {
    // An unreadable lock is ours by construction; fall through and remove it.
  }
  rmSync(path, { force: true });
}

/**
 * Empty the scratch directory. It stays a directory — the layout promises it —
 * but every download and unpack tree starts and ends the provisioning empty.
 * @param home - the product home.
 */
function emptyTmp(home, onLine) {
  const dir = tmpDir(home);
  try {
    mkdirSync(dir, { recursive: true });
    for (const entry of readdirSync(dir))
      rmSync(join(dir, entry), { recursive: true, force: true });
  } catch (error) {
    onLine(`uniterra-runtime: could not empty the scratch directory ${dir}: ${error.message}`);
  }
}

/**
 * One fetch that either resolves a successful response or throws the refusal.
 * @param fetcher - the fetch implementation.
 * @param url - what to fetch.
 * @param piece - what the user is waiting for, for the diagnostic.
 * @param direction - the host the user should check.
 * @param onLine - receives the diagnostic.
 * @returns the response.
 */
async function request(fetcher, url, piece, direction, onLine) {
  onLine(`uniterra-runtime: fetching ${piece} from ${hostOf(url)}`);
  let response;
  try {
    response = await fetcher(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch (error) {
    throw refusal(
      'provision-failed',
      `download ${piece}`,
      `GET ${url} failed: ${error.message}`,
      `${direction}; check the network and start again`,
    );
  }
  if (response.ok === false) {
    throw refusal(
      'provision-failed',
      `download ${piece}`,
      `GET ${url} answered HTTP ${response.status} ${response.statusText}`,
      `${direction}; check the network and start again`,
    );
  }
  return response;
}

/**
 * Fetch a small text document (the Node digest list, the package manager's
 * registry document).
 * @param fetcher - the fetch implementation.
 * @param url - what to fetch.
 * @param piece - for the diagnostic.
 * @param direction - the host the user should check.
 * @param onLine - receives the diagnostic.
 * @returns the document's text.
 */
async function fetchText(fetcher, url, piece, direction, onLine) {
  const response = await request(fetcher, url, piece, direction, onLine);
  try {
    return await response.text();
  } catch (error) {
    throw refusal(
      'provision-failed',
      `download ${piece}`,
      `GET ${url} was interrupted: ${error.message}`,
      `${direction}; check the network and start again`,
    );
  }
}

/**
 * Fetch one archive into the scratch directory and return its bytes.
 * @param fetcher - the fetch implementation.
 * @param url - the archive.
 * @param destination - where the archive is written, under `runtime/tmp/`.
 * @param piece - for the diagnostic.
 * @param direction - the host the user should check.
 * @param onLine - receives the diagnostic.
 * @returns the archive's bytes.
 */
async function download(fetcher, url, destination, piece, direction, onLine) {
  const response = await request(fetcher, url, piece, direction, onLine);
  let body;
  try {
    body = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw refusal(
      'provision-failed',
      `download ${piece}`,
      `GET ${url} was interrupted: ${error.message}`,
      `${direction}; check the network and start again`,
    );
  }
  try {
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, body);
  } catch (error) {
    throw refusal(
      'provision-failed',
      `download ${piece}`,
      `cannot write ${destination}: ${error.message}`,
      'check that the folder uniterra keeps its data in has free space and start again',
    );
  }
  onLine(`uniterra-runtime: fetched ${piece} (${megabytes(body.length)} MB)`);
  return body;
}

/**
 * Fetch the pinned Node distribution and its digest list, and verify the
 * archive before anything is unpacked.
 * @param home - the product home.
 * @param fetcher - the fetch implementation.
 * @param onLine - receives the diagnostic.
 * @returns the archive's path under `runtime/tmp/`.
 */
async function fetchNode(home, fetcher, onLine) {
  const archiveUrl = `${NODE_DIST_URL}/${NODE_ARCHIVE}`;
  const listUrl = `${NODE_DIST_URL}/SHASUMS256.txt`;
  const archivePath = join(tmpDir(home), NODE_ARCHIVE);
  const body = await download(
    fetcher,
    archiveUrl,
    archivePath,
    `node ${NODE_VERSION}`,
    'nodejs.org',
    onLine,
  );
  const list = await fetchText(fetcher, listUrl, 'the Node digest list', 'nodejs.org', onLine);
  const expected = digestFromShasums(list, NODE_ARCHIVE);
  if (expected === undefined) {
    throw refusal(
      'provision-failed',
      'verify node',
      `${listUrl} names no entry for ${NODE_ARCHIVE}`,
      'the pinned distribution is not published for this platform; check the network or the pin and start again',
    );
  }
  const actual = createHash('sha256').update(body).digest('hex');
  if (actual !== expected) {
    throw refusal(
      'provision-failed',
      'verify node',
      `${NODE_ARCHIVE} has sha256 ${actual}, but ${listUrl} publishes ${expected}`,
      'nothing was unpacked; the next start downloads the archive again — check the network or a proxy between this machine and nodejs.org',
    );
  }
  onLine(`uniterra-runtime: verified node ${NODE_VERSION} (sha256 ${actual})`);
  return archivePath;
}

/**
 * Fetch the pinned package manager: its registry document, then its tarball,
 * verified against the document's own integrity field before anything is
 * unpacked. The document is the authority for the tarball's location, so a
 * mirror or a registry the machine configures is still held to the same bytes.
 * @param home - the product home.
 * @param fetcher - the fetch implementation.
 * @param onLine - receives the diagnostic.
 * @returns the tarball's path under `runtime/tmp/`.
 */
async function fetchPnpm(home, fetcher, onLine) {
  const documentText = await fetchText(
    fetcher,
    PNPM_REGISTRY_URL,
    `the pnpm ${PNPM_VERSION} registry document`,
    'registry.npmjs.org',
    onLine,
  );
  let document;
  try {
    document = JSON.parse(documentText);
  } catch (error) {
    throw refusal(
      'provision-failed',
      'read the pnpm registry document',
      `${PNPM_REGISTRY_URL} is not JSON: ${error.message}`,
      'the registry answered a document the product cannot use; check the network and start again',
    );
  }
  const tarballUrl = document?.dist?.tarball;
  if (typeof tarballUrl !== 'string' || tarballUrl === '') {
    throw refusal(
      'provision-failed',
      'read the pnpm registry document',
      `${PNPM_REGISTRY_URL} names no tarball for pnpm ${PNPM_VERSION}`,
      'the registry answered a document the product cannot use; check the network and start again',
    );
  }
  const tarballPath = join(tmpDir(home), `pnpm-${PNPM_VERSION}.tgz`);
  const body = await download(
    fetcher,
    tarballUrl,
    tarballPath,
    `pnpm ${PNPM_VERSION}`,
    'registry.npmjs.org',
    onLine,
  );
  verifyPnpm(body, document, onLine);
  return tarballPath;
}

/**
 * Verify the package manager's tarball against the registry document: its
 * `dist.integrity` when the registry publishes one (the npm registry does), or
 * its `dist.shasum` when it only publishes that. A mismatch is a
 * `provision-failed` and nothing is unpacked.
 * @param body - the downloaded tarball.
 * @param document - the registry document.
 * @param onLine - receives the diagnostic.
 */
function verifyPnpm(body, document, onLine) {
  const integrity = document?.dist?.integrity;
  if (typeof integrity === 'string' && integrity !== '') {
    const match = /^(sha512|sha384|sha256|sha1)-([A-Za-z0-9+/=]+)$/.exec(integrity.trim());
    if (match === null) {
      throw refusal(
        'provision-failed',
        'verify pnpm',
        `${PNPM_REGISTRY_URL} publishes an integrity value the product cannot read: ${JSON.stringify(integrity)}`,
        'the registry answered a document the product cannot use; check the network and start again',
      );
    }
    const actual = createHash(match[1]).update(body).digest('base64');
    if (actual !== match[2]) {
      throw refusal(
        'provision-failed',
        'verify pnpm',
        `the pnpm ${PNPM_VERSION} tarball has ${match[1]} ${actual}, but ${PNPM_REGISTRY_URL} publishes ${match[2]}`,
        'nothing was unpacked; the next start downloads it again — check the network or a proxy between this machine and registry.npmjs.org',
      );
    }
    onLine(`uniterra-runtime: verified pnpm ${PNPM_VERSION} (${match[1]} ${actual})`);
    return;
  }
  const shasum = document?.dist?.shasum;
  if (typeof shasum === 'string' && /^[0-9a-f]{40}$/.test(shasum)) {
    const actual = createHash('sha1').update(body).digest('hex');
    if (actual !== shasum) {
      throw refusal(
        'provision-failed',
        'verify pnpm',
        `the pnpm ${PNPM_VERSION} tarball has sha1 ${actual}, but ${PNPM_REGISTRY_URL} publishes ${shasum}`,
        'nothing was unpacked; the next start downloads it again — check the network or a proxy between this machine and registry.npmjs.org',
      );
    }
    onLine(`uniterra-runtime: verified pnpm ${PNPM_VERSION} (sha1 ${actual})`);
    return;
  }
  throw refusal(
    'provision-failed',
    'verify pnpm',
    `${PNPM_REGISTRY_URL} publishes neither an integrity nor a shasum for pnpm ${PNPM_VERSION}`,
    'the registry answered a document the product cannot verify; start again when the registry is healthy',
  );
}

/**
 * Move the unpacked Node distribution into the layout. The tree is moved whole,
 * never copied file by file, so no reader observes a half-made runtime.
 * @param home - the product home.
 * @param archivePath - the verified archive.
 * @param onLine - receives the diagnostic.
 */
function installNode(home, archivePath, onLine) {
  const unpacked = unpackTar(home, archivePath, 'node', 'the Node distribution');
  const extracted = join(unpacked, NODE_ARCHIVE_DIR);
  if (existsSync(extracted) === false) {
    throw refusal(
      'provision-failed',
      'unpack node',
      `${archivePath} did not contain the directory ${NODE_ARCHIVE_DIR}`,
      'the archive is not the distribution the pin names; the next start downloads it again',
    );
  }
  const root = nodeRoot(home);
  try {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(dirname(root), { recursive: true });
    renameSync(extracted, root);
  } catch (error) {
    throw refusal(
      'provision-failed',
      'install node',
      `cannot move the unpacked node distribution into ${root}: ${error.message}`,
      'check that the folder uniterra keeps its data in, and the runtime folder inside it, are writable, then start again',
    );
  }
  onLine(`uniterra-runtime: unpacked node ${NODE_VERSION} to ${root}`);
}

/**
 * Unpack the verified package manager tarball under the npm prefix, then write
 * the `sh` shim that is the environment's `pnpm` command.
 *
 * The entry point is read from the tarball's own `package.json` `bin` field
 * rather than assumed: the layout is the registry's, and the pin moves.
 * @param home - the product home.
 * @param tarballPath - the verified tarball.
 * @param onLine - receives the diagnostic.
 */
function installPnpm(home, tarballPath, onLine) {
  const packageManagerFolder = pnpmPackageDir(home);
  const unpacked = unpackTar(home, tarballPath, 'pnpm', 'the package manager tarball');
  const extracted = join(unpacked, 'package');
  if (existsSync(extracted) === false) {
    throw refusal(
      'provision-failed',
      'unpack pnpm',
      `${tarballPath} did not contain npm's package/ directory`,
      'the tarball is not the package manager the pin names; the next start downloads it again',
    );
  }
  const root = pnpmRoot(home);
  try {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(dirname(pnpmPackageDir(home)), { recursive: true });
    renameSync(extracted, pnpmPackageDir(home));
  } catch (error) {
    throw refusal(
      'provision-failed',
      'install pnpm',
      `cannot move the unpacked package manager into ${packageManagerFolder}: ${error.message}`,
      'check that the folder uniterra keeps its data in, and the runtime folder inside it, are writable, then start again',
    );
  }
  const entry = pnpmEntry(home);
  writePnpmShim(home, entry);
  onLine(
    `uniterra-runtime: unpacked pnpm ${PNPM_VERSION} to ${packageManagerFolder} (entry ${relative(packageManagerFolder, entry)})`,
  );
}

/**
 * Find the unpacked package manager's entry point. The registry tarball's
 * `package.json` names it; the historical `bin/pnpm.cjs` and the current
 * `bin/pnpm.mjs` are the fallbacks when the manifest does not say.
 * @param home - the product home.
 * @returns the entry point's absolute path.
 */
function pnpmEntry(home) {
  const dir = pnpmPackageDir(home);
  const manifestPath = join(dir, 'package.json');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw refusal(
      'provision-failed',
      'install pnpm',
      `the unpacked pnpm ${PNPM_VERSION} has no readable ${manifestPath}: ${error.message}`,
      'the tarball is not the package manager the pin names; the next start downloads it again',
    );
  }
  const declared = typeof manifest?.bin === 'string' ? manifest.bin : manifest?.bin?.pnpm;
  const candidates = typeof declared === 'string' && declared !== '' ? [declared] : [];
  candidates.push('bin/pnpm.cjs', 'bin/pnpm.mjs', 'dist/pnpm.cjs');
  for (const candidate of candidates) {
    const path = join(dir, candidate);
    if (existsSync(path)) return path;
  }
  throw refusal(
    'provision-failed',
    'install pnpm',
    `the unpacked pnpm ${PNPM_VERSION} carries no pnpm entry point (${candidates.join(', ')} are all absent)`,
    'the registry tarball layout differs from the one the product expects; report it, or start again when the pin moves',
  );
}

/**
 * Write the generated `sh` shim that runs the unpacked package manager on the
 * environment's node. Both absolute paths are quoted: a product home may
 * contain spaces.
 * @param home - the product home.
 * @param entry - the unpacked entry point.
 */
function writePnpmShim(home, entry) {
  const shim = pnpmShim(home);
  const nodeExecutable = nodeBinary(home);
  const text = [
    '#!/bin/sh',
    '# Generated by uniterra-runtime; recreated by every provisioning. Do not edit.',
    `exec ${shellQuote(nodeExecutable)} ${shellQuote(entry)} "$@"`,
    '',
  ].join('\n');
  try {
    mkdirSync(dirname(shim), { recursive: true });
    writeFileSync(shim, text, { mode: 0o755 });
    chmodSync(shim, 0o755);
  } catch (error) {
    throw refusal(
      'provision-failed',
      'write the pnpm shim',
      `cannot write ${shim}: ${error.message}`,
      'check that the folder uniterra keeps its data in is writable and start again',
    );
  }
}

/**
 * Wire the PATH entry: every promise of `runtime/bin/` is a relative symlink so
 * the home stays movable.
 * @param home - the product home.
 */
function linkBin(home) {
  for (const [name, target] of PATH_ENTRIES) {
    const path = join(binDir(home), name);
    try {
      rmSync(path, { force: true });
      symlinkSync(join(...target), path);
    } catch (error) {
      throw refusal(
        'provision-failed',
        'write the path entry',
        `cannot link ${path}: ${error.message}`,
        'check that the folder uniterra keeps its data in, and the runtime folder inside it, are writable, then start again',
      );
    }
  }
}

/**
 * Check that both pieces the product installs run at the pinned versions, and
 * that the PATH entry carries every entry a child's path promises.
 * @param home - the product home.
 * @param onLine - receives the diagnostic.
 */
function checkPieces(home, onLine) {
  const node = nodeBinary(home);
  const nodeRun = runPiece(home, node, ['--version']);
  if (nodeRun.failed !== undefined)
    throw refusal(
      'provision-failed',
      'check node',
      nodeRun.failed,
      'the unpacked node does not run on this machine; start again, and report the machine if it persists',
    );
  if (nodeRun.output !== `v${NODE_VERSION}`) {
    throw refusal(
      'provision-failed',
      'check node',
      `${node} answered ${JSON.stringify(nodeRun.output)}, not v${NODE_VERSION}`,
      'the archive is not the version the pin names; start again to download it again',
    );
  }
  const pnpm = pnpmShim(home);
  const pnpmRun = runPiece(home, pnpm, ['--version']);
  if (pnpmRun.failed !== undefined)
    throw refusal(
      'provision-failed',
      'check pnpm',
      pnpmRun.failed,
      'the unpacked package manager does not run on the provisioned node; start again, and report the machine if it persists',
    );
  if (pnpmRun.output !== PNPM_VERSION) {
    throw refusal(
      'provision-failed',
      'check pnpm',
      `${pnpm} answered ${JSON.stringify(pnpmRun.output)}, not ${PNPM_VERSION}`,
      'the registry tarball is not the version the pin names; start again to download it again',
    );
  }
  const missing = missingBinEntries(home);
  if (missing.length > 0) {
    throw refusal(
      'provision-failed',
      'check the path entry',
      `${binDir(home)} does not carry ${missing.join(', ')}`,
      'the layout is incomplete; start again, and report the machine if it persists',
    );
  }
  onLine(`uniterra-runtime: checked node ${NODE_VERSION} and pnpm ${PNPM_VERSION} both run`);
}

/**
 * Run one piece and report what it answered. The environment it runs with is
 * the environment's own, so a machine override cannot make a broken piece look
 * healthy.
 * @param home - the product home.
 * @param command - the piece to run.
 * @param args - its arguments.
 * @returns `{ output }` on success, `{ failed }` with the reason otherwise.
 */
function runPiece(home, command, args) {
  let result;
  try {
    result = spawnSync(command, args, {
      encoding: 'utf8',
      timeout: PIECE_TIMEOUT_MS,
      env: environment(home, {}),
    });
  } catch (error) {
    return { failed: `cannot run ${command}: ${error.message}` };
  }
  if (result.error !== undefined)
    return { failed: `cannot run ${command}: ${result.error.message}` };
  if (result.status !== 0)
    return { failed: `${command} exited ${result.status}: ${tail(result.stderr)}` };
  return { output: String(result.stdout).trim() };
}

/**
 * Unpack a verified archive under the scratch directory with the machine's
 * `tar`. The extractor is the one machine tool provisioning uses; it is a
 * POSIX utility, not a package manager, and running it before the environment
 * exists is the whole reason the scratch tree is under the home.
 * @param home - the product home.
 * @param archivePath - the verified archive.
 * @param piece - `node` or `pnpm`, for the extraction directory's name.
 * @param what - the archive's name in a diagnostic.
 * @returns the directory the archive was unpacked into.
 */
function unpackTar(home, archivePath, piece, what) {
  const root = join(tmpDir(home), `unpacked-${piece}`);
  try {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
  } catch (error) {
    throw refusal(
      'provision-failed',
      `unpack ${piece}`,
      `cannot create the scratch directory ${root}: ${error.message}`,
      'check that the folder uniterra keeps its data in has free space and start again',
    );
  }
  const result = spawnSync('tar', ['-xzf', archivePath, '-C', root], {
    encoding: 'utf8',
    timeout: UNPACK_TIMEOUT_MS,
    env: environment(home, {}),
  });
  if (result.error !== undefined) {
    throw refusal(
      'provision-failed',
      `unpack ${piece}`,
      `cannot run tar to unpack ${what}: ${result.error.message}`,
      'the machine needs a working tar to unpack the distribution; install one and start again',
    );
  }
  if (result.status !== 0) {
    throw refusal(
      'provision-failed',
      `unpack ${piece}`,
      `tar exited ${result.status} unpacking ${what}: ${tail(result.stderr)}`,
      'the machine needs a working tar to unpack the distribution; install one and start again',
    );
  }
  return root;
}

/**
 * The digest `SHASUMS256.txt` publishes for one file.
 * @param text - the digest list.
 * @param name - the archive's file name.
 * @returns the lowercase hex digest, or undefined when the list names no such file.
 */
function digestFromShasums(text, name) {
  for (const line of text.split('\n')) {
    const match = /^([0-9a-f]{64})\s+\*?(.+?)\s*$/.exec(line.trim());
    if (match !== null && match[2] === name) return match[1];
  }
  return undefined;
}

/**
 * The PATH entries the layout promises but the home does not carry. A dangling
 * symlink counts as missing: the piece is not reachable through the path.
 * @param home - the product home.
 * @returns the missing entries' names.
 */
function missingBinEntries(home) {
  return PATH_ENTRIES.map(([name]) => name).filter(
    (name) => existsSync(join(binDir(home), name)) === false,
  );
}

/** @param path - the path. @returns true when it is an existing directory. */
function isDirectory(path) {
  const stat = statSync(path, { throwIfNoEntry: false });
  return stat !== undefined && stat.isDirectory();
}

/**
 * Quote one path for a POSIX shell.
 * @param value - the path.
 * @returns the quoted word.
 */
function shellQuote(value) {
  return `"${value.replace(/["\\$`]/g, (match) => `\\${match}`)}"`;
}

/**
 * The host a URL names, for a diagnostic; a URL the product cannot parse is
 * printed whole instead.
 * @param url - the URL.
 * @returns the host or the URL.
 */
function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** @param length - bytes. @returns the size in megabytes, one decimal. */
function megabytes(length) {
  return (length / (1024 * 1024)).toFixed(1);
}

/**
 * The tail of a process's error output, for a refusal that stays one line.
 * @param text - the captured output.
 * @returns at most 400 characters.
 */
function tail(text) {
  const trimmed = String(text ?? '').trim();
  return trimmed.length <= 400 ? trimmed : `…${trimmed.slice(-400)}`;
}
