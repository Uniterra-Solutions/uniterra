/**
 * `uniterra remote` — the nine subcommands that manage the machines this
 * installation can reach.
 *
 * The core gains exactly one word. Everything below it is this module's
 * business, so the CLI's own vocabulary does not grow by nine entries.
 *
 * Two rules shape the code:
 *
 * `--json` is answered on failure as well as on success. The entry's own failure
 * path prints prose, which an agent cannot parse, so every handler here decides
 * for itself and prints the JSON before returning a non-zero status. An agent
 * must never have to read a sentence to learn that something failed.
 *
 * The sentences come from `remote-messages.js` and the record from
 * `remote-record.js`. Nothing here spells either a sentence or the record's path
 * itself; that is what keeps the CLI and the desktop saying the same words about
 * the same file.
 */

import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { CliError } from './errors.mjs';
import {
  MUTABLE_FIELDS,
  PORT_RANGE,
  isLocalPortFree,
  isPortInRange,
  pickFreeLocalPort,
  readRemoteRecord,
  updateRemoteRecord,
} from '../../packages/uniterra/src/remote-record.js';
import { remoteSentence } from '../../packages/uniterra/src/remote-messages.js';
import { defaultKeyDirectory, listKeys, noKeysSentence } from '../../packages/uniterra-remote/src/keys.js';

/** The subcommands, in the order `help remote` presents them. */
export const REMOTE_SUBCOMMANDS = [
  'list', 'keys', 'add', 'edit', 'test', 'use', 'current', 'connect', 'disconnect', 'remove',
];

/** Exit status for a refused subcommand. */
const FAILED = 1;

/**
 * Whether the arguments ask for JSON.
 * @param args - the arguments after the subcommand.
 * @returns whether `--json` was given.
 */
function wantsJson(args) {
  return args.includes('--json');
}

/**
 * The value of `--name value` or `--name=value`.
 * @param args - the arguments.
 * @param name - the flag name without dashes.
 * @returns the value, or undefined.
 */
function optionValue(args, name) {
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === `--${name}`) return args[index + 1];
    if (argument.startsWith(`--${name}=`)) return argument.slice(name.length + 3);
  }
  return undefined;
}

/**
 * Whether a bare flag was given.
 * @param args - the arguments.
 * @param name - the flag name without dashes.
 * @returns whether it was given.
 */
function hasFlag(args, name) {
  return args.includes(`--${name}`);
}

/**
 * The positional arguments, with flags and their values removed.
 * @param args - the arguments.
 * @param valueFlags - the flags that take a value.
 * @returns the positionals.
 */
function positionalsOf(args, valueFlags) {
  const positionals = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument.startsWith('--')) {
      const bare = argument.slice(2).split('=')[0];
      if (valueFlags.includes(bare) && !argument.includes('=')) index += 1;
      continue;
    }
    positionals.push(argument);
  }
  return positionals;
}

/**
 * Print one subcommand's result, as JSON or as prose.
 * @param args - the arguments.
 * @param body - the facts to print.
 * @param lines - the prose lines when JSON was not asked for.
 */
function printResult(args, body, lines) {
  if (wantsJson(args)) {
    process.stdout.write(`${JSON.stringify(body, null, 2)}\n`);
    return;
  }
  for (const line of lines) process.stdout.write(`${line}\n`);
}

/**
 * Report a failure, in the shape the caller asked for, and give the status.
 *
 * The sentence itself comes from the shared table, so a person reading the CLI
 * and a person reading the desktop window see the same words.
 *
 * @param args - the arguments.
 * @param reason - the reason name.
 * @param facts - the facts the sentence needs.
 * @param extra - more fields for the JSON body.
 * @returns the exit status.
 */
function fail(args, reason, facts, extra = {}) {
  const answer = remoteSentence(reason, facts);
  if (wantsJson(args)) {
    process.stdout.write(`${JSON.stringify({ ok: false, ...extra, reason, message: answer.sentence, hint: answer.hint }, null, 2)}\n`);
  } else {
    process.stderr.write(`uniterra: ${answer.sentence}\n`);
    process.stderr.write(`uniterra: ${answer.hint}\n`);
    if (typeof extra.detail === 'string' && extra.detail !== '') process.stderr.write(`uniterra: ${extra.detail}\n`);
  }
  return FAILED;
}

