/**
 * The plugin manager's bundle plugin: it reads the state the startup check
 * left, answers what the manager page asks, and applies the one disposition
 * that changes anything.
 *
 * The plugin never judges a plugin's requirements — that is the startup
 * check's decision (`uniterra-startup-check`) — and it never writes the
 * profile: removing a plugin goes through the Host's own `pluginManager`
 * service (`removeBundle`), the code that owns every write to a profile's
 * package list. What this package does write is its own answer file
 * (`./decisions.js`), which remembers that the user answered a disablement.
 *
 * The page is the same package's client half (`../client/client.js`): its row
 * carries `dsh.client`, so the Web surface serves the page for this one plugin
 * row. The two halves speak over two same-origin routes registered here — one
 * GET for the model, one POST for a disposition — so the page holds no state
 * of its own and the model is read fresh from the profile on every request.
 *
 * Reading cannot always produce the model: a profile that did not start
 * through the check has no record, and a record that disagrees with
 * `uniterra.bundled` is not presented. Both answer `unreadable` with the
 * reason rather than a guessed list; the page shows that reason as its load
 * failure and this plugin writes it to stderr, where a launch can be read
 * afterwards.
 */

import { readAnswers, writeAnswer } from './decisions.js';
import { bundledOf, dependenciesOf, readProfileManifest, recordOf } from './profile.js';
import { viewOf } from './view.js';

/** The plugin's name, used by the loader in diagnostics; equal to the package name. */
export const name = 'uniterra-plugin-manager';

/** The launcher facts every read starts from. */
export const inject = ['profileContext'];

/** Where the page reads its model: one exact GET. */
const VIEW_PATH = '/uniterra/plugin-manager';

/** Where the page sends one disposition: one exact POST. */
const DISPOSITION_PATH = '/uniterra/plugin-manager/disposition';

/** The two dispositions a disabled plugin offers; nothing else is a disposition. */
const DISPOSITIONS = new Set(['remove', 'keep']);

/**
 * Describe a thrown value without losing its stack.
 * @param error - the thrown value.
 * @returns the message plus the stack when there is one.
 */
function describe(error) {
  if (error instanceof Error) return error.stack ?? error.message;
  return String(error);
}

/**
 * One JSON response; the model is small and never cached, so a page reload
 * reads the profile again.
 * @param body - the JSON-serializable body.
 * @param status - the HTTP status.
 * @param extra - further response headers.
 * @returns the response.
 */
function jsonResponse(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extra,
    },
  });
}

/**
 * The plugin: read on demand, answer the page, apply one disposition.
 * @param ctx - the plugin context injected with `profileContext`.
 */
