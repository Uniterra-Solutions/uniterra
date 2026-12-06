/**
 * The far machine's backend: who may start it, and what must be true before a
 * window is pointed at it.
 *
 * Three rules, none of them negotiable:
 *
 *   One "connect" is not a deployment. Starting something on another person's
 *   machine is a separate, explicit decision, so nothing runs there unless the
 *   caller asked for it by name.
 *
 *   The far machine's own CLI owns its backend. This process runs that machine's
 *   `uniterra start` over the SSH connection and then stops being involved; the
 *   process that results belongs to that machine, not to this one. That is why
 *   the evidence of ownership is that machine's own start record, not a parent
 *   process id — a detached backend on this computer has the same shape.
 *
 *   The two ports must agree. The stored far port is what was asked for; what the
 *   gateway actually bound is in its own record. If they differ, connecting
 *   anyway is how a person gets "it connected but I see nothing".
 *
 * Nothing here writes a file. The URL carries a token that changes on every
 * restart, so caching one would produce a window that fails on every reconnect
 * after the first restart; the token lives in memory for as long as the session
 * does and nowhere else.
 */

/** How long the far machine's start may take before it is given up on, in ms. */
const REMOTE_START_TIMEOUT_MS = 120_000;

/**
 * Run one command on the far machine and collect what it said.
 *
 * The environment is stated rather than inherited: sending this computer's
 * product home to the far shell would start the wrong installation there, and a
 * machine can carry more than one.
 *
 * @param options.client - an authenticated client.
 * @param options.command - the command to run.
 * @param options.timeoutMs - how long to wait.
 * @returns the status and the two output streams.
 */
export function execRemote({ client, command, timeoutMs = REMOTE_START_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    client.exec(command, { env: {} }, (error, stream) => {
      if (error) {
        const failure = new Error(error.message ?? String(error));
        failure.reason = 'remote-cli-failed';
        reject(failure);
        return;
      }
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        stream.close();
        reject(
          Object.assign(new Error('the far command did not finish in time'), {
            reason: 'remote-cli-failed',
          }),
        );
      }, timeoutMs);
      stream.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      stream.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      stream.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ status: code ?? 0, stdout, stderr });
      });
    });
  });
}

/**
 * The command that starts the far machine's backend.
 *
 * Two things are named explicitly rather than inherited from that shell:
 *
 *   The product directory, so the start lands in the installation the record is
 *   about. A machine can carry more than one, and starting the wrong one would
 *   put the backend on a port this record never asked for.
 *
 *   The CLI itself. An SSH command does not run the user's login shell, so
 *   `uniterra` on the PATH of an interactive session is very often NOT on the
 *   PATH here — measured on a real sshd, where a bare `uniterra` failed while the
 *   product was installed and working. The directories the product installs into
 *   are therefore searched, and the answer reports which of the two problems it
 *   was: not installed there, or installed but unable to run.
 *
 * @param options.remoteHome - the product directory on the far machine.
 * @param options.remotePort - the port to ask for.
 * @returns the shell command.
 */
export function remoteStartCommand({ remoteHome, remotePort }) {
  const home = typeof remoteHome === 'string' && remoteHome !== '' ? remoteHome : '~/.uniterra';
  const quotedHome = shellQuote(home);
  const quotedPort = String(remotePort);
  // The candidate list is ordered and each is tried once, so the same machine
  // always resolves to the same CLI.
  // One line, with each shell statement separated by `;`: a `for … do … done`
  // split across newlines is a parse error when the command is delivered as a
  // single argument, which is how it arrives here.
  //
  // The PATH is extended before searching, because an SSH command does not run a
  // login shell: measured here, the far PATH was `/usr/bin:/bin:/usr/sbin:/sbin`,
  // which carries neither `~/.local/bin` nor the homebrew directories where this
  // product and its node are actually installed. Searching without that would
  // report "not installed" on a machine where the product works in a terminal.
  return [
    'export PATH="$HOME/.local/bin:$HOME/.uniterra/bin:/opt/homebrew/bin:/usr/local/bin:$PATH";',
    `export DSH_HOME=${quotedHome};`,
    'for candidate in uniterra "$HOME/.uniterra/bin/uniterra" "$HOME/.local/bin/uniterra" "/opt/homebrew/bin/uniterra" "/usr/local/bin/uniterra"; do',
    'if command -v "$candidate" >/dev/null 2>&1;',
    `then exec "$candidate" start --port ${quotedPort}; fi;`,
    'done;',
    'echo "uniterra: no uniterra command is available on that machine" >&2;',
    'exit 127',
  ].join(' ');
}

