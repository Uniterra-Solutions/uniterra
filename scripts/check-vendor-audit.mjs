#!/usr/bin/env node
/**
 * Audit `vendor/dsh-harness/` against the upstream archive recorded in its ledger.
 *
 * `REQ-A-C-1` is one rule: the vendored tree differs from its upstream archive
 * only in what `vendor/dsh-harness/VENDOR.md` records. This check reads the
 * ledger and measures each class of difference the recorded rsync invocation
 * cannot see.
 *
 *   read 0   Install and build state must be absent. `node_modules/` and
 *            `.dsh-build/` are excluded from the recorded rsync invocation, so
 *            their presence is refused by name instead of sampled. They are
 *            never committed source and the ledger records no exception for
 *            them.
 *   read 1   The ledger's own rsync dry run over the extracted archive, whose
 *            recorded output is the expected set. This is a byte-level
 *            comparison of regular file contents; an added, changed or deleted
 *            file beyond the recorded set fails with its path. The dry run
 *            needs `--itemize-changes` to print anything at all; the ledger's
 *            recorded output is itemized, so the recorded invocation runs with
 *            `-i` appended. openrsync does not compare an existing symlink's
 *            target, file modes, or excluded directories, which is why the
 *            reads below exist.
 *   read 1b  `package.json` bytes: exactly the recorded one-line `postinstall`
 *            substitution, so a reformat or a duplicate key fails. This is the
 *            byte-level comparison of that file.
 *   read 1c  `package.json` JSON: every leaf except `scripts.postinstall` must
 *            equal upstream, and that leaf must carry the two values the
 *            divergence table quotes. This is the JSON-level comparison; 1b
 *            and 1c check different properties and neither replaces the other.
 *   read 2   The ledger records 30 upstream-owned `AGENTS.md` files as
 *            untouched, but read 1 excludes every `AGENTS.md` (the study files
 *            are ours and carry that name). `git diff --stat <import-commit>
 *            HEAD -- <the 30 paths>` must be empty; the same diff against the
 *            working tree must be empty too, because this check runs before the
 *            work is committed.
 *   read 3   Every symlink's target, read with `readlink` from both the
 *            extracted archive and the tree. A retargeted symlink that already
 *            exists in the destination is invisible to the recorded dry run.
 *   read 4   The executable bit of every archive regular file against the tree.
 *            `rsync -rlcn` carries no permissions.
 *   read 5   The `AGENTS.md` inventory: the archive's 30 paths plus exactly the
 *            391 study files the ledger's five recorded globs describe. A tree
 *            `AGENTS.md` outside both sets fails by name, so the study class is
 *            measured rather than excluded wholesale.
 *   read 6   The ledger's divergence table: exactly nine rows, whose literal
 *            paths equal the fenced audit exceptions and whose `AGENTS.md` row
 *            records the five measured study globs. Counting only the fenced
 *            block let a table row be added silently.
 *
 * The archive is obtained the way the ledger's update procedure obtains it: the
 * pinned tag's GitHub archive URL, checked against the ledger's SHA-256. It is
 * cached outside the repository and re-verified on every run; without a fetch
 * or a cache that verifies, the check fails with `upstream-unavailable` rather
 * than skipping — a skipped audit is the one result that proves nothing.
 *
 *   node scripts/check-vendor-audit.mjs
 *
 * Exit 0: pass. Exit 1: the tree differs without a recorded reason. Exit 2: the
 * audit could not be performed (network, tool, or unreadable ledger).
 *
 * See docs/history/decisions.md, where the plan that specified this check is archived.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ledgerRelative = 'vendor/dsh-harness/VENDOR.md';
const ledgerPath = join(repoRoot, ledgerRelative);
const vendoredTreeRelative = 'vendor/dsh-harness';
const vendoredTree = join(repoRoot, vendoredTreeRelative);

/** The ledger states the second read covers this many upstream-owned `AGENTS.md` files. */
const upstreamOwnedAgentsCount = 30;

/**
 * `VENDOR.md` reports "exactly thirty-four entries"; any other count means the
 * ledger itself moved.
 *
 * The count moved from thirty-two to thirty-four when the remote feature added
 * `apps/desktop/src/remote-switch.ts` and its spec beside the existing
 * `remote-host.ts` row. It is a deliberate change to the pinned divergence set,
 * recorded here so the set cannot grow without this line being edited too.
 */
const recordedExceptionCount = 34;

/** The divergence table has one row per exception class: `package.json`, the no-op script, the shell and its tests, the gateway modules and their test, the brand pair and its test, the packaging and client-build pair, the four packaging-name files, the commit reader and the study globs. */
const recordedDivergenceRowCount = 9;

/** `VENDOR.md` records 391 study files: 374 members, 9 nested package roots, 5 apps and 3 app sub-roots. */
const recordedStudyFileCount = 391;

/**
 * The only globs the ledger may record for the study files. A glob that covers
 * more than this class re-opens the wholesale `AGENTS.md` exclusion.
 */
const recordedStudyGlobs = [
  'apps/*/*/AGENTS.md',
  'apps/*/AGENTS.md',
  'apps/*/src/*/AGENTS.md',
  'packages/*/*/AGENTS.md',
  'packages/*/*/src/*/AGENTS.md',
];

/** A leading `.` is `rsync -i`'s "no update" for an unchanged file (openrsync lists every file). */
const unchangedItem = /^\./;

/** `rsync -v` summary lines, which name no path and report no difference. */
const rsyncInfoLine =
  /^(Transfer starting:|sent |total size is |Number of files:|created directory:)/;

/** A failure the caller reports as a pass/fail verdict instead of a stack trace. */
class AuditFailure extends Error {
  /**
   * @param {string} reason Stable printed code for the failure.
   * @param {1 | 2} exitCode `1` for a rule violation, `2` for an unusable instrument.
   * @param {string[]} detail Lines printed under the header.
   */
  constructor(reason, exitCode, detail) {
    super(reason);
    this.reason = reason;
    this.exitCode = exitCode;
    this.detail = detail;
  }
}

/**
 * A difference the tree is not allowed to have.
 *
 * @param {string} reason Stable printed code.
 * @param {string[]} detail Lines printed under the header.
 * @returns {AuditFailure}
 */
const ruleViolation = (reason, detail) => new AuditFailure(reason, 1, detail);

/**
 * A failure of the audit itself, which is never reported as a pass.
 *
 * @param {string} reason Stable printed code.
 * @param {string[]} detail Lines printed under the header.
 * @returns {AuditFailure}
 */
const instrumentFailure = (reason, detail) => new AuditFailure(reason, 2, detail);