/**
 * Read the record, turning its two bad outcomes into the shared sentences.
 * @param home - the product home.
 * @param args - the arguments, for the output shape.
 * @returns the connections and current, or undefined when a failure was printed.
 */
function readOrReport(home, args) {
  const read = readRemoteRecord({ home });
  if (read.kind === 'unreadable') {
    fail(args, 'settings-unreadable', {}, { detail: read.detail });
    return undefined;
  }
  if (read.kind === 'unsupported') {
    fail(args, 'schema-incompatible', {}, { detail: `format ${String(read.schemaVersion)}` });
    return undefined;
  }
  if (read.kind === 'absent') return { current: null, connections: [] };
  return read.record;
}

/** `remote list` — every machine this installation knows, and which one is current. */
function subtaskList(home, args) {
  const record = readOrReport(home, args);
  if (record === undefined) return FAILED;
  printResult(args, {
    ok: true,
    current: record.current,
    connections: record.connections.map(entry => ({
      name: entry.name, host: entry.host, user: entry.user, port: entry.port,
      auth: entry.auth.kind, localPort: entry.localPort, remotePort: entry.remotePort,
      current: entry.name === record.current,
    })),
  }, record.connections.length === 0
    ? ['uniterra: no machines are set up yet. Add one with `uniterra remote add --name <name> --host <host> --user <user> --auth key`.']
    : record.connections.map(entry => `${entry.name === record.current ? '*' : ' '} ${entry.name}  ${entry.user}@${entry.host}:${entry.port}  (${entry.auth.kind})`));
  return 0;
}

/**
 * `remote keys` — the keys this computer already has.
 *
 * This is the list the key chooser reads, answered by the same function the
 * desktop calls, so the two entry points cannot describe the machine's keys
 * differently. A machine with none is not shown an empty list: it is told how to
 * make one and that pointing at another file is allowed.
 */
function subtaskKeys(args) {
  const directory = optionValue(args, 'dir') ?? defaultKeyDirectory();
  const listed = listKeys({ directory });
  const missing = noKeysSentence();
  printResult(args, {
    ok: true,
    directory,
    keys: listed.keys,
    empty: listed.keys.length === 0,
    ...(listed.keys.length === 0 ? { message: missing.sentence, hint: missing.hint } : {}),
  }, listed.keys.length === 0
    ? [`uniterra: ${missing.sentence}`, `uniterra: ${missing.hint}`]
    : [
      ...listed.keys.map(key => `${key.name}  ${key.type}  ${key.fingerprint ?? '需要密碼短語'}${key.needsPassphrase ? '  （需要密碼短語）' : ''}`),
    ]);
  return 0;
}

/**
 * The key's type prefix, for a credential name that names what it unlocks.
 * @param name - the machine's name.
 * @returns the credential name.
 */
function credentialNameOf(name) {
  return `uniterra-remote-${name}`;
}

/**
 * Read one secret from the terminal.
 *
 * A secret is never an argument: a command line is readable by every process on
 * the machine through `ps`. It is typed where it is not echoed, and it is handed
 * back to the caller only.
 *
 * The input is a parameter rather than `process.stdin` so that the one path
 * which stores a remembered secret can be exercised with a terminal that is not
 * this process's. Without that, the whole storage path would be reachable only
 * by a person watching, and nothing would hold it.
 *
 * @param prompt - what to ask for.
 * @param input - where to read it from; this process's own by default.
 * @returns the secret, or undefined when there is no terminal to ask at.
 */
function askSecret(prompt, input = process.stdin) {
  return new Promise((resolve) => {
    if (!input.isTTY) {
      resolve(undefined);
      return;
    }
    const stdin = input;
    let typed = '';
    process.stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const finish = (value) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      process.stderr.write('\n');
      resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') {
          finish(typed === '' ? undefined : typed);
          return;
        }
        if (character === '\u0003') {
          finish(undefined);
          return;
        }
        if (character === '\u007f' || character === '\b') {
          typed = typed.slice(0, -1);
          continue;
        }
        typed += character;
      }
    };
    stdin.on('data', onData);
  });
}

