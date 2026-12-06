/**
 * The CLI's own help. The launcher's flags are not the product's vocabulary, so
 * `uniterra help` is printed here and never forwarded: a person asking what the
 * product can do must not need a home, a gateway or a network.
 */

/** Every command, in the order the product presents them. */
export const COMMANDS = [
  'start',
  'stop',
  'restart',
  'status',
  'logs',
  'gateway',
  'desktop',
  'tui',
  'install',
  'update',
  'uninstall',
  'doctor',
  'space',
  'remote',
  'plugin',
  'help',
  'version',
];

const TOP_LEVEL = `uniterra — run the product from the terminal

Usage:
  uniterra [command] [options]
  uniterra                     enter the terminal interface (the TUI)
  uniterra help <command>      print one command's help

Lifecycle:
  install       register the command on this machine and prepare its data folder
  update        bring this installation in line with this delivery
  uninstall     remove the application and the registration (your data stays unless --purge)
  doctor        check the installation, the data folder and the gateway
  space         show how much disk this product uses, and what can be removed

Gateway:
  start         start the gateway in the background and print its address
  gateway       run the gateway in this terminal
  stop          stop the gateway
  restart       stop, then start
  status        report whether the gateway is running
  logs          print or follow the gateway log

Frontends:
  desktop       open the desktop application (installing it on first use)
  tui           enter the terminal interface (the default)

Other:
  remote        manage the other machines this installation can reach
  plugin        manage the plugins this installation starts with (forwarded to the launcher)
  help          print this help, or one command's help
  version       print the product version

Run \`uniterra help <command>\` for options and exit codes.
`;

const DETAILS = {
  start: `Usage: uniterra start [--foreground] [--host ADDRESS] [--port PORT]

Start the gateway. With no flags it detaches, waits until the backend publishes
its address, prints the URL, and returns. The gateway keeps running after this
command exits.

Options:
  --foreground     run in this terminal until interrupted
  --host ADDRESS   bind address; default 127.0.0.1
  --port PORT      bind port; default 0 (the operating system chooses)

Exit codes:
  0  the gateway is running
  1  it is already running, or it did not become ready
`,
  gateway: `Usage: uniterra gateway [--host ADDRESS] [--port PORT]

Run the gateway in this terminal. This is the foreground form of \`start\`; the
terminal owns the process, its output and its exit status.

Exit codes:
  0  the gateway ended gracefully
  1  it refused to start, or ended non-zero
`,
  stop: `Usage: uniterra stop

Stop the gateway this installation knows about. Graceful first; a program that
misses the grace deadline is terminated and the command says so.

Exit codes:
  0  the gateway is stopped (or was not running)
  1  the gateway that was known to be running could not be stopped
`,
  restart: `Usage: uniterra restart

Stop the running gateway, then start a fresh one. Your sessions and credentials
are not touched.

Exit codes:
  0  one gateway is running
  1  the stop or the start failed
`,
  status: `Usage: uniterra status [--json]

Report whether the gateway is running and where it answers. This command starts
nothing and writes nothing.

Exit codes:
  0  running
  3  stopped
  1  the saved status cannot be read
`,
  logs: `Usage: uniterra logs [--follow] [--lines N]

Print the gateway log, or follow it. The log does not exist until the gateway
has been started at least once.

Options:
  -f, --follow   keep printing new lines
  --lines N      how many lines to print first (default 80)

Exit codes:
  0  the log was printed or followed
  1  the log is unreadable
`,
  desktop: `Usage: uniterra desktop [--start]

Open the desktop application. The first run packages it from this delivery,
installs it in ~/Applications and opens it; every later run opens the installed
copy, so the application also starts from the Dock, the Finder or Spotlight with
no terminal. The application ensures the backend: it attaches to a running
gateway or starts one, and quitting the window leaves the gateway running.

Options:
  --start   start a gateway before opening the application

Exit codes:
  0  the application was opened
  1  the build, the packaging, the installation or the application failed
`,
  tui: `Usage: uniterra tui [arguments...]

Enter the terminal interface. The TUI still runs inside this terminal this version;
it does not attach to the background service. Extra arguments reach the launcher.

Exit codes:
  the TUI's own status
`,
  install: `Usage: uniterra install [--bin-dir DIR] [--service] [--app]

Prepare this installation's data folder and register the command on this
machine: a symlink in a PATH directory, bash and zsh completion, and optionally
a launch agent that starts the gateway at login. With --app the desktop
application is packaged and installed in ~/Applications as well, without opening
it.

Options:
  --bin-dir DIR   where to put the command (default: $XDG_BIN_HOME or ~/.local/bin)
  --data-dir DIR  where completions are written (default: $XDG_DATA_HOME or ~/.local/share)
  --service       also write and load the macOS launch agent
  --app           also publish and install the desktop application

Exit codes:
  0  the command and completions are registered
  1  the data folder could not be prepared, the path is occupied, or the
     application could not be published or installed
`,
  update: `Usage: uniterra update

Bring this installation in line with this delivery: stop the gateway if it is
running, sync the list of plugins this product brings, keep the plugins you
installed yourself, restart the gateway if it was running, and replace the
installed desktop application when one was published. The delivery tree itself
is not replaced.

Exit codes:
  0  this installation is in line, the gateway is as it was, and any saved
     application was replaced
  1  the sync failed, or that saved application could not be replaced
`,
  uninstall: `Usage: uniterra uninstall [--purge [--yes]] [--bin-dir DIR]

Remove what this installation owns: the installed desktop application and its
registration, the launcher symlink, both completion files, and the launch agent.
Your data folder, sessions and credentials stay unless --purge is given.

Either way the command ends by listing what is still on disk and how large it
is, measured at that moment.

Options:
  --purge         also remove this installation's data folder and the source
                  trees it was built from (several gigabytes, measured and
                  listed first)
  --yes           with --purge, confirm without asking; without it a purge asks
                  you to type DELETE, and refuses when there is no terminal
  --bin-dir DIR   where the command was registered
  --data-dir DIR  where completions were written

Exit codes:
  0  removed
  1  the gateway or the application is running, a path could not be removed, or
     a purge was not confirmed
`,
  space: `Usage: uniterra space [--json] [--refresh] [--keep-versions N]
                     [--banner] [--dismiss] [--reclaim [WHAT] [--yes]]

Show how much disk this product uses, split into what is in use, what can be
reclaimed, and what was already marked for removal. Every size carries the
moment it was measured.

The application itself is listed under "In use" and is never offered for
removal here; removing it is \`uninstall\`'s job.

Options:
  --json              print the same figures so a program can read them
  --refresh           measure again now (a few seconds); without it the command
                      reads the last measurement and says how old it is
  --keep-versions N   keep the last N versions instead of the last two
  --reclaim [WHAT]    remove what can be removed: all (the default),
                      rebuildable (rebuilt in about 2.5 minutes, no download) or
                      download (fetched again on the next build). Lists every
                      path and size, then asks you to type REMOVE
  --yes               with --reclaim, confirm without asking
  --answer WORD       answer the confirmation from a script
  --banner            ask whether this launch should mention disk use at all
  --dismiss           remember that you said "not now" (for thirty days)

Exit codes:
  0  a measurement was shown
  1  this machine has never been measured, or the saved measurement cannot be read

Merely looking writes nothing and deletes nothing. Only --reclaim deletes, and
only after listing every path and asking you to confirm.
`,
  doctor: `Usage: uniterra doctor

Check the Node version, the built launcher, this installation's data folder and
the parts installed in it, the command registration, the gateway and the isolation
test prerequisites. This command only reads.

Options:
  --bin-dir DIR   check a registration outside the default directory
  --data-dir DIR  check completions outside the default directory

Exit codes:
  0  every required check passed
  1  at least one required check failed
`,
  remote: `Usage: uniterra remote <subcommand> [options] [--json]

Manage the other machines this installation can reach: list, add, edit, test,
use (and use --local), current, connect, disconnect and remove. There is one
answer to "which machine is shown", and this command and the desktop both read
that one answer.

Run \`uniterra help remote\` for the subcommands, their options and the exit codes.
`,
  plugin: `Usage: uniterra plugin [arguments...]

Manage the plugins this installation starts with. The arguments are forwarded to
the launcher's own plugin command; the product does not interpret them.

Exit codes:
  the launcher's status
`,
  help: `Usage: uniterra help [command]

Print the command list, or one command's usage, options and exit codes.
`,
  version: `Usage: uniterra version

Print the product version.
`,
};