/**
 * Run a command to completion and capture both streams.
 *
 * @param {string} command Executable name.
 * @param {string[]} args Arguments, already split.
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
function run(command, args) {
  return new Promise((settle, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    child.stdout.on('data', (chunk) => stdout.push(chunk));
    child.stderr.on('data', (chunk) => stderr.push(chunk));
    child.on('error', (error) => {
      reject(
        instrumentFailure('tool-unavailable', [
          `${command} could not be started: ${error.message}`,
          'the audit needs git, rsync, curl and tar on PATH',
        ]),
      );
    });
    child.on('close', (code) => {
      settle({
        code: code ?? -1,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
      });
    });
  });
}

/**
 * Strip the inline-code markers a ledger cell uses around its value.
 *
 * @param {string} cell One markdown table cell.
 * @returns {string}
 */
function unquoteCell(cell) {
  return cell
    .trim()
    .replace(/^`(.*)`$/, '$1')
    .trim();
}

/**
 * Read the fenced code blocks of the ledger, in file order.
 *
 * @param {string} text The ledger.
 * @returns {string[]} Block bodies, without the fences.
 */
function fencedBlocks(text) {
  const blocks = [];
  for (const match of text.matchAll(/```[a-z]*\n([\s\S]*?)```/g)) blocks.push(match[1]);
  return blocks;
}

/**
 * Split one shell command into tokens, keeping quoted arguments whole.
 *
 * @param {string} body One fenced block.
 * @returns {string[]}
 */
function tokenizeShell(body) {
  const tokens = [];
  for (const match of body.replace(/\\\n/g, ' ').matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)) {
    tokens.push(match[1] ?? match[2] ?? match[3]);
  }
  return tokens;
}

/**
 * Read the pin ledger row: upstream repository, tag and commit.
 *
 * @param {string} text The ledger.
 * @returns {{ upstream: string, tag: string, commit: string }}
 */
function readPin(text) {
  const pin = readPinOrNull(text);
  if (pin === null) {
    throw instrumentFailure('ledger-unreadable', [
      `${ledgerRelative} has no pin row carrying a tag and a 40-hex commit`,
    ]);
  }
  const row = /^\|\s*`vendor\/dsh-harness\/`\s*\|([^\n]*)$/m.exec(text);
  return { upstream: row[1].split('|').map(unquoteCell)[0], ...pin };
}

/**
 * Read the pin row's tag and commit without failing loudly, so an older revision
 * of the ledger can be compared with the current one.
 *
 * @param {string} text A revision of the ledger.
 * @returns {{ tag: string, commit: string } | null}
 */
function readPinOrNull(text) {
  const row = /^\|\s*`vendor\/dsh-harness\/`\s*\|([^\n]*)$/m.exec(text);
  if (row === null) return null;
  const [, tag, commit] = row[1].split('|').map(unquoteCell);
  if (tag === '' || !/^[0-9a-f]{40}$/.test(commit ?? '')) return null;
  return { tag, commit };
}

/**
 * Read the archive URL and its recorded SHA-256.
 *
 * @param {string} text The ledger.
 * @param {string} tag The pinned tag.
 * @returns {{ url: string, sha256: string, tag: string }}
 */
function readArchiveFacts(text, tag) {
  const url = /(https:\/\/[^\s`)]*\/archive\/refs\/tags\/([^/\s`)]+)\.tar\.gz)/.exec(text);
  if (url === null) {
    throw instrumentFailure('ledger-unreadable', ['the ledger records no archive URL']);
  }
  if (url[2] !== tag) {
    throw instrumentFailure('ledger-pin-inconsistent', [
      `the archive URL names tag ${url[2]} but the pin row names ${tag}`,
    ]);
  }
  const hash = /SHA-256[^0-9a-f]{0,120}([0-9a-f]{64})/.exec(text);
  if (hash === null) {
    throw instrumentFailure('ledger-unreadable', ['the ledger records no SHA-256 for the archive']);
  }
  return { url: url[1], sha256: hash[1], tag };
}

/**
 * Read the recorded audit invocation and the facts the audit depends on.
 *
 * The invocation is executed, not paraphrased, so a ledger that changes its
 * excludes or its flags changes the audit. It must stay a dry run that compares
 * contents and deletes nothing: `-n` protects `vendor/`, `-c` is what makes the
 * comparison about bytes rather than timestamps, and `--delete` is what makes a
 * file the import added visible at all.
 *
 * @param {string} text The ledger.
 * @param {string} tag The pinned tag, which names the extracted archive root.
 * @returns {{ shortFlags: string, longFlags: string[], excludes: string[], sourceName: string }}
 */
function readAuditInvocation(text, tag) {
  const block = fencedBlocks(text).find((body) => /^rsync\b/.test(body.trim()));
  if (block === undefined) {
    throw instrumentFailure('ledger-unreadable', ['the audit section has no rsync invocation']);
  }
  const tokens = tokenizeShell(block);
  const shortFlags = [];
  const longFlags = [];
  const excludes = [];
  const positional = [];
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === '--exclude') {
      const pattern = tokens[index + 1];
      if (pattern === undefined) {
        throw instrumentFailure('ledger-unreadable', ['the audit invocation ends with --exclude']);
      }
      excludes.push(pattern);
      index += 1;
    } else if (token.startsWith('--exclude=')) {
      excludes.push(token.slice('--exclude='.length));
    } else if (token === '--delete') {
      longFlags.push(token);
    } else if (token.startsWith('--')) {
      throw instrumentFailure('ledger-unreadable', [
        `the audit invocation uses a flag this check does not execute: ${token}`,
      ]);
    } else if (/^-[^-]/.test(token)) {
      for (const flag of token.slice(1)) shortFlags.push(flag);
    } else {
      positional.push(token);
    }
  }
  if (positional.length !== 2) {
    throw instrumentFailure('ledger-unreadable', [
      `the audit invocation needs a source and a destination; it names ${positional.length} paths`,
    ]);
  }
  if (!shortFlags.includes('n')) {
    throw instrumentFailure('ledger-audit-not-dry-run', [
      'the recorded rsync invocation is not a dry run (no -n); refusing to run it over vendor/',
    ]);
  }
  if (!shortFlags.includes('c')) {
    throw instrumentFailure('ledger-unreadable', [
      'the recorded rsync invocation does not compare contents (no -c)',
    ]);
  }
  if (!longFlags.includes('--delete')) {
    throw instrumentFailure('ledger-unreadable', [
      'the recorded rsync invocation does not use --delete, so an added file would be invisible',
    ]);
  }
  const [source, destination] = positional;
  if (resolve(repoRoot, destination) !== vendoredTree) {
    throw instrumentFailure('ledger-audit-target', [
      `the audit destination is ${destination}, which is not ${vendoredTreeRelative}`,
    ]);
  }
  const sourceName = basename(source.replace(/\/+$/, ''));
  const expectedName = `deepseek-harness-${tag}`;
  if (sourceName !== expectedName) {
    throw instrumentFailure('ledger-unreadable', [
      `the audit source is ${sourceName}; the pinned tag extracts to ${expectedName}`,
    ]);
  }
  return { shortFlags: shortFlags.join(''), longFlags, excludes, sourceName };
}

