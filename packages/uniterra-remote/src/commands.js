/**
 * What `uniterra remote` calls when it needs to actually reach a machine.
 *
 * Answering "does the remote feature still exist without this file?" — no, this
 * is the contact itself, and it is the component the core reaches through the one
 * port `bin/lib/remote-transport.js` defines (`test`, `tunnel`, `credential`).
 * The core owns the record and the words; here is the asking.
 * Keeping the split is what lets `remote list` and `remote keys` work with this
 * bundle not installed at all, and what keeps the core from growing an SSH
 * client.
 *
 * The order of operations is the design, and it is the answer to a failure a real
 * sshd taught:
 *
 *   1. authenticate
 *   2. ask the far machine whether its backend is running
 *   3. start it there, only if the caller approved
 *   4. check the far port equals the one asked for
 *   5. listen on the stored local port
 *   6. PROVE the path with a real request through it
 *
 * Step 6 is not decoration. A forward the far machine refuses still leaves the
 * local port listening, and only a request makes the round trip. Without step 6
 * "connected" would be reported for a tunnel that carries nothing.
 */

import { fingerprintOf } from '../../uniterra/src/remote-fingerprint.js';
import { readRemoteState, requestRemoteStart, verifyPortAgreement } from './remote-lifecycle.js';
import {
  closeClientTunnel,
  listenOn,
  openClient,
  openTunnelNames,
  probeThroughTunnel,
  rememberTunnel,
} from './tunnel.js';

/**
 * The fingerprint of a host's key, in the form `ssh-keygen -lf` prints.
 *
 * The form is written once, in the core, because this computer's key list and
 * this host-key decision must compare the same string. Re-exported here for the
 * callers that meet it as part of reaching a machine.
 *
 * @param keyBuffer - the host key's raw bytes.
 * @returns the fingerprint.
 */
export { fingerprintOf };

/**
 * The host-key decision for a machine.
 *
 * On first contact there is nothing to compare against, so the key is accepted
 * and pinned. Afterwards the pinned value must match exactly: a changed key is
 * the one case that must never be waved through, because it is what an
 * interception looks like.
 *
 * @param options.pinned - the fingerprint the record holds, or null.
 * @returns the verifier and a way to read the key it saw.
 */
export function hostVerifierFor({ pinned }) {
  const seen = { fingerprint: null, matched: pinned === null };
  const verifier = (key) => {
    seen.fingerprint = fingerprintOf(key);
    if (pinned === null) return true;
    return seen.fingerprint === pinned;
  };
  return { verifier, seen };
}

/**
 * Contact one machine and report what happened, without opening a tunnel.
 * @param options.entry - the recorded connection.
 * @param options.password - a secret typed for this attempt, if one was.
 * @param options.agentSocket - where the agent listens.
 * @returns the outcome.
 */
export async function testConnection({ entry, password: supplied, agentSocket, steps }) {
  const overrides = Object.fromEntries(
    Object.entries(steps ?? {}).filter(([, step]) => typeof step === 'function'),
  );
  const run = { ...DEFAULT_STEPS, ...overrides };
  const password = await run.resolveCredential({ entry, supplied });
  const { verifier, seen } = hostVerifierFor({ pinned: entry.hostKeyFingerprint });
  let client;
  try {
    client = await run.openClient({ entry, password, hostVerifier: verifier, agentSocket });
  } catch (error) {
    return {
      ok: false,
      // An ambiguous classification is reported as a failure to reach a verdict
      // rather than as a confident wrong one.
      reason: error.reason ?? 'host-unreachable',
      ambiguous: error.ambiguous === true,
      facts: { fingerprint: seen.fingerprint ?? undefined },
    };
  }
  try {
    const read = await readRemoteState({ client, remoteHome: entry.remoteHome });
    return {
      ok: read.kind === 'running',
      reason: read.kind === 'running' ? undefined : 'remote-backend-down',
      facts: { fingerprint: seen.fingerprint, authenticated: true },
    };
  } finally {
    client.end();
  }
}

/**
 * The steps a connection goes through, in the order they must happen.
 *
 * They are grouped here so a test can replace one of them and watch what the
 * caller does with its answer. The seam exists for the sixth step especially: a
 * connection is only ready once a real request has made the round trip, and the
 * test that holds that has to be able to make the round trip fail without a far
 * machine to fail it.
 */
