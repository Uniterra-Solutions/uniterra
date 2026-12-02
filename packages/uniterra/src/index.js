/**
 * The CLI behaviour plugin: it routes the first inner argument the launcher
 * handed over.
 *
 * `desktop` starts the desktop verb — build this checkout's desktop when it has
 * not been built, then launch it and end the start with the launch's code.
 * Anything else, a flag included, is not this plugin's business: the plugin
 * reads one argument, requests no exit, and lets the rest of the profile read
 * the same argument snapshot as it stands.
 */

import { runDesktopVerb } from './desktop.js'

/** The plugin's name, used by the loader in diagnostics. */
export const name = 'uniterra'

/** The one word this plugin acts on. */
const VERB = 'desktop'

/**
 * End the start with a code: through the launcher's bounded exit request when it
 * has one, else by the process's own completion code.
 * @param exit - the launcher's exit request, absent in an embedding host.
 * @param code - the exit code to end with.
 */
function endStart(exit, code) {
  if (typeof exit === 'function') {
    exit(code)
    return
  }
  process.exitCode = code
}

/**
 * Route the invocation.
 *
 * The desktop verb is deliberately blocking: it owns the terminal while it
 * builds and while the application runs, so the rows the terminal profile
 * contributes afterwards start only once this one is done and the launcher has
 * been asked to end the start. The verb is asynchronous because it first awaits
 * the profile's environment service; `apply` is awaited by the launcher's setup,
 * so the block still holds.
 * @param ctx - the plugin context; `cmdlineArgs`, `profileContext`,
 *   `uniterraRuntime`, `uniterraAppIcon` and `appExit` are launcher facts read as
 *   optional services.
 */
export async function apply(ctx) {
  const cmdline = ctx.get('cmdlineArgs')
  if (cmdline === undefined) return
  const inner = cmdline.get()
  if (inner[0] !== VERB) return
  const exit = ctx.get('appExit')
  if (inner.length > 1) {
    process.stderr.write(`${name}: the ${VERB} verb takes no arguments; ignoring ${JSON.stringify(inner.slice(1))}\n`)
  }
  const profile = ctx.get('profileContext')
  if (profile === undefined) {
    process.stderr.write(`${name}: the ${VERB} verb needs the launcher's profile facts and this host supplies none, so there is nothing to build from or launch. No desktop window was opened.\n`)
    endStart(exit, 1)
    return
  }
  const runtime = ctx.get('uniterraRuntime')
  const icon = ctx.get('uniterraAppIcon')
  endStart(exit, await runDesktopVerb({ profile, runtime, icon }))
}
