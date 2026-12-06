/**
 * Reaching another machine's gateway through an SSH tunnel.
 *
 * The desktop is built so it cannot talk to a remote address: it refuses
 * anything that is not this computer's own loopback, because a remote address is
 * a trust decision the shell has not been given. That check is not weakened
 * here. Instead the far end is made to LOOK local: a tunnel listens on this
 * computer's loopback, and everything past it travels inside an authenticated,
 * encrypted SSH session and terminates at the far machine's own loopback.
 *
 * Two facts measured on a real sshd shape this file, and both are the reason the
 * code asks for proof rather than trusting a port number:
 *
 *   A refused forward still listens locally. The local port accepts a
 *   connection and then yields nothing, because the forward is opened lazily
 *   when the first byte is written. So "the port is listening" proves nothing,
 *   and a connection is ready only once a real request has made the round trip.
 *
 *   Both ends are fixed. The local port is stored and reused; the far port is
 *   stored too. A port already in use is a refusal, never a quiet move to
 *   another one, because a port that changes is the address drift the fixed
 *   ports exist to prevent.
 *
 * The token the far gateway issues changes every time it starts, so nothing here
 * caches a URL: every connection asks the far end for the current one.
 *
 * One thing about keys decides whether a person is told what to do, and it is a
 * property of `ssh2` rather than of SSH: `parseKey` never throws. It RESOLVES
 * with an `Error` value, so a passphrase check written as `try`/`catch` catches
 * nothing and silently passes every key. The answer is therefore read before any
 * connection is made, by looking at what came back — see `gate.js`.
 *
 * A password is not guessed at here. Measured against a real sshd, nothing the
 * client can observe separates a wrong password from a refused key; see the
 * plan's VERIFICATION.md.
 */

import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import ssh2, { Client } from 'ssh2';

// `utils` is only on ssh2's CommonJS surface; the ESM wrapper does not re-export
// it, so it is taken from the default export rather than named.
const { utils } = ssh2;

import { inspectKey } from './gate.js';

/** How long a connection may take to authenticate, in ms. */
const READY_TIMEOUT_MS = 15_000;

/** How often a live tunnel proves the far end still answers, in ms. */
const KEEPALIVE_INTERVAL_MS = 15_000;

/** How many unanswered keepalives end a tunnel. */
const KEEPALIVE_COUNT_MAX = 3;

/** How long a request through a fresh tunnel may take, in ms. */
const PROBE_TIMEOUT_MS = 10_000;

/**
 * The tunnels this process owns, by connection name.
 * The CLI owns every tunnel; the desktop never builds one (issue #75).
 * @type {Map<string, { server: import('node:net').Server, client: Client, entry: object }>}
 */
const tunnels = new Map();

/**
 * Expand a leading `~` in a recorded path against the user's own directory.
 * @param path - the recorded path.
 * @returns the usable path.
 */
export function expandTilde(path) {
  if (typeof path !== 'string' || path === '') return path;
  if (path === '~') return homedir();
  if (path.startsWith('~/')) return join(homedir(), path.slice(2));
  return path;
}

/**
 * Read a private key the way the connection will read it.
 *
 * The passphrase reaches `parseKey` and nowhere else: no file is written, and
 * the parsed key is not kept, so the secret does not outlive this call.
 *
 * @param options.path - the key file.
 * @param options.passphrase - the passphrase the user supplied, if any.
 * @returns the parsed key, or an `Error` describing what was wrong with it.
 */
async function openKey({ path, passphrase }) {
  const text = readFileSync(path);
  return await utils.parseKey(text, passphrase);
}

/**
 * The connection settings one recorded machine contributes to a client.
 *
 * A credential is read from the system credential store by the caller and
 * passed in, never read from disk here: the record holds a name, not a secret.
 *
 * @param options.entry - the recorded connection.
 * @param options.password - a password or passphrase the caller already resolved.
 * @param options.hostVerifier - decides whether the far machine's key is trusted.
 * @param options.agentSocket - where the agent listens, supplied by the caller.
 * @returns the settings `ssh2`'s `connect` takes.
 */
