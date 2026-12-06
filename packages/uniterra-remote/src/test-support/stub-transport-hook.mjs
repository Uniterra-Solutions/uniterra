/**
 * Point the product's transport door at the stand-in beside this file.
 *
 * Loaded with `--import` before the command runs, so the door's own dynamic
 * import of `transport.js` gets the stand-in. Nothing in the product knows this
 * file exists: the seam is Node's module resolution, not a branch in the code
 * the test is proving.
 */

import { register } from 'node:module';

/** The real module a test must never reach: it would open an SSH connection. */
const REAL = /\/packages\/uniterra-remote\/src\/transport\.js$/u;

/** The stand-in that answers instead. */
const STAND_IN = new URL('./stub-transport.mjs', import.meta.url).href;

const hookSource = `
const standIn = ${JSON.stringify(STAND_IN)}
const real = new RegExp(${JSON.stringify(REAL.source)}, 'u')
export async function resolve(specifier, context, next) {
  const resolved = await next(specifier, context)
  if (real.test(resolved.url)) return { url: standIn, shortCircuit: true, format: 'module' }
  return resolved
}
`;

register(`data:text/javascript,${encodeURIComponent(hookSource)}`, import.meta.url);
