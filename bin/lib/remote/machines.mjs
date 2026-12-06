/**
 * The machines this installation knows: adding, changing, choosing and
 * forgetting them.
 *
 * Answering "does the remote feature still exist without this file?" — no. This
 * is what a person does with the feature when nothing is being reached: the list
 * they see, the machine they add, the one they show, the one they remove. None
 * of it touches a network, so none of it needs the remote member installed, and
 * every one of these subcommands answers in full while the component is absent.
 *
 * The record is one file for the list and for which machine is shown, and this
 * module only ever changes it through `updateRemoteRecord`, which is the one
 * writer. That is why removing the machine in use clears `current` in the same
 * rename rather than in a second one: two writes would leave a moment where a
 * reader sees `current` naming a machine that is gone.
 *
 * A local port is stored rather than chosen again at each connection. The
 * address a window opens must not drift between connections, so a port already
 * taken is a refusal rather than a quiet move to another one.
 */

import { homedir } from 'node:os';
import { join } from 'node:path';

import {
  isLocalPortFree,
  isPortInRange,
  pickFreeLocalPort,
  updateRemoteRecord,
} from '../../../packages/uniterra/src/remote-record.js';
import {
  FAILED,
  fail,
  hasFlag,
  optionValue,
  positionalsOf,
  printResult,
  readOrReport,
} from './arguments.mjs';
import { reachFor } from './seek.mjs';
import { transport } from './transport.mjs';

/** The options `add` and `edit` read a value from. */
const ENTRY_VALUE_FLAGS = [
  'name',
  'host',
  'user',
  'auth',
  'port',
  'local-port',
  'remote-port',
  'key',
  'credential',
  'remote-home',
];

/**
 * A recorded key path with a leading `~` resolved.
 *
 * The record stores what a person typed, and the credential decision below has
 * to look the key up on disk, which only an expanded path can do.
 * @param keyPath - the recorded value.
 * @returns the path as the file system knows it.
 */
function expandKeyPath(keyPath) {
  if (keyPath === '~') return homedir();
  return keyPath.startsWith('~/') ? join(homedir(), keyPath.slice(2)) : keyPath;
}

/**
 * The credential decision the subcommands below need, with or without the
 * component installed.
 * @returns the decision functions.
 */
async function credentialAccess() {
  const component = await transport();
  if (component?.credential !== undefined) return component.credential;
  // The bundle is not installed, so the decisions are not either: they are the
  // bundle's, reached through the door. `assembleCredentialAccess(undefined)` is
  // what a store-less profile answers — the name a secret would be filed under,
  // and "nothing is stored" — and it lives where the bundle does. Without the
  // bundle there is no store to hand in, so what the core needs is one shape,
  // spelled here, not a second copy of the rules that assemble one.
  return {
    resolve: async () => undefined,
    typedSecretFor: async () => ({}),
    readStored: async () => undefined,
    deleteStored: async ({ ref }) =>
      typeof ref === 'string' && ref !== ''
        ? { ok: false, detail: 'the credential store module could not be loaded' }
        : { ok: true, deleted: false, missing: true, detail: '' },
    storeStored: async () => ({ ok: false, detail: 'the credential store module could not be loaded' }),
    nameOf: (name) => `uniterra-remote-${name}`,
  };
}

/** `remote list` — every machine this installation knows, and which one is current. */
export function subtaskList(home, args) {
  const record = readOrReport(home, args);
  if (record === undefined) return FAILED;
  const current = record.current;
  printResult(
    args,
    {
      ok: true,
      current: record.current,
      connections: record.connections.map((entry) => ({
        name: entry.name,
        host: entry.host,
        user: entry.user,
        port: entry.port,
        auth: entry.auth.kind,
        localPort: entry.localPort,
        remotePort: entry.remotePort,
        current: entry.name === record.current,
      })),
    },
    record.connections.length === 0
      ? [
          'uniterra: no machines are set up yet. Add one with `uniterra remote add --name <name> --host <host> --user <user> --auth key`.',
        ]
      : record.connections.map(
          (entry) =>
            `${entry.name === current ? '*' : ' '} ${entry.name}  ${entry.user}@${entry.host}:${entry.port}  (${entry.auth.kind})`,
        ),
  );
  return 0;
}

