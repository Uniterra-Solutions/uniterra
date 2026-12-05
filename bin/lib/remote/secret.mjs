/**
 * Asking a person for a secret, and never putting it anywhere it can be read
 * back from.
 *
 * Answering "does the remote feature still exist without this file?" — yes, and
 * a person typing a password into a terminal is the only thing that stops. What
 * is here is the terminal: one question, not echoed, and the typed answer handed
 * to the caller. Where the answer goes after that — into a connection, or into a
 * credential store the person asked for — is decided elsewhere.
 *
 * A secret is never an argument: a command line is readable by every process on
 * the machine through `ps`. It is typed where it is not echoed, and it is handed
 * back to the caller only.
 *
 * The input is a parameter rather than `process.stdin` so that the one path
 * which stores a remembered secret can be exercised with a terminal that is not
 * this process's. Without that, the whole storage path would be reachable only
 * by a person watching, and nothing would hold it.
 */

/**
 * Read one secret from the terminal.
 * @param prompt - what to ask for.
 * @param input - where to read it from; this process's own by default.
 * @returns the secret, or undefined when there is no terminal to ask at.
 */
export function askSecret(prompt, input = process.stdin) {
  return new Promise((resolve) => {
    if (!input.isTTY) {
      resolve(undefined);
      return;
    }
    const stdin = input;
    let typed = '';
    process.stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const finish = (value) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      process.stderr.write('\n');
      resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') {
          finish(typed === '' ? undefined : typed);
          return;
        }
        if (character === '\u0003') {
          finish(undefined);
          return;
        }
        if (character === '\u007f' || character === '\b') {
          typed = typed.slice(0, -1);
          continue;
        }
        typed += character;
      }
    };
    stdin.on('data', onData);
  });
}
