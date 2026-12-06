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
    // A profile without the remote member has no credential rules at all: the
    // rule that decides which secret an attempt gets lives with the feature, and
    // the feature is the component. There is no second copy here to fall back to
    // — a copy is what made this file import the bundle and made a bundle
    // installed without the CLI's source unable to start.
    //
    // What survives without the component is the answer a person feels: no
    // store, so a password is asked at every connection and never remembered.
    // A program listening on `--json` is still never prompted.
    if (wantsJson(args)) return {};
    const secret = await askSecret('Password: ', input);
    return secret === undefined ? {} : { password: secret };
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