/*
 * The secret this attempt carries, when the caller injected one.
 *
 * The rule that decides which secret an attempt gets is the core's — what a
 * person typed, what was stored, or a prompt — and it runs on the core's side of
 * the door, which reaches the bundle through `password`. This bundle never
 * decides it: it already has the answer by the time it is called, which is what
 * keeps one copy of the rule and keeps this bundle free of `bin/`.
 *
 * It stays a step in the list anyway, because "which secret is used" is one of
 * the things a connection does in order, and a test replaces it for the same
 * reason it replaces `openClient`: to see what the rest does with the answer.
 */
const injectedCredential = ({ supplied }) => Promise.resolve(supplied);

const DEFAULT_STEPS = {
  resolveCredential: injectedCredential,
  openClient,
  requestRemoteStart,
  verifyPortAgreement,
  listenOn,
  probeThroughTunnel,
  rememberTunnel,
};

/**
 * Open a tunnel to one machine, proving it carries something before reporting
 * success.
 * @param options.entry - the recorded connection.
 * @param options.approveRemoteStart - whether the caller approved starting the far end.
 * @param options.steps - the steps to run, for a test that replaces one; the real ones by default.
 * @returns the outcome, with the URL to open.
 */
export async function connectTunnel({
  entry,
  approveRemoteStart,
  agentSocket,
  password: supplied,
  steps,
}) {
  // A step left out keeps its real implementation. Spreading alone would let an
  // explicit `undefined` replace a step with nothing, turning "not replaced"
  // into "silently skipped" — the exact shape of failure this seam exists to
  // make impossible.
  const overrides = Object.fromEntries(
    Object.entries(steps ?? {}).filter(([, step]) => typeof step === 'function'),
  );
  const run = { ...DEFAULT_STEPS, ...overrides };
  const password = await run.resolveCredential({ entry, supplied });
  const { verifier, seen } = hostVerifierFor({ pinned: entry.hostKeyFingerprint });

  let client;
  try {
    client = await run.openClient({ entry, password, hostVerifier: verifier, agentSocket });
  } catch (error) {
    return {
      ok: false,
      reason: error.reason ?? 'host-unreachable',
      ambiguous: error.ambiguous === true,
      facts: {},
    };
  }

  const started = await run.requestRemoteStart({ client, entry, approveRemoteStart });
  if (!started.ok) {
    client.end();
    return started;
  }

  // The port the far gateway says it bound must be the one we asked for.
  const agreement = run.verifyPortAgreement({
    origin: started.state.origin,
    remotePort: entry.remotePort,
  });
  if (!agreement.agree) {
    client.end();
    return { ok: false, reason: 'remote-port-mismatch', facts: agreement };
  }

  let server;
  try {
    server = await run.listenOn({
      client,
      localPort: entry.localPort,
      remotePort: entry.remotePort,
    });
  } catch (error) {
    client.end();
    return {
      ok: false,
      reason: error?.code === 'EADDRINUSE' ? 'local-port-in-use' : 'host-unreachable',
      facts: { port: entry.localPort },
    };
  }

  // Step 6: a real request through the tunnel. Without this, a refused forward
  // would be reported as a working connection: the local port listens and then
  // carries nothing, so "the port is open" is not evidence of anything.
  let health;
  try {
    health = await run.probeThroughTunnel({ localPort: entry.localPort });
  } catch {
    // The tunnel carried nothing, so it must not be left holding a port or a
    // session. Both are closed before the failure is reported.
    await new Promise((resolve) => server.close(resolve));
    client.end();
    return { ok: false, reason: 'remote-backend-down', facts: { probed: false } };
  }

  run.rememberTunnel(entry.name, { server, client, entry });
  return {
    ok: true,
    url: `http://127.0.0.1:${String(entry.localPort)}/`,
    health,
    fingerprint: seen.fingerprint,
  };
}

/**
 * Close the tunnel to a machine, leaving its backend running.
 * @param options.home - the product directory.
 * @returns whether anything was closed.
 */
export async function closeTunnel() {
  let closed = false;
  for (const name of openTunnelNames()) {
    if (await closeClientTunnel(name)) closed = true;
  }
  return { closed };
}
