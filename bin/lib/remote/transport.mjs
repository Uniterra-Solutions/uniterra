/**
 * The one place the remote commands look for the component that reaches a
 * machine.
 *
 * Answering "does the remote feature still exist without this file?" — the
 * product would, and this file is what makes that true: it is the only door.
 * Every command that needs to reach a machine asks this file, never a module
 * path, so a profile installed without the remote member answers
 * `remote-plugin-missing` in the same words on every path instead of failing at
 * import time in one place and at use time in another.
 *
 * There used to be four places in the command module that each spelled out
 * `loadTransportFrom('../../packages/uniterra-remote/src/…')` — three for the
 * credential store and one for the transport — plus one static import that went
 * straight through the bundle boundary. Each new thing the feature needed was
 * another hand reaching through the wall, and the wall is not a thing you can
 * see from inside the core: nothing stopped the fifth.
 *
 * There is now one door, and it has three domains, because a new capability
 * has exactly three honest places to go:
 *
 *   1. It is a question the core answers — put it beside the core's own modules
 *      (`bin/lib/remote/`), with no door at all.
 *   2. It is part of reaching a machine — it joins one of the three domains
 *      below. A fourth domain is a new question the core is asking a
 *      transport, and it is written here, once, where the whole interface is
 *      visible.
 *   3. It replaces the transport entirely — it is a different bundle exporting
 *      the same shape, and this file is the only thing that changes address.
 *
 * What it cannot be any more is a fifth place in a command that imports another
 * file of the bundle directly. `bin/lib/remote.test.mjs` reads this directory's
 * source and refuses exactly that, so the rule is enforced where it would be
 * broken rather than left to memory.
 *
 * The domains are deliberately narrow. Nothing is reserved for a feature that
 * does not exist: a jump host or a host-key confirmation dialog would have to
 * come in through one of these three and be argued for, which is the moment
 * someone has to say which question it really is.
 *
 * There were four. `backend` — `request`, `read`, `verify`, `exec` — was
 * declared for a command to ask a transport to start or interrogate the far
 * machine, and no command ever did: starting the far end is a step inside
 * `connectTunnel`, and the only two callers of those four functions are the
 * bundle's own `commands.js` and its tests. A domain nobody asks is not a
 * narrower interface, it is a wider one that nobody noticed, so it was removed
 * rather than kept for a caller that might arrive.
 */

import { assembleCredentialAccess } from './credential.mjs';

/**
 * The bundle entry, relative to this file.
 *
 * One address, written once. A second transport (or the same one moved) changes
 * this line and nothing else, which is what "the door has one keyhole" means in
 * practice.
 */
export const TRANSPORT_ENTRY = '../../../packages/uniterra-remote/src/transport.js';

/**
 * The three domains the remote commands may ask a transport for.
 *
 * This is the interface the *commands* see, in data. It is read by the test that
 * proves nothing else is reachable from the core, so the list cannot be updated
 * in one place and forgotten in the other.
 *
 * The `credential` domain is wider here than what a bundle hands over, and that
 * is the point of the door: a bundle brings a store (see `BUNDLE_INTERFACE`),
 * and the decisions that turn a store into the six questions a command asks are
 * the core's, assembled by `transport()` below. A bundle that shipped the
 * decisions too would be a second copy of the play.
 */
export const TRANSPORT_INTERFACE = {
  test: ['connection'],
  tunnel: ['open', 'close'],
  credential: ['resolve', 'typedSecretFor', 'readStored', 'deleteStored', 'storeStored', 'nameOf'],
};

/**
 * What a bundle has to hand over for the door to make `TRANSPORT_INTERFACE`.
 *
 * Only the store: the three operations that reach the system's keychain. The
 * contract test holds this against what `transport.js` actually offers, so a
 * bundle that grew a decision of its own — or one that stopped offering an
 * operation the core assembles with — fails here rather than at a connection.
 */
export const BUNDLE_INTERFACE = {
  test: ['connection'],
  tunnel: ['open', 'close'],
  credential: ['readCredential', 'storeCredential', 'deleteCredential'],
};

/**
 * Load a module, treating "not installed" as an ordinary state.
 *
 * Exported so a test can point at a path that does not exist and exercise the
 * same branch a profile without the remote member takes.
 *
 * @param specifier - the module to load.
 * @returns the module, or undefined when it is not installed.
 */
export async function loadModuleFrom(specifier) {
  try {
    return await import(specifier);
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') return undefined;
    throw error;
  }
}

/**
 * The transport the remote bundle provides, or undefined when it is not
 * installed.
 *
 * A missing bundle is an ordinary state, not a crash: the record, the key list,
 * the words and the command surface are the core's, and only reaching another
 * machine needs the bundle.
 *
 * @returns the transport, or undefined.
 */
export async function transport() {
  const loaded = await loadModuleFrom(TRANSPORT_ENTRY);
  const offered = loaded?.remoteTransport;
  if (offered === undefined) return undefined;
  // A bundle brings the store; the six questions a command asks are the core's
  // decisions assembled over it. This is the door doing the one thing that makes
  // it a door rather than a lookup.
  return {
    ...offered,
    credential: assembleCredentialAccess(offered.credential),
  };
}
