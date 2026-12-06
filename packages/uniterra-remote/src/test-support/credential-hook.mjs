/**
 * Point the product's credential module at the stand-in store.
 *
 * Loaded with `--import` before the command runs, so the CLI's own import of
 * `credentials.js` gets the stand-in. Nothing in the product knows this file
 * exists: the seam is Node's module resolution, not a branch in the code a test
 * would be proving.
 *
 * The stand-in is the core's own, which keeps its secrets in the file
 * `UNITERRA_TEST_CREDENTIAL_STORE` names — the file the test opens afterwards to
 * see what is really there.
 */

import { register } from 'node:module';

const STAND_IN = new URL(
  '../../../uniterra/src/remote-test-support/credential-store.mjs',
  import.meta.url,
).href;
const REAL = /\/packages\/uniterra-remote\/src\/credentials\.js$/u;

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