export function connectSettings({ entry, password, hostVerifier, agentSocket }) {
  const settings = {
    host: entry.host,
    port: entry.port,
    username: entry.user,
    readyTimeout: READY_TIMEOUT_MS,
    keepaliveInterval: KEEPALIVE_INTERVAL_MS,
    keepaliveCountMax: KEEPALIVE_COUNT_MAX,
  };
  if (entry.auth.kind === 'key') {
    if (entry.auth.keyPath !== null)
      settings.privateKey = readFileSync(expandTilde(entry.auth.keyPath));
    if (password !== undefined) settings.passphrase = password;
  }
  if (entry.auth.kind === 'password' && password !== undefined) settings.password = password;
  // The socket is passed in rather than read from the ambient environment: the
  // environment bundle is the only code that reads it (REQ-A-C-1), and a bundle
  // that assembled its own would be a second owner of the environment.
  if (entry.auth.kind === 'agent' && agentSocket !== undefined) settings.agent = agentSocket;
  if (hostVerifier !== undefined) settings.hostVerifier = hostVerifier;
  return settings;
}

/**
 * Classify a client failure into one of the shared reasons.
 *
 * What is knowable and what is not are different here, and the difference
 * matters: a socket-level code is exact, while an authentication failure is a
 * single indistinguishable message by SSH's own design. This function returns
 * the best-supported reason, and `ambiguous` says when the answer rests on a
 * guess so the caller can say both possibilities rather than one wrong one.
 *
 * @param error - the error `ssh2` reported.
 * @returns the reason and whether it is a guess between distinct cases.
 */
export function classifyClientError(error) {
  const code = error?.code;
  if (
    code === 'ECONNREFUSED' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === 'ETIMEDOUT'
  ) {
    return { reason: 'host-unreachable', ambiguous: false };
  }
  if (code === 'ENOTFOUND') return { reason: 'host-unreachable', ambiguous: false };
  if (error?.level === 'client-authentication') {
    // The far machine answers "all methods failed" for a wrong user AND for a
    // rejected key, deliberately, so the answer cannot be used to find out
    // which user names exist. Measured on a real sshd: `code` is `undefined`,
    // and `methodsLeft` / `partialSuccess` are both `null` in either case.
    //
    // So the reason says exactly that. Reporting `key-rejected` here would
    // name one of the two causes when the product cannot tell them apart, and
    // a person sent to fix the wrong one has been sent to waste their time.
    return { reason: 'auth-rejected', ambiguous: true };
  }
  if (error?.level === 'client-timeout') return { reason: 'host-unreachable', ambiguous: false };
  // Everything below is a failure this function cannot explain. Reporting it as
  // "the host cannot be reached" would be a confident claim about a machine
  // that may be perfectly reachable — a missing key file, an unreadable
  // private key and an empty error all land here, and none of them is a network
  // problem. So the reason says what is actually known ("this did not work, and
  // the cause is not one this can name") and `ambiguous` says the cause is not
  // settled, which stops the caller from printing a sentence that guesses.
  return { reason: 'connection-failed', ambiguous: true, detail: error?.message ?? undefined };
}

/**
 * Open a tunnel from this computer's loopback to the far machine's gateway.
 *
 * The passphrase is checked before a connection is made, because a key that
 * cannot be read never reaches the network: `ssh2` refuses it locally, and
 * saying so now is the difference between "type the passphrase" and "something
 * went wrong, and this version cannot say what".
 *
 * @param options.entry - the recorded connection.
 * @param options.password - a resolved password or passphrase, if one is needed.
 * @param options.hostVerifier - decides whether the far machine's key is trusted.
 * @param options.agentSocket - where the agent listens, supplied by the caller.
 * @returns the connected client.
 * @throws when authentication fails, with `reason` and `ambiguous` attached.
 */
