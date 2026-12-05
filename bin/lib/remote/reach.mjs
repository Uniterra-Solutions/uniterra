/**
 * Reaching a machine: contact it, open a tunnel through it, close it.
 *
 * Answering "does the remote feature still exist without this file?" — yes, this
 * is the only part that stops existing, and saying so is its whole purpose. The
 * list, the keys, the words and the recorded machines are the core's; what these
 * three commands do is the thing the component provides.
 *
 * What is here is the core's half of the asking: the machine has to be in the
 * record, its local port has to be free, and the answer has to become the
 * sentence a person reads. The reaching itself happens in one place —
 * `transport.mjs` — and a missing component is answered with
 * `remote-plugin-missing` on the record's own facts, not with a stack trace.
 *
 * The two facts the core hands down and never lets the component read for
 * itself are the environment's SSH agent socket and whether the person approved
 * starting the far end. The CLI is the layer that reads the environment
 * (REQ-A-C-1); the component is handed the one fact it needs.
 */

import { isLocalPortFree } from '../../../packages/uniterra/src/remote-record.js';
import {
  FAILED,
  fail,
  hasFlag,
  positionalsOf,
  printResult,
  readOrReport,
  wantsJson,
} from './arguments.mjs';
import { transport } from './transport.mjs';

/**
 * Now that a machine was chosen, the two facts a connection is given.
 *
 * The secret is decided by the core (`credential.mjs`) and read through the one
 * door, because what to ask for is the feature's rule and where it is kept is
 * not.
 * @param args - the subcommand's arguments.
 * @param entry - the recorded connection.
 * @param input - where a person is typing.
 * @returns the facts a connection needs beyond the record and the home.
 */
export async function reachFor(args, entry, input) {
  const component = await transport();
  const { askSecret } = await import('./secret.mjs');
  const { keyProtectionOf } = await import('./keys.mjs');
  const { typedSecretFor } = await import('./credential.mjs');
  const { expandKeyPath } = await import('./machines.mjs');
  const keyIsProtected = keyProtectionOf({ expandKeyPath });
  const decision = component?.credential;
  if (decision === undefined) {
    // No component means no store, which is the same answer as an empty store:
    // the rules still decide whether to ask, and nothing is ever stored.
    return await typedSecretFor({
      store: undefined, keyIsProtected, askSecret, args, entry, input,
      wantsJson, hasFlag,
    });
  }
  return await decision.typedSecretFor({ keyIsProtected, askSecret, args, entry, input, wantsJson, hasFlag });
}

/** `remote test` — contact one machine and report what happened. */
export async function subtaskTest(home, args, input) {
  const read = readOrReport(home, args);
  if (read === undefined) return FAILED;
  const name = positionalsOf(args, [])[0];
  const existing = read.connections.find(entry => entry.name === name);
  if (existing === undefined) {
    fail(args, 'not-found', { name: name ?? '', available: read.connections.map(one => one.name).join(', ') });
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
    ...await reachFor(args, existing, input),
  });
  if (outcome.ok) {
    printResult(args, { ok: true, name: existing.name, ...outcome.facts },
      [`uniterra: ${existing.name} answered`]);
    return 0;
  }
  return fail(args, outcome.reason, { ...existing, ...outcome.facts });
}

/** `remote connect` — open a tunnel to the current machine. */
export async function subtaskConnect(home, args, input) {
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
  const component = await transport();
  if (component === undefined) return fail(args, 'remote-plugin-missing', existing);
  const outcome = await component.tunnel.open({
    entry: existing,
    home,
    // The CLI is the layer that reads the environment; the bundle is handed the
    // one fact it needs (REQ-A-C-1).
    agentSocket: process.env.SSH_AUTH_SOCK,
    approveRemoteStart: hasFlag(args, 'approve-remote-start'),
    ...await reachFor(args, existing, input),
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
export async function subtaskDisconnect(home, args) {
  const component = await transport();
  if (component === undefined) return fail(args, 'remote-plugin-missing', {});
  const outcome = await component.tunnel.close({ home });
  printResult(args, { ok: true, disconnected: outcome.closed }, [outcome.closed ? 'uniterra: disconnected' : 'uniterra: nothing was connected']);
  return 0;
}
