# uniterra-remote

Reaching another machine: the SSH tunnel, the far machine's backend life cycle,
and the credentials that authenticate to it.

- `src/tunnel.js` — the SSH client, the loopback listener, the backoff, and the
  classification of a client failure.
- `src/remote-lifecycle.js` — starting the far machine's backend (only when
  asked), and checking that the port it bound is the port that was requested.
- `src/credentials.js` — the operating system's credential store, with the
  secret on standard input and never in an argument.
- `src/commands.js` — what `uniterra remote` calls when it needs contact.

The core owns the record and the sentences (`packages/uniterra/src/remote-record.js`
and `remote-messages.js`); this package owns the contact.