/**
 * The full command list.
 * @returns {string} the text.
 */
export function topLevelHelp() {
  return TOP_LEVEL;
}

/**
 * One command's help, or the list when the command is unknown.
 * @param {string} command - the command.
 * @returns {string} the text.
 */
export function commandHelp(command) {
  return DETAILS[command] ?? `${TOP_LEVEL}\nuniterra: no help for ${JSON.stringify(command)}\n`;
}

/**
 * The nearest command names to a typo, for a refusal that can be acted on.
 * @param {string} word - the unknown word.
 * @param {number} [limit] - how many suggestions.
 * @returns {string[]} nearest names, possibly empty.
 */
export function suggestCommands(word, limit = 3) {
  const scored = COMMANDS.map((command) => ({
    command,
    distance: distanceOf(word.toLowerCase(), command),
  }))
    .sort((a, b) => a.distance - b.distance || a.command.localeCompare(b.command))
    .filter((entry) => entry.distance <= Math.max(2, Math.floor(word.length / 2)));
  return scored.slice(0, limit).map((entry) => entry.command);
}

function distanceOf(a, b) {
  if (a === b) return 0;
  const rows = Array.from({ length: a.length + 1 }, (_, index) => [index]);
  for (let column = 1; column <= b.length; column += 1) rows[0][column] = column;
  for (let row = 1; row <= a.length; row += 1) {
    for (let column = 1; column <= b.length; column += 1) {
      rows[row][column] = Math.min(
        rows[row - 1][column] + 1,
        rows[row][column - 1] + 1,
        rows[row - 1][column - 1] + (a[row - 1] === b[column - 1] ? 0 : 1),
      );
    }
  }
  return rows[a.length][b.length];
}
