/**
 * The gateway bundle: the headless backend both frontends attach to.
 *
 * The profile's Web surface already serves the GUI and the API; what was missing
 * was a published address. On the activation that makes the Host ready, this
 * plugin writes one owner-only state record naming the listening origin, the
 * authenticated launch URL, the process identity and the index injections the
 * desktop preload needs. The CLI reads that record to answer `status`, to refuse
 * a second gateway, and to hand the desktop shell an address it did not start.
 * When the Host disposes the plugin, the record is removed — and only if it still
 * belongs to this process.
 *
 * A second, unauthenticated route answers one question with no secret in it:
 * "is the process this record names still this gateway?" The CLI asks it before
 * it signals a pid, because a reused pid is otherwise indistinguishable from the
 * gateway that wrote the record. The route exposes the process id, the start
 * time and the version — all already in the owner-only record.
 *
 * The record is written for any boot of the gateway profile that has a home.
 * A hand boot publishes the same address the CLI would read; the CLI is the one
 * caller that also writes the launch fact beside it.
 *
 * See docs/history/decisions.md and the archived plan in
 * `docs/history/eras/13-the-backend-is-a-gateway.md` (D1 — a profile plus this
 * bundle; D5 — the gateway's lifetime belongs to the CLI, never to a window).
 */

import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { recordSession } from './session-trace.js';
import { removeStateOf, statePathOf, writeState } from './state.js';

/** The plugin's name, used by the loader in diagnostics. */
export const name = 'uniterra-gateway';

/** Services the record needs: an address, and the browser peer whose boot injections the desktop shell expects. */
export const inject = ['webServer', 'connection'];

/** How many short waits a hand-built tree gets for its listener to bind. */
const ORIGIN_ATTEMPTS = 20;
const ORIGIN_RETRY_MS = 50;

/**
 * Wait for one condition, or give up after the attempt budget.
 * @param {() => string | undefined} read - the read that throws while not ready.
 * @returns {Promise<string | undefined>} the value, or undefined when the budget ran out.
 */
async function eventually(read) {
  for (let attempt = 0; attempt < ORIGIN_ATTEMPTS; attempt += 1) {
    try {
      return read();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, ORIGIN_RETRY_MS));
    }
  }
  return undefined;
}

/**
 * Mount the record writer.
 * @param ctx - the plugin context, injected with `webServer` and `connection`.
 */
export function apply(ctx) {
  const profile = ctx.get('profileContext');
  const home = profile?.home;
  if (home === undefined || home === '') return;
  // The CLI leaves one launch fact beside the record: the product version a
  // status line reports. Its presence is also what makes this run the product's
  // gateway rather than a hand boot of the profile; either way the record is
  // published, and the file is removed once read.
  const target = statePathOf(home);
  let version = '0.0.0';
  let startedBy = 'unknown';
  try {
    const launch = JSON.parse(readFileSync(join(home, 'gateway', 'launch.json'), 'utf8'));
    if (typeof launch.version === 'string') version = launch.version;
    // What asked for this start travels with the launch file, so `status` can
    // say who opened this one instead of guessing (D11, REQ-F-F9-1).
    if (typeof launch.startedBy === 'string' && launch.startedBy !== '')
      startedBy = launch.startedBy;
  } catch {
    // A hand boot carries no launch file; the record still names the address.
  }
  rmSync(join(home, 'gateway', 'launch.json'), { force: true });
  let written;

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: '/uniterra/gateway/health',
          resource: async () => {
            const body =
              written === undefined
                ? { status: 'starting' }
                : {
                    status: 'ok',
                    pid: written.pid,
                    startedAt: written.startedAt,
                    version: written.version,
                  };
            return new Response(JSON.stringify(body), {
              status: written === undefined ? 503 : 200,
              headers: {
                'content-type': 'application/json; charset=utf-8',
                'cache-control': 'no-store',
              },
            });
          },
        }),
      `${name}: health route`,
    );
  });

  const settle = async () => {
    if (ctx.get('webServer') === undefined || ctx.get('connection') === undefined) return;
    const origin = await eventually(() => ctx.webServer.getOrigin());
    if (origin === undefined) {
      process.stderr.write(
        `${name}: the Web listener did not bind a port, so no state was written\n`,
      );
      return;
    }
    let injections;
    try {
      injections = ctx.webServer.collectIndexInjections(ctx.connection.browserPeer);
    } catch (error) {
      process.stderr.write(
        `${name}: could not collect boot injections: ${error?.stack ?? String(error)}\n`,
      );
      return;
    }
    const state = {
      schemaVersion: 1,
      pid: process.pid,
      home,
      origin,
      url: ctx.connection.authenticatedUrl(origin),
      injections,
      startedAt: new Date().toISOString(),
      version,
    };
    try {
      const published = writeState(target, state);
      if (!published.written) {
        // Another live gateway holds this home. This process reached ready, but
        // it is not the one the record names, so it must not serve as a second
        // backend behind an address nobody publishes: it says so and ends.
        process.stderr.write(
          `${name}: another uniterra background service (${String(published.heldBy)}) is already using ${home}, so this one is stopping without being recorded\n`,
        );
        process.exit(0);
      }
      written = state;
      // The trace belongs to the same moment as the record: a backend that
      // published an address is one this product can say exists, and a backend
      // that never got this far never claims to.
      try {
        recordSession(home, { pid: process.pid, startedBy, origin, version });
      } catch (error) {
        process.stderr.write(
          `${name}: this start could not be noted down (${error?.message ?? String(error)}); \`status\` will report one fewer service than is running\n`,
        );
      }
    } catch (error) {
      process.stderr.write(
        `${name}: could not publish ${target}: ${error?.message ?? String(error)}\n`,
      );
    }
  };

  const loader = ctx.get('loader');
  if (loader === undefined) void settle();
  else {
    void loader.await().then(settle, (error) => {
      process.stderr.write(
        `${name}: this installation's plugins did not finish loading, so this service cannot be recorded: ${error?.message ?? String(error)}\n`,
      );
    });
  }

  ctx.effect(() => () => {
    if (written === undefined) return;
    removeStateOf(target, process.pid);
    written = undefined;
  });
}