/**
 * The secret a person typed for this one attempt, if the connection needs one.
 *
 * A password connection needs its password; a key connection needs its
 * passphrase only when the key is protected. Asking for one that is not needed
 * is how a person is made to type a secret that changes nothing, and not asking
 * when one is needed is how a hang looks. The prompt is written to the terminal,
 * never echoed, and never appears on a command line.
 *
 * @param args - the subcommand's arguments.
 * @param entry - the recorded connection.
 * @returns `{ password }` with the secret, or `{}` when nothing is needed.
 */
async function typedSecretFor(args, entry, input) {
  if (hasFlag(args, 'no-prompt')) return {};
  // A secret is asked for only where a person is watching it be asked for: the
  // machine-readable answer must never have a prompt mixed into it, and a test
  // or an agent has no terminal to type at.
  if (wantsJson(args)) return {};
  if (entry.auth.kind === 'agent') return {};
  if (entry.auth.kind === 'password') {
    const stored = entry.auth.credentialRef === null
      ? undefined
      : await resolveStoredCredential(entry.auth.credentialRef);
    if (stored !== undefined && stored !== '') return {};
    const typed = await askSecret(`Password for ${entry.user}@${entry.host}: `, input);
    return typed === undefined ? {} : { password: typed };
  }
  // A key: only a protected one needs a passphrase, and only the key's own file
  // can say which it is.
  const protectedKey = keyIsProtected(entry.auth.keyPath);
  if (!protectedKey) return {};
  const stored = entry.auth.credentialRef === null
    ? undefined
    : await resolveStoredCredential(entry.auth.credentialRef);
  if (stored !== undefined && stored !== '') return {};
  const typed = await askSecret(`Passphrase for ${entry.auth.keyPath}: `, input);
  return typed === undefined ? {} : { password: typed };
}

/**
 * Whether a key file is protected by a passphrase.
 * @param keyPath - the recorded key path, possibly with a leading `~`.
 * @returns whether a passphrase is needed to read it.
 */
function keyIsProtected(keyPath) {
  if (typeof keyPath !== 'string' || keyPath === '') return false;
  const found = listKeys({ directory: dirname(expandKeyPath(keyPath)) })
    .keys.find(key => key.path === expandKeyPath(keyPath));
  return found !== undefined && found.needsPassphrase === true;
}

/**
 * A recorded key path with a leading `~` resolved.
 * @param keyPath - the recorded value.
 * @returns the path as the file system knows it.
 */
function expandKeyPath(keyPath) {
  if (keyPath === '~') return homedir();
  return keyPath.startsWith('~/') ? join(homedir(), keyPath.slice(2)) : keyPath;
}

/**
 * A stored secret, or undefined when the store holds none.
 * @param ref - the credential name.
 * @returns the secret, or undefined.
 */
async function resolveStoredCredential(ref) {
  let credentials;
  try {
    credentials = await loadTransportFrom('../../packages/uniterra-remote/src/credentials.js');
  } catch {
    return undefined;
  }
  if (credentials === undefined) return undefined;
  return await credentials.readCredential({ ref });
}

/** `remote current` — which machine would be shown. */
function subtaskCurrent(home, args) {
  const machines = readOrReport(home, args);
  if (machines === undefined) return FAILED;
  // "No machine" is a fact, not a failure: a user who only uses this computer
  // is in the ordinary state, and reporting it as an error would be wrong.
  const shown = machines.current;
  printResult(args, { ok: true, current: shown, local: shown === null },
    [shown === null ? 'uniterra: this computer' : `uniterra: now showing ${shown}`]);
  return 0;
}

/**
 * Build one connection from the arguments, refusing what cannot be acted on.
 * @param args - the arguments.
 * @param existing - the entry an `edit` starts from.
 * @param home - the product home.
 * @param taken - local ports other connections already hold.
 * @returns the entry, or undefined when a failure was printed.
 */
