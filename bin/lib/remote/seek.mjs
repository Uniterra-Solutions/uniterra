/**
 * What a connection is given beyond the record and the home.
 *
 * Answering "does the remote feature still exist without this file?" — yes, and
 * a person is asked for a password at every connection. This is the question of
 * which secret one attempt gets: what they typed, what was stored, or a prompt.
 * The rule is the core's (`credential.mjs`); what is decided here is only how to
 * reach it — through the one door when the component is installed, and over an
 * empty store when it is not.
 *
 * Both arms run the same rule. That is deliberate: a profile without the remote
 * member is the one where a person types a password every time, and it must still
 * be asked for, and never asked for when `--json` means a program is listening.
 */

import { hasFlag, wantsJson } from './arguments.mjs';
import { typedSecretFor } from './credential.mjs';
import { keyProtectionOf } from './keys.mjs';
import { expandKeyPath } from './machines.mjs';
import { askSecret } from './secret.mjs';
import { transport } from './transport.mjs';

/**
 * The one extra fact a connection is handed: a secret typed for this attempt.
 * @param args - the subcommand's arguments.
 * @param entry - the recorded connection.
 * @param input - where a person is typing.
 * @returns `{ password }` with the secret, or `{}` when nothing is needed.
 */
export async function reachFor(args, entry, input) {
  const component = await transport();
  const keyIsProtected = keyProtectionOf({ expandKeyPath });
  const decision = component?.credential;
  if (decision === undefined) {
    // No component means no store, which is the same answer as an empty store:
    // the rules still decide whether to ask, and nothing is ever stored.
    return await typedSecretFor({
      store: undefined,
      keyIsProtected,
      askSecret,
      args,
      entry,
      input,
      wantsJson,
      hasFlag,
    });
  }
  return await decision.typedSecretFor({
    keyIsProtected,
    askSecret,
    args,
    entry,
    input,
    wantsJson,
    hasFlag,
  });
}
