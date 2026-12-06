/**
 * The rule that keeps the remote feature from spreading again.
 *
 * The feature used to reach the component through four separate hand-written
 * imports in one file, plus one static import that went straight through the
 * bundle boundary. Each was reasonable on the day it was written; together they
 * meant that "where does a new capability go?" had no answer, and the next
 * feature was free to grow a fifth hand.
 *
 * These tests give that question an answer that can fail:
 *
 *   one door     only `transport.mjs` may name a module of the component. Any
 *                other file that writes the component's path is refused, by
 *                file and line, before anyone has to notice in review.
 *   one shape    the three domains the door declares and the three the bundle
 *                exports must name the same methods. A core that grew a fourth
 *                domain, or a bundle that offers one nobody asked for, is a
 *                gap between the two halves of one interface.
 *   narrow       the domains are exactly the three the feature needs today.
 *                A fourth domain is a decision — it is the moment the interface
 *                is widened — and it cannot happen by accident.
 *   covered      every module of the feature is in the user-messages gate's
 *                scan list, so a new module cannot print a sentence no gate
 *                ever reads.
 *
 * None of these needs `ssh2` or a machine to reach: they read the source the
 * way the rest of this repository's structural tests do.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  bundleInterface,
  bundleInterfaceDeclared,
  DOOR,
  declaredInterface,
  doorAddress,
  readRemoteModule,
  remoteModuleNames,
  strayComponentImports,
} from './remote/probe.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const bundleRoot = join(repoRoot, 'packages', 'uniterra-remote');

/** The gate's own file, whose source list must cover this directory. */
function readUserMessagesSources() {
  return readFileSync(join(repoRoot, 'scripts', 'check-user-messages.mjs'), 'utf8');
}

/** The three domains, and only these, that reaching a machine needs today. */
const DOMAINS = ['test', 'tunnel', 'credential'];

test('only the one door names a module of the remote component', () => {
  // Every other file in `bin/lib/remote/` asks the door. This is the rule the
  // whole restructure exists for: a new capability gets a place in the
  // interface, decided once, instead of a fifth import written in a hurry.
  const stray = strayComponentImports();
  assert.deepEqual(
    stray,
    [],
    `a file outside ${DOOR} reaches into the component:\n` +
      stray.map((one) => `  ${one.file}:${String(one.line)}  ${one.text}`).join('\n'),
  );
});

test('the one door is the file that names the component at all', () => {
  // The rule above is only meaningful if the door actually does its job: a test
  // that passed because *nobody* imported the component would be proving the
  // feature was deleted, not that it had one door.
  const door = readRemoteModule(DOOR);
  assert.match(door, /packages\/uniterra-remote\/src\/transport\.js/u);
  assert.equal(doorAddress(), '../../../packages/uniterra-remote/src/transport.js');
});

test('the door declares exactly the three domains the feature needs', () => {
  // A jump host, a host-key confirmation, a port-forward rule: each is a new
  // question the core asks a transport. The answer is one of these three, and
  // widening the interface is a decision somebody makes on purpose — not a file
  // that grows a place for a feature that does not exist yet.
  const declared = declaredInterface();
  assert.notEqual(declared, undefined, `${DOOR} no longer declares TRANSPORT_INTERFACE`);
  assert.deepEqual(Object.keys(declared), DOMAINS);
});

test('the core and the bundle agree on what a bundle must hand over', () => {
  // The two halves of one interface. If the core asks the bundle for something
  // it does not offer, the failure is a `TypeError` at the moment a person
  // connects; if the bundle offers something the core never asks for, the
  // interface has quietly grown a feature no command uses. Both are caught here,
  // before a run.
  //
  // Compared at the bundle's side of the door (`BUNDLE_INTERFACE`), not the
  // commands' side: `credential` is six questions to a command and three store
  // operations to a bundle, and the door is what turns one into the other. Holding
  // the bundle against the wider list would demand a bundle that ships the
  // decisions — the second copy this whole arrangement exists to prevent.
  const declared = bundleInterfaceDeclared();
  assert.notEqual(declared, undefined, `${DOOR} no longer declares BUNDLE_INTERFACE`);
  const offered = bundleInterface(bundleRoot);
  assert.notEqual(offered, undefined, 'the bundle no longer exports a transport');
  assert.deepEqual(Object.keys(offered).sort(), Object.keys(declared).sort());
  for (const domain of Object.keys(declared)) {
    assert.deepEqual(
      [...offered[domain]].sort(),
      [...declared[domain]].sort(),
      `the ${domain} domain differs between the core's door and the bundle`,
    );
  }
});