async function entryFromArgs(args, existing, home, taken) {
  const name = optionValue(args, 'name') ?? existing?.name;
  const host = optionValue(args, 'host') ?? existing?.host;
  const user = optionValue(args, 'user') ?? existing?.user;
  const auth = optionValue(args, 'auth') ?? existing?.auth.kind;
  if (name === undefined || host === undefined || user === undefined) {
    fail(args, 'argument-missing', {});
    return undefined;
  }
  if (auth !== 'key' && auth !== 'agent' && auth !== 'password') {
    fail(args, 'argument-missing', {});
    return undefined;
  }
  const port = Number(optionValue(args, 'port') ?? existing?.port ?? 22);
  const localPort = Number(optionValue(args, 'local-port') ?? existing?.localPort ?? await pickFreeLocalPort({ taken }));
  const remotePort = Number(optionValue(args, 'remote-port') ?? existing?.remotePort ?? await pickFreeLocalPort({ taken: new Set([...taken, localPort]) }));
  if (!isPortInRange(localPort)) {
    fail(args, 'local-port-in-use', { port: localPort, name });
    return undefined;
  }
  if (!isPortInRange(remotePort)) {
    fail(args, 'remote-port-mismatch', { expected: remotePort, actual: remotePort });
    return undefined;
  }
  return {
    name,
    host,
    user,
    port,
    auth: {
      kind: auth,
      keyPath: optionValue(args, 'key') ?? existing?.auth.keyPath ?? null,
      credentialRef: optionValue(args, 'credential') ?? existing?.auth.credentialRef ?? null,
    },
    localPort,
    remotePort,
    remoteHome: optionValue(args, 'remote-home') ?? existing?.remoteHome ?? '~/.uniterra',
    hostKeyFingerprint: existing?.hostKeyFingerprint ?? null,
    addedAt: existing?.addedAt ?? new Date().toISOString(),
  };
}

/** `remote add` — remember one machine. */
async function subtaskAdd(home, args, input) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = optionValue(args, 'name');
  if (name !== undefined && read.connections.some(entry => entry.name === name)) {
    fail(args, 'already-added', { name });
    return FAILED;
  }
  const taken = new Set(read.connections.map(entry => entry.localPort));
  const entry = await entryFromArgs(args, undefined, home, taken);
  if (entry === undefined) return FAILED;
  // A password is never "on" by accident: it is stored only when the person
  // asked for it to be remembered, and the name it is filed under is recorded so
  // the record still names a secret rather than carrying one.
  const remember = hasFlag(args, 'remember');
  if (remember) entry.auth.credentialRef = entry.auth.credentialRef ?? credentialNameOf(entry.name);
  try {
    updateRemoteRecord({ home, change: record => ({
      current: record.current,
      connections: [...record.connections, entry],
    }) });
  } catch (error) {
    return fail(args, 'write-failed', {}, { detail: String(error.message) });
  }
  if (!remember) {
    printResult(args, { ok: true, added: entry.name, localPort: entry.localPort, remotePort: entry.remotePort },
      [`uniterra: added ${entry.name} (${entry.user}@${entry.host}:${entry.port}), local port ${String(entry.localPort)}`]);
    return 0;
  }
  const secret = await askSecret('Password or passphrase to remember: ', input);
  if (secret === undefined) {
    // The machine is in the list and nothing was stored. Saying so is the truth:
    // "remembered" and "added but asks every time" are different promises.
    printResult(args, { ok: true, added: entry.name, credentialRef: entry.auth.credentialRef, stored: false },
      [`uniterra: added ${entry.name}; nothing was typed, so no secret was stored`]);
    return 0;
  }
  const stored = await storeStoredCredential(entry.auth.credentialRef, secret);
  if (!stored.ok) {
    return fail(args, 'credential-store-failed', { name: entry.name }, {
      added: entry.name,
      detail: stored.detail,
    });
  }
  printResult(args, { ok: true, added: entry.name, credentialRef: entry.auth.credentialRef, stored: true },
    [`uniterra: added ${entry.name}; the secret is in this system's credential store, not in the list of machines`]);
  return 0;
}