/**
 * Read the two differences the ledger records as the audit's entire output.
 *
 * @param {string} text The ledger.
 * @returns {{ kind: 'deleting' | 'changed', path: string, raw: string }[]}
 */
function readRecordedExceptions(text) {
  const block = fencedBlocks(text).find((body) => /^\*deleting .+/m.test(body));
  if (block === undefined) {
    throw instrumentFailure('ledger-unreadable', ['the audit section records no output']);
  }
  const entries = [];
  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    const deleted = /^\*deleting (.+)$/.exec(line);
    if (deleted !== null) {
      entries.push({ kind: 'deleting', path: deleted[1].replace(/\/+$/, ''), raw: line });
      continue;
    }
    const changed = /^([<>ch])[^ ]*\s+(.+)$/.exec(line);
    if (changed !== null) {
      entries.push({ kind: 'changed', path: changed[2], raw: line });
      continue;
    }
    throw instrumentFailure('ledger-unreadable', [`unrecognized recorded audit line: ${line}`]);
  }
  if (entries.length !== recordedExceptionCount) {
    throw ruleViolation('ledger-exception-count', [
      `the ledger records ${entries.length} exception(s); the rule allows exactly ${recordedExceptionCount}`,
      ...entries.map((entry) => `  ${entry.raw}`),
    ]);
  }
  return entries;
}

/**
 * Read the divergence table: its rows, and the study-file globs its
 * `AGENTS.md` row records.
 *
 * The table is the ledger's list of allowed differences; read 1 counts only the
 * fenced audit output, which records the two rsync-visible entries. Counting
 * both closes the gap where a row is added to the table but not to the block.
 * The table's literal paths must be the block's paths, and the `AGENTS.md` row
 * must name exactly the measured study globs, so a widened glob fails.
 *
 * @param {string} text The ledger.
 * @param {{ kind: string, path: string }[]} exceptions The fenced block's entries.
 * @returns {{ rows: string[], studyGlobs: string[] }}
 */
function readDivergenceTable(text, exceptions) {
  const lines = text.split('\n');
  const header = lines.findIndex((line) => /^\|\s*File\s*\|/.test(line));
  if (header === -1) {
    throw instrumentFailure('ledger-unreadable', ['the ledger has no divergence table']);
  }
  const rows = [];
  for (let index = header + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith('|')) break;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length === 0 || cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
    rows.push({ raw: line, cells });
  }
  if (rows.length !== recordedDivergenceRowCount) {
    throw ruleViolation('ledger-exception-count', [
      `the divergence table records ${rows.length} row(s); the ledger's block and this check allow exactly ${recordedDivergenceRowCount}`,
      ...rows.map((row) => `  ${row.cells[0]}`),
    ]);
  }
  const literalPaths = [];
  for (const row of rows) {
    for (const token of [...row.cells[0].matchAll(/`([^`]+)`/g)].map((match) => match[1])) {
      if (!token.includes('*')) literalPaths.push(token);
    }
  }
  const tablePaths = [...new Set(literalPaths)].sort();
  const blockPaths = [...new Set(exceptions.map((entry) => entry.path))].sort();
  if (tablePaths.join('\n') !== blockPaths.join('\n')) {
    throw ruleViolation('ledger-exception-count', [
      'the divergence table and the fenced audit output record different files:',
      `  table: ${tablePaths.join(', ')}`,
      `  block: ${blockPaths.join(', ')}`,
    ]);
  }
  const studyGlobs = [];
  for (const row of rows) {
    for (const token of [...row.cells[0].matchAll(/`([^`]+)`/g)].map((match) => match[1])) {
      if (token.includes('*') && token.endsWith('AGENTS.md')) studyGlobs.push(token);
    }
  }
  const recorded = [...studyGlobs].sort();
  const measured = [...recordedStudyGlobs].sort();
  if (recorded.join('\n') !== measured.join('\n')) {
    throw ruleViolation('ledger-exception-count', [
      'the divergence table records study-file globs other than the measured class:',
      `  ledger:   ${recorded.join(', ')}`,
      `  measured: ${measured.join(', ')}`,
    ]);
  }
  return { rows: rows.map((row) => row.cells[0]), studyGlobs };
}

/**
 * Read the digest table for changed upstream files.
 *
 * A modified file cannot be pinned by a line rule the way `package.json` can,
 * so the ledger records the SHA-256 of the vendored bytes. The audit checks
 * that every `changed` exception other than `package.json` has one row, and
 * that the bytes in the tree still hash to it.
 *
 * @param {string} text The ledger.
 * @returns {Map<string, string>} file path to SHA-256.
 */
