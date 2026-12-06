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
 * decides is the core's, in `bin/lib/remote/credential.mjs`. There is no
 * fallback: a component that quietly substituted its own behaviour would be a
 * second answer to a question the core already answered, and the two would drift.
 */

import { assembleCredentialAccess } from '../../../bin/lib/remote/credential.mjs';
import { deleteCredential, readCredential, storeCredential } from './credential-store.js';

/** The core's decision, carried out by this system's store. */
export const credentialAccess = assembleCredentialAccess({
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