/** `remote edit` — change one machine. */
async function subtaskEdit(home, args) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = optionValue(args, 'name') ?? positionalsOf(args, ['name', 'host', 'user', 'auth', 'port', 'local-port', 'remote-port', 'key', 'credential', 'remote-home'])[0];
  const existing = read.connections.find(entry => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', { name: name ?? '', available: read.connections.map(one => one.name).join(', ') });
    return FAILED;
  }
  const taken = new Set(read.connections.filter(entry => entry.name !== existing.name).map(entry => entry.localPort));
  const entry = await entryFromArgs(args, existing, home, taken);
  if (entry === undefined) return FAILED;
  updateRemoteRecord({ home, change: record => ({
    current: record.current === existing.name ? entry.name : record.current,
    connections: record.connections.map(one => one.name === existing.name ? entry : one),
  }) });
  printResult(args, { ok: true, edited: entry.name },
    [`uniterra: ${entry.name} updated (${entry.user}@${entry.host}:${entry.port})`]);
  return 0;
}

/** `remote remove` — forget one machine; its stored credential stays unless asked. */
async function subtaskRemove(home, args) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const positionals = positionalsOf(args, ['credential']);
  const name = positionals[0];
  const existing = read.connections.find(entry => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', { name: name ?? '', available: read.connections.map(one => one.name).join(', ') });
    return FAILED;
  }
  updateRemoteRecord({ home, change: record => ({
    // Removing the machine in use clears `current` in the same write, so no
    // reader can see a current naming a machine that is gone.
    current: record.current === name ? null : record.current,
    connections: record.connections.filter(entry => entry.name !== name),
  }) });
  const forget = hasFlag(args, 'forget-credential');
  const credentialRef = existing.auth.credentialRef;

  // The machine is gone from the list at this point. What happens to its stored
  // credential is a separate fact, and it is reported as the separate fact it
  // is: `--forget-credential` means the secret is deleted, and this only says so
  // once the deletion has actually happened.
  if (forget) {
    const deleted = await deleteStoredCredential(credentialRef);
    if (!deleted.ok) {
      // The sentence a person reads comes from the shared table. Whether the
      // machine also left the list is said separately, by `forgotMachine`, so
      // the sentence never has to explain the half that did work.
      return fail(args, 'credential-delete-failed', { name: name ?? '', credentialRef: credentialRef ?? '' }, {
        forgotMachine: true,
        removed: name,
        credentialRef: credentialRef,
        detail: deleted.detail,
      });
    }
    printResult(args, { ok: true, removed: name, forgotMachine: true, credentialDeleted: deleted.deleted, credentialRef: credentialRef },
      [
        `uniterra: removed ${name}`,
        deleted.deleted
          ? 'uniterra: the stored credential was deleted too'
          : 'uniterra: nothing had to be deleted, because no credential was stored',
      ]);
    return 0;
  }

  printResult(args, {
    ok: true,
    removed: name,
    forgotMachine: true,
    credentialKept: credentialRef !== null,
    credentialRef: credentialRef,
  }, [
    `uniterra: removed ${name}`,
    credentialRef === null
      ? 'uniterra: this machine used no stored credential, so there was none to keep'
      : 'uniterra: any stored credential was kept; pass --forget-credential to delete it',
  ]);
  return 0;
}

/** `remote use` — make one machine current, or go back to this computer. */
async function subtaskUse(home, args) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const local = hasFlag(args, 'local');
  const name = positionalsOf(args, [])[0];
  if (!local && name === undefined) {
    fail(args, 'argument-missing', {});
    return FAILED;
  }
  if (!local && !read.connections.some(entry => entry.name === name)) {
    fail(args, 'not-found', { name: name ?? '', available: read.connections.map(one => one.name).join(', ') });
    return FAILED;
  }
  updateRemoteRecord({ home, change: record => ({ current: local ? null : name, connections: record.connections }) });
  printResult(args, { ok: true, current: local ? null : name },
    [local ? 'uniterra: back to this computer' : `uniterra: now showing ${name}`]);
  return 0;
}

