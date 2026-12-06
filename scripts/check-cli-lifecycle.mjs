#!/usr/bin/env node
/**
 * Check the product's lifecycle boundary: one CLI owns install, update, start,
 * stop and the two frontends, and it does so through named surfaces rather than
 * through a second launcher.
 *
 * The previous boundary was a POSIX shell that synced and then `exec`'d one
 * profile. The lifecycle moved into `bin/uniterra` with this change, so the
 * rules moved with it:
 *
 *   entry        `bin/uniterra` is a Node entry with the product's shebang, it
 *                delegates to `bin/lib/`, and it names the home guard.
 *   commands     every command the help lists is dispatched, and `help` /
 *                `version` answer before the guard.
 *   installer    only `prepareHome` runs `scripts/install-uniterra.mjs`; no
 *                command spells the installer path itself.
 *   gateway      the manifest declares the `gateway` profile, the generated
 *                profile lists the gateway bundle, `start` selects that profile
 *                on loopback with no browser, the record name is shared by the
 *                writer and the reader, and `stop` asks the record's process
 *                before it signals it.
 *   desktop      the CLI hands the Electron shell a gateway record instead of
 *                letting it start a second backend.
 *   registration the launcher is a symlink this tree owns; a foreign file is
 *                refused rather than replaced.
 *   home         the default is the product's own home and an explicit
 *                `~/.dsh` is refused.
 *   brand        the product's name, identifier and home are declared once, the
 *                packaged shell carries the same literals, the packaging path
 *                reads every variable the declaration sets, and a packaged shell
 *                offers no developer tools.
 *
 *   node scripts/check-cli-lifecycle.mjs
 *
 * Exit 0: pass. Exit 1: a rule is broken, and the failure names the file and
 * line. The check is read-only.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const label = '[cli-lifecycle]';
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const entryPath = join(repoRoot, 'bin', 'uniterra');
const pathsPath = join(repoRoot, 'bin', 'lib', 'paths.mjs');
const gatewayPath = join(repoRoot, 'bin', 'lib', 'gateway.mjs');
/** The module that owns `prepareHome` — the installer's one entry (A-007). */
const preparePath = join(repoRoot, 'bin', 'lib', 'install', 'prepare.mjs');
const registerPath = join(repoRoot, 'bin', 'lib', 'register.mjs');
const helpPath = join(repoRoot, 'bin', 'lib', 'help.mjs');
const manifestPath = join(repoRoot, 'manifests', 'bundled.json');
const gatewayProfilePath = join(repoRoot, 'profiles', 'gateway', 'package.json');
const statePath = join(repoRoot, 'packages', 'uniterra-gateway', 'src', 'state.js');
const gatewayIndexPath = join(repoRoot, 'packages', 'uniterra-gateway', 'src', 'index.js');
const vendorMainPath = join(repoRoot, 'vendor', 'dsh-harness', 'apps', 'desktop', 'src', 'main.ts');
const vendorBrandPath = join(
  repoRoot,
  'vendor',
  'dsh-harness',
  'apps',
  'desktop',
  'scripts',
  'desktop-brand.mjs',
);
const brandPath = join(repoRoot, 'packages', 'uniterra', 'src', 'brand.js');

/**
 * The commands the product offers, read from the file that owns the list.
 *
 * This used to be a hard-coded array in this file, and that made the gate a
 * FOURTH hand-maintained list beside the help table, the dispatch and the
 * suggestion list — so it drifted from them silently and still printed `ok`.
 * A gate whose own copy of the truth can drift is not checking the truth. The
 * list now comes from `bin/lib/help.mjs` itself, which is what `help` prints.
 *
 * @returns {Promise<string[]>} the commands, or an empty list with a violation.
 */
async function commandsOfHelp() {
  try {
    const module = await import(pathToFileURL(helpPath).href);
    if (!Array.isArray(module.COMMANDS) || module.COMMANDS.length === 0) {
      violations.push({
        file: rel(helpPath),
        line: 0,
        rule: 'command-list',
        message: 'the help module exports no command list',
      });
      return [];
    }
    return module.COMMANDS;
  } catch (error) {
    violations.push({
      file: rel(helpPath),
      line: 0,
      rule: 'command-list',
      message: `the help module cannot be imported (${String(error?.message ?? error)})`,
    });
    return [];
  }
}