/** `remote current` — which machine would be shown. */
export function subtaskCurrent(home, args) {
  const machines = readOrReport(home, args);
  if (machines === undefined) return FAILED;
  // "No machine" is a fact, not a failure: a user who only uses this computer
  // is in the ordinary state, and reporting it as an error would be wrong.
  const shown = machines.current;
  printResult(args, { ok: true, current: shown, local: shown === null }, [
    shown === null ? 'uniterra: this computer' : `uniterra: now showing ${shown}`,
  ]);
  return 0;
}

/** `remote use` — make one machine current, or go back to this computer. */
export function subtaskUse(home, args) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  if (hasFlag(args, 'local')) {
    updateRemoteRecord({ home, change: (record) => ({ ...record, current: null }) });
    printResult(args, { ok: true, current: null, local: true }, [
      'uniterra: now showing this computer',
    ]);
    return 0;
  }
  const name = positionalsOf(args, [])[0];
  const existing = read.connections.find((entry) => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', {
      name: name ?? '',
      available: read.connections.map((one) => one.name).join(', '),
    });
    return FAILED;
  }
  updateRemoteRecord({ home, change: (record) => ({ ...record, current: existing.name }) });
  printResult(args, { ok: true, current: existing.name }, [
    `uniterra: now showing ${existing.name}`,
  ]);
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
  const localPort = Number(
    optionValue(args, 'local-port') ?? existing?.localPort ?? (await pickFreeLocalPort({ taken })),
  );
  const remotePort = Number(
    optionValue(args, 'remote-port') ??
      existing?.remotePort ??
      (await pickFreeLocalPort({ taken: new Set([...taken, localPort]) })),
  );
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

/**
 * Write the fingerprint of a host key a connection just accepted.
 *
 * This is the other half of the host-key decision, and without it the decision
 * means nothing: `hostVerifierFor` compares against the record, so a record that
 * is never written makes every connection a first contact, and a key swapped
 * between two connections is accepted in silence. The "pinned" in TOFU is this
 * write.
 *
 * It goes through `updateRemoteRecord`, which is the record's only writer, so
 * the write shares the lock and the atomic rename every other change does. And
 * it is done *before* the connection reports success, so a failure here is
 * reported rather than swallowed: a connection that was not recorded would make
 * the very next one another first contact, which is the gap this closes.
 *
 * @param options.home - the product home.
 * @param options.name - the machine whose key was just seen.
 * @param options.fingerprint - what was seen.
 * @returns whether it was written, and why not when it was not.
 */
export function pinHostKey({ home, name, fingerprint }) {
  if (typeof fingerprint !== 'string' || fingerprint === '') {
    // Nothing was seen, so there is nothing to pin, and saying so is the truth.
    return { pinned: false, detail: 'the host key was not read, so there was nothing to keep' };
  }
  try {
    updateRemoteRecord({
      home,
      change: (record) => ({
        current: record.current,
        connections: record.connections.map((entry) =>
          entry.name === name ? { ...entry, hostKeyFingerprint: fingerprint } : entry,
        ),
      }),
    });
  } catch (error) {
    return { pinned: false, detail: String(error?.message ?? error) };
  }
  return { pinned: true };
}

/** `remote add` — remember one machine. */
export async function subtaskAdd(home, args, input) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = optionValue(args, 'name');
  if (name !== undefined && read.connections.some((entry) => entry.name === name)) {
    fail(args, 'already-added', { name });
    return FAILED;
  }
  const taken = new Set(read.connections.map((entry) => entry.localPort));
  const entry = await entryFromArgs(args, undefined, home, taken);
  if (entry === undefined) return FAILED;
  const credentials = await credentialAccess();
  // A password is never "on" by accident: it is stored only when the person
  // asked for it to be remembered, and the name it is filed under is recorded so
  // the record still names a secret rather than carrying one.
  const remember = hasFlag(args, 'remember');
  if (remember)
    entry.auth.credentialRef = entry.auth.credentialRef ?? credentials.nameOf(entry.name);
  try {
    updateRemoteRecord({
      home,
      change: (record) => ({
        current: record.current,
        connections: [...record.connections, entry],
      }),
    });
  } catch (error) {
    return fail(args, 'write-failed', {}, { detail: String(error.message) });
  }
  if (!remember) {
    printResult(
      args,
      { ok: true, added: entry.name, localPort: entry.localPort, remotePort: entry.remotePort },
      [
        `uniterra: added ${entry.name} (${entry.user}@${entry.host}:${entry.port}), local port ${String(entry.localPort)}`,
      ],
    );
    return 0;
  }
  const { askSecret } = await import('./secret.mjs');
  const secret = await askSecret('Password or passphrase to remember: ', input);
  if (secret === undefined) {
    // The machine is in the list and nothing was stored. Saying so is the truth:
    // "remembered" and "added but asks every time" are different promises.
    printResult(
      args,
      { ok: true, added: entry.name, credentialRef: entry.auth.credentialRef, stored: false },
      [`uniterra: added ${entry.name}; nothing was typed, so no secret was stored`],
    );
    return 0;
  }
  const stored = await credentials.storeStored({ ref: entry.auth.credentialRef, secret });
  if (!stored.ok) {
    return fail(
      args,
      'credential-store-failed',
      { name: entry.name },
      {
        added: entry.name,
        detail: stored.detail,
      },
    );
  }
  printResult(
    args,
    { ok: true, added: entry.name, credentialRef: entry.auth.credentialRef, stored: true },
    [
      `uniterra: added ${entry.name}; the secret is in this system's credential store, not in the list of machines`,
    ],
  );
  return 0;
}