/**
 * `remote test` — contact one machine and report what happened in the shared
 * sentence for the situation.
 *
 * The transport lives in the remote bundle; when it is not installed this
 * answers with the sentence that says so, which is also what the gate checks.
 */
async function subtaskTest(home, args, input) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = positionalsOf(args, [])[0];
  const existing = read.connections.find(entry => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', { name: name ?? '', available: read.connections.map(one => one.name).join(', ') });
    return FAILED;
  }
  const transport = await loadTransport();
  if (transport === undefined) {
    return fail(args, 'remote-plugin-missing', existing);
  }
  const outcome = await transport.testConnection({
    entry: existing,
    home,
    agentSocket: process.env.SSH_AUTH_SOCK,
    ...await typedSecretFor(args, existing, input),
  });
  if (outcome.ok) {
    printResult(args, { ok: true, name: existing.name, ...outcome.facts },
      [`uniterra: ${existing.name} answered`]);
    return 0;
  }
  return fail(args, outcome.reason, { ...existing, ...outcome.facts });
}

/**
 * Delete a stored credential, and report what really happened to it.
 *
 * `--forget-credential` is a promise that the secret is gone, so this asks the
 * store what it holds before and after rather than trusting the delete's exit
 * status alone: a store that answered "not found" and a store that deleted a
 * secret are different facts, and only one of them is a deletion.
 *
 * `missing` exists for the machine that used no credential at all. There is
 * nothing to delete, nothing failed, and saying so is the truth.
 *
 * @param ref - the credential name the record holds, or null.
 * @returns whether the secret is gone, whether there was one, and why not.
 */
async function deleteStoredCredential(ref) {
  if (typeof ref !== 'string' || ref === '') return { ok: true, deleted: false, missing: true, detail: '' };
  let credentials;
  try {
    credentials = await loadTransportFrom('../../packages/uniterra-remote/src/credentials.js');
  } catch (error) {
    return { ok: false, detail: String(error?.message ?? error) };
  }
  if (credentials === undefined) return { ok: false, detail: 'the credential store module could not be loaded' };
  // What the store answered is the fact; the delete's own exit status is not.
  // A store that says "not found" and a store that deleted a secret are two
  // different outcomes, and only the second one is a deletion worth reporting.
  let existed;
  try {
    existed = (await credentials.readCredential({ ref })) !== undefined;
  } catch (error) {
    return { ok: false, detail: String(error?.message ?? error) };
  }
  const deleted = await credentials.deleteCredential({ ref });
  if (!deleted) {
    // The store refused. That is only a failure if there was something to
    // delete: a secret someone already removed by hand leaves the store with
    // nothing to refuse, and calling that a failure would send the person to
    // delete a secret that is already gone.
    let stillThere;
    try {
      stillThere = (await credentials.readCredential({ ref })) !== undefined;
    } catch (error) {
      return { ok: false, detail: String(error?.message ?? error) };
    }
    if (!stillThere) return { ok: true, deleted: existed, missing: false };
    return { ok: false, detail: 'the system did not confirm that the secret was deleted' };
  }
  let left;
  try {
    left = (await credentials.readCredential({ ref })) !== undefined;
  } catch (error) {
    return { ok: false, detail: String(error?.message ?? error) };
  }
  if (left) return { ok: false, detail: 'the secret is still there after the delete' };
  return { ok: true, deleted: existed, missing: false };
}

/**
 * Store a secret in this system's credential store, and report what really
 * happened to it.
 *
 * The store is read back after the write, because "stored" is a claim about a
 * secret being somewhere, and a store that answered success and kept nothing
 * would make that claim false.
 *
 * @param ref - the credential name.
 * @param secret - the secret.
 * @returns whether it is there, and why not.
 */
async function storeStoredCredential(ref, secret) {
  let credentials;
  try {
    credentials = await loadTransportFrom('../../packages/uniterra-remote/src/credentials.js');
  } catch (error) {
    return { ok: false, detail: String(error?.message ?? error) };
  }
  if (credentials === undefined) return { ok: false, detail: 'the credential store module could not be loaded' };
  const written = await credentials.storeCredential({ ref, secret });
  if (!written.stored) return { ok: false, detail: written.detail === '' ? 'the system refused to store it' : written.detail };
  const held = await credentials.readCredential({ ref });
  if (held === undefined || held === '') return { ok: false, detail: 'the system did not keep the secret it was given' };
  return { ok: true, detail: '' };
}