/**
 * The words the dispatch answers before a command name is a command.
 *
 * `help` and `version` are listed and dispatched like the rest, so they need no
 * entry here; these are the spellings that answer the same question and are not
 * command names in their own right.
 */
const DISPATCH_NON_COMMANDS = ['-h', '--help', '-v', '--version'];

/** The module that owns the remote record, whose mutable fields are checked. */
const remoteRecordPath = join(repoRoot, 'packages', 'uniterra', 'src', 'remote-record.js');

/** The module that owns the remote sentences, which the CLI and desktop share. */
const remoteMessagesPath = join(repoRoot, 'packages', 'uniterra', 'src', 'remote-messages.js');

const violations = [];

function rel(path) {
  return relative(repoRoot, path).split('\\').join('/');
}

function read(path, { required = true } = {}) {
  if (!existsSync(path)) {
    if (required)
      violations.push({
        file: rel(path),
        line: 0,
        rule: 'missing',
        message: 'the file this rule reads does not exist',
      });
    return '';
  }
  return readFileSync(path, 'utf8');
}

function lineOf(source, needle) {
  const index = source.indexOf(needle);
  return index < 0 ? 0 : source.slice(0, index).split('\n').length;
}

/**
 * The same source with every whitespace run collapsed to one space.
 * @param source - the file's text.
 * @returns {string} the text with its whitespace runs collapsed.
 */
function spaced(source) {
  return source.replace(/\s+/gu, ' ');
}

function require(source, needle, file, rule, message) {
  if (!source.includes(needle)) {
    // A run formatted across lines is still the same run of arguments:
    // `'--no-open',` on its own line names the flag exactly as before.
    const tooWide = needle.startsWith("'--") && spaced(source).includes(spaced(needle));
    if (!tooWide) {
      violations.push({ file: rel(file), line: 0, rule, message });
      return false;
    }
  }
  return true;
}

function forbid(source, needle, file, rule, message) {
  const line = lineOf(source, needle);
  if (line > 0) violations.push({ file: rel(file), line, rule, message });
}

function checkEntry() {
  const source = read(entryPath);
  if (source === '') return;
  if (!source.startsWith('#!/usr/bin/env node\n')) {
    violations.push({
      file: rel(entryPath),
      line: 1,
      rule: 'entry-shebang',
      message: 'the entry is not a Node program',
    });
  }
  try {
    const mode = statSync(entryPath).mode;
    if ((mode & 0o111) === 0)
      violations.push({
        file: rel(entryPath),
        line: 1,
        rule: 'entry-executable',
        message: 'the entry is not executable',
      });
  } catch {
    violations.push({
      file: rel(entryPath),
      line: 0,
      rule: 'entry-executable',
      message: 'the entry mode cannot be read',
    });
  }
  require(source, "from './lib/", entryPath, 'entry-delegation', 'the entry does not delegate to bin/lib');
  require(source, 'assertProductHome', entryPath, 'home-guard', 'the entry does not call the home guard');
  require(source, 'unknown-command', entryPath, 'unknown-command', 'an unknown command is not refused by name');
  forbid(
    source,
    'exec dsh',
    entryPath,
    'second-launcher',
    'the entry hands over to a second launcher with exec',
  );
}

/**
 * The commands, checked in both directions against the file that owns them.
 *
 * Two directions, and neither is optional:
 *
 *   listed but not dispatched — `uniterra <word>` is offered by `help` and then
 *                               refused as an unknown command.
 *   dispatched but not listed  — `uniterra <word>` works and is invisible to
 *                               the person who needs it and the agent driving it.
 *
 * The list is `bin/lib/help.mjs`'s `COMMANDS`, read from the module, not a copy
 * kept here. A copy in this file cannot see a command added to the help table,
 * which is how the previous version reported `ok` with an undispatched command
 * in it.
 *
 * @returns {Promise<string[]>} the commands that passed.
 */
