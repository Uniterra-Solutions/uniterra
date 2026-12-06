/**
 * The one thing asked of a key before it is offered to a machine.
 *
 * A key protected by a passphrase cannot be read without it, and `ssh2` refuses
 * such a key locally — before any socket is opened. That refusal is the only
 * place the product can tell "you have not typed the passphrase" from "that is
 * not the passphrase", and it is the only reason the two sentences the product
 * promises (F4 and F5) can be said truthfully at all.
 *
 * The trap this file exists for: `parseKey` does not throw. It RESOLVES with an
 * `Error` value, so a check written as
 *
 *     try { utils.parseKey(text, passphrase) } catch { ... }
 *
 * catches nothing, reports every key as fine, and sends a person with a
 * protected key into a connection failure that names no cause. Measured
 * (2026-12-06, ssh2 1.17.0): five different key inputs, five resolutions, no
 * throws. So the answer is read from what came back instead.
 *
 * What this file deliberately does NOT do is judge a password. Measured against
 * a real sshd, no reading of the protocol tells a wrong password from a refused
 * key: every password request gets the same reply whether or not the password is
 * right, and the server's log (`Failed password`) is the only record of the
 * difference — and it stays on the far machine. So the password sentence stays
 * unreachable, and `auth-rejected` says the true thing instead. See
 * `.plan/06-12-2026/ssh-remote/VERIFICATION.md`.
 */

/** The only key problems that name a passphrase. Another one is a different failure. */
const PASSPHRASE_PROBLEMS = {
  'Encrypted private OpenSSH key detected, but no passphrase given': 'passphrase-required',
  'OpenSSH key integrity check failed -- bad passphrase?': 'passphrase-invalid',
};

/**
 * What `ssh2` answered when asked to parse a private key.
 *
 * `ssh2` does not throw here. It RESOLVES with an `Error` value, so a caller
 * that wraps the call in `try`/`catch` catches nothing at all — measured, and
 * the trap this function exists to keep out of the callers.
 *
 * @param options.openKey - the transport's `openKey`, resolving the parsed key
 *   or an `Error` describing what was wrong with it.
 * @param options.keyPath - the key file, already resolved.
 * @param options.passphrase - the passphrase the user supplied, if any.
 * @returns what was learned about the key.
 */
export async function inspectKey({ openKey, keyPath, passphrase }) {
  if (typeof keyPath !== 'string' || keyPath === '') return { kind: 'usable' };
  let key;
  try {
    key = await openKey({ path: keyPath, passphrase });
  } catch {
    // A key file that cannot be opened at all (missing, unreadable) is not a
    // passphrase problem, and saying it is would send the person to type a
    // secret that changes nothing.
    return { kind: 'usable' };
  }
  if (!(key instanceof Error)) return { kind: 'usable' };
  const named = PASSPHRASE_PROBLEMS[key.message];
  if (named !== undefined) return { kind: 'passphrase', reason: named };
  // Any other parse failure is a key problem this cannot name. It is left to
  // the connection, whose sentence may fit better than a guess here.
  return { kind: 'usable' };
}
