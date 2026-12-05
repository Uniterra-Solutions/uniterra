/**
 * `remote connect` and `remote disconnect` — open a tunnel through a machine,
 * and close it.
 *
 * Answering "does the remote feature still exist without this file?" — the two
 * commands are the feature's main verb to a person, and they go with the
 * component. What is here is the core's half of the asking: the machine must be
 * recorded, its local port must be free, the approval has to reach the component
 * as a fact, and the outcome has to become the sentence a person reads.
 *
 * A local port is stored rather than chosen again at each connection. That is
 * why a taken port is a refusal here rather than a quiet switch to another: the
 * address a window opens must not drift between connections.
 */

import { isLocalPortFree } from '../../../packages/uniterra/src/remote-record.js';
import {
  FAILED,
  fail,
  hasFlag,
  positionalsOf,
  printResult,
  readOrReport,
} from './arguments.mjs';
import { reachFor } from './seek.mjs';
import { transport } from './transport.mjs';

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
