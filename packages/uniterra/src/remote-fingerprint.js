/**
 * The one way this product writes a key fingerprint.
 *
 * Answering "does the remote feature still exist without this file?" — no. The
 * feature's whole premise is that the key a person picks here is the key the far
 * machine shows them, and that premise is a comparison of two strings. This file
 * is the definition of the string.
 *
 * There used to be two definitions — one beside the list of this computer's keys,
 * one beside the host-key decision — written identically and each maintained on
 * its own. Two definitions of the one string the feature is built on is how a
 * product tells a person their own key has changed when it has not. There is now
 * one, and both sides read it.
 *
 * The form is `SHA256:` plus base64 with the padding removed, over the key's own
 * wire bytes, which is what `ssh-keygen -l` prints. Anything else cannot be
 * compared against what the far machine displays.
 */

import { createHash } from 'node:crypto';

/**
 * The fingerprint of a key's public bytes, in the form `ssh-keygen -l` prints.
 *
 * @param publicBytes - the key's wire-format public blob.
 * @returns the fingerprint.
 */
export function fingerprintOf(publicBytes) {
  return `SHA256:${createHash('sha256').update(publicBytes).digest('base64').replace(/=+$/u, '')}`;
}
