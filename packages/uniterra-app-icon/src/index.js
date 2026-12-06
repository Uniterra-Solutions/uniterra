/**
 * The app-icon bundle's profile plugin.
 *
 * It owns the product's mark and publishes where the packaging run can read it.
 * It does nothing at mount: the paths are read when a publication asks for them,
 * so a start that never publishes pays nothing.
 *
 * The plugin owns no launcher, no build and no profile; it reads no environment
 * and starts no child process of its own.
 */

import { packagingAssets } from './assets.js';

/** The plugin's name, used by the loader in diagnostics; equal to the package name. */
export const name = 'uniterra-app-icon';

/**
 * Provide the artwork service.
 * @param ctx - the plugin context.
 */
export function apply(ctx) {
  ctx.provide('uniterraAppIcon', { assets: packagingAssets });
}
