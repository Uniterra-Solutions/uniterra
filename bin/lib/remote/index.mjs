/**
 * `uniterra remote` — the ten subcommands that manage the machines this
 * installation can reach.
 *
 * Answering "does the remote feature still exist without this file?" — no, this
 * is the door the product's one word opens. The core gains exactly one word,
 * `remote`; everything below it is this directory's business, so the CLI's own
 * vocabulary does not grow by ten entries.
 *
 * This file is the dispatch and the help text, and nothing else. Each subject
 * lives in its own file beside it, so an editor (or an agent) asked to change one
 * behaviour opens the file that owns it and not the whole feature:
 *
 *   arguments.mjs  what a subcommand was asked, and how its answer is printed
 *   machines.mjs   list, add, edit, use, current, remove — the record's owners
 *   keys.mjs       the keys this computer already has
 *   secret.mjs     the terminal a passphrase is typed into
 *   credential.mjs when a secret is kept, under what name, and when to ask
 *   seek.mjs       which secret one connection attempt is given
 *   transport.mjs  the one place the component that reaches a machine is looked for
 *   test.mjs       test — the smallest contact with a machine
 *   tunnel.mjs     connect, disconnect — the commands that hold a tunnel open
 *   probe.mjs      the question a new capability has to answer before it grows
 *
 * The split is not tidiness. The sentence table and the record are one module
 * each because the CLI and the desktop must agree with them; when a file held
 * every subcommand as well, an edit to one sentence meant reading a thousand
 * lines to find the place that printed it, and the next person reading the
 * feature could not tell which of the six subjects in the file a line belonged
 * to. The rule that keeps this honest is in `bin/lib/remote.test.mjs`: nothing in
 * this directory may reach into the remote bundle except through
 * `transport.mjs`.
 */

import { MUTABLE_FIELDS, PORT_RANGE } from '../../../packages/uniterra/src/remote-record.js';
import { CliError } from '../errors.mjs';
import { subtaskKeys } from './keys.mjs';
import {
  subtaskAdd,
  subtaskCurrent,
  subtaskEdit,
  subtaskList,
  subtaskRemove,
  subtaskUse,
} from './machines.mjs';
import { subtaskTest } from './test.mjs';
import { subtaskConnect, subtaskDisconnect } from './tunnel.mjs';

/** The subcommands, in the order `help remote` presents them. */
export const REMOTE_SUBCOMMANDS = [
  'list',
  'keys',
  'add',
  'edit',
  'test',
  'use',
  'current',
  'connect',
  'disconnect',
  'remove',
];

/**
 * The fields a subcommand can change, for the lifecycle check.
 *
 * The check reads this table instead of parsing this file, so a field that
 * gains no subcommand is found by the same data the commands use.
 * @returns the mutable-field table.
 */
export function mutableFields() {
  return MUTABLE_FIELDS;
}

/** The port range, for `help remote`. */
export function portRange() {
  return PORT_RANGE;
}

/**
 * Run one `remote` subcommand.
 * @param args - the arguments after `remote`.
 * @param options.home - the product home.
 * @returns the exit status.
 */
export async function commandRemote(args, { home, stdin }) {
  const [first, ...rest] = args;
  if (first === undefined || first === '--help' || first === '-h') {
    process.stdout.write(remoteHelp());
    return 0;
  }
  switch (first) {
    case 'list':
      return subtaskList(home, rest);
    case 'keys':
      return subtaskKeys(rest);
    case 'current':
      return subtaskCurrent(home, rest);
    case 'add':
      return subtaskAdd(home, rest, stdin);
    case 'edit':
      return subtaskEdit(home, rest);
    case 'remove':
      return subtaskRemove(home, rest);
    case 'use':
      return subtaskUse(home, rest);
    case 'test':
      return subtaskTest(home, rest, stdin);
    case 'connect':
      return subtaskConnect(home, rest, stdin);
    case 'disconnect':
      return subtaskDisconnect(home, rest);
    default: {
      const near = REMOTE_SUBCOMMANDS.filter((name) => name.startsWith(first.slice(0, 2)));
      throw new CliError(
        'unknown-subcommand',
        `unknown remote subcommand ${JSON.stringify(first)}`,
        {
          hint:
            near.length === 0
              ? 'run `uniterra help remote` for the subcommand list'
              : `did you mean ${near.map((name) => `\`${name}\``).join(', ')}?`,
        },
      );
    }
  }
}

/**
 * The help text for `remote`, listing every subcommand and its exit codes.
 * @returns the text.
 */
export function remoteHelp() {
  return `Usage: uniterra remote <subcommand> [options] [--json]

Manage the other machines this installation can reach. The list of machines
and which one is shown are one record, read by this command and by the desktop,
so both answer from the same facts.

Subcommands:
  list                                  show every machine, and which is current
  keys [--dir PATH]                     show the keys this computer already has,
                                        each with its name and fingerprint
  add --name N --host H --user U        add a machine (asks for --auth key|agent|password)
      [--auth A] [--port P] [--key PATH] [--credential NAME] [--remember]
      [--local-port P] [--remote-port P] [--remote-home PATH]
  edit --name N [same options]          change one machine
  test <name> [--no-prompt]             contact it and report what happened
  use <name>                            show that machine
  use --local                           go back to this computer
  current                               say which machine is shown
  connect [name] [--approve-remote-start] [--no-prompt]
                                        open a tunnel to the machine
  disconnect                            close the tunnel (the far end keeps running)
  remove <name> [--forget-credential]   forget it; its stored credential stays unless asked
                                        --forget-credential deletes that credential too

Options:
  --remember       ask for a password or passphrase now and store it in this
                   system's credential store; without it nothing is stored
  --no-prompt      never ask for a secret; use only what is already stored
  --json           print the answer as JSON, on failure as well as success

Local ports are chosen inside ${String(PORT_RANGE.from)}-${String(PORT_RANGE.to)} and stored, so the
address a window opens does not change between connections. A port already in
use is a refusal, never a quiet move to another one.

Exit codes:
  0  success
  1  refused; the JSON carries a "reason" naming the situation
`;
}
