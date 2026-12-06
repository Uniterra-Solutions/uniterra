/**
 * The transport a caller is handed: three domains, and nothing else.
 *
 * Answering "does the remote feature still exist without this file?" — yes: the
 * record, the key list, the sentences and the credential decisions are the
 * core's, and this file only gathers what the core's commands ask to do. It
 * exists so that the shape a caller is handed is written down in one place, in
 * this bundle, rather than being whatever happens to be exported today.
 *
 * The shape is the port `bin/lib/remote/transport.mjs` names, and the two must
 * agree key for key: the core asks for these three domains and the methods
 * under them, and a bundle that grew a fourth domain would be offering
 * something no caller asked for. `bin/lib/remote.test.mjs` compares the two
 * shapes without launching this bundle, and refuses a core that has grown a
 * fourth domain or a bundle that has grown one.
 *
 *   test        contact a machine without opening a tunnel
 *   tunnel      open a tunnel that is proved to carry something, and close it
 *   credential  the secret a connection needs, decided by the core and kept by
 *               this system's store
 *
 * There is no `backend` domain. Asking the far end to start, reading what it
 * answered and checking the port it bound are steps of opening a tunnel, and
 * this bundle calls them itself; nothing outside it ever asked for them off
 * this shape, so offering them here was an interface wider than its callers.
 *
 * Replacing SSH with another transport (WireGuard, an HTTP tunnel, a serial
 * line) replaces this file's contents and `tunnel.js`, `gate.js` and the `ssh2`
 * dependency. The core's commands, its sentences and the shapes they answer in
 * do not change.
 */

import { closeTunnel, connectTunnel, testConnection } from './commands.js';
import { credentialStore } from './credentials.js';

/**
 * The transport this bundle offers the core's one door.
 *
 * `credential` carries the store rather than an assembled access: the decision
 * that decides which secret an attempt gets belongs to the feature and lives in
 * the core (`bin/lib/remote/credential.mjs`), which assembles it with this
 * store. A bundle that assembled its own copy would hold a second answer.
 */
export const remoteTransport = Object.freeze({
  test: Object.freeze({
    connection: testConnection,
  }),
  tunnel: Object.freeze({
    open: connectTunnel,
    close: closeTunnel,
  }),
  credential: credentialStore,
});
