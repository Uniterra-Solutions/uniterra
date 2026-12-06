/**
 * The transport a caller is handed: four domains, and nothing else.
 *
 * Answering "does the remote feature still exist without this file?" — yes: the
 * record, the key list, the sentences and the credential decisions are the
 * core's, and this file only gathers what the core's commands ask to do. It
 * exists so that the shape a caller is handed is written down in one place, in
 * this bundle, rather than being whatever happens to be exported today.
 *
 * The shape is the port `bin/lib/remote/transport.mjs` names, and the two must
 * agree key for key: the core asks for these four domains and the methods under
 * them, and a bundle that grew a fifth domain would be offering something no
 * caller asked for. `bin/lib/remote.test.mjs` compares the two shapes without
 * launching this bundle, and refuses a core that has grown a fifth domain or a
 * bundle that has grown one.
 *
 *   test        contact a machine without opening a tunnel
 *   tunnel      open a tunnel that is proved to carry something, and close it
 *   backend     ask the far end to start, and read what it answered
 *   credential  the secret a connection needs, decided by the core and kept by
 *               this system's store
 *
 * Replacing SSH with another transport (WireGuard, an HTTP tunnel, a serial
 * line) replaces this file's contents and `tunnel.js`, `gate.js` and the `ssh2`
 * dependency. The core's commands, its sentences and the shapes they answer in
 * do not change.
 */

import { closeTunnel, connectTunnel, testConnection } from './commands.js';
import { credentialAccess } from './credentials.js';
import {
  execRemote,
  readRemoteState,
  requestRemoteStart,
  verifyPortAgreement,
} from './remote-lifecycle.js';

/** The transport this bundle offers the core's one door. */
export const remoteTransport = Object.freeze({
  test: Object.freeze({
    connection: testConnection,
  }),
  tunnel: Object.freeze({
    open: connectTunnel,
    close: closeTunnel,
  }),
  backend: Object.freeze({
    request: requestRemoteStart,
    read: readRemoteState,
    verify: verifyPortAgreement,
    exec: execRemote,
  }),
  credential: Object.freeze({
    resolve: credentialAccess.resolve,
    typedSecretFor: credentialAccess.typedSecretFor,
    readStored: credentialAccess.readStored,
    deleteStored: credentialAccess.deleteStored,
    storeStored: credentialAccess.storeStored,
    nameOf: credentialAccess.nameOf,
  }),
});