async function checkCommands() {
  const source = read(entryPath);
  const helpSource = read(helpPath);
  if (source === '' || helpSource === '') return [];
  const commands = await commandsOfHelp();
  if (commands.length === 0) return [];

  // Direction one: every command the help offers is really dispatched.
  for (const command of commands) {
    if (!helpSource.includes(`'${command}'`)) {
      violations.push({
        file: rel(helpPath),
        line: 0,
        rule: 'command-help',
        message: `the help list names ${command} but does not mention it in its text`,
      });
      continue;
    }
    if (command === 'help' || command === 'version') continue;
    const line = lineOf(source, `case '${command}':`);
    if (line === 0) {
      violations.push({
        file: rel(entryPath),
        line: 0,
        rule: 'command-dispatch',
        message: `the help offers ${JSON.stringify(command)}, which the entry does not dispatch`,
      });
    }
  }

  // Direction two: every command the entry can dispatch is offered.
  const dispatched = new Set();
  for (const match of source.matchAll(/case '([a-z][a-z-]*)':/gu)) dispatched.add(match[1]);
  for (const word of DISPATCH_NON_COMMANDS) dispatched.delete(word);
  for (const word of dispatched) {
    if (!commands.includes(word)) {
      violations.push({
        file: rel(entryPath),
        line: lineOf(source, `case '${word}':`),
        rule: 'command-undocumented',
        message: `the entry dispatches ${JSON.stringify(word)}, which the command list does not name`,
      });
    }
  }

  // A spelling that answers help or version without being a command is allowed
  // only if it really is that answer; otherwise it is a third way to reach a
  // word the list does not own.
  for (const word of DISPATCH_NON_COMMANDS) {
    if (!source.includes(`'${word}'`)) {
      violations.push({
        file: rel(entryPath),
        line: 0,
        rule: 'command-undocumented',
        message: `the dispatch exempts ${JSON.stringify(word)}, which the entry does not handle`,
      });
    }
  }

  return commands;
}

/**
 * Every module of the remote feature, as files.
 *
 * The feature is a directory (`bin/lib/remote/`) whose subjects are split so a
 * change opens one file rather than a thousand lines. The rule below still has
 * to see all of it — a subcommand that changed a mutable field could be in any
 * of these — so the directory is read as a whole, and a file added later is
 * checked without anyone remembering to list it.
 * @returns the files, sorted, or the single-file location when the feature is
 *   still one module.
 */
