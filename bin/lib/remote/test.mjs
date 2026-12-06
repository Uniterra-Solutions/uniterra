/**
 * `remote test` — contact one machine and report what happened.
 *
 * Answering "does the remote feature still exist without this file?" — this is
 * the smallest version of reaching a machine, and it stops existing with the
 * component. What is here is the core's half: the machine has to be in the
 * record, and the answer has to become the sentence a person reads, in JSON when
 * a program asked for JSON.
 */

import { FAILED, fail, positionalsOf, printResult, readOrReport } from './arguments.mjs';
import { pinHostKey } from './machines.mjs';
import { reachFor } from './seek.mjs';
import { transport } from './transport.mjs';

/** `remote test` — contact one machine and report what happened. */
export async function subtaskTest(home, args, input) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = positionalsOf(args, [])[0];
  const existing = read.connections.find((entry) => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', {
      name: name ?? '',
      available: read.connections.map((one) => one.name).join(', '),
    });
    return FAILED;
  }
  const component = await transport();
  if (component === undefined) {
    return fail(args, 'remote-plugin-missing', existing);
  }
  const outcome = await component.test.connection({
    entry: existing,
    home,
    agentSocket: process.env.SSH_AUTH_SOCK,
    ...(await reachFor(args, existing, input)),
  });
  if (outcome.ok) {
    // The key was accepted, so it is the key this machine will be held to. It
    // is written before "answered" is said, and a write that failed is reported
    // rather than left to make the next contact another first contact.
    const pinned = pinHostKey({
      home,
      name: existing.name,
      fingerprint: outcome.facts.fingerprint,
    });
    if (!pinned.pinned) {
      return fail(
        args,
        'host-key-not-recorded',
        { name: existing.name },
        { detail: pinned.detail },
      );
    }
    printResult(args, { ok: true, name: existing.name, ...outcome.facts }, [
      `uniterra: ${existing.name} answered`,
    ]);
    return 0;
  }
  return fail(args, outcome.reason, { ...existing, ...outcome.facts });
}