export function apply(ctx) {
  const profile = ctx.profileContext;

  /**
   * The model the page renders, read fresh from the profile directory.
   * @returns the model, or the reason it cannot be presented.
   */
  const readView = () => {
    const manifestRead = readProfileManifest(profile.dir);
    // The facts a person reads in a failure, under names that do not repeat a
    // word this product keeps to itself.
    const partLabel = JSON.stringify(profile.name);
    const partDir = profile.dir;
    if (manifestRead.kind !== 'ok') {
      return {
        status: 'unreadable',
        profile: profile.name,
        detail:
          manifestRead.kind === 'missing'
            ? `the part of this product called ${partLabel} has no package.json at ${partDir}, so no plugin state can be read`
            : manifestRead.detail,
      };
    }
    const record = recordOf(manifestRead.manifest);
    if (record.kind === 'absent') {
      return {
        status: 'unreadable',
        profile: profile.name,
        detail: `the part of this product called ${partLabel} carries no uniterra.startupCheck entry: this product writes one on every start, so this part never started through it, and this manager shows nothing rather than a list it would have to invent`,
      };
    }
    if (record.kind === 'invalid')
      return { status: 'unreadable', profile: profile.name, detail: record.detail };
    const bundled = bundledOf(manifestRead.manifest);
    if (bundled.kind !== 'ok')
      return { status: 'unreadable', profile: profile.name, detail: bundled.detail };
    const dependencies = dependenciesOf(manifestRead.manifest);
    if (dependencies.kind !== 'ok')
      return { status: 'unreadable', profile: profile.name, detail: dependencies.detail };
    const answers = readAnswers(profile.dir);
    const model = viewOf({
      profile: profile.name,
      record: record.record,
      bundled: bundled.names,
      dependencies: dependencies.dependencies,
      answers: answers.kind === 'ok' ? answers.answers : [],
      warnings:
        answers.kind === 'unreadable'
          ? [
              {
                reason: 'answers-unreadable',
                detail: `${answers.detail}; every disablement is treated as unanswered, so the dialog asks again`,
              },
            ]
          : [],
    });
    if (model.status !== 'ok')
      process.stderr.write(`${name}: cannot present the plugin list: ${model.detail}\n`);
    else
      for (const warning of model.warnings)
        process.stderr.write(`${name}: ${warning.reason}: ${warning.detail}\n`);
    return model;
  };

  /**
   * Apply one disposition to one plugin.
   * @param pluginName - the package name the page names.
   * @param disposition - `remove` or `keep`.
   * @returns the fresh model on success, or the refusal or failure with its reason.
   */
  const decide = async (pluginName, disposition) => {
    if (typeof pluginName !== 'string' || pluginName === '')
      return { status: 'refused', reason: 'unknown-plugin' };
    if (!DISPOSITIONS.has(disposition)) return { status: 'refused', reason: 'unknown-disposition' };
    const current = readView();
    if (current.status !== 'ok') return { status: 'failed', detail: current.detail };
    const row = current.classes
      .flatMap((viewClass) => viewClass.rows)
      .find((candidate) => candidate.name === pluginName);
    if (row === undefined) return { status: 'refused', reason: 'unknown-plugin' };
    if (row.class === 'bundled') {
      // Not a rendered refusal: the page has no control for a bundled plugin.
      // The service still refuses the call, so no caller can reach the state
      // the page never offers.
      process.stderr.write(
        `${name}: refused to change bundled plugin ${JSON.stringify(pluginName)}: a bundled plugin has no remove and no switch-off\n`,
      );
      return { status: 'refused', reason: 'no-entrypoint' };
    }
    if (disposition === 'keep') {
      if (row.state !== 'disabled') return { status: 'refused', reason: 'not-disabled' };
      const written = writeAnswer(profile.dir, { name: pluginName, disabledAt: row.disabledAt });
      if (written.kind === 'failed') {
        process.stderr.write(
          `${name}: could not save the answer for ${JSON.stringify(pluginName)}: ${written.detail}\n`,
        );
        return { status: 'failed', detail: written.detail };
      }
      return { status: 'ok', view: readView() };
    }
    const manager = ctx.get('pluginManager');
    if (manager === undefined || typeof manager.removeBundle !== 'function') {
      return {
        status: 'failed',
        detail: `the running product offers no way to remove a plugin, so ${JSON.stringify(pluginName)} cannot be removed from this installation`,
      };
    }
    try {
      await manager.removeBundle(pluginName);
    } catch (error) {
      process.stderr.write(
        `${name}: could not remove ${JSON.stringify(pluginName)}: ${describe(error)}\n`,
      );
      return { status: 'failed', detail: describe(error) };
    }
    return { status: 'ok', view: readView() };
  };

  const service = {
    /**
     * The model the page renders.
     * @returns the model, or the reason it cannot be presented.
     */
    view: () => readView(),
    /**
     * Apply one disposition to one plugin.
     * @param pluginName - the package name.
     * @param disposition - `remove` or `keep`.
     * @returns the fresh model, or the refusal or failure with its reason.
     */
    decide: (pluginName, disposition) => decide(pluginName, disposition),
  };
  ctx.provide('uniterraPlugins', service);

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: VIEW_PATH,
          resource: async () => jsonResponse(readView()),
        }),
      `${name}: view route`,
    );

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: DISPOSITION_PATH,
          resource: async (request) => {
            if (request.method !== 'POST')
              return jsonResponse({ status: 'refused', reason: 'method' }, 405, { allow: 'POST' });
            let body;
            try {
              body = await request.json();
            } catch {
              return jsonResponse({ status: 'refused', reason: 'invalid-body' }, 400);
            }
            const outcome = await decide(body?.name, body?.disposition);
            if (outcome.status === 'ok') return jsonResponse(outcome);
            return jsonResponse(outcome, outcome.status === 'failed' ? 502 : 409);
          },
        }),
      `${name}: disposition route`,
    );
  });
}
