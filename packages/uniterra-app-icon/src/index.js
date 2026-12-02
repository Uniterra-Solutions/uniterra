/**
 * The app-icon bundle's profile plugin.
 *
 * It owns the product's mark and the staging of that mark into the desktop
 * application the desktop verb is about to launch. It provides the
 * `uniterraAppIcon` service at mount and does nothing else at mount: the work
 * happens when a consumer asks for it, immediately before a launch, so a start
 * that never launches the desktop pays nothing.
 *
 * The plugin owns no launcher, no build and no profile; it reads no environment
 * and starts no child process of its own.
 */

import { stage } from './stage.js'

/** The plugin's name, used by the loader in diagnostics; equal to the package name. */
export const name = 'uniterra-app-icon'

/**
 * Provide the staging service.
 * @param ctx - the plugin context.
 */
export function apply(ctx) {
  ctx.provide('uniterraAppIcon', { stage })
}
