/**
 * The remote entry's argument surface.
 *
 * `npx @uniterra-solutions/uniterra` is the first thing a machine runs, before
 * any checkout exists, so this parser knows only the installer's own options and
 * one command. Everything else is forwarded to the product CLI once the
 * installation exists — `npx … start` installs and then starts, and a repeated
 * `npx …` never becomes a second lifecycle implementation.
 *
 * Pure: it reads the argument list and nothing else, so the usage text and the
 * refusals are unit-testable without a machine.
 */

/** The one command this entry implements itself. */
export const INSTALL = 'install';

/** Options that take a value. */
const VALUE_OPTIONS = new Map([
  ['--from', 'from'],
  ['--archive', 'archive'],
  ['--source-dir', 'sourceDir'],
  ['--bin-dir', 'binDir'],
  ['--data-dir', 'dataDir'],
  ['--home', 'home'],
]);

/** Options that are switches. */
const SWITCH_OPTIONS = new Map([
  ['--force', ['force', true]],
  ['--no-build', ['build', false]],
  ['--no-register', ['register', false]],
]);

/** The usage text, printed by `--help` and by a usage refusal. */
export const USAGE = `Usage: uniterra [install] [options]
       uniterra <command> [args]     install this version, then run the command

Install this version of the product on this machine: download its source, build
the vendored backend, prepare the home and register the \`uniterra\` command.
Running it again for the same version reuses that source and only repairs what
is missing, so it is safe to repeat.

Options:
  --from DIR        build from a checkout already on this machine (no download)
  --archive FILE    install from a source archive already on this machine
  --source-dir DIR  where the source trees are kept
                    (default: $UNITERRA_SOURCE_DIR, else $XDG_DATA_HOME/uniterra/source,
                    else ~/.local/share/uniterra/source)
  --bin-dir DIR     where to put the command (forwarded to \`uniterra install\`)
  --data-dir DIR    where completions are written (forwarded to \`uniterra install\`)
  --home DIR        the product home (default: $DSH_HOME, else ~/.uniterra)
  --force           discard an existing source tree for this version and redo it
  --no-build        skip the vendored build (the source must already carry it)
  --no-register     stop after the build; do not prepare the home or register

Other commands:
  help, --help      print this help
  version, --version  print the version this package installs
`;

/**
 * Parse one argument list.
 * @param {string[]} argv - the arguments after the program name.
 * @returns {{kind: 'install' | 'run' | 'help' | 'version' | 'error', options: object, forwarded?: string[], message?: string}} the decision.
 */
export function parseArguments(argv) {
  const first = argv[0];
  if (first === undefined) return { kind: 'install', options: defaults() };
  if (first === '-h' || first === '--help' || first === 'help')
    return { kind: 'help', options: defaults() };
  if (first === '-v' || first === '--version' || first === 'version')
    return { kind: 'version', options: defaults() };
  const install = first === INSTALL ? argv.slice(1) : first.startsWith('-') ? argv : undefined;
  if (install === undefined) return { kind: 'run', options: defaults(), forwarded: argv };
  return parseInstall(install);
}

/**
 * The installer's default options.
 * @returns {object} the defaults.
 */
function defaults() {
  return { force: false, build: true, register: true };
}

/**
 * Parse the installer's own arguments.
 * @param {string[]} argv - the arguments after `install`, or the whole list when it starts with an option.
 * @returns {{kind: 'install' | 'help' | 'version' | 'error', options: object, message?: string}} the decision.
 */
function parseInstall(argv) {
  const options = defaults();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '-h' || argument === '--help' || argument === 'help')
      return { kind: 'help', options };
    if (argument === '-v' || argument === '--version' || argument === 'version')
      return { kind: 'version', options };
    if (!argument.startsWith('-')) {
      return { kind: 'error', options, message: `unexpected argument ${argument}` };
    }
    const value = VALUE_OPTIONS.get(argument);
    if (value !== undefined) {
      const given = argv[index + 1];
      if (given === undefined || given.startsWith('-')) {
        return { kind: 'error', options, message: `${argument} needs a value` };
      }
      options[value] = given;
      index += 1;
      continue;
    }
    const flag = SWITCH_OPTIONS.get(argument);
    if (flag !== undefined) {
      options[flag[0]] = flag[1];
      continue;
    }
    return { kind: 'error', options, message: `unknown option ${argument}` };
  }
  return { kind: 'install', options };
}

/**
 * Whether a Node version can build this product.
 * @param {string} version - a `process.versions.node` value.
 * @param {string} minimum - the minimum, as `major.minor.patch`.
 * @returns {boolean} whether the version is at least the minimum.
 */
export function supports(version, minimum) {
  const current = version.split('.').map(Number);
  const wanted = minimum.split('.').map(Number);
  for (let index = 0; index < wanted.length; index += 1) {
    if (current[index] > wanted[index]) return true;
    if (current[index] < wanted[index]) return false;
  }
  return true;
}
