/**
 * `remote keys` — the keys this computer already has.
 *
 * Answering "does the remote feature still exist without this file?" — the
 * listing would, and it is one of the few parts of the feature that works with
 * the remote member not installed at all: listing this computer's keys reads
 * this computer's files and reaches nothing. That is why the listing is core and
 * the bundle is not consulted here.
 *
 * This is the list the key chooser reads, answered by the same function the
 * desktop calls, so the two entry points cannot describe the machine's keys
 * differently. A machine with none is not shown an empty list: it is told how to
 * make one and that pointing at another file is allowed.
 */

import { dirname } from 'node:path';

import {
  defaultKeyDirectory,
  listKeys,
  noKeysSentence,
} from '../../../packages/uniterra/src/remote-keys.js';
import { optionValue, printResult } from './arguments.mjs';

/** `remote keys` — list the keys this computer has. */
export function subtaskKeys(args) {
  const directory = optionValue(args, 'dir') ?? defaultKeyDirectory();
  const listed = listKeys({ directory });
  const missing = noKeysSentence();
  printResult(
    args,
    {
      ok: true,
      directory,
      keys: listed.keys,
      empty: listed.keys.length === 0,
      ...(listed.keys.length === 0 ? { message: missing.sentence, hint: missing.hint } : {}),
    },
    listed.keys.length === 0
      ? [`uniterra: ${missing.sentence}`, `uniterra: ${missing.hint}`]
      : [
          ...listed.keys.map(
            (key) =>
              `${key.name}  ${key.type}  ${key.fingerprint ?? '需要密碼短語'}${key.needsPassphrase ? '  （需要密碼短語）' : ''}`,
          ),
        ],
  );
  return 0;
}

/**
 * Whether a key file is protected by a passphrase.
 *
 * Only the key's own file can say this, and the key list is the core's, so the
 * answer is taken from the list the feature already builds rather than from a
 * second reading of the file.
 * @param listKeys - the core's key lister.
 * @param expandKeyPath - how a recorded `~` path is resolved.
 * @param keyPath - the recorded key path, possibly with a leading `~`.
 * @returns whether a passphrase is needed to read it.
 */
function protectedBy({ listKeys, expandKeyPath }, keyPath) {
  if (typeof keyPath !== 'string' || keyPath === '') return false;
  const path = expandKeyPath(keyPath);
  const found = listKeys({ directory: dirname(path) }).keys.find((key) => key.path === path);
  return found !== undefined && found.needsPassphrase === true;
}

/**
 * The key lister, shaped for the credential decision.
 *
 * The decision needs two things: the list, to find whether a key is protected,
 * and the rule for a recorded `~` path. Both are the core's, and this module
 * already has both, so it binds them once rather than letting the decision read
 * files itself.
 * @param options.expandKeyPath - resolves a recorded `~` path.
 * @returns a function answering whether a recorded key needs a passphrase.
 */
export function keyProtectionOf({ expandKeyPath }) {
  return (keyPath) => protectedBy({ listKeys, expandKeyPath }, keyPath);
}