/**
 * Quote a value for a shell, so a path with a space cannot become two words.
 * @param value - the value.
 * @returns the quoted text.
 */
function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'\\''`)}'`;
}

/**
 * The command that reads the far machine's start record.
 * @param options.remoteHome - the product directory on the far machine.
 * @returns the shell command.
 */
export function remoteStateCommand({ remoteHome }) {
  const home = typeof remoteHome === 'string' && remoteHome !== '' ? remoteHome : '~/.uniterra';
  return `cat ${shellQuote(home)}/gateway/state.json 2>/dev/null`;
}

/**
 * Ask the far machine whether its backend is running, and what it bound.
 *
 * @param options.client - an authenticated client.
 * @param options.remoteHome - the product directory on the far machine.
 * @returns what the far machine reported.
 */
export async function readRemoteState({ client, remoteHome }) {
  const result = await execRemote({
    client,
    command: remoteStateCommand({ remoteHome }),
    timeoutMs: 20_000,
  });
  if (result.status !== 0 || result.stdout.trim() === '') {
    return { kind: 'absent' };
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    return { kind: 'unreadable' };
  }
  if (typeof parsed?.origin !== 'string') return { kind: 'unreadable' };
  return { kind: 'running', state: parsed };
}

/**
 * Whether the port a gateway actually bound equals the one the record asked for.
 *
 * A mismatch is a configuration failure, not a connection failure, and saying so
 * is the difference between "try again" and "fix the setting".
 *
 * @param options.origin - the URL the gateway published.
 * @param options.remotePort - the port the record asked for.
 * @returns whether they agree, and both numbers.
 */
export function verifyPortAgreement({ origin, remotePort }) {
  let actual;
  try {
    actual = new URL(origin).port;
  } catch {
    return { agree: false, actual: null, expected: remotePort };
  }
  return {
    agree: String(actual) === String(remotePort),
    actual: Number(actual),
    expected: remotePort,
  };
}

/**
 * Start the far machine's backend, but only when the caller asked.
 *
 * Without an explicit approval this returns the reason to ask with and runs
 * nothing on the far machine. That is the whole point: the refusal happens before
 * any command is sent, so "the product did not start anything there" is a fact
 * about ordering rather than a promise about intentions.
 *
 * @param options.client - an authenticated client.
 * @param options.entry - the recorded connection.
 * @param options.approveRemoteStart - whether the caller approved starting it.
 * @returns the outcome.
 */
export async function requestRemoteStart({ client, entry, approveRemoteStart }) {
  if (!approveRemoteStart) {
    // Nothing has run on the far machine at this point, and nothing will.
    return { ok: false, kind: 'needs-approval', reason: 'remote-backend-down' };
  }
  const command = remoteStartCommand({
    remoteHome: entry.remoteHome,
    remotePort: entry.remotePort,
  });
  const result = await execRemote({ client, command });
  if (result.status !== 0) {
    // 127 is this command's own "there is no uniterra here", which is a
    // different problem from a CLI that is present and fails to start: the first
    // needs installing on that machine, the second needs that machine looked at.
    const notInstalled = result.status === 127;
    return {
      ok: false,
      kind: notInstalled ? 'not-installed' : 'cli-failed',
      reason: notInstalled ? 'remote-not-installed' : 'remote-cli-failed',
      facts: { detail: result.stderr.trim().split('\n').slice(-3).join(' ') },
    };
  }
  // What was asked for and what was bound must be the same number.
  const read = await readRemoteState({ client, remoteHome: entry.remoteHome });
  if (read.kind !== 'running') return { ok: false, kind: 'not-ready', reason: 'remote-cli-failed' };
  const agreement = verifyPortAgreement({
    origin: read.state.origin,
    remotePort: entry.remotePort,
  });
  if (!agreement.agree) {
    return { ok: false, kind: 'port-mismatch', reason: 'remote-port-mismatch', facts: agreement };
  }
  return { ok: true, state: read.state };
}
