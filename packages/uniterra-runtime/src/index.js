/**
 * The environment bundle's profile plugin.
 *
 * It provides the `uniterraRuntime` service synchronously — a consumer that
 * runs before the environment is ready must not miss it — and starts this
 * start's environment as one promise the service exposes as `ready`. A start
 * whose environment is configured pays no network; a start that provisions
 * reports each step and the environment it now runs on; a refusal ends the
 * start the way the startup check's refusal does (one printed line, then the
 * launcher's bounded exit).
 *
 * The plugin owns no launcher, no build and no profile: it does not read the
 * profile's bundle list, does not know the desktop verb, and writes nothing
 * outside the product home's `runtime/` directory.
 */

import { join } from 'node:path';
import { environment } from './environment.js';
import { ensure } from './provision.js';

/** The plugin's name, used by the loader in diagnostics; equal to the package name. */
export const name = 'uniterra-runtime';

/** The launcher fact the environment is derived from: the product home. */
export const inject = ['profileContext'];

/**
 * Describe a thrown value without losing its stack. A refusal carries its own
 * one-line message; anything else is a bug and keeps its stack.
 * @param error - the thrown value.
 * @returns the message plus the stack when the value carries one.
 */
function describe(error) {
  if (error instanceof Error === false) return String(error);
  return error.refusal === undefined ? (error.stack ?? error.message) : error.message;
}

/**
 * One `uniterra-runtime:` line on stderr — the voice the other own bundles use
 * for a start's diagnostics.
 * @param message - the complete line, without the newline.
 */
function print(message) {
  process.stderr.write(`${message}\n`);
}

/**
 * Refuse the start: one printed message, then the launcher's bounded exit.
 *
 * A host without an exit request (an embedding host rather than a launch) gets
 * the refusal thrown instead, because a throw is the only stop it offers.
 * @param ctx - the plugin context.
 * @param message - the complete refusal message.
 */
function refuseStart(ctx, message) {
  print(message);
  const exit = ctx.get('appExit');
  if (typeof exit === 'function') {
    exit(1);
    return;
  }
  throw new Error(message);
}

/**
 * Provide the service and make this start's environment ready when the start
 * needs it.
 * @param ctx - the plugin context injected with `profileContext`.
 */
export function apply(ctx) {
  const home = ctx.profileContext.home;
  const service = {
    home,
    node: undefined,
    packageManager: undefined,
    /**
     * The environment a child of this product runs with.
     * @param extra - the caller's own additions, merged last.
     * @returns the complete environment.
     */
    environment(extra) {
      return environment(home, extra);
    },
  };
  // The environment is made when something needs it, not when the row mounts.
  // A start that refuses before it needs one — the startup check's refusal, a
  // desktop verb with no checkout to build from, a host that supplies no
  // service — must not spend a 56 MB download and must not print a runtime
  // line after its own refusal, which is exactly one diagnostic too late for
  // the terminal to read. Two callers can start it, and both share one promise:
  // the launcher's readiness signal for an ordinary start, and any consumer
  // that awaits `ready` (the desktop verb does, before it builds).
  let started;
  const startThisStart = () => {
    if (started !== undefined) return started;
    started = ensure(home, { onLine: print }).then((result) => {
      service.node = join(result.record.node.root, 'bin', 'node');
      service.packageManager = { command: result.record.packageManager.command, args: [] };
    });
    started.then(
      () => {
        print(
          `uniterra-runtime: this start's kernel runs on node ${process.version} (${process.execPath})`,
        );
      },
      (error) => {
        refuseStart(ctx, `uniterra-runtime: ${describe(error)}`);
      },
    );
    return started;
  };
  // `ready` is the contract's `Promise<void>`: the promise settles only after
  // `node` and `packageManager` are filled in, so a consumer that awaits it can
  // read them, and it rejects with the refusal a refused start ends on. It is a
  // getter because the work starts on first need; the service is provided
  // synchronously, so a consumer that runs first still finds it.
  Object.defineProperty(service, 'ready', { enumerable: true, get: startThisStart });
  ctx.provide('uniterraRuntime', service);
  const appReady = ctx.get('appReady');
  if (appReady === undefined || typeof appReady.onReady !== 'function') {
    void startThisStart();
    return;
  }
  // The launcher commits this only after boot and host setup succeeded, so a
  // start that was refused on the way there never provisions (`REQ-F-F1-1`).
  ctx.effect(() =>
    appReady.onReady(() => {
      void startThisStart();
    }),
  );
}