test('the credential domain a command sees is assembled by the door, not by the bundle', () => {
  // The six questions a command asks must exist after the door, and must not all
  // come from the bundle. If the bundle shipped them, `BUNDLE_INTERFACE` above
  // would have to grow to six and this check would be the only thing noticing.
  const door = declaredInterface();
  const bundle = bundleInterfaceDeclared();
  const wider = new Set(door.credential);
  const narrower = new Set(bundle.credential);
  assert.equal(wider.size > narrower.size, true, 'the door does not widen the domain');
  // Assembled, not merely wider: each side keeps at least one name the other does
  // not have. A bundle that already offered the decisions would make the two lists
  // equal, and a door that only relayed would make the same true from the other
  // side.
  const onlyInDoor = [...wider].filter((method) => !narrower.has(method));
  const onlyInBundle = [...narrower].filter((method) => !wider.has(method));
  assert.equal(onlyInDoor.length > 0, true, 'the door adds nothing the bundle does not ship');
  assert.equal(onlyInBundle.length > 0, true, 'the bundle ships nothing outside the commands\u2019 view');
  // Every store operation the bundle offers is one the door knows how to use.
  assert.deepEqual(
    onlyInBundle.filter((method) => !/Credential$/u.test(method)),
    [],
    'the bundle offers something that is not a store operation',
  );
});

test('the door resolves the component without this feature being installed', async () => {
  // The design the static import broke: a profile without the remote member must
  // get an ordinary "not installed", never a crash while this module loads. And
  // the opposite: a module that exists and throws is a real failure and must
  // reach the caller, not be reported as "not installed".
  const { loadModuleFrom } = await import('./remote/transport.mjs');
  assert.equal(await loadModuleFrom('./no-such-module-anywhere.mjs'), undefined);
  await assert.rejects(
    loadModuleFrom('data:text/javascript,throw new Error("the component is broken")'),
    /the component is broken/u,
    'a component that fails to load was reported as not installed',
  );
});

test('every module of the feature is scanned for the sentences a person reads', () => {
  // The user-messages gate only reads the files it is told about. When the
  // feature was one file that list could not be wrong; now a new module that
  // prints could be added and never scanned. This holds the two lists together.
  //
  // `probe.mjs` is exempt because it prints nothing a person reads: its strings
  // are the rule's own description and the names of the files it opens.
  const scanned = new Set(
    [...readUserMessagesSources().matchAll(/'(bin\/lib\/remote\/[^']+)'/gu)].map(
      (match) => match[1],
    ),
  );
  for (const name of remoteModuleNames()) {
    if (name === 'probe.mjs') continue;
    assert.ok(
      scanned.has(`bin/lib/remote/${name}`),
      `bin/lib/remote/${name} prints sentences but is not in check-user-messages.mjs's SOURCES`,
    );
  }
});

test("listing this computer's keys does not ask the component for anything", () => {
  // The key list is the core's: it reads this computer's files and reaches no
  // machine, so it must answer with the remote component not installed at all.
  // A profile without the remote member is a real user, and this is the one part
  // of the feature they can still use. The failure this catches is a refactor
  // that makes one core module import one more module which asks the door.
  const keys = readRemoteModule('keys.mjs');
  assert.doesNotMatch(
    keys,
    /from '\.\/transport\.mjs'/u,
    "keys.mjs asks the component to list this computer's keys",
  );
  // Its other imports are the core's own (`arguments.mjs` for the output, and
  // the core package's key lister); the directory it shares with the feature is
  // where a module that asks the door could be reached from.
  const sameDirectory = [...keys.matchAll(/from '(\.[^']+)'/gu)]
    .map((match) => match[1])
    .filter((specifier) => !specifier.startsWith('./.') && !specifier.startsWith('../'));
  assert.deepEqual(
    sameDirectory.sort(),
    ['./arguments.mjs'],
    'keys.mjs reaches a second module of this directory, and the key list must reach none that asks the component',
  );
});

test('every module of the feature is reachable as itself', () => {
  // The directory is listed rather than a file list being written down, so a
  // module added later is covered by the rule above without anybody remembering
  // to add it here.
  const names = remoteModuleNames();
  for (const expected of [
    'arguments.mjs',
    'credential.mjs',
    'index.mjs',
    'keys.mjs',
    'machines.mjs',
    'probe.mjs',
    'secret.mjs',
    'seek.mjs',
    'test.mjs',
    'tunnel.mjs',
    DOOR,
  ]) {
    assert.ok(names.includes(expected), `${expected} is missing from bin/lib/remote/`);
  }
});
