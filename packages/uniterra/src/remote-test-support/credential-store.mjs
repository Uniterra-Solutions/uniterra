/**
 * A stand-in for the system credential store, for one test at a time.
 *
 * The product's `--forget-credential` is only honest if the secret is gone from
 * where it is really kept. A test that asserts on the printed line cannot tell
 * "deleted" from "said it was deleted", so this store keeps its secrets in a
 * file: the child process the CLI runs holds them, and the test reads the same
 * file afterwards to see whether they are still there.
 *
 * The resolution hook is how the CLI is made to use it. `credentials.js` is
 * reached through a dynamic import, so registering a module hook that redirects
 * that one path reaches every caller without the product carrying a test seam.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Which file the store keeps its secrets in.
 *
 * A store with nowhere to keep them would answer "nothing was ever stored" to
 * every question, which is exactly the wrong answer to give a deletion, so a
 * missing file name is a loud failure rather than an empty store.
 * @returns the path.
 */
function storeFile() {
  const file = process.env.UNITERRA_TEST_CREDENTIAL_STORE;
  if (typeof file !== 'string' || file === '') {
    throw new Error(
      'the test credential store was reached without UNITERRA_TEST_CREDENTIAL_STORE set',
    );
  }
  return file;
}

function load() {
  const file = storeFile();
  if (!existsSync(file)) return new Map();
  return new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))));
}

function save(map) {
  const file = storeFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(Object.fromEntries(map)));
}

/** Read a secret by name. */
export async function readCredential({ ref }) {
  return load().get(ref);
}

/**
 * Delete a secret by name.
 *
 * `UNITERRA_TEST_CREDENTIAL_DELETE_FAILS=1` makes the store refuse, and the
 * refusal happens before anything is removed: a store that says "I did not
 * delete it" has not deleted it, which is the case the CLI must not report as a
 * deletion. A stand-in that removed the secret and then said it failed would
 * model a store no system has, and would let a wrong sentence pass.
 */
export async function deleteCredential({ ref }) {
  if (process.env.UNITERRA_TEST_CREDENTIAL_DELETE_FAILS === '1') return false;
  const map = load();
  const had = map.has(ref);
  map.delete(ref);
  save(map);
  return had;
}

/** Store a secret under a name. */
export async function storeCredential({ ref, secret }) {
  const map = load();
  map.set(ref, secret);
  save(map);
  return { stored: true, detail: '' };
}

/*
 * The three functions above are the store. What the product does with them —
 * whether a secret is read, deleted, written back, and what it says — is the
 * core's, in `bin/lib/remote/credential.mjs`. This file used to answer
 * `resolveCredential` itself; it now assembles the core's decision over this
 * store, so the decision being tested is the one the product runs.
 */

import { assembleCredentialAccess } from '../../../../bin/lib/remote/credential.mjs';

/** The core's credential decisions, carried out by this stand-in. */
export const credentialAccess = assembleCredentialAccess({
  readCredential,
  storeCredential,
  deleteCredential,
});

/** The secret a recorded connection needs, if any: the core's decision. */
export async function resolveCredential({ entry, supplied }) {
  return await credentialAccess.resolve({ entry, supplied });
}