/** `remote edit` — change one machine. */
export async function subtaskEdit(home, args) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = optionValue(args, 'name') ?? positionalsOf(args, ENTRY_VALUE_FLAGS)[0];
  const existing = read.connections.find((entry) => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', {
      name: name ?? '',
      available: read.connections.map((one) => one.name).join(', '),
    });
    return FAILED;
  }
  const taken = new Set(
    read.connections
      .filter((entry) => entry.name !== existing.name)
      .map((entry) => entry.localPort),
  );
  const entry = await entryFromArgs(args, existing, home, taken);
  if (entry === undefined) return FAILED;
  updateRemoteRecord({
    home,
    change: (record) => ({
      current: record.current === existing.name ? entry.name : record.current,
      connections: record.connections.map((one) => (one.name === existing.name ? entry : one)),
    }),
  });
  printResult(args, { ok: true, edited: entry.name }, [
    `uniterra: ${entry.name} updated (${entry.user}@${entry.host}:${entry.port})`,
  ]);
  return 0;
}

/** `remote remove` — forget one machine; its stored credential stays unless asked. */
export async function subtaskRemove(home, args) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const positionals = positionalsOf(args, ['credential']);
  const name = positionals[0];
  const existing = read.connections.find((entry) => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', {
      name: name ?? '',
      available: read.connections.map((one) => one.name).join(', '),
    });
    return FAILED;
  }
  updateRemoteRecord({
    home,
    change: (record) => ({
      // Removing the machine in use clears `current` in the same write, so no
      // reader can see a current naming a machine that is gone.
      current: record.current === name ? null : record.current,
      connections: record.connections.filter((entry) => entry.name !== name),
    }),
  });
  const forget = hasFlag(args, 'forget-credential');
  const credentialRef = existing.auth.credentialRef;

  // The machine is gone from the list at this point. What happens to its stored
  // credential is a separate fact, and it is reported as the separate fact it
  // is: `--forget-credential` means the secret is deleted, and this only says so
  // once the deletion has actually happened.
  if (forget) {
    const credentials = await credentialAccess();
    const deleted = await credentials.deleteStored({ ref: credentialRef });
    if (!deleted.ok) {
      // The sentence a person reads comes from the shared table. Whether the
      // machine also left the list is said separately, by `forgotMachine`, so
      // the sentence never has to explain the half that did work.
      return fail(
        args,
        'credential-delete-failed',
        { name: name ?? '', credentialRef: credentialRef ?? '' },
        {
          forgotMachine: true,
          removed: name,
          credentialRef: credentialRef,
          detail: deleted.detail,
        },
      );
    }
    printResult(
      args,
      {
        ok: true,
        removed: name,
        forgotMachine: true,
        credentialDeleted: deleted.deleted,
        credentialRef: credentialRef,
      },
      [
        `uniterra: removed ${name}`,
        deleted.deleted
          ? 'uniterra: the stored credential was deleted too'
          : 'uniterra: nothing had to be deleted, because no credential was stored',
      ],
    );
    return 0;
  }

  printResult(
    args,
    {
      ok: true,
      removed: name,
      forgotMachine: true,
      credentialKept: credentialRef !== null,
      credentialRef: credentialRef,
    },
    [
      `uniterra: removed ${name}`,
      credentialRef === null
        ? 'uniterra: this machine used no stored credential, so there was none to keep'
        : 'uniterra: any stored credential was kept; pass --forget-credential to delete it',
    ],
  );
  return 0;
}

export { expandKeyPath, reachFor };
