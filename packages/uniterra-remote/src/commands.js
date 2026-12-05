/**
 * What `uniterra remote` calls when it needs to actually reach a machine.
 *
 * The core owns the record and the words; this module owns the contact. Keeping
 * the split here is what lets `remote list` work with the remote feature not
 * installed at all, and what keeps the core from growing an SSH client.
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

import { createHash } from 'node:crypto'

import {
  closeClientTunnel,
  listenOn,
  openClient,
  openTunnelNames,
  probeThroughTunnel,
  rememberTunnel,
} from './tunnel.js'
import {
  readRemoteState,
  requestRemoteStart,
  verifyPortAgreement,
} from './remote-lifecycle.js'
import { resolveCredential } from './credentials.js'

/**
 * The fingerprint of a host's key, in the form `ssh-keygen -lf` prints.
 *
 * The form matters: a person comparing this against the far machine's own list
 * must see the same text, and this computer's key tools print `SHA256:` base64
 * without padding. Anything else cannot be compared.
 *
 * @param keyBuffer - the host key's raw bytes.
 * @returns the fingerprint.
 */
export function fingerprintOf(keyBuffer) {
  return `SHA256:${createHash('sha256').update(keyBuffer).digest('base64').replace(/=+$/u, '')}`
}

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
  const seen = { fingerprint: null, matched: pinned === null }
  const verifier = (key) => {
    seen.fingerprint = fingerprintOf(key)
    if (pinned === null) return true
    return seen.fingerprint === pinned
  }
  return { verifier, seen }
}

/**
 * Contact one machine and report what happened, without opening a tunnel.
 * @param options.entry - the recorded connection.
 * @param options.home - the product directory.
 * @returns the outcome.
 */
export async function testConnection({ entry, agentSocket }) {
  const password = await resolveCredential({ entry })
  const { verifier, seen } = hostVerifierFor({ pinned: entry.hostKeyFingerprint })
  let client
  try {
    client = await openClient({ entry, password, hostVerifier: verifier, agentSocket })
  } catch (error) {
    return {
      ok: false,
      // An ambiguous classification is reported as a failure to reach a verdict
      // rather than as a confident wrong one.
      reason: error.reason ?? 'host-unreachable',
      ambiguous: error.ambiguous === true,
      facts: { fingerprint: seen.fingerprint ?? undefined },
    }
  }
  try {
    const read = await readRemoteState({ client, remoteHome: entry.remoteHome })
    return {
      ok: read.kind === 'running',
      reason: read.kind === 'running' ? undefined : 'remote-backend-down',
      facts: { fingerprint: seen.fingerprint, authenticated: true },
    }
  } finally {
    client.end()
  }
}

/**
 * Open a tunnel to one machine, proving it carries something before reporting
 * success.
 * @param options.entry - the recorded connection.
 * @param options.approveRemoteStart - whether the caller approved starting the far end.
 * @returns the outcome, with the URL to open.
 */
export async function connectTunnel({ entry, approveRemoteStart, agentSocket }) {
  const password = await resolveCredential({ entry })
  const { verifier, seen } = hostVerifierFor({ pinned: entry.hostKeyFingerprint })

  let client
  try {
    client = await openClient({ entry, password, hostVerifier: verifier, agentSocket })
  } catch (error) {
    return {
      ok: false,
      reason: error.reason ?? 'host-unreachable',
      ambiguous: error.ambiguous === true,
      facts: {},
    }
  }

  const started = await requestRemoteStart({ client, entry, approveRemoteStart })
  if (!started.ok) {
    client.end()
    return started
  }

  // The port the far gateway says it bound must be the one we asked for.
  const agreement = verifyPortAgreement({ origin: started.state.origin, remotePort: entry.remotePort })
  if (!agreement.agree) {
    client.end()
    return { ok: false, reason: 'remote-port-mismatch', facts: agreement }
  }

  let server
  try {
    server = await listenOn({ client, localPort: entry.localPort, remotePort: entry.remotePort })
  } catch (error) {
    client.end()
    return {
      ok: false,
      reason: error?.code === 'EADDRINUSE' ? 'local-port-in-use' : 'host-unreachable',
      facts: { port: entry.localPort },
    }
  }

  // Step 6: a real request through the tunnel. Without this, a refused forward
  // would be reported as a working connection.
  let health
  try {
    health = await probeThroughTunnel({ localPort: entry.localPort })
  } catch {
    await new Promise(resolve => server.close(resolve))
    client.end()
    return { ok: false, reason: 'remote-backend-down', facts: { probed: false } }
  }

  rememberTunnel(entry.name, { server, client, entry })
  return {
    ok: true,
    url: `http://127.0.0.1:${String(entry.localPort)}/`,
    health,
    fingerprint: seen.fingerprint,
  }
}

/**
 * Close the tunnel to a machine, leaving its backend running.
 * @param options.home - the product directory.
 * @returns whether anything was closed.
 */
export async function closeTunnel() {
  let closed = false
  for (const name of openTunnelNames()) {
    if (await closeClientTunnel(name)) closed = true
  }
  return { closed }
}
