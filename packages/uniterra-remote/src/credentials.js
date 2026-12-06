/**
 * The secret a recorded connection needs, decided here, kept by
 * `credential-store.js`.
 *
 * Answering "does the remote feature still exist without this file?" — yes, in
 * exactly one place: a connection that references a credential could no longer
 * be handed one. The feature would still exist (a key held by the agent needs no
 * credential at all), but a person who asked for a password to be remembered
 * would be answered with a stub that invents "no secret stored", which is the
 * one answer that is false rather than unhelpful.
 *
 * So this file exists only to be the wired-in answer to that question. What it
 * decides is the play and is written once, in `credential.js` beside this file,
 * because the core reaches the decisions only through the door in
 * `bin/lib/remote/transport.mjs` and never by path. There is no fallback: a
 * component that quietly substituted its own behaviour would be a second answer
 * to a question already answered, and the two would drift.
 *
 * The decision module lives in this bundle and is not therefore the bundle's to
 * change: it is the play. A second transport replacing this one has to carry the
 * same decisions, not write new ones, which is why the core's tests reach it
 * through the door rather than beside it.
 */

import { deleteCredential, readCredential, storeCredential } from './credential-store.js';

/**
 * The three operations this system's store offers the core.
 *
 * The core assembles them with its own decision (`bin/lib/remote/credential.mjs`)
 * to make the access a command asks for. Only the store is exported: the rule
 * that decides which secret an attempt gets is the feature's, and it lives in
 * the core, so a copy here would be a second answer to the same question.
 */
export const credentialStore = Object.freeze({
  readCredential,
  storeCredential,
  deleteCredential,
});

/**
 * The secret a recorded connection needs, if it needs one.
 *
 * `supplied` is what the person typed for this one attempt. It is used and then
 * forgotten: a secret typed for one connection is not written anywhere unless
 * the person separately asked for it to be kept, and "not remembered" has to
 * mean nothing is stored rather than something hidden.
 *
 * @param options.entry - the recorded connection.
 * @param options.supplied - a secret typed for this attempt, if one was.
 * @returns the secret, or undefined when none is stored or needed.
 */
export async function resolveCredential({ entry, supplied }) {
  return await credentialAccess.resolve({ entry, supplied });
}
