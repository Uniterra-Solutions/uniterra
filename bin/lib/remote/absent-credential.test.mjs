/**
 * A profile without the remote bundle still answers, in words that stay true.
 *
 * The credential decisions live in the bundle and the core reaches them only
 * through the door (`transport.mjs`), so a profile that never installed the
 * bundle has no decisions at all — not a broken import, and not a copy of the
 * rules smuggled into `bin/`. What it has is written in `machines.mjs`: the one
 * shape the commands call, answering that nothing is stored.
 *
 * That is worth a test because it is the answer that is easy to get wrong in the
 * direction nobody notices. A stub that invented a secret would connect with a
 * password that is not the machine's; a stub that threw would turn "no bundle
 * installed" into a crash in the middle of a command that otherwise works; and a
 * stub that copied `nameOf` with a different prefix would file a secret under a
 * name `remote remove` could never find. So the name is compared with the one
 * `remote list` shows a person, and the answers are compared with what a
 * store-less bundle answers, so the two cannot drift.
 *
 * The comparison is made against the bundle's own module, which is legitimate
 * here: this is a test, and the point of the comparison is that the core's
 * fallback and the bundle's store-less answer are the same answer.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');

/** The shape the commands call, with the bundle absent. */
async function absentAccess() {
  // `credentialAccess` is module-private on purpose: the commands reach it
  // through their own call, so the test reads the module's source for the one
  // shape it declares rather than exporting it to be imported.
  const source = readFileSync(resolve(here, 'machines.mjs'), 'utf8');
  const body = source.slice(source.indexOf('async function credentialAccess()'));
  const literal = body.slice(body.indexOf('return {'), body.indexOf('};\n}') + 1);
  // eslint-disable-next-line no-new-func
  return new Function(`return (${literal.replace(/^return\s*/u, '')});`)();
}

/** The core's own store-less answer, taken from the module that owns the rules. */
async function absentBundleAccess() {
  const module = await import(/** @type {string} */ (resolve(here, 'credential.mjs')));
  return module.assembleCredentialAccess(undefined);
}

describe('without the remote bundle, the credential questions are still answered', () => {
  it('no secret is ever found, stored or replaced by one the caller did not type', async () => {
    const access = await absentAccess();
    assert.equal(await access.resolve({ entry: { auth: { credentialRef: 'x' } } }), undefined);
    assert.deepEqual(await access.typedSecretFor({ entry: { auth: { kind: 'password' } } }), {});
    assert.equal(await access.readStored({ ref: 'x' }), undefined);
  });

  it('a write says it could not store, rather than saying it stored', async () => {
    const access = await absentAccess();
    const written = await access.storeStored({ ref: 'x', secret: 's' });
    assert.equal(written.ok, false);
  });

  it('a machine that used no credential has nothing to forget, and that is not a failure', async () => {
    const access = await absentAccess();
    assert.deepEqual(await access.deleteStored({ ref: null }), {
      ok: true,
      deleted: false,
      missing: true,
      detail: '',
    });
    assert.equal((await access.deleteStored({ ref: 'uniterra-remote-x' })).ok, false);
  });

  it('the fallback names a secret the way the rule that owns the name does', async () => {
    // The one thing the fallback spells out instead of delegating. A different
    // prefix here would file nothing the core could ever find, so it is compared
    // against the module that owns the rule rather than against a literal
    // written twice.
    const core = await absentAccess();
    const owner = await absentBundleAccess();
    for (const name of ['a', 'machine-1', '']) {
      assert.equal(core.nameOf(name), owner.nameOf(name), `nameOf(${JSON.stringify(name)})`);
    }
  });

  it('the fallback and the rule answer a store-less read the same way', async () => {
    // The other question a store-less profile still has to answer. Both say
    // "none", because a fallback that said anything else would connect with a
    // secret nobody stored.
    const core = await absentAccess();
    const owner = await absentBundleAccess();
    assert.equal(await core.readStored({ ref: 'x' }), undefined);
    assert.equal(await owner.readStored({ ref: 'x' }), undefined);
  });

  it('the bundle holds no second copy of the decision', async () => {
    // The rule that decides which secret an attempt gets lives in the core,
    // once. The bundle used to carry a copy and the core imported it back
    // across the wall; that is what made a profile without the CLI's source
    // unable to start. What the bundle offers is the store, and only the store.
    const module = await import(resolve(repoRoot, 'packages', 'uniterra-remote', 'src', 'credentials.js'));
    assert.equal(module.credentialStore.readCredential !== undefined, true);
    assert.equal(module.credentialStore.storeCredential !== undefined, true);
    assert.equal(module.credentialStore.deleteCredential !== undefined, true);
    // No assembled access, and no decision function, is exported from here.
    assert.equal(module.credentialAccess, undefined);
    assert.equal(module.assembleCredentialAccess, undefined);
  });
});
