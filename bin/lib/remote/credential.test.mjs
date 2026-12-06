/**
 * The credential decisions, held where they are decided.
 *
 * A secret is the one thing the remote feature can lose without anybody
 * noticing: the printed line says "stored", the store says nothing, and the
 * person finds out at the next connection. So the rules are tested directly,
 * against a store that records what was asked of it, rather than only through
 * the command that calls them.
 *
 * The rules, in the order `typedSecretFor` applies them:
 *
 *   `--no-prompt` means the person will not type. Nothing is asked and nothing
 *   is connected to.
 *   `--json` means a program is reading the answer. It must never wait on a
 *   terminal, so no prompt is written.
 *   an `agent` connection has no secret of its own, so it is never asked for one.
 *   a stored secret is used without asking; a typed one is used without storing.
 *
 * And for the store itself: a write is read back, a delete is confirmed by
 * reading afterwards, and a store that cannot be loaded answers the way an empty
 * one does.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  credentialNameOf,
  deleteStored,
  keyIsProtected,
  readStored,
  resolveStored,
  storeStored,
  typedSecretFor,
} from './credential.mjs';

/** A store that records every call and answers from a map. */
function recorder({ held = new Map(), refuseDelete = false, keepOnDelete = false } = {}) {
  const calls = [];
  return {
    calls,
    held,
    store: {
      async readCredential({ ref }) {
        calls.push(['read', ref]);
        return held.get(ref);
      },
      async storeCredential({ ref, secret }) {
        calls.push(['store', ref, secret]);
        held.set(ref, secret);
        return { stored: true, detail: '' };
      },
      async deleteCredential({ ref }) {
        calls.push(['delete', ref]);
        if (refuseDelete) return false;
        if (!keepOnDelete) held.delete(ref);
        return true;
      },
    },
  };
}

/** An entry whose connection is a password under a stored credential. */
function passwordEntry(ref = 'uniterra-remote-workshop') {
  return {
    user: 'op',
    host: 'w.example',
    auth: { kind: 'password', keyPath: null, credentialRef: ref },
  };
}

/** An ask function that records the prompt and answers what it is told. */
function asker(answer) {
  const asked = [];
  return {
    asked,
    askSecret: async (prompt) => {
      asked.push(prompt);
      return answer;
    },
  };
}

/** The arguments of a subcommand, as the decision reads them. */
function options(overrides = {}) {
  return {
    keyIsProtected: () => false,
    args: [],
    input: undefined,
    wantsJson: () => false,
    hasFlag: (args, name) => args.includes(`--${name}`),
    ...overrides,
  };
}

test('a stored secret is read under the name the record holds, and never asked for', async () => {
  const { store, calls, held } = recorder({
    held: new Map([['uniterra-remote-workshop', 'stored-secret']]),
  });
  const { asked, askSecret } = asker('typed');
  const got = await typedSecretFor({
    ...options(),
    store,
    askSecret,
    args: [],
    entry: passwordEntry(),
  });
  assert.deepEqual(got, {});
  assert.deepEqual(asked, [], 'a person was asked for a secret that was already stored');
  assert.deepEqual(calls, [['read', 'uniterra-remote-workshop']]);
  assert.equal(held.get('uniterra-remote-workshop'), 'stored-secret');
});

test('with nothing stored, a password connection is asked and the answer is returned', async () => {
  const { store } = recorder();
  const { asked, askSecret } = asker('typed-now');
  const got = await typedSecretFor({
    ...options(),
    store,
    askSecret,
    args: [],
    entry: passwordEntry(),
  });
  assert.deepEqual(got, { password: 'typed-now' });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /Password for op@w\.example/u);
});

test('--json never asks for a secret, so no prompt is written into the answer', async () => {
  // A prompt written into a JSON body is not JSON, and a program reading the
  // answer must never be waiting on a terminal that is not there.
  const { store, calls } = recorder();
  const { asked, askSecret } = asker('typed');
  const got = await typedSecretFor({
    ...options({ wantsJson: (args) => args.includes('--json') }),
    store,
    askSecret,
    args: ['--json'],
    entry: passwordEntry(),
  });
  assert.deepEqual(got, {});
  assert.deepEqual(asked, [], 'a --json answer asked at a terminal');
  assert.deepEqual(calls, [], 'a --json answer consulted the store before the terminal rule');
});

test('--no-prompt connects with what is stored and asks for nothing', async () => {
  const { store, calls } = recorder();
  const { asked, askSecret } = asker('typed');
  const got = await typedSecretFor({
    ...options(),
    store,
    askSecret,
    args: ['--no-prompt'],
    entry: passwordEntry(),
  });
  assert.deepEqual(got, {});
  assert.deepEqual(asked, []);
  assert.deepEqual(calls, []);
});

test('an agent connection has no secret of its own, so none is asked for', async () => {
  // The record a person really gets: `remote add --auth agent --key ~/.ssh/id`
  // stores the key path as given, and an agent connection whose recorded key is
  // a protected file is exactly the case that would be asked for a passphrase
  // the agent already holds. The earlier fixture used `keyPath: null`, which
  // made the assertion `asked === []` true before the agent rule existed — the
  // test could not go red, so it was proving nothing.
  const { store, calls } = recorder();
  const { asked, askSecret } = asker('typed');
  const entry = {
    user: 'op',
    host: 'w.example',
    auth: { kind: 'agent', keyPath: '/keys/id_protected', credentialRef: null },
  };
  const got = await typedSecretFor({
    ...options({ keyIsProtected: () => true }),
    store,
    askSecret,
    args: [],
    entry,
  });
  assert.deepEqual(got, {});
  assert.deepEqual(
    asked,
    [],
    'an agent connection was asked for a passphrase the agent already holds',
  );
  assert.deepEqual(calls, [], 'an agent connection consulted the store it does not use');
});

