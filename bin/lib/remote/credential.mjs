/**
 * Whether a secret is kept at all, under what name, and when a person is asked
 * for one.
 *
 * Answering "does the remote feature still exist without this file?" — yes, but
 * the part a person feels most goes away: a password would be asked for at every
 * connection and could never be remembered, so "add --remember" and
 * "remove --forget-credential" would be words that do nothing. That is what made
 * this the play, and it is still the play now that it lives in the bundle.
 *
 * Why it is here rather than in `bin/lib/remote/`. It used to be there, and the
 * door in `transport.mjs` made the bundle import it back across the wall — a
 * bundle that reaches into `bin/` is a bundle that cannot start on a machine that
 * did not ship the CLI's source, and the import was the only thing that made it
 * so. Where it lives is decided by how the core can still use it: the core's
 * `machines.mjs` already loads it *through* the door, so the door is the only
 * address it needs. `packages/uniterra-remote/src/credentials.js` says what this
 * decides and why the decision may not be copied into a second answer.
 *
 * The split runs down the middle of what used to be one file:
 *
 *   here             the name a secret is filed under, whether to keep one, when
 *                    to ask, and what to read back
 *   `credential-store.js`  really writing it into the system's credential store
 *
 * The second is I/O, and I/O is replaceable: a keychain, a user-space secret
 * service, an encrypted file. What is kept and under what name is the feature.
 *
 * The store is handed in as `store`, and it is the only thing this file knows
 * about it. A store that fails to load is not an error here — it is a store that
 * holds nothing, which is the truth for a profile without the remote member: the
 * core asks for a machine's password, and "I cannot read a store that is not
 * installed" and "there is nothing stored" are the same answer to that question.
 */

import { dirname } from 'node:path';

/** The prefix every stored secret is filed under, so the product's are findable. */
const NAME_PREFIX = 'uniterra-remote-';

/**
 * The name a machine's secret is filed under.
 *
 * It names the machine, so a person looking at their keychain sees which entry
 * belongs to which machine and can remove it there. The record keeps this name
 * and never the secret.
 * @param name - the machine's name.
 * @returns the credential name.
 */
export function credentialNameOf(name) {
  return `${NAME_PREFIX}${name}`;
}

/**
 * A stored secret, or undefined when the store holds none.
 *
 * A store that cannot be loaded, or that throws while being read, answers the
 * same way as one that holds nothing: none. The credential is an optimisation
 * over asking, and a failure to find one must not turn into a refusal.
 * @param options.store - what really keeps secrets, or undefined when the remote
 *   member is not installed.
 * @param ref - the credential name.
 * @returns the secret, or undefined.
 */
export async function readStored({ store, ref }) {
  if (store === undefined) return undefined;
  try {
    return await store.readCredential({ ref });
  } catch {
    return undefined;
  }
}

/**
 * The secret a recorded connection needs, if it needs one.
 *
 * A connection that references no credential gets none, which is the ordinary
 * case for a key that needs no passphrase and for a key held by the agent.
 *
 * `supplied` is what the person typed for this one attempt. It is used and then
 * forgotten: a secret typed for one connection is not written anywhere unless
 * the person separately asked for it to be kept, and "not remembered" has to
 * mean nothing is stored rather than something hidden.
 *
 * @param options.store - what really keeps secrets.
 * @param options.entry - the recorded connection.
 * @param options.supplied - a secret typed for this attempt, if one was.
 * @returns the secret, or undefined when none is stored or needed.
 */
export async function resolveStored({ store, entry, supplied }) {
  if (typeof supplied === 'string' && supplied !== '') return supplied;
  const ref = entry?.auth?.credentialRef;
  if (typeof ref !== 'string' || ref === '') return undefined;
  return await readStored({ store, ref });
}

/**
 * Whether a key file is protected by a passphrase.
 *
 * Only the key's own file can say this, and the key list is the core's, so the
 * answer is taken from the list the feature already builds rather than from a
 * second reading of the file.
 * @param options.listKeys - the core's key lister.
 * @param options.expandKeyPath - how a recorded `~` path is resolved.
 * @param keyPath - the recorded key path, possibly with a leading `~`.
 * @returns whether a passphrase is needed to read it.
 */
export function keyIsProtected({ listKeys, expandKeyPath }, keyPath) {
  if (typeof keyPath !== 'string' || keyPath === '') return false;
  const path = expandKeyPath(keyPath);
  const found = listKeys({ directory: dirname(path) }).keys.find((key) => key.path === path);
  return found !== undefined && found.needsPassphrase === true;
}

