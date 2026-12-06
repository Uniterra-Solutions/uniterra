/**
 * Drive `uniterra remote add --remember` with a terminal that is not a pipe.
 *
 * Run as a separate process so the stand-in credential store can be installed
 * through Node's module hook, which only works at startup. The hook redirects
 * the one module that would touch the owner's keychain, so this never reads or
 * writes a real secret.
 *
 * Nothing here belongs to the product: it is the terminal a person has, faked
 * only in the one way that matters — `isTTY` true and the typed text delivered
 * when the prompt asks for it.
 */

import './credential-hook.mjs';

const home = process.env.REMEMBER_HOME;
const typed = process.env.REMEMBER_TYPED ?? '';

const listeners = [];
const terminal = {
  isTTY: true,
  setRawMode: () => {},
  resume: () => {},
  pause: () => {},
  setEncoding: () => {},
  on: (event, listener) => {
    if (event !== 'data') return;
    listeners.push(listener);
    // The prompt has asked for input by the time a listener is attached.
    setImmediate(() => {
      for (const one of listeners) one(`${typed}\r`);
    });
  },
  removeListener: () => {},
};

const { commandRemote } = await import('../../../../bin/lib/remote/index.mjs');
const status = await commandRemote(
  [
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'password',
    '--remember',
  ],
  { home, stdin: terminal },
);
process.exit(status);