test('a key connection is asked only when its key is protected', async () => {
  const { store } = recorder();
  const entry = {
    user: 'op',
    host: 'w.example',
    auth: { kind: 'key', keyPath: '/keys/id_ed25519', credentialRef: null },
  };

  const openKey = asker('unused');
  assert.deepEqual(
    await typedSecretFor({
      ...options({ keyIsProtected: () => false }),
      store,
      askSecret: openKey.askSecret,
      args: [],
      entry,
    }),
    {},
  );
  assert.deepEqual(openKey.asked, []);

  const protectedKey = asker('the passphrase');
  assert.deepEqual(
    await typedSecretFor({
      ...options({ keyIsProtected: () => true }),
      store,
      askSecret: protectedKey.askSecret,
      args: [],
      entry,
    }),
    { password: 'the passphrase' },
  );
  assert.match(protectedKey.asked[0], /Passphrase for \/keys\/id_ed25519/u);
});

test('the name a secret is filed under is the machine, prefixed once', () => {
  assert.equal(credentialNameOf('workshop'), 'uniterra-remote-workshop');
  assert.equal(
    credentialNameOf(credentialNameOf('workshop').slice('uniterra-remote-'.length)),
    'uniterra-remote-workshop',
  );
});

test('a secret typed for one attempt is used and never stored', async () => {
  const { store, calls } = recorder();
  const got = await resolveStored({ store, entry: passwordEntry(), supplied: 'typed-once' });
  assert.equal(got, 'typed-once');
  assert.deepEqual(calls, [], 'a typed secret reached the store');
});

test('a connection with no credential name stores and reads nothing', async () => {
  const { store, calls } = recorder();
  assert.equal(
    await resolveStored({ store, entry: passwordEntry(null), supplied: undefined }),
    undefined,
  );
  assert.deepEqual(calls, []);
});

test('a store that is not installed answers like an empty one, and does not crash', async () => {
  // A profile without the remote member: the question "is a secret stored?" has
  // the same answer, and a connection must not fail to start over it.
  assert.equal(await readStored({ store: undefined, ref: 'x' }), undefined);
  assert.equal(
    await resolveStored({ store: undefined, entry: passwordEntry(), supplied: undefined }),
    undefined,
  );
});

test('a store that throws while being read answers "nothing stored", not an error', async () => {
  const store = {
    async readCredential() {
      throw new Error('the keychain is locked');
    },
    async storeCredential() {
      return { stored: false, detail: '' };
    },
    async deleteCredential() {
      return false;
    },
  };
  assert.equal(await readStored({ store, ref: 'x' }), undefined);
});

test('a write is read back, because "stored" is a claim about a secret being somewhere', async () => {
  const { store, calls } = recorder();
  const written = await storeStored({ store, ref: 'uniterra-remote-workshop', secret: 's3cret' });
  assert.deepEqual(written, { ok: true, detail: '' });
  assert.deepEqual(calls, [
    ['store', 'uniterra-remote-workshop', 's3cret'],
    ['read', 'uniterra-remote-workshop'],
  ]);
});

test('a store that keeps nothing after saying yes is a failure, not a promise kept', async () => {
  const store = {
    async readCredential() {
      return undefined;
    },
    async storeCredential() {
      return { stored: true, detail: '' };
    },
    async deleteCredential() {
      return true;
    },
  };
  const written = await storeStored({ store, ref: 'x', secret: 's3cret' });
  assert.equal(written.ok, false);
  assert.match(written.detail, /did not keep/u);
});

test('a delete is confirmed by reading afterwards, not by the store saying yes', async () => {
  const kept = recorder({ held: new Map([['x', 's3cret']]), keepOnDelete: true }).store;
  const failed = await deleteStored({ store: kept, ref: 'x' });
  assert.equal(failed.ok, false);
  assert.match(failed.detail, /still there/u);

  const gone = recorder({ held: new Map([['x', 's3cret']]) }).store;
  assert.deepEqual(await deleteStored({ store: gone, ref: 'x' }), {
    ok: true,
    deleted: true,
    missing: false,
  });
});

test('a store that refuses a delete of something already gone is not a failure', async () => {
  // A secret removed by hand leaves nothing to refuse. Calling that a failure
  // would send the person to delete a secret that is already gone.
  const { store } = recorder({ refuseDelete: true });
  assert.deepEqual(await deleteStored({ store, ref: 'x' }), {
    ok: true,
    deleted: false,
    missing: false,
  });
});

test('a machine that used no credential has nothing to forget, and no store is asked', async () => {
  const { store, calls } = recorder();
  assert.deepEqual(await deleteStored({ store, ref: null }), {
    ok: true,
    deleted: false,
    missing: true,
    detail: '',
  });
  assert.deepEqual(calls, []);
});

test('a key is protected only when the key list says so, and a bare file name is a name', () => {
  const listKeys = ({ directory }) => ({
    keys:
      directory === '/keys'
        ? [{ name: 'id_ed25519', path: '/keys/id_ed25519', needsPassphrase: true }]
        : [],
  });
  const expandKeyPath = (path) => path;
  assert.equal(keyIsProtected({ listKeys, expandKeyPath }, '/keys/id_ed25519'), true);
  assert.equal(keyIsProtected({ listKeys, expandKeyPath }, '/elsewhere/id_ed25519'), false);
  assert.equal(keyIsProtected({ listKeys, expandKeyPath }, null), false);
});
