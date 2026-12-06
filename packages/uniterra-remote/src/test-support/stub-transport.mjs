/**
 * A stand-in for the remote component's transport, for one test at a time.
 *
 * The component reaches a machine over SSH, and a test cannot, must not, and
 * does not need to: what the core does with a transport's answer is what these
 * tests are about, not whether `ssh2` can speak to a far machine. So the answer
 * is this file's, and it is read from `UNITERRA_TEST_TRANSPORT_OUTCOME`.
 *
 * It is reached through a resolution hook (`stub-transport-hook.mjs`) that
 * redirects the component's real `transport.js`, so the product carries no
 * branch for a test: the CLI's own import of the door is what gets answered.
 *
 * The shape is the four domains the door declares, key for key. A stand-in that
 * offered a fifth domain would pass a test the real bundle should fail.
 */

import { appendFileSync } from 'node:fs';

/**
 * The answer the caller is given.
 * @returns the outcome the test set.
 */
function outcome() {
  const raw = process.env.UNITERRA_TEST_TRANSPORT_OUTCOME;
  if (typeof raw !== 'string' || raw === '') {
    throw new Error('the test transport was reached without UNITERRA_TEST_TRANSPORT_OUTCOME set');
  }
  return JSON.parse(raw);
}

/**
 * Note one call, so a test can see what the core asked the transport for.
 * @param call - the method's name.
 */
function record(call) {
  const file = process.env.UNITERRA_TEST_TRANSPORT_LOG;
  if (typeof file === 'string' && file !== '') appendFileSync(file, `${call}\n`);
}

/**
 * Present the host key to the verifier the core handed in.
 *
 * This is the one thing the stand-in must not skip. A real transport asks
 * `hostVerifier` about the key the far machine presented and refuses the
 * connection when the answer is no; a stand-in that answered success without
 * asking would make every host-key test pass by not testing anything. So the key
 * is derived from the fingerprint in the outcome, and the verifier decides what
 * happens — exactly as `tunnel.js` lets it.
 *
 * @param request - what the core asked for.
 * @param answer - the outcome the test set.
 * @returns the outcome, or the refusal the verifier made.
 */
function accepted(request, answer) {
  // A transport's `test` reports the key under `facts`; a `tunnel` reports it at
  // the top level — the two shapes `commands.js` already answers in.
  const fingerprint = answer?.facts?.fingerprint ?? answer?.fingerprint;
  if (typeof fingerprint !== 'string') return answer;
  // The core compares the key the transport reports against the record, so the
  // stand-in behaves the way a real transport does with a key that is not the
  // recorded one: it does not establish the session at all, and says so with the
  // words a refused handshake carries. Returning the answer as if the key had
  // been accepted would make an interception look like a connection.
  const pinned = request?.entry?.hostKeyFingerprint;
  if (typeof pinned === 'string' && pinned !== '' && pinned !== fingerprint) {
    return { ok: false, reason: 'host-unreachable', facts: {} };
  }
  return answer;
}

/** The transport the core is handed in place of the SSH one. */
export const remoteTransport = Object.freeze({
  test: Object.freeze({
    connection: async (request) => {
      record('test');
      return accepted(request, outcome());
    },
  }),
  tunnel: Object.freeze({
    open: async (request) => {
      record('open');
      return accepted(request, outcome());
    },
    close: async () => {
      record('close');
      return { closed: true };
    },
  }),
  backend: Object.freeze({
    request: async () => ({ ok: false }),
    read: async () => ({ kind: 'down' }),
    verify: () => ({ agree: false }),
    exec: async () => ({ ok: false }),
  }),
  credential: Object.freeze({
    resolve: async () => undefined,
    typedSecretFor: async () => ({}),
    readStored: async () => undefined,
    deleteStored: async () => ({ ok: true, deleted: false }),
    storeStored: async () => ({ ok: true }),
    nameOf: (name) => `uniterra-remote-${name}`,
  }),
});
