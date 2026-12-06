/**
 * Registering the command on the machine: a symlink in a PATH directory, a
 * shell completion file, and an optional per-user launch agent that starts the
 * gateway at login.
 *
 * Registration only ever touches the three paths it names. It refuses to replace
 * a file it does not own, so an unrelated `uniterra` already on PATH is reported
 * rather than overwritten. A link to an *earlier delivery of this product* is
 * not foreign: that is the registration an upgrade is meant to replace.
 */

import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { childEnvironment, logPathOf } from './paths.mjs';
import { runInherit } from './process.mjs';

/** The launch agent's label. */
export const SERVICE_LABEL = 'com.uniterra.gateway';

/**
 * Escape one value for the plist XML.
 * @param {string} value - the raw value.
 * @returns {string} the escaped value.
 */
function xmlEscape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/**
 * The user's PATH directory for commands.
 * @param {string | undefined} explicit - an operator's choice.
 * @returns {string} the directory.
 */
export function binDirOf(explicit) {
  if (typeof explicit === 'string' && explicit !== '') return resolve(explicit);
  const xdg = process.env.XDG_BIN_HOME;
  if (typeof xdg === 'string' && xdg !== '') return resolve(xdg);
  return join(homedir(), '.local', 'bin');
}

/**
 * The user's data directory.
 * @param {string | undefined} explicit - an operator's choice.
 * @returns {string} the directory.
 */
export function dataDirOf(explicit) {
  if (typeof explicit === 'string' && explicit !== '') return resolve(explicit);
  const xdg = process.env.XDG_DATA_HOME;
  return typeof xdg === 'string' && xdg !== '' ? resolve(xdg) : join(homedir(), '.local', 'share');
}

/**
 * Where the bash completion belongs.
 * @returns {string} the file.
 */
export function bashCompletionPath(dataDir) {
  return join(dataDirOf(dataDir), 'bash-completion', 'completions', 'uniterra');
}

/**
 * Where the zsh completion belongs.
 * @returns {string} the file.
 */
export function zshCompletionPath(dataDir) {
  return join(dataDirOf(dataDir), 'zsh', 'site-functions', '_uniterra');
}

/**
 * The launch agent's plist path, on macOS.
 * @returns {string} the file.
 */
export function servicePath() {
  return join(homedir(), 'Library', 'LaunchAgents', `${SERVICE_LABEL}.plist`);
}

const BASH_COMPLETION = `# bash completion for uniterra
_uniterra() {
  local cur prev commands
  COMPREPLY=()
  cur="\${COMP_WORDS[COMP_CWORD]}"
  prev="\${COMP_WORDS[COMP_CWORD-1]}"
  commands="start stop restart status logs gateway desktop tui install update uninstall doctor plugin help version"
  if [ "\$COMP_CWORD" -eq 1 ]; then
    COMPREPLY=( \$(compgen -W "\$commands" -- "\$cur") )
    return 0
  fi
  case "\$prev" in
    help)
      COMPREPLY=( \$(compgen -W "\$commands" -- "\$cur") )
      ;;
    logs)
      COMPREPLY=( \$(compgen -W "--follow --lines" -- "\$cur") )
      ;;
    install|uninstall)
      COMPREPLY=( \$(compgen -W "--bin-dir --service --purge" -- "\$cur") )
      ;;
    start|gateway)
      COMPREPLY=( \$(compgen -W "--foreground --port --host" -- "\$cur") )
      ;;
  esac
  return 0
}
complete -F _uniterra uniterra
`;

const ZSH_COMPLETION = `#compdef uniterra
# zsh completion for uniterra
_uniterra() {
  local -a commands
  commands=(
    'start:start the gateway'
    'stop:stop the gateway'
    'restart:stop then start the gateway'
    'status:report whether the gateway is running'
    'logs:print or follow the gateway log'
    'gateway:run the gateway in this terminal'
    'desktop:open the desktop shell against the gateway'
    'tui:enter the terminal interface'
    'install:register the command and prepare its data folder'
    'update:bring this installation in line with this delivery'
    'uninstall:remove the registration'
    'doctor:check the installation'
    'plugin:manage the plugins this installation starts with'
    'help:print help'
    'version:print the version'
  )
  _arguments -C \\
    '1:command:->command' \\
    '*::arg:->args'
  case \$state in
    command)
      _describe 'command' commands
      ;;
    args)
      case \$words[1] in
        logs) _arguments '--follow[follow new lines]' '--lines[number of lines]:n' ;;
        start|gateway) _arguments '--foreground[run in this terminal]' '--port[bind port]:port' '--host[bind address]:host' ;;
        install|uninstall) _arguments '--bin-dir[registration directory]:dir' '--service[register the launch agent]' '--purge[also remove your data folder]' ;;
        help) _describe 'command' commands ;;
      esac
      ;;
  esac
}
_uniterra "\$@"
`;

