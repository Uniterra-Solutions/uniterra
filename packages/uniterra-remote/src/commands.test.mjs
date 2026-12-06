/**
 * What a connection must prove before it may be called ready.
 *
 * A tunnel the far machine refuses still listens locally: the local port accepts
 * a connection and then yields nothing, because the forward opens lazily on the
 * first byte. So "the port is listening" is not evidence of a working connection,
 * and the sixth step — one real request through the tunnel — is the only thing
 * that separates "connected" from "connected to nothing".
 *
 * That step is what these tests hold. Without them the probe can be deleted and
 * every test still passes, which is exactly what happened once: the code was
 * right, and nothing was watching it.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { closeTunnel, connectTunnel } from './commands.js';

/** The connection these tests pretend to open. */
const ENTRY = {
  name: 'workshop',
  host: 'w.example',
  port: 22,
  user: 'op',
  auth: { kind: 'agent', keyPath: null, credentialRef: null },
  localPort: 51_000,
  remotePort: 52_304,
  remoteHome: '~/.uniterra',
  hostKeyFingerprint: null,
};

/**
 * A stand-in for everything a connection touches, which records what happened.
 * @param options.health - how the probe answers: 'ok' or 'fails'.
 * @returns the steps, the client, the server and the record of calls.
 */
function standIns({ health = 'ok' } = {}) {
  const log = [];
  const client = {
    ended: false,
    end() {
      this.ended = true;
      log.push('client.end');
    },
  };
  const server = {
    closed: false,
    close(callback) {
      this.closed = true;
      log.push('server.close');
      callback?.();
    },
  };
  const remembered = [];
  const steps = {
    resolveCredential: async () => {
      log.push('resolveCredential');
      return undefined;
    },
    openClient: async () => {
      log.push('openClient');
      return client;
    },
    requestRemoteStart: async () => {
      log.push('requestRemoteStart');
      return { ok: true, state: { origin: 'http://127.0.0.1:52304' } };
    },
    verifyPortAgreement: ({ origin, remotePort }) => {
      log.push('verifyPortAgreement');
      const actual = Number(new URL(origin).port);
      return { agree: actual === remotePort, actual, expected: remotePort };
    },
    listenOn: async () => {
      log.push('listenOn');
      return server;
    },
    probeThroughTunnel: async () => {
      log.push('probeThroughTunnel');
      if (health === 'fails') throw new Error('the far end answered nothing');
      return { ok: true, origin: 'http://127.0.0.1:52304' };
    },
    rememberTunnel: (name, tunnel) => {
      log.push(`rememberTunnel:${name}`);
      remembered.push(tunnel);
    },
  };
  return { steps, client, server, remembered, log };
}

test('a tunnel that carries nothing is not a connection: the health failure closes both ends', async () => {
  const { steps, client, server, remembered, log } = standIns({ health: 'fails' });

  const outcome = await connectTunnel({ entry: ENTRY, approveRemoteStart: true, steps });

  // The promise being held: a refused forward is not reported as success.
  assert.equal(outcome.ok, false, 'a tunnel that carries nothing was reported as ready');
  assert.equal(outcome.reason, 'remote-backend-down');
  assert.equal(outcome.facts.probed, false);
  assert.equal(outcome.url, undefined, 'a failed connection must name no address to open');
  // Both ends are released: the local port and the SSH session.
  assert.equal(server.closed, true, 'the local server was left holding a port');
  assert.equal(client.ended, true, 'the SSH session was left open');
  // And nothing was registered as a tunnel, so `disconnect` cannot find a
  // connection that never worked.
  assert.deepEqual(remembered, []);
  // The order is what proves the closure happened as part of the failure, not
  // because some other path ran afterwards.
  assert.deepEqual(log, [
    'resolveCredential',
    'openClient',
    'requestRemoteStart',
    'verifyPortAgreement',
    'listenOn',
    'probeThroughTunnel',
    'server.close',
    'client.end',
  ]);
});

test('a tunnel that answers is a connection, and is remembered so it can be closed', async () => {
  const { steps, client, server, remembered, log } = standIns({ health: 'ok' });

  const outcome = await connectTunnel({ entry: ENTRY, approveRemoteStart: true, steps });

  assert.equal(outcome.ok, true);
  assert.equal(outcome.url, 'http://127.0.0.1:51000/');
  // The probe's answer is carried back rather than discarded: it is what the
  // caller reports as the far end's health.
  assert.deepEqual(outcome.health, { ok: true, origin: 'http://127.0.0.1:52304' });
  assert.equal(remembered.length, 1);
  assert.equal(remembered[0].server, server);
  assert.equal(remembered[0].client, client);
  assert.equal(server.closed, false);
  assert.equal(client.ended, false);
  assert.equal(log.at(-1), 'rememberTunnel:workshop');
});

test('a health failure is not turned into an ordinary "host unreachable"', async () => {
  // The far end answered the SSH handshake and refused to carry anything. That
  // is a different situation from a machine that cannot be reached, and the
  // reason a person reads has to be the one that matches.
  const { steps } = standIns({ health: 'fails' });
  const outcome = await connectTunnel({ entry: ENTRY, approveRemoteStart: true, steps });
  assert.notEqual(outcome.reason, 'host-unreachable');
  assert.equal(outcome.reason, 'remote-backend-down');
});

test('the real probe is used when no step is replaced', async () => {
  // The six steps are grouped so a test can replace one, but the default must
  // still be the real connection path: a seam that quietly changed what
  // production does would make every test above prove the stand-in.
  const { steps } = standIns();
  // With no health URL serving this port, the real probe must fail rather than
  // succeed, which is what proves it is the real one being called. The refusal
  // leaves nothing behind, so no tunnel is registered for `closeTunnel`.
  const outcome = await connectTunnel({
    entry: ENTRY,
    approveRemoteStart: true,
    steps: { ...steps, probeThroughTunnel: undefined },
  });
  assert.equal(outcome.ok, false);
  assert.equal(typeof outcome.reason, 'string', 'a refusal must name its reason');
  assert.deepEqual(await closeTunnel(), { closed: false });
});
