/**
 * Point the product's credential module at the stand-in store.
 *
 * Loaded with `--import` in the process that runs `bin/uniterra`, so the CLI's
 * own dynamic import of `credentials.js` is what gets redirected. Nothing in the
 * product knows this file exists: the seam is Node's module resolution, not a
 * branch in the code a test would be proving.
 */

import { register } from 'node:module';

/** The real module a test must never reach: it would touch the owner's store. */
const REAL = '/packages/uniterra-remote/src/credentials.js';

/** The stand-in that replaces it. */
const STAND_IN = new URL('./credential-store.mjs', import.meta.url).href;

/** This file, as the address the hook is registered against. */
const SELF = import.meta.url;

const hookSource = `
const standIn = ${JSON.stringify(STAND_IN)}
export async function resolve(specifier, context, next) {
  const resolved = await next(specifier, context)
  if (resolved.url.endsWith(${JSON.stringify(REAL)})) return { url: standIn, shortCircuit: true, format: 'module' }
  return resolved
}
`;

register(`data:text/javascript,${encodeURIComponent(hookSource)}`, SELF);