/**
 * The secret a person typed for this one attempt, if the connection needs one.
 *
 * Four questions decide it, in this order, and the order is the behaviour:
 *
 *   `--no-prompt` means the person said they will not type anything.
 *   `--json` means a program is reading the answer, so no prompt may be mixed
 *   into it and there is no terminal to type at.
 *   an `agent` connection has no secret of its own.
 *   a stored secret, if there is one, is used without asking.
 *
 * Only then is a person asked: a `password` connection always, and a `key`
 * connection only when the key is protected — asking for a secret that changes
 * nothing is how a person is made to type for no reason, and not asking when one
 * is needed is how a hang looks.
 *
 * @param options.store - what really keeps secrets.
 * @param options.keyIsProtected - whether a recorded key needs a passphrase.
 * @param options.askSecret - asks a person, returns the secret or undefined.
 * @param options.args - the subcommand's arguments.
 * @param options.entry - the recorded connection.
 * @param options.input - where a person is typing.
 * @param options.wantsJson - whether the caller asked for JSON.
 * @param options.hasFlag - whether a flag was given.
 * @returns `{ password }` with the secret, or `{}` when nothing is needed.
 */
export async function typedSecretFor({
  store,
  keyIsProtected,
  askSecret,
  args,
  entry,
  input,
  wantsJson,
  hasFlag,
}) {
  if (hasFlag(args, 'no-prompt')) return {};
  if (wantsJson(args)) return {};
  if (entry.auth.kind === 'agent') return {};
  if (entry.auth.kind === 'password') {
    const stored =
      entry.auth.credentialRef === null
        ? undefined
        : await readStored({ store, ref: entry.auth.credentialRef });
    if (stored !== undefined && stored !== '') return {};
    const typed = await askSecret(`Password for ${entry.user}@${entry.host}: `, input);
    return typed === undefined ? {} : { password: typed };
  }
  // A key: only a protected one needs a passphrase, and only the key's own file
  // can say which it is.
  if (!keyIsProtected(entry.auth.keyPath)) return {};
  const stored =
    entry.auth.credentialRef === null
      ? undefined
      : await readStored({ store, ref: entry.auth.credentialRef });
  if (stored !== undefined && stored !== '') return {};
  const typed = await askSecret(`Passphrase for ${entry.auth.keyPath}: `, input);
  return typed === undefined ? {} : { password: typed };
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
 * @param options.store - what really keeps secrets.
 * @param ref - the credential name the record holds, or null.
 * @returns whether the secret is gone, whether there was one, and why not.
 */
export async function deleteStored({ store, ref }) {
  if (typeof ref !== 'string' || ref === '')
    return { ok: true, deleted: false, missing: true, detail: '' };
  if (store === undefined)
    return { ok: false, detail: 'the credential store module could not be loaded' };
  // What the store answered is the fact; the delete's own exit status is not.
  // A store that says "not found" and a store that deleted a secret are two
  // different outcomes, and only the second one is a deletion worth reporting.
  let existed;
  try {
    existed = (await store.readCredential({ ref })) !== undefined;
  } catch (error) {
    return { ok: false, detail: String(error?.message ?? error) };
  }
  const deleted = await store.deleteCredential({ ref });
  if (!deleted) {
    // The store refused. That is only a failure if there was something to
    // delete: a secret someone already removed by hand leaves the store with
    // nothing to refuse, and calling that a failure would send the person to
    // delete a secret that is already gone.
    let stillThere;
    try {
      stillThere = (await store.readCredential({ ref })) !== undefined;
    } catch (error) {
      return { ok: false, detail: String(error?.message ?? error) };
    }
    if (!stillThere) return { ok: true, deleted: existed, missing: false };
    return { ok: false, detail: 'the system did not confirm that the secret was deleted' };
  }
  let left;
  try {
    left = (await store.readCredential({ ref })) !== undefined;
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
 * @param options.store - what really keeps secrets.
 * @param ref - the credential name.
 * @param secret - the secret.
 * @returns whether it is there, and why not.
 */
export async function storeStored({ store, ref, secret }) {
  if (store === undefined)
    return { ok: false, detail: 'the credential store module could not be loaded' };
  const written = await store.storeCredential({ ref, secret });
  if (!written.stored)
    return {
      ok: false,
      detail: written.detail === '' ? 'the system refused to store it' : written.detail,
    };
  const held = await store.readCredential({ ref });
  if (held === undefined || held === '')
    return { ok: false, detail: 'the system did not keep the secret it was given' };
  return { ok: true, detail: '' };
}

/**
 * The core's credential decisions, wired to one system's store.
 *
 * This is what the component's `credentials.js` exports: the decisions are
 * written once, here, and the component brings only the store. A component that
 * answered these questions itself would be a second answer to them, and the two
 * would drift the first time one of them was edited.
 *
 * @param store - the functions that really read, write and delete a secret.
 * @returns the decisions bound to that store.
 */
export function assembleCredentialAccess(store) {
  return {
    resolve: async ({ entry, supplied }) => await resolveStored({ store, entry, supplied }),
    typedSecretFor: async (options) =>
      await typedSecretFor({
        store,
        keyIsProtected: options.keyIsProtected,
        askSecret: options.askSecret,
        args: options.args,
        entry: options.entry,
        input: options.input,
        wantsJson: options.wantsJson,
        hasFlag: options.hasFlag,
      }),
    readStored: async ({ ref }) => await readStored({ store, ref }),
    deleteStored: async ({ ref }) => await deleteStored({ store, ref }),
    storeStored: async ({ ref, secret }) => await storeStored({ store, ref, secret }),
    nameOf: credentialNameOf,
  };
}