/**
 * Whether a path is a symlink pointing at the launcher this tree owns.
 * @param {string} path - the candidate.
 * @param {string} launcher - the launcher's real path.
 * @returns {boolean} true for our own link.
 */
function pointsAt(path, launcher) {
  try {
    return (
      lstatSync(path).isSymbolicLink() &&
      resolve(dirname(path), readlinkSync(path)) === resolve(launcher)
    );
  } catch {
    return false;
  }
}

/**
 * The installation root a link's target names, when that tree is a delivery of
 * this product: a `bin/uniterra` beside the published package's manifest. A
 * link to such a tree is the registration an earlier delivery wrote, which this
 * tree's install replaces; a link to anything else is foreign.
 * @param {string} target - the link's target, resolved against the link's directory.
 * @returns {string | undefined} the tree, or undefined when it is not this product's.
 */
function deliveryTreeOf(target) {
  if (basename(target) !== 'uniterra') return undefined;
  const tree = resolve(dirname(target), '..');
  if (!existsSync(join(tree, 'bin', 'uniterra'))) return undefined;
  try {
    const manifest = JSON.parse(
      readFileSync(join(tree, 'packages', 'uniterra', 'package.json'), 'utf8'),
    );
    return manifest?.name === '@uniterra-solutions/uniterra' ? tree : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether the command path is a registration this product owns: this tree's
 * launcher, or an earlier delivery's launcher. The second arm is how an upgrade
 * arrives — `npx` fetches the new version, and its install has to take the
 * command over — while a regular file or a link somewhere else stays foreign.
 * @param {string} command - the command path.
 * @param {string} launcher - this tree's launcher.
 * @returns {boolean} true when the path is ours to replace.
 */
function ownsRegistration(command, launcher) {
  if (pointsAt(command, launcher)) return true;
  let target;
  try {
    if (!lstatSync(command).isSymbolicLink()) return false;
    target = resolve(dirname(command), readlinkSync(command));
  } catch {
    return false;
  }
  return deliveryTreeOf(target) !== undefined;
}

/**
 * The reason the command path cannot be taken over, or undefined when it can.
 * The install reads this before the home is prepared, so a foreign file refuses
 * the run before any profile is rewritten.
 * @param {string} root - the installation root.
 * @param {{binDir?: string}} [options] - the registration directory.
 * @returns {string | undefined} the refusal, or undefined.
 */
export function registrationConflict(root, options = {}) {
  const launcher = join(root, 'bin', 'uniterra');
  const command = join(binDirOf(options.binDir), 'uniterra');
  const existing = lstatSync(command, { throwIfNoEntry: false });
  if (existing === undefined) return undefined;
  if (ownsRegistration(command, launcher)) return undefined;
  return `${command} already exists and is not this product's launcher; refusing to replace it`;
}

/**
 * Register the launcher and completions, refusing a file this tree does not own.
 * @param {object} options - the registration facts.
 * @param {string} options.root - the installation root.
 * @param {string} options.home - the product home.
 * @param {string} [options.binDir] - the PATH directory.
 * @param {string} [options.dataDir] - where completions are written.
 * @param {boolean} [options.service] - also register the launch agent.
 * @returns {{launcher: string, bash: string, zsh: string, service?: string, created: string[]}} what was written.
 */
export function register(options) {
  const launcher = join(options.root, 'bin', 'uniterra');
  if (!existsSync(launcher)) {
    throw new Error(`the installation carries no launcher at ${launcher}`);
  }
  const conflict = registrationConflict(options.root, { binDir: options.binDir });
  if (conflict !== undefined) throw new Error(conflict);
  const binDir = binDirOf(options.binDir);
  const command = join(binDir, 'uniterra');
  const created = [];
  mkdirSync(binDir, { recursive: true });
  if (!pointsAt(command, launcher)) {
    // Absent, or an earlier delivery's registration: either way the command
    // becomes this tree's link. `force` only removes a path this function has
    // already accepted as ours (`registrationConflict` refused everything else).
    rmSync(command, { force: true });
    symlinkSync(launcher, command);
    created.push(command);
  }
  const bash = bashCompletionPath(options.dataDir);
  mkdirSync(dirname(bash), { recursive: true });
  writeFileSync(bash, BASH_COMPLETION, { mode: 0o644 });
  created.push(bash);
  const zsh = zshCompletionPath(options.dataDir);
  mkdirSync(dirname(zsh), { recursive: true });
  writeFileSync(zsh, ZSH_COMPLETION, { mode: 0o644 });
  created.push(zsh);
  const result = { launcher: command, bash, zsh, created };
  if (options.service === true) {
    result.service = registerService({ root: options.root, home: options.home, launcher });
    created.push(result.service);
  }
  return result;
}

/**
 * Write and load the per-user launch agent that starts the gateway at login.
 * @param {{root: string, home: string, launcher: string}} options - the launch facts.
 * @returns {string} the plist path.
 */
export function registerService(options) {
  if (process.platform !== 'darwin') {
    throw new Error('the launch agent is registered on macOS only');
  }
  const path = servicePath();
  mkdirSync(dirname(path), { recursive: true });
  const log = logPathOf(options.home);
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${SERVICE_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(process.execPath)}</string>
    <string>${xmlEscape(options.launcher)}</string>
    <string>gateway</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>DSH_HOME</key><string>${xmlEscape(options.home)}</string>
    <key>PATH</key><string>${xmlEscape(`${dirname(process.execPath)}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin`)}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><false/>
  <key>WorkingDirectory</key><string>${xmlEscape(options.root)}</string>
  <key>StandardOutPath</key><string>${xmlEscape(log)}</string>
  <key>StandardErrorPath</key><string>${xmlEscape(log)}</string>
</dict>
</plist>
`;
  writeFileSync(path, plist, { mode: 0o644 });
  const domain = `gui/${String(process.getuid?.() ?? 0)}`;
  runInherit('launchctl', ['bootout', `${domain}/${SERVICE_LABEL}`]);
  const loaded = runInherit('launchctl', ['bootstrap', domain, path]);
  if (loaded.status !== 0) {
    throw new Error(`the launch agent was written to ${path} but launchctl refused to load it`);
  }
  return path;
}

/**
 * Remove the launch agent, if it is loaded and present.
 * @returns {boolean} whether anything was removed.
 */
export function unregisterService() {
  const path = servicePath();
  if (!existsSync(path)) return false;
  const domain = `gui/${String(process.getuid?.() ?? 0)}`;
  runInherit('launchctl', ['bootout', `${domain}/${SERVICE_LABEL}`]);
  rmSync(path, { force: true });
  return true;
}

/**
 * Remove only the paths this tree owns: a launcher that resolves here, the two
 * completion files, and the launch agent.
 * @param {{root: string}} options - the installation facts.
 * @returns {string[]} the paths removed.
 */
export function unregister(options) {
  const removed = [];
  const launcher = join(options.root, 'bin', 'uniterra');
  const command = join(binDirOf(options.binDir), 'uniterra');
  if (pointsAt(command, launcher)) {
    rmSync(command, { force: true });
    removed.push(command);
  }
  for (const path of [bashCompletionPath(options.dataDir), zshCompletionPath(options.dataDir)]) {
    if (!existsSync(path)) continue;
    rmSync(path, { force: true });
    removed.push(path);
  }
  if (unregisterService()) removed.push(servicePath());
  return removed;
}

/**
 * What the machine currently has registered.
 * @param {string} root - the installation root.
 * @returns {{command: string, launcher: boolean, bash: boolean, zsh: boolean, service: boolean}} the reading.
 */
export function registrationOf(root, options = {}) {
  const launcher = join(root, 'bin', 'uniterra');
  const command = join(binDirOf(options.binDir), 'uniterra');
  return {
    command,
    launcher: pointsAt(command, launcher),
    bash: existsSync(bashCompletionPath(options.dataDir)),
    zsh: existsSync(zshCompletionPath(options.dataDir)),
    service: existsSync(servicePath()),
  };
}