function readChangedDigests(text) {
  const lines = text.split('\n');
  const header = lines.findIndex((line) => /^\|\s*File\s*\|\s*SHA-256\s*\|/.test(line));
  const digests = new Map();
  if (header === -1) return digests;
  for (let index = header + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith('|')) break;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 2 || cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
    const file = /^`([^`]+)`$/.exec(cells[0]);
    const digest = /^`([a-f0-9]{64})`$/.exec(cells[1]);
    if (file === null || digest === null) {
      throw instrumentFailure('ledger-unreadable', [
        `the changed-file digest table has a row this check cannot read: ${line}`,
      ]);
    }
    if (digests.has(file[1])) {
      throw instrumentFailure('ledger-unreadable', [
        `the changed-file digest table names ${file[1]} twice`,
      ]);
    }
    digests.set(file[1], digest[1]);
  }
  return digests;
}

/**
 * Read the two `postinstall` values the divergence table quotes for `package.json`.
 *
 * @param {string} text The ledger.
 * @returns {{ upstream: string, changed: string }}
 */
function readPostinstallDivergence(text) {
  const row = /^\|\s*`package\.json`\s*\|([^\n]*)$/m.exec(text);
  if (row === null) {
    throw instrumentFailure('ledger-unreadable', ['the divergence table has no package.json row']);
  }
  const cells = row[1].split('|');
  const upstream = /"postinstall":\s*"([^"]+)"/.exec(cells[0] ?? '');
  const changed = /"postinstall":\s*"([^"]+)"/.exec(cells[1] ?? '');
  if (upstream === null || changed === null) {
    throw instrumentFailure('ledger-unreadable', [
      'the package.json divergence row does not quote both postinstall values',
    ]);
  }
  return { upstream: upstream[1], changed: changed[1] };
}

/** Read and cross-check every fact this audit takes from the ledger. */
function readLedger() {
  let text;
  try {
    text = readFileSync(ledgerPath, 'utf8');
  } catch (error) {
    throw instrumentFailure('ledger-unreadable', [`${ledgerRelative}: ${error.message}`]);
  }
  const pin = readPin(text);
  const recordedExceptions = readRecordedExceptions(text);
  return {
    pin,
    archive: readArchiveFacts(text, pin.tag),
    audit: readAuditInvocation(text, pin.tag),
    recordedExceptions,
    table: readDivergenceTable(text, recordedExceptions),
    divergence: readPostinstallDivergence(text),
    digests: readChangedDigests(text),
  };
}

/**
 * Hash a file with SHA-256.
 *
 * @param {string} path The file.
 * @returns {string}
 */
function sha256OfFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/**
 * Download the pinned archive, or reuse a cache entry that verifies against the
 * ledger's SHA-256.
 *
 * @param {{ url: string, sha256: string }} archive The recorded archive.
 * @param {string} cacheDir Where the archive may be cached.
 * @returns {Promise<{ path: string, source: 'network' | 'cache' }>}
 */
async function obtainArchive(archive, cacheDir) {
  const archivePath = join(cacheDir, `${basename(archive.url)}`);
  const cached = existsSync(archivePath) && sha256OfFile(archivePath) === archive.sha256;
  if (cached) return { path: archivePath, source: 'cache' };
  rmSync(archivePath, { force: true });
  const partial = `${archivePath}.part`;
  rmSync(partial, { force: true });
  const fetched = await run('curl', [
    '-fsSL',
    '--retry',
    '3',
    '--max-time',
    '900',
    '-o',
    partial,
    archive.url,
  ]);
  if (fetched.code !== 0) {
    rmSync(partial, { force: true });
    throw instrumentFailure(
      'upstream-unavailable',
      [
        `could not fetch ${archive.url} (curl exited ${fetched.code})`,
        'no verified archive is cached, so the audit cannot run and is not reported as a pass',
        fetched.stderr.trim(),
      ].filter((line) => line !== ''),
    );
  }
  renameSync(partial, archivePath);
  return { path: archivePath, source: 'network' };
}

/**
 * Fetch and extract the pinned archive, verifying its SHA-256, and locate the
 * extracted tree the recorded invocation names.
 *
 * @param {{ pin: object, archive: { url: string, sha256: string }, audit: { sourceName: string } }} ledger
 * @returns {Promise<object>} The extract location and archive evidence.
 */
async function prepareUpstream(ledger) {
  const cacheDir = join(tmpdir(), 'dsh-vendor-audit');
  mkdirSync(cacheDir, { recursive: true });
  const obtained = await obtainArchive(ledger.archive, cacheDir);
  const sha256 = sha256OfFile(obtained.path);
  if (sha256 !== ledger.archive.sha256) {
    throw instrumentFailure('upstream-unavailable', [
      `the archive at ${obtained.path} hashes to ${sha256}`,
      `the ledger records ${ledger.archive.sha256}; refusing to audit a different archive`,
    ]);
  }
  const bytes = statSync(obtained.path).size;
  const extractRoot = mkdtempSync(join(cacheDir, 'extract-'));
  const untar = await run('tar', ['-xzf', obtained.path, '-C', extractRoot]);
  if (untar.code !== 0) {
    rmSync(extractRoot, { recursive: true, force: true });
    throw instrumentFailure('upstream-unavailable', [
      `could not unpack ${obtained.path} (tar exited ${untar.code})`,
      untar.stderr.trim(),
    ]);
  }
  const srcRoot = join(extractRoot, ledger.audit.sourceName);
  if (!existsSync(join(srcRoot, 'package.json'))) {
    rmSync(extractRoot, { recursive: true, force: true });
    throw instrumentFailure('upstream-unavailable', [
      `the archive did not unpack ${ledger.audit.sourceName}`,
      `unpacked: ${readdirSync(extractRoot).join(', ')}`,
    ]);
  }
  return {
    archivePath: obtained.path,
    sha256,
    bytes,
    source: obtained.source,
    extractRoot,
    srcRoot,
  };
}

/**
 * Build the executed rsync argument list from the recorded invocation.
 *
 * @param {{ shortFlags: string, longFlags: string[], excludes: string[], sourceName: string }} invocation
 * @param {string} extractRoot Where the archive was unpacked.
 * @returns {string[]}
 */
function rsyncArguments(invocation, extractRoot) {
  const flags = invocation.shortFlags.includes('i')
    ? invocation.shortFlags
    : `${invocation.shortFlags}i`;
  const args = [`-${flags}`, ...invocation.longFlags];
  for (const pattern of invocation.excludes) args.push('--exclude', pattern);
  args.push(`${join(extractRoot, invocation.sourceName)}/`, `${vendoredTree}/`);
  return args;
}

/**
 * Render the executed invocation for the report, with the extract location
 * elided so the printed command is the ledger's own.
 *
 * @param {{ shortFlags: string, longFlags: string[], excludes: string[], sourceName: string }} invocation
 * @returns {string}
 */
function formatAuditCommand(invocation) {
  const flags = invocation.shortFlags.includes('i')
    ? invocation.shortFlags
    : `${invocation.shortFlags}i`;
  const parts = ['rsync', `-${flags}`, ...invocation.longFlags];
  for (const pattern of invocation.excludes) parts.push('--exclude', `'${pattern}'`);
  parts.push(`<extract>/${invocation.sourceName}/`, `${vendoredTreeRelative}/`);
  return parts.join(' ');
}

/**
 * Escape a string for embedding in a regular expression.
 *
 * @param {string} text The literal.
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Match a tree-relative path against a recorded study glob, where `*` stays
 * inside one path segment.
 *
 * @param {string} path Tree-relative path.
 * @param {string} glob The ledger's glob.
 * @returns {boolean}
 */
function matchesStudyGlob(path, glob) {
  const pattern = glob.split('*').map(escapeRegExp).join('[^/]*');
  return new RegExp(`^${pattern}$`).test(path);
}

/**
 * Describe every entry under a root without following symlinks.
 *
 * The recorded rsync invocation cannot compare an existing symlink's target or
 * a file's mode on this platform, so the audit reads those from the filesystem
 * directly.
 *
 * @param {string} root Directory to walk.
 * @param {string} at Relative directory being listed, empty at the root.
 * @param {Map<string, { type: string, mode: number, target?: string }>} entries
 * @returns {Map<string, { type: string, mode: number, target?: string }>}
 */
function walkTree(root, at = '', entries = new Map()) {
  for (const dirent of readdirSync(at === '' ? root : join(root, at), { withFileTypes: true })) {
    const relative = at === '' ? dirent.name : `${at}/${dirent.name}`;
    const absolute = join(root, relative);
    const stats = lstatSync(absolute);
    if (stats.isSymbolicLink()) {
      entries.set(relative, { type: 'symlink', mode: stats.mode, target: readlinkSync(absolute) });
    } else if (stats.isDirectory()) {
      entries.set(relative, { type: 'directory', mode: stats.mode });
      walkTree(root, relative, entries);
    } else if (stats.isFile()) {
      entries.set(relative, { type: 'file', mode: stats.mode });
    } else {
      entries.set(relative, { type: 'other', mode: stats.mode });
    }
  }
  return entries;
}

/**
 * Render a walked entry for a failure message.
 *
 * @param {{ type: string, target?: string } | undefined} entry
 * @returns {string}
 */
function describeEntry(entry) {
  if (entry === undefined) return 'absent';
  return entry.type === 'symlink' ? `symlink -> ${entry.target}` : entry.type;
}

/**
 * Collect directories the recorded rsync invocation excludes, without walking
 * into them.
 *
 * @param {string} root The vendored tree.
 * @param {string[]} names Excluded directory basenames.
 * @param {string} at Relative directory being listed.
 * @param {string[]} found Tree-relative excluded directories.
 * @returns {string[]}
 */
function excludedStatePaths(root, names, at = '', found = []) {
  for (const dirent of readdirSync(at === '' ? root : join(root, at), { withFileTypes: true })) {
    const relative = at === '' ? dirent.name : `${at}/${dirent.name}`;
    const absolute = join(root, relative);
    const stats = lstatSync(absolute);
    if (stats.isSymbolicLink()) continue;
    if (!stats.isDirectory()) continue;
    if (names.includes(dirent.name)) {
      found.push(relative);
      continue;
    }
    excludedStatePaths(root, names, relative, found);
  }
  return found;
}

/**
 * Sample the files of an excluded directory so the failure names the added
 * file, not just the directory.
 *
 * @param {string} relative Tree-relative excluded directory.
 * @returns {string[]}
 */
function sampleDirectory(relative) {
  const sample = [];
  const walk = (at) => {
    if (sample.length >= 10) return;
    for (const dirent of readdirSync(join(vendoredTree, at), { withFileTypes: true })) {
      if (sample.length >= 10) return;
      const child = `${at}/${dirent.name}`;
      if (dirent.isDirectory()) walk(child);
      else sample.push(child);
    }
  };
  walk(relative);
  return sample;
}

/**
 * Read 0: install and build state must not be present.
 *
 * `node_modules/` and `.dsh-build/` are excluded from the recorded rsync
 * invocation, so the dry run cannot report a file under them. They are never
 * committed source and the ledger records no exception for them, so their
 * presence fails by name instead of being sampled.
 *
 * @param {object} ledger The parsed ledger.
 * @returns {{ names: string[] }}
 */
function readExcludedState(ledger) {
  const names = ledger.audit.excludes.filter(
    (pattern) => !pattern.includes('*') && !pattern.includes('/'),
  );
  const found = excludedStatePaths(vendoredTree, names);
  if (found.length > 0) {
    throw ruleViolation('excluded-state-present', [
      'read 0: install/build state is present and the ledger records no exception for it:',
      ...found.flatMap((relative) => {
        const sample = sampleDirectory(relative);
        return sample.length > 0
          ? sample.map((path) => `  ${vendoredTreeRelative}/${path}`)
          : [`  ${vendoredTreeRelative}/${relative}/`];
      }),
      'node_modules/ and .dsh-build/ are never committed; remove them before auditing',
    ]);
  }
  return { names };
}

/**
 * Read 3: every symlink's target must equal the archive's.
 *
 * The recorded dry run does not compare the target of a symlink that already
 * exists in the destination, so this read is what makes a retargeted symlink
 * fail.
 *
 * @param {Map<string, object>} archiveEntries The extracted archive.
 * @param {Map<string, object>} treeEntries The vendored tree.
 * @returns {{ count: number }}
 */
function readSymlinks(archiveEntries, treeEntries) {
  const paths = [...new Set([...archiveEntries.keys(), ...treeEntries.keys()])]
    .filter(
      (path) =>
        archiveEntries.get(path)?.type === 'symlink' || treeEntries.get(path)?.type === 'symlink',
    )
    .sort();
  const differences = [];
  for (const path of paths) {
    const upstream = archiveEntries.get(path);
    const tree = treeEntries.get(path);
    if (upstream?.type !== 'symlink' || tree?.type !== 'symlink') {
      differences.push(
        `  ${vendoredTreeRelative}/${path}: ${describeEntry(upstream)} upstream, ${describeEntry(tree)} in the tree`,
      );
    } else if (upstream.target !== tree.target) {
      differences.push(
        `  ${vendoredTreeRelative}/${path}: target -> ${upstream.target} upstream, -> ${tree.target} in the tree`,
      );
    }
  }
  if (differences.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 3: symlink targets differ from the archive:',
      ...differences,
    ]);
  }
  return { count: paths.length };
}

/**
 * Read 4: the executable bit of every archive regular file must equal the
 * tree's. The recorded invocation carries no permissions.
 *
 * @param {Map<string, object>} archiveEntries The extracted archive.
 * @param {Map<string, object>} treeEntries The vendored tree.
 * @returns {{ executables: number }}
 */
function readModes(archiveEntries, treeEntries) {
  const differences = [];
  let executables = 0;
  for (const [path, upstream] of archiveEntries) {
    if (upstream.type !== 'file') continue;
    const tree = treeEntries.get(path);
    if (tree?.type !== 'file') continue;
    const upstreamExecutable = (upstream.mode & 0o111) !== 0;
    const treeExecutable = (tree.mode & 0o111) !== 0;
    if (upstreamExecutable) executables += 1;
    if (upstreamExecutable !== treeExecutable) {
      differences.push(
        `  ${vendoredTreeRelative}/${path}: executable=${upstreamExecutable} upstream, executable=${treeExecutable} in the tree`,
      );
    }
  }
  if (differences.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 4: the executable bit differs from the archive:',
      ...differences,
    ]);
  }
  return { executables };
}

/**
 * Read 5: the tree's `AGENTS.md` files must be the archive's thirty plus exactly
 * the measured study set.
 *
 * Read 1 excludes every `AGENTS.md`, and read 2 only enumerates the archive's
 * paths, so an added `AGENTS.md` at an upstream-absent path is invisible to
 * both. This read binds the study class to the ledger's recorded globs: a path
 * outside the archive's thirty and outside those globs fails by name, and the
 * measured count must be the ledger's 391.
 *
 * @param {Map<string, object>} archiveEntries The extracted archive.
 * @param {Map<string, object>} treeEntries The vendored tree.
 * @param {string[]} studyGlobs The ledger's recorded study globs.
 * @returns {{ agents: string[], upstreamCount: number, studyCount: number }}
 */
function readStudyFiles(archiveEntries, treeEntries, studyGlobs) {
  const agents = [...archiveEntries]
    .filter(([path, entry]) => basename(path) === 'AGENTS.md' && entry.type !== 'directory')
    .map(([path]) => path)
    .sort();
  const treeAgents = [...treeEntries]
    .filter(([path]) => basename(path) === 'AGENTS.md')
    .map(([path]) => path)
    .sort();
  const upstreamSet = new Set(agents);
  const study = treeAgents.filter((path) => !upstreamSet.has(path));
  const unmeasured = study.filter((path) => {
    const entry = treeEntries.get(path);
    return entry?.type !== 'file' || !studyGlobs.some((glob) => matchesStudyGlob(path, glob));
  });
  if (unmeasured.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 5: the tree adds AGENTS.md at a path the ledger does not record as a study file:',
      ...unmeasured.map((path) => `  ${vendoredTreeRelative}/${path}`),
      `recorded study globs: ${studyGlobs.join(', ')}`,
    ]);
  }
  if (study.length !== recordedStudyFileCount) {
    throw ruleViolation('unrecorded-difference', [
      `read 5: the tree carries ${study.length} upstream-absent AGENTS.md files; the ledger records ${recordedStudyFileCount}`,
      `recorded study globs: ${studyGlobs.join(', ')}`,
    ]);
  }
  return { agents, upstreamCount: agents.length, studyCount: study.length };
}

/**
 * Turn the rsync dry run's output into the difference set.
 *
 * @param {string} stdout The dry run's stdout.
 * @returns {{ kind: 'deleting' | 'changed', path: string, raw: string }[]}
 */
function parseAuditOutput(stdout) {
  const differences = [];
  const unrecognized = [];
  for (const raw of stdout.split('\n')) {
    const line = raw.trimEnd();
    if (line === '') continue;
    if (unchangedItem.test(line)) continue;
    if (rsyncInfoLine.test(line)) continue;
    const deleted = /^\*deleting (.+)$/.exec(line);
    if (deleted !== null) {
      differences.push({
        kind: 'deleting',
        path: deleted[1].trim().replace(/\/+$/, ''),
        raw: line,
      });
      continue;
    }
    const changed = /^([<>ch])[^ ]*\s+(.+)$/.exec(line);
    if (changed !== null) {
      differences.push({ kind: 'changed', path: changed[2].trim(), raw: line });
      continue;
    }
    unrecognized.push(line);
  }
  if (unrecognized.length > 0) {
    throw instrumentFailure('audit-output-unrecognized', [
      'the audit printed lines this check cannot judge, so it cannot call the tree clean:',
      ...unrecognized.map((line) => `  ${line}`),
    ]);
  }
  return differences;
}

/**
 * Compare a difference against an expected one: the kind and the path, because
 * the itemize flags differ between rsync implementations.
 *
 * @param {{ kind: string, path: string }} entry
 * @returns {string}
 */
const entryKey = (entry) => `${entry.kind} ${entry.path}`;

/**
 * Read 1: run the recorded audit and compare its output with the recorded set.
 *
 * @param {object} upstream The extracted archive.
 * @param {object} ledger The parsed ledger.
 * @returns {Promise<{ differences: object[], command: string }>}
 */
async function readOne(upstream, ledger) {
  const executed = await run('rsync', rsyncArguments(ledger.audit, upstream.extractRoot));
  if (executed.code !== 0) {
    throw instrumentFailure('audit-command-failed', [
      `rsync exited ${executed.code}`,
      executed.stderr.trim(),
    ]);
  }
  const differences = parseAuditOutput(executed.stdout);
  const expected = ledger.recordedExceptions;
  const expectedKeys = new Set(expected.map(entryKey));
  const observedKeys = new Set(differences.map(entryKey));
  const unrecorded = differences.filter((entry) => !expectedKeys.has(entryKey(entry)));
  const missing = expected.filter((entry) => !observedKeys.has(entryKey(entry)));
  if (unrecorded.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 1: the tree differs from the upstream archive beyond the ledger:',
      ...unrecorded.map((entry) => `  ${entry.raw}`),
      'recorded exceptions:',
      ...expected.map((entry) => `  ${entry.raw}`),
    ]);
  }
  if (missing.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 1: the ledger records a difference the audit does not report:',
      ...missing.map((entry) => `  ${entry.raw}`),
      'the exception is gone from the tree, or the ledger records something else now',
    ]);
  }
  return { differences, command: formatAuditCommand(ledger.audit) };
}

/**
 * Collect every leaf whose value differs between two JSON values.
 *
 * @param {unknown} left The upstream value.
 * @param {unknown} right The vendored value.
 * @param {string} at JSON path of the current node.
 * @returns {{ at: string, left: unknown, right: unknown }[]}
 */
function deepDifferences(left, right, at = '$') {
  if (left === right) return [];
  if (Array.isArray(left) && Array.isArray(right)) {
    const differences = [];
    const length = Math.max(left.length, right.length);
    for (let index = 0; index < length; index += 1) {
      differences.push(...deepDifferences(left[index], right[index], `${at}[${index}]`));
    }
    return differences;
  }
  if (!isRecord(left) || !isRecord(right)) return [{ at, left, right }];
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  const differences = [];
  for (const key of keys) {
    differences.push(...deepDifferences(left[key], right[key], `${at}.${key}`));
  }
  return differences;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Render a value for a failure message.
 *
 * @param {unknown} value
 * @returns {string}
 */
function preview(value) {
  return value === undefined ? '(absent)' : JSON.stringify(value);
}

/**
 * Read and parse one JSON file.
 *
 * @param {string} path The file.
 * @param {string} label How to name it in a failure.
 * @returns {Record<string, unknown>}
 */
function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw instrumentFailure('file-unreadable', [`${label}: ${error.message}`]);
  }
}

/**
 * Read 1b: the recorded `package.json` exception is a one-line value change, so
 * compare bytes and allow that line and nothing else.
 *
 * This is the byte-level comparison: indentation, key order and duplicate keys
 * all differ in bytes, so a reformat or a second `postinstall` key fails even
 * when it parses to the same JSON. Read 1c is the JSON-level comparison of the
 * same file; both must pass.
 *
 * @param {object} upstream The extracted archive.
 * @param {object} ledger The parsed ledger.
 * @returns {{ upstream: string, changed: string }}
 */
function readOneBytes(upstream, ledger) {
  const upstreamBytes = readFileSync(join(upstream.srcRoot, 'package.json'));
  const vendoredBytes = readFileSync(join(vendoredTree, 'package.json'));
  if (upstreamBytes.equals(vendoredBytes)) {
    throw ruleViolation('unrecorded-difference', [
      'read 1b (byte-level): package.json is identical to upstream, but the ledger records a postinstall change',
    ]);
  }
  const upstreamLines = upstreamBytes.toString('utf8').split('\n');
  const vendoredLines = vendoredBytes.toString('utf8').split('\n');
  const differing = [];
  const length = Math.max(upstreamLines.length, vendoredLines.length);
  for (let index = 0; index < length; index += 1) {
    if (upstreamLines[index] !== vendoredLines[index]) differing.push(index);
  }
  if (differing.length !== 1) {
    throw ruleViolation('unrecorded-difference', [
      `read 1b (byte-level): package.json differs on ${differing.length} lines; the ledger records a one-line change:`,
      ...differing
        .slice(0, 10)
        .map(
          (index) =>
            `  line ${index + 1}: ${JSON.stringify(upstreamLines[index] ?? '(absent)')} → ${JSON.stringify(vendoredLines[index] ?? '(absent)')}`,
        ),
      ...(differing.length > 10 ? [`  … ${differing.length - 10} more differing lines`] : []),
    ]);
  }
  const index = differing[0];
  const upstreamLine = (upstreamLines[index] ?? '').trim();
  const vendoredLine = (vendoredLines[index] ?? '').trim();
  const key = '"postinstall"';
  const upstreamValue = JSON.stringify(ledger.divergence.upstream);
  const changedValue = JSON.stringify(ledger.divergence.changed);
  if (!upstreamLine.startsWith(key) || !vendoredLine.startsWith(key)) {
    throw ruleViolation('unrecorded-difference', [
      `read 1b (byte-level): package.json line ${index + 1} is not the recorded postinstall line:`,
      `  upstream: ${upstreamLine}`,
      `  tree:     ${vendoredLine}`,
    ]);
  }
  const expectedLine = upstreamLine.replace(upstreamValue, changedValue);
  if (!upstreamLine.includes(upstreamValue) || vendoredLine !== expectedLine) {
    throw ruleViolation('unrecorded-difference', [
      `read 1b (byte-level): package.json line ${index + 1} is not the recorded postinstall change:`,
      `  expected: ${expectedLine}`,
      `  tree:     ${vendoredLine}`,
    ]);
  }
  const keyLines = (lines) => lines.filter((line) => line.trim().startsWith(key)).length;
  if (keyLines(upstreamLines) !== 1 || keyLines(vendoredLines) !== 1) {
    throw ruleViolation('unrecorded-difference', [
      `read 1b (byte-level): package.json carries more than one postinstall line (${keyLines(upstreamLines)} upstream, ${keyLines(vendoredLines)} in the tree)`,
    ]);
  }
  return { upstream: ledger.divergence.upstream, changed: ledger.divergence.changed };
}

/**
 * Read 1c: prove the parsed `package.json` exception is the whole JSON
 * difference.
 *
 * This is the JSON-level comparison: every leaf except `scripts.postinstall`
 * must equal upstream, and that leaf must carry the two values the divergence
 * table quotes. Read 1b is the byte-level comparison; both must pass.
 *
 * @param {object} upstream The extracted archive.
 * @param {object} ledger The parsed ledger.
 * @returns {{ upstream: string, changed: string }}
 */
function readOneJson(upstream, ledger) {
  const changed = ledger.recordedExceptions.filter((entry) => entry.kind === 'changed');
  const digestPaths = [...ledger.digests.keys()].sort();
  const otherChanged = changed
    .filter((entry) => entry.path !== 'package.json')
    .map((entry) => entry.path)
    .sort();
  if (digestPaths.join('\n') !== otherChanged.join('\n')) {
    throw instrumentFailure('ledger-divergence-unverifiable', [
      'the changed-file digest table and the fenced exceptions name different files:',
      `  digest table: ${digestPaths.join(', ') || '(none)'}`,
      `  exceptions:   ${otherChanged.join(', ') || '(none)'}`,
      'a decision is needed: record the expected content of that file, or remove the exception',
    ]);
  }
  for (const entry of changed.filter((candidate) => candidate.path !== 'package.json')) {
    const actual = createHash('sha256')
      .update(readFileSync(join(vendoredTree, entry.path)))
      .digest('hex');
    const recorded = ledger.digests.get(entry.path);
    if (actual !== recorded) {
      throw ruleViolation('unrecorded-difference', [
        `read 1c (digest): ${entry.path}: vendored bytes hash ${actual}, but the ledger records ${recorded}`,
        'a change to a vendored file must update its ledger digest in the same commit',
      ]);
    }
  }
  const upstreamPackage = readJson(join(upstream.srcRoot, 'package.json'), 'archive package.json');
  const vendoredPackage = readJson(join(vendoredTree, 'package.json'), 'vendored package.json');
  const recordedAt = '$.scripts.postinstall';
  const differences = deepDifferences(upstreamPackage, vendoredPackage);
  const unrecorded = differences.filter((difference) => difference.at !== recordedAt);
  if (unrecorded.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 1c (JSON-level): package.json differs beyond the single postinstall leaf the ledger records:',
      ...unrecorded.map(
        (difference) =>
          `  package.json: ${difference.at}: ${preview(difference.left)} → ${preview(difference.right)}`,
      ),
    ]);
  }
  const upstreamValue = upstreamPackage.scripts?.postinstall;
  const vendoredValue = vendoredPackage.scripts?.postinstall;
  if (upstreamValue !== ledger.divergence.upstream) {
    throw ruleViolation('unrecorded-difference', [
      `read 1c (JSON-level): package.json: scripts.postinstall reads ${preview(upstreamValue)} upstream but the ledger records ${preview(ledger.divergence.upstream)}`,
    ]);
  }
  if (vendoredValue !== ledger.divergence.changed) {
    throw ruleViolation('unrecorded-difference', [
      `read 1c (JSON-level): package.json: scripts.postinstall reads ${preview(vendoredValue)} in the tree but the ledger records ${preview(ledger.divergence.changed)}`,
    ]);
  }
  return { upstream: upstreamValue, changed: vendoredValue };
}

/**
 * Find the commit that imported the pinned tree: the oldest commit in the run of
 * `VENDOR.md` revisions that record this pin. The ledger is rewritten after the
 * import (study notes, exclusion wording), so the newest revision is not the
 * import; the transition from an older pin is.
 *
 * @param {{ tag: string, commit: string }} pin
 * @returns {Promise<string>}
 */
async function resolveImportCommit(pin) {
  const log = await run('git', ['-C', repoRoot, 'log', '--format=%H', '--', ledgerRelative]);
  if (log.code !== 0) {
    throw instrumentFailure('git-failed', ['git log failed', log.stderr.trim()]);
  }
  let importCommit = null;
  for (const commit of log.stdout.split('\n').filter((line) => line !== '')) {
    const shown = await run('git', ['-C', repoRoot, 'show', `${commit}:${ledgerRelative}`]);
    const recorded = shown.code === 0 ? readPinOrNull(shown.stdout) : null;
    if (recorded === null || recorded.tag !== pin.tag || recorded.commit !== pin.commit) break;
    importCommit = commit;
  }
  if (importCommit === null) {
    throw instrumentFailure('import-commit-unresolved', [
      `no commit that touches ${ledgerRelative} records the pin ${pin.tag} (${pin.commit})`,
      'the second read needs the commit that imported this pin',
    ]);
  }
  return importCommit;
}

/**
 * Split `git diff --stat` output into lines; an empty diff has no lines.
 *
 * @param {string} stdout The command's stdout.
 * @returns {string[]}
 */
function statLines(stdout) {
  const trimmed = stdout.trimEnd();
  return trimmed === '' ? [] : trimmed.split('\n');
}

/**
 * Read 2: the upstream-owned `AGENTS.md` files must be untouched since the
 * import commit, both committed and in the working tree.
 *
 * @param {string[]} agents The archive's `AGENTS.md` paths, from read 5.
 * @param {object} ledger The parsed ledger.
 * @returns {Promise<object>}
 */
async function readTwo(agents, ledger) {
  if (agents.length !== upstreamOwnedAgentsCount) {
    throw instrumentFailure('ledger-agents-count', [
      `the archive carries ${agents.length} AGENTS.md files at non-member paths; the ledger records ${upstreamOwnedAgentsCount}`,
      'if the pin moved, update both the ledger and this check',
    ]);
  }
  const paths = agents.map((path) => `${vendoredTreeRelative}/${path}`);
  const importCommit = await resolveImportCommit(ledger.pin);
  const committed = await run('git', [
    '-C',
    repoRoot,
    'diff',
    '--stat',
    importCommit,
    'HEAD',
    '--',
    ...paths,
  ]);
  if (committed.code !== 0) {
    throw instrumentFailure('git-failed', ['git diff failed', committed.stderr.trim()]);
  }
  const committedLines = statLines(committed.stdout);
  if (committedLines.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      `read 2: upstream-owned AGENTS.md changed between the import commit ${importCommit.slice(0, 8)} and HEAD:`,
      ...committedLines.map((line) => `  ${line}`),
    ]);
  }
  const worktree = await run('git', ['-C', repoRoot, 'diff', '--stat', 'HEAD', '--', ...paths]);
  if (worktree.code !== 0) {
    throw instrumentFailure('git-failed', ['git diff failed', worktree.stderr.trim()]);
  }
  const worktreeLines = statLines(worktree.stdout);
  if (worktreeLines.length > 0) {
    throw ruleViolation('unrecorded-difference', [
      'read 2b: the working tree changes upstream-owned AGENTS.md, which the ledger records as untouched:',
      ...worktreeLines.map((line) => `  ${line}`),
    ]);
  }
  return {
    agents,
    importCommit,
    command: `git diff --stat ${importCommit.slice(0, 8)} HEAD -- <${agents.length} upstream-owned AGENTS.md paths>`,
    worktreeCommand: `git diff --stat HEAD -- <${agents.length} upstream-owned AGENTS.md paths>`,
  };
}

/** Run every read and print the verdict. */
async function main() {
  const ledger = readLedger();
  const upstream = await prepareUpstream(ledger);
  try {
    const first = await readOne(upstream, ledger);
    const bytes = readOneBytes(upstream, ledger);
    const content = readOneJson(upstream, ledger);
    const excluded = readExcludedState(ledger);
    const archiveEntries = walkTree(upstream.srcRoot);
    const treeEntries = walkTree(vendoredTree);
    const links = readSymlinks(archiveEntries, treeEntries);
    const modes = readModes(archiveEntries, treeEntries);
    const study = readStudyFiles(archiveEntries, treeEntries, ledger.table.studyGlobs);
    const second = await readTwo(study.agents, ledger);
    const lines = [
      'vendor-audit: PASS',
      `  ledger:   ${ledgerRelative} (${ledger.recordedExceptions.length} fenced exceptions, ${ledger.table.rows.length} divergence-table rows, ${ledger.digests.size} changed-file digest(s), ${ledger.table.studyGlobs.length} study globs)`,
      `  pin:      ${ledger.pin.tag} (${ledger.pin.commit})`,
      `  archive:  ${ledger.archive.url}`,
      `  sha256:   ${upstream.sha256} (${upstream.bytes} bytes, ${upstream.source})`,
      `  read 0:   no ${excluded.names.join(' or ')} present`,
      `  read 1:   ${first.command}`,
      `            exactly the ${ledger.recordedExceptions.length} recorded differences (byte-level file contents):`,
      ...ledger.recordedExceptions.map((entry) => `              ${entry.raw}`),
      `  read 1b:  package.json bytes: exactly the recorded one-line change (${preview(bytes.upstream)} → ${preview(bytes.changed)}) [byte-level]`,
      `  read 1c:  package.json JSON: only scripts.postinstall differs [JSON-level]`,
      `  read 2:   ${second.command} → empty`,
      `  read 2b:  ${second.worktreeCommand} → empty`,
      `  read 3:   ${links.count} symlinks: every readlink target equals the archive`,
      `  read 4:   ${modes.executables} executable files: the executable bit equals the archive`,
      `  read 5:   ${study.upstreamCount} upstream + ${study.studyCount} study AGENTS.md files; every study path matches the recorded globs`,
      `  read 6:   divergence table: ${ledger.table.rows.length} rows, matching the fenced block plus the study-file row`,
    ];
    console.log(lines.join('\n'));
  } finally {
    rmSync(upstream.extractRoot, { recursive: true, force: true });
  }
}

try {
  await main();
} catch (error) {
  if (!(error instanceof AuditFailure)) throw error;
  console.error(`vendor-audit: FAIL (${error.reason})`);
  for (const line of error.detail) console.error(`  ${line}`);
  process.exitCode = error.exitCode;
}