/**
 * Load the transport the remote bundle provides, if it is installed.
 *
 * A missing bundle is an ordinary state, not a crash: the record and the command
 * surface are the core's, and only reaching another machine needs the bundle.
 *
 * @returns the transport's functions, or undefined when it is absent.
 */
async function loadTransport() {
  return await loadTransportFrom('../../packages/uniterra-remote/src/commands.js');
}

/**
 * Load a module, treating "not installed" as an ordinary state.
 *
 * Exported so a test can point at a path that does not exist and exercise the
 * same branch a profile without the remote member takes.
 *
 * @param specifier - the module to load.
 * @returns the module, or undefined when it is not installed.
 */
export async function loadTransportFrom(specifier) {
  try {
    return await import(specifier);
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') return undefined;
    throw error;
  }
}

/** `remote connect` — open a tunnel to the current machine. */
async function subtaskConnect(home, args, input) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = positionalsOf(args, [])[0] ?? read.current;
  const existing = read.connections.find(entry => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', { name: name ?? '', available: read.connections.map(one => one.name).join(', ') });
    return FAILED;
  }
  // A taken local port is a refusal, never a quiet switch to another port: the
  // whole reason the port is stored is that the address must not drift.
  const free = await isLocalPortFree(existing.localPort);
  if (!free) return fail(args, 'local-port-in-use', existing);
  const transport = await loadTransport();
  if (transport === undefined) return fail(args, 'remote-plugin-missing', existing);
  const outcome = await transport.connectTunnel({
    entry: existing,
    home,
    // The CLI is the layer that reads the environment; the bundle is handed the
    // one fact it needs (REQ-A-C-1).
    agentSocket: process.env.SSH_AUTH_SOCK,
    approveRemoteStart: hasFlag(args, 'approve-remote-start'),
    ...await typedSecretFor(args, existing, input),
  });
  if (!outcome.ok) {
    if (outcome.kind === 'needs-approval') return fail(args, 'remote-backend-down', { ...existing, ...outcome.facts });
    return fail(args, outcome.reason, { ...existing, ...outcome.facts });
  }
  printResult(args, { ok: true, name: existing.name, url: outcome.url, localPort: existing.localPort },
    [`uniterra: ${existing.name} is reachable at http://127.0.0.1:${String(existing.localPort)}`]);
  return 0;
}

/** `remote disconnect` — close the tunnel, leaving the far end running. */
async function subtaskDisconnect(home, args) {
  const transport = await loadTransport();
  if (transport === undefined) return fail(args, 'remote-plugin-missing', {});
  const outcome = await transport.closeTunnel({ home });
  printResult(args, { ok: true, disconnected: outcome.closed }, [outcome.closed ? 'uniterra: disconnected' : 'uniterra: nothing was connected']);
  return 0;
}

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
    case 'list': return subtaskList(home, rest);
    case 'keys': return subtaskKeys(rest);
    case 'current': return subtaskCurrent(home, rest);
    case 'add': return subtaskAdd(home, rest, stdin);
    case 'edit': return subtaskEdit(home, rest);
    case 'remove': return subtaskRemove(home, rest);
    case 'use': return subtaskUse(home, rest);
    case 'test': return subtaskTest(home, rest, stdin);
    case 'connect': return subtaskConnect(home, rest, stdin);
    case 'disconnect': return subtaskDisconnect(home, rest);
    default: {
      const near = REMOTE_SUBCOMMANDS.filter(name => name.startsWith(first.slice(0, 2)));
      throw new CliError('unknown-subcommand', `unknown remote subcommand ${JSON.stringify(first)}`, {
        hint: near.length === 0
          ? 'run `uniterra help remote` for the subcommand list'
          : `did you mean ${near.map(name => `\`${name}\``).join(', ')}?`,
      });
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
