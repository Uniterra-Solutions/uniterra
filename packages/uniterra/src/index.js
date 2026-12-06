/**
 * The CLI behaviour plugin: it routes the first inner argument the launcher
 * handed over.
 *
 * `desktop` publishes this checkout's application when it has not been published,
 * installs it where macOS launches it from, and opens it; `install-app` stops
 * before opening, so `uniterra install --app` can finish an installation without a
 * window. Anything else, a flag included, is not this plugin's business: the
 * plugin reads one argument, requests no exit, and lets the rest of the profile
 * read the same argument snapshot as it stands.
 */

import { runDesktopVerb, runInstallAppVerb } from './desktop.js';

/**
 * The sentences a person reads about remote machines. The desktop and the CLI
 * both import this one table, which is what makes their words identical.
 */
export {
  REMOTE_FAILURES,
  REMOTE_NOTICES,
  remoteDroppedSentence,
  remoteReasons,
  remoteRetrySentence,
  remoteSentence,
} from './remote-messages.js';
/**
 * The record of remote machines, re-exported so the CLI and the desktop both
 * reach it through this bundle instead of opening the file themselves. There is
 * one parser and one writer for that file, and it is `remote-record.js`.
 */
export {
  acquireRemoteLock,
  isLocalPortFree,
  isPortInRange,
  MUTABLE_FIELDS,
  PORT_RANGE,
  pickFreeLocalPort,
  REMOTE_SCHEMA_VERSION,
  readRemoteRecord,
  remoteRecordMode,
  remoteRecordPath,
  updateRemoteRecord,
  writeRemoteRecord,
} from './remote-record.js';

/** The plugin's name, used by the loader in diagnostics. */
export const name = 'uniterra';

/**
 * The services the verbs cannot run without.
 *
 * Declaring them makes the loader mount this row only once both exist. Reading
 * them at apply time without this declaration races the profile's other rows:
 * the launcher mounts plugin rows concurrently, so a row that provides its
 * service a microtask later was observed as absent and the verb refused a home
 * whose environment was in fact provisioned. A bundle that fails to import is
 * the loader's own report (`… did not activate`), and this row is not mounted;
 * the startup check owns a profile whose declared members did not load. Artwork
 * a mounted service cannot produce is still refused by name at publication.
 */
export const inject = ['uniterraRuntime', 'uniterraAppIcon'];

/** The word that opens the desktop application. */
const VERB = 'desktop';

/** The word that publishes and installs it without opening it. */
const INSTALL_VERB = 'install-app';

/**
 * End the start with a code: through the launcher's bounded exit request when it
 * has one, else by the process's own completion code.
 * @param exit - the launcher's exit request, absent in an embedding host.
 * @param code - the exit code to end with.
 */
function endStart(exit, code) {
  if (typeof exit === 'function') {
    exit(code);
    return;
  }
  process.exitCode = code;
}

/**
 * Route the invocation.
 *
 * Both verbs are deliberately blocking: publishing takes minutes, and this
 * module owns the terminal while it runs, so the rows the terminal profile
 * contributes afterwards start only once this one is done and the launcher has
 * been asked to end the start. The verbs are asynchronous because they first
 * await the profile's environment service; `apply` is awaited by the launcher's
 * setup, so the block still holds.
 * @param ctx - the plugin context; `cmdlineArgs`, `profileContext`,
 *   `uniterraRuntime`, `uniterraAppIcon` and `appExit` are launcher facts read as
 *   optional services.
 */
export async function apply(ctx) {
  const cmdline = ctx.get('cmdlineArgs');
  if (cmdline === undefined) return;
  const inner = cmdline.get();
  const word = inner[0];
  if (word !== VERB && word !== INSTALL_VERB) return;
  const exit = ctx.get('appExit');
  if (inner.length > 1) {
    process.stderr.write(
      `${name}: the ${word} verb takes no arguments; ignoring ${JSON.stringify(inner.slice(1))}\n`,
    );
  }
  const profile = ctx.get('profileContext');
  if (profile === undefined) {
    process.stderr.write(
      `${name}: the ${word} verb needs the launcher's profile facts and this host supplies none, so there is nothing to build from or publish. No application was published.\n`,
    );
    endStart(exit, 1);
    return;
  }
  const runtime = ctx.get('uniterraRuntime');
  const icon = ctx.get('uniterraAppIcon');
  endStart(
    exit,
    word === INSTALL_VERB
      ? await runInstallAppVerb({ profile, runtime, icon })
      : await runDesktopVerb({ profile, runtime, icon }),
  );
}