export async function openClient({ entry, password, hostVerifier, agentSocket }) {
  if (entry.auth.kind === 'key' && entry.auth.keyPath !== null) {
    const keyPath = expandTilde(entry.auth.keyPath);
    const inspection = await inspectKey({ openKey, keyPath, passphrase: password });
    if (inspection.kind === 'passphrase') {
      throw Object.assign(new Error(inspection.reason), {
        reason: inspection.reason,
        ambiguous: false,
        keyProblem: true,
      });
    }
  }

  return await new Promise((resolve, reject) => {
    const client = new Client();
    let settled = false;
    client.on('error', (error) => {
      if (settled) return;
      settled = true;
      const verdict = classifyClientError(error);
      const failure = new Error(error?.message ?? String(error));
      failure.reason = verdict.reason;
      failure.ambiguous = verdict.ambiguous;
      failure.cause = error;
      reject(failure);
    });
    client.on('ready', () => {
      if (settled) return;
      settled = true;
      resolve(client);
    });
    try {
      client.connect(connectSettings({ entry, password, hostVerifier, agentSocket }));
    } catch (error) {
      if (settled) return;
      settled = true;
      reject(error);
    }
  });
}

/**
 * Listen on this computer's loopback for one connection and carry it to the far
 * machine's `remotePort`.
 *
 * The local port must already be free: this function never moves to another
 * port, because the stored port is the address the desktop will open.
 *
 * @param options.client - an authenticated client.
 * @param options.localPort - the stored local port.
 * @param options.remotePort - the stored far port.
 * @returns the listening server.
 * @throws when the local port cannot be held.
 */
export function listenOn(options) {
  const { client, localPort, remotePort } = options;
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => {
      client.forwardOut('127.0.0.1', 0, '127.0.0.1', remotePort, (error, stream) => {
        if (error) {
          // The far machine refused this one connection: close it rather than
          // leaving a socket that accepts bytes and answers nothing.
          socket.destroy();
          return;
        }
        socket.pipe(stream).pipe(socket);
        stream.on('error', () => socket.destroy());
        socket.on('error', () => stream.destroy());
      });
    });
    server.once('error', (error) => reject(Object.assign(error, { localPort })));
    server.listen(localPort, '127.0.0.1', () => resolve(server));
  });
}

/**
 * Ask the far end, through the tunnel, what it is serving.
 *
 * This is the only honest test that the tunnel works, because a refused forward
 * still listens locally and yields nothing. A request that comes back proves the
 * whole path: the local port, the encrypted session, the far port, the gateway.
 *
 * @param options.localPort - the tunnel's local port.
 * @returns the health body and the URL facts the gateway reported.
 * @throws when the far end does not answer in time.
 */
export async function probeThroughTunnel({ localPort }) {
  const response = await fetch(`http://127.0.0.1:${String(localPort)}/uniterra/gateway/health`, {
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`the far end answered ${String(response.status)}`);
  return await response.json();
}

/**
 * Close one tunnel, leaving the far machine's backend running.
 *
 * Disconnecting is about this computer's window, not the other machine's work:
 * the far gateway was started by that machine's own CLI and keeps running.
 *
 * @param name - the connection name.
 * @returns whether a tunnel was closed.
 */
export async function closeClientTunnel(name) {
  const tunnel = tunnels.get(name);
  if (tunnel === undefined) return false;
  tunnels.delete(name);
  await new Promise((resolve) => tunnel.server.close(resolve));
  try {
    tunnel.client.end();
  } catch {
    /* already gone */
  }
  return true;
}

/**
 * Remember a tunnel so `disconnect` can find it, replacing any earlier one for
 * the same machine.
 * @param name - the connection name.
 * @param tunnel - the pieces to keep.
 */
export function rememberTunnel(name, tunnel) {
  const previous = tunnels.get(name);
  if (previous !== undefined) {
    void closeClientTunnel(name);
  }
  tunnels.set(name, tunnel);
}

/**
 * The names this process currently holds tunnels for.
 * @returns the names.
 */
export function openTunnelNames() {
  return [...tunnels.keys()];
}

/**
 * How long between retries when a session drops, in milliseconds.
 *
 * The sequence is 1, 2, 4, 8, 16 seconds and then it stops: silence during a
 * retry is what makes a person believe the product has hung, and retrying
 * forever hides that it is not coming back.
 */
export const RETRY_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000];

/**
 * The delay before one retry.
 * @param attempt - which retry, counting from one.
 * @returns the delay in ms, or undefined when the attempts are over.
 */
export function retryDelayOf(attempt) {
  return RETRY_BACKOFF_MS[attempt - 1];
}