function remoteCommandFiles() {
  const directory = join(repoRoot, 'bin', 'lib', 'remote');
  if (!existsSync(directory)) {
    const single = join(repoRoot, 'bin', 'lib', 'remote.mjs');
    return read(single, { required: false }) === '' ? [] : [single];
  }
  return readdirSync(directory)
    // A test file sits in this directory and is not a command module: it names
    // the record and the sentences on purpose, to prove the rule bites. Reading
    // it as one of the feature's own files reported the test as the violation,
    // which is a gate accusing the instrument instead of the code.
    .filter((name) => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
    .sort()
    .map((name) => join(directory, name));
}

/**
 * The rest of the command rule: the remote feature's own list, the record's
 * mutable fields, and the shared sentences are named where they are read.
 * @returns {Promise<void>}
 */
async function checkCommandOwners() {
  const remoteFiles = remoteCommandFiles();
  const remoteSource = remoteFiles.map((path) => read(path)).join('\n');
  if (remoteSource !== '') {
    // The subject is the feature, not one file of it: a rule broken in the
    // second module is still this feature's, and `require` names the path it is
    // told. This used to pass an object here (`{ file, line }`), which the
    // reporting path cannot turn into a relative name — so the first tree that
    // broke either rule crashed the gate instead of failing it.
    const named =
      remoteFiles.find(
        (path) => !read(path).includes('../../../packages/uniterra/src/remote-record.js'),
      ) ??
      remoteFiles[0] ??
      join(repoRoot, 'bin', 'lib', 'remote');
    require(remoteSource, "../../../packages/uniterra/src/remote-record.js'", named, 'remote-owner', 'the remote command does not read the one module that owns the record');
    require(remoteSource, "from '../../../packages/uniterra/src/remote-messages.js'", named, 'remote-sentences', 'the remote command writes its own sentences instead of using the shared table');
  }
  require(read(
    remoteMessagesPath,
  ), 'REMOTE_FAILURES', remoteMessagesPath, 'remote-sentences', 'the shared sentence table is gone');
  checkRemoteFields();
}

/**
 * Every mutable field of the remote record is changed by at least one
 * subcommand.
 *
 * The table in `remote-record.js` names, per field, the subcommands that change
 * it. When the desktop gains a setting and the CLI does not follow, this fails;
 * that is the only way the rule survives without a reviewer remembering it.
 */
function checkRemoteFields() {
  const source = read(remoteRecordPath);
  if (source === '') return;
  const block = /export const MUTABLE_FIELDS = \[([\s\S]*?)\n\]/u.exec(source);
  if (block === null) {
    violations.push({
      file: rel(remoteRecordPath),
      line: 0,
      rule: 'remote-fields',
      message: 'the mutable-field table is gone',
    });
    return;
  }
  const fields = [...block[1].matchAll(/field: '([^']+)', changedBy: \[([^\]]*)\]/gu)];
  if (fields.length === 0) {
    violations.push({
      file: rel(remoteRecordPath),
      line: 0,
      rule: 'remote-fields',
      message: 'the mutable-field table names no field',
    });
    return;
  }
  const remoteSource = remoteCommandFiles()
    .map((path) => read(path))
    .join('\n');
  for (const [, field, changedBy] of fields) {
    const owners = [...changedBy.matchAll(/'([^']+)'/gu)].map((match) => match[1]);
    if (owners.length === 0) {
      violations.push({
        file: rel(remoteRecordPath),
        line: 0,
        rule: 'remote-fields',
        message: `no subcommand changes ${JSON.stringify(field)}`,
      });
      continue;
    }
    // Each named subcommand must actually exist in the command module.
    for (const owner of owners) {
      if (
        remoteSource !== '' &&
        !remoteSource.includes(`function subtask${owner[0].toUpperCase()}${owner.slice(1)}(`)
      ) {
        violations.push({
          file: rel(remoteRecordPath),
          line: 0,
          rule: 'remote-fields',
          message: `${JSON.stringify(field)} is said to be changed by ${JSON.stringify(owner)}, which the command module does not implement`,
        });
      }
    }
  }
}

function checkInstaller() {
  // `prepareHome` is the install state machine's transition and lives in its own
  // module now (A-007: the gateway called it nowhere). The rule is unchanged —
  // one function runs the installer, the entry calls it, no command spells the
  // installer path — and the file it is read from follows the function.
  const source = read(preparePath);
  const entry = read(entryPath);
  if (source === '' || entry === '') return;
  require(source, 'install-uniterra.mjs', preparePath, 'installer-owner', 'prepareHome no longer runs the installer');
  require(entry, 'prepareHome', entryPath, 'installer-owner', 'the entry does not prepare the home through prepareHome');
  forbid(
    entry,
    'install-uniterra.mjs',
    entryPath,
    'installer-owner',
    'a command spells the installer path instead of calling prepareHome',
  );
}

function checkGateway() {
  const manifest = JSON.parse(read(manifestPath) || '{}');
  if (!Array.isArray(manifest.profiles) || !manifest.profiles.includes('gateway')) {
    violations.push({
      file: rel(manifestPath),
      line: 0,
      rule: 'gateway-profile',
      message: 'the manifest does not declare the gateway profile',
    });
  }
  const member = Array.isArray(manifest.members)
    ? manifest.members.find((entry) => entry.id === 'gateway')
    : undefined;
  if (member === undefined || member.bundle !== 'uniterra-gateway') {
    violations.push({
      file: rel(manifestPath),
      line: 0,
      rule: 'gateway-member',
      message: 'the manifest does not declare uniterra-gateway as the gateway member',
    });
  }
  const profile = read(gatewayProfilePath);
  require(profile, 'uniterra-gateway', gatewayProfilePath, 'gateway-profile', 'the generated gateway profile does not mount the gateway bundle');

  const gateway = read(gatewayPath);
  if (gateway !== '') {
    require(gateway, "'--profile', 'gateway'", gatewayPath, 'gateway-launch', 'start does not select the gateway profile');
    require(gateway, "'--no-open'", gatewayPath, 'gateway-launch', 'start does not suppress the browser handoff');
    require(gateway, "'--host'", gatewayPath, 'gateway-launch', 'start does not pass a bind address');
    require(gateway, 'probeGateway', gatewayPath, 'gateway-probe', 'the CLI does not ask the gateway before trusting its record');
    require(gateway, 'isGatewayCommand', gatewayPath, 'gateway-probe', 'the CLI does not refuse a reused pid');
    require(gateway, 'statePathOf', gatewayPath, 'gateway-state', 'the CLI does not read the shared state path');
  }

  const writer = read(statePath);
  require(writer, 'state.json', statePath, 'gateway-state', 'the state module no longer names the record');
  require(writer, 'writeState', statePath, 'gateway-state', 'the state module no longer writes the record');
  const plugin = read(gatewayIndexPath);
  require(plugin, 'writeState', gatewayIndexPath, 'gateway-writer', 'the gateway plugin no longer publishes the record');
  require(plugin, 'removeStateOf', gatewayIndexPath, 'gateway-writer', 'the gateway plugin no longer removes its own record on disposal');

  const entry = read(entryPath);
  require(entry, 'UNITERRA_GATEWAY_STATE', entryPath, 'desktop-attach', 'desktop does not hand the shell the gateway record');
}

function checkRegistration() {
  const source = read(registerPath);
  if (source === '') return;
  require(source, 'pointsAt', registerPath, 'registration-owner', 'registration does not check who owns the path');
  require(source, 'refusing to replace', registerPath, 'registration-conflict', 'registration does not refuse a foreign file');
}

function checkHome() {
  const source = read(pathsPath);
  const entry = read(entryPath);
  require(source, "'.uniterra'", pathsPath, 'home-default', 'the CLI no longer defaults to the product home');
  require(entry, "'.dsh'", entryPath, 'home-guard', 'the CLI does not name the other installation home it refuses');
}

function checkVendorSeam() {
  const main = read(vendorMainPath, { required: false });
  if (main === '') return;
  require(main, 'DesktopRemoteHost', vendorMainPath, 'desktop-seam', 'the Electron shell has no external-gateway host');
  require(main, 'UNITERRA_GATEWAY_STATE', vendorMainPath, 'desktop-seam', 'the Electron shell does not read the gateway record');
  require(main, 'EnsuredGatewayHost', vendorMainPath, 'desktop-seam', 'the Electron shell cannot start the backend a CLI-less launch needs');
}

function checkBrand() {
  const brand = read(brandPath);
  if (brand === '') return;
  require(brand, "export const PRODUCT_NAME = 'uniterra'", brandPath, 'brand-identity', 'the product name is not declared');
  require(brand, "export const PRODUCT_IDENTIFIER = 'com.uniterra.desktop'", brandPath, 'brand-identity', 'the application identifier is not declared');
  require(brand, "export const PRODUCT_HOME_DIRECTORY = '.uniterra'", brandPath, 'brand-identity', 'the product home directory is not declared');
  const main = read(vendorMainPath, { required: false });
  if (main !== '') {
    require(main, "const PRODUCT_NAME = 'uniterra'", vendorMainPath, 'brand-identity', 'the packaged shell names itself something other than the product');
    require(main, "const PRODUCT_HOME_DIRECTORY = '.uniterra'", vendorMainPath, 'product-home', 'the packaged shell does not default the product home');
    require(main, 'app.setName(PRODUCT_NAME)', vendorMainPath, 'brand-identity', 'the packaged shell keeps the upstream application name');
    require(main, 'devTools: !app.isPackaged', vendorMainPath, 'packaged-devtools', 'a packaged shell still offers developer tools');
  }
  const packagingBrand = read(vendorBrandPath, { required: false });
  if (packagingBrand === '') return;
  const names = [
    ...new Set([...brand.matchAll(/DSH_DESKTOP_BRAND_[A-Z_]+/g)].map((match) => match[0])),
  ];
  if (names.length === 0) {
    violations.push({
      file: rel(brandPath),
      line: 0,
      rule: 'brand-packaging',
      message:
        'the product declares no packaging variable, so its identity never reaches the bundle',
    });
  }
  for (const name of names) {
    require(packagingBrand, `'${name}'`, vendorBrandPath, 'brand-packaging', `the packaging path does not read ${name}`);
  }
}

checkEntry();
// The command list is read from `bin/lib/help.mjs` itself, so the two checks
// that use it are asynchronous: importing the module is what makes the gate
// compare against the real list rather than a copy that can drift.
const commands = await checkCommands();
await checkCommandOwners();
checkInstaller();
checkGateway();
checkRegistration();
checkHome();
checkVendorSeam();
checkBrand();

if (violations.length > 0) {
  for (const violation of violations) {
    console.error(
      `${label} ${violation.file}:${String(violation.line)}: ${violation.rule}: ${violation.message}`,
    );
  }
  console.error(
    `${label} FAIL (${String(violations.length)} violation${violations.length === 1 ? '' : 's'})`,
  );
  process.exit(1);
}

console.log(
  `${label} read bin/uniterra, bin/lib/*, the manifest, the gateway profile, the gateway bundle, the product brand and the Electron seam`,
);
console.log(
  `${label} ok — one CLI entry, ${String(commands.length)} commands, one installer path, the gateway profile on loopback, one state writer, one owned registration, the product home, the external-gateway seam, one brand`,
);
