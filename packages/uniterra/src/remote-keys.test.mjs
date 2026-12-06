/**
 * The list a person chooses a key from.
 *
 * Two things this list must get right are not about listing:
 *
 *   the fingerprint has to be the one the far machine shows, or the comparison a
 *   person makes is meaningless. That form is `SHA256:` plus base64 without
 *   padding, over the key's wire bytes — the same string `ssh-keygen -lf`
 *   prints, and the same one `fingerprintOf` builds for a host key.
 *
 *   a machine with no keys is told how to make one. An empty list with nothing
 *   beside it is the failure the issue names, and it looks like a broken product.
 *
 * Every test points the lister at a directory of its own, so the owner's keys are
 * never read and never asserted on.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fingerprintOf as hostFingerprint } from './remote-fingerprint.js';
import { listKeys, noKeysSentence } from './remote-keys.js';

/** A scratch directory for one test's keys. */
function scratch() {
  return mkdtempSync(join(tmpdir(), 'uniterra-keys-'));
}

/**
 * Make a key pair in a directory, the way the key tools do it.
 * @param options.directory - where to write it.
 * @param options.name - the file name.
 * @param options.passphrase - a passphrase, or none.
 * @returns the paths written.
 */
function makeKey({ directory, name, passphrase }) {
  const path = join(directory, name);
  execFileSync(
    'ssh-keygen',
    ['-q', '-t', 'ed25519', '-N', passphrase ?? '', '-f', path, '-C', 'probe'],
    { stdio: 'pipe' },
  );
  return { path, publicPath: `${path}.pub` };
}

/**
 * What `ssh-keygen -lf` prints for a public file.
 * @param path - the public file.
 * @returns the fingerprint.
 */
function sshKeygenFingerprint(path) {
  const line = execFileSync('ssh-keygen', ['-lf', path], { encoding: 'utf8' });
  return line.split(/\s+/u)[1];
}

test('a key is listed with its name and a fingerprint the key tools would print', () => {
  const directory = scratch();
  const key = makeKey({ directory, name: 'id_ed25519' });
  const listed = listKeys({ directory });
  assert.equal(listed.readable, true);
  const ours = listed.keys.find((one) => one.path === key.path);
  assert.notEqual(ours, undefined, 'the key the machine has was not listed');
  assert.equal(ours.name, 'id_ed25519');
  // The form a person compares against the far machine. Compared against the
  // tool itself, not against a string this test knows.
  assert.equal(ours.fingerprint, sshKeygenFingerprint(key.publicPath));
  assert.match(ours.fingerprint, /^SHA256:[A-Za-z0-9+/]+$/u);
  assert.equal(ours.fingerprint.endsWith('='), false);
});

test('the fingerprint of a key and of a host key are built the same way', () => {
  // The two live on different sides of the core/bundle split, so one function
  // cannot serve both. What must not differ is the form: the same bytes give the
  // same text, and it is the shape the key tools print.
  const bytes = Buffer.from('the same bytes');
  const expected = `SHA256:${createHash('sha256').update(bytes).digest('base64').replace(/=+$/u, '')}`;
  assert.equal(hostFingerprint(bytes), expected);
  // And a real key's fingerprint, read the way this list reads it, is the text
  // the tool prints for the same key.
  const key = makeKey({ directory: scratch(), name: 'id_ed25519' });
  const listed = listKeys({ directory: key.path.replace('/id_ed25519', '') });
  assert.equal(listed.keys[0].fingerprint, sshKeygenFingerprint(key.publicPath));
});

test('a key whose passphrase is not known is still listed, and says a passphrase is needed', () => {
  // The worst possible list is one that loses a key the moment it is protected:
  // a person with an encrypted key would be told they have none.
  const directory = scratch();
  const key = makeKey({ directory, name: 'id_protected', passphrase: 'correct horse' });
  const listed = listKeys({ directory });
  const ours = listed.keys.find((one) => one.path === key.path);
  assert.notEqual(ours, undefined, 'an encrypted key vanished from the list');
  assert.equal(ours.needsPassphrase, true);
  // And the fingerprint is still the one the person can compare, taken from the
  // public half beside it.
  assert.equal(ours.fingerprint, sshKeygenFingerprint(key.publicPath));
});

test('a key and its public half are one entry, not two', () => {
  const directory = scratch();
  const key = makeKey({ directory, name: 'id_ed25519' });
  const listed = listKeys({ directory });
  const sameKey = listed.keys.filter(
    (one) => one.fingerprint === sshKeygenFingerprint(key.publicPath),
  );
  assert.equal(sameKey.length, 1, `one key was listed ${String(sameKey.length)} times`);
});

test('a machine with no keys gets no empty list: it is told how to make one', () => {
  const sentence = noKeysSentence();
  assert.equal(
    sentence.sentence,
    '這台機器上找不到 SSH key。你可以先建立一個，或指定既有的 key 檔。',
  );
  const empty = listKeys({ directory: scratch() });
  assert.deepEqual(empty.keys, []);
  assert.equal(empty.readable, true);
  // A directory that has never been made is the same fact, not an error.
  const absent = listKeys({ directory: join(scratch(), 'never-made') });
  assert.deepEqual(absent.keys, []);
  assert.equal(absent.readable, false);
});

test('files that are not keys are not offered as keys', () => {
  const directory = scratch();
  writeFileSync(join(directory, 'known_hosts'), 'a host key, not a user key');
  writeFileSync(join(directory, 'config'), 'Host *');
  writeFileSync(join(directory, 'authorized_keys'), 'ssh-ed25519 AAAA nobody');
  const listed = listKeys({ directory });
  assert.deepEqual(listed.keys, []);
});
