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
 * decides is the play and is written once, in the core's
 * `bin/lib/remote/credential.mjs`; this file brings only the store, and the
 * core's one door (`bin/lib/remote/transport.mjs`) assembles the two. The
 * decision is reached through the door and never by importing that path: a
 * bundle that reaches into `bin/` is a bundle that cannot start on a machine
 * that did not ship the CLI's source. There is no fallback: a component that
 * quietly substituted its own behaviour would be a second answer to a question
 * already answered, and the two would drift.
 *
 * The decision is not therefore the bundle's to change: it is the play. A second
 * transport replacing this one brings a different store, not different rules.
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
