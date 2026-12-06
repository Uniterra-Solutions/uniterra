/**
 * The startup check's bundle plugin: it runs the judgement once, on this
 * profile's start, and turns a refusal into a startup failure the user can act
 * on.
 *
 * The refusal is printed by the check itself, naming the check and every
 * member that failed, and then the launcher's own exit request ends the start
 * with a non-zero code. It is never raised as a module-load failure, and the
 * check never falls back to starting with an incomplete bundled set.
 *
 * The plugin imports no plugin it judges. It reads `package.json` files and
 * declaration data; the only services it reads are `profileContext` (the
 * launcher's facts) and `appExit` (the launcher's bounded exit).
 */

import { runStartupCheck } from './startup-check.js';

/** The plugin's name, used by the loader in diagnostics. */
export const name = 'uniterra-startup-check';

/** The launcher facts the check needs before it can judge anything. */
export const inject = ['profileContext'];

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
 * Refuse the start: one printed message, then the launcher's bounded exit.
 *
 * A host without an exit request (an embedding host rather than a launch) gets
 * the refusal thrown instead, because a throw is the only stop it offers.
 * @param ctx - the plugin context.
 * @param message - the complete refusal message.
 */
function refuseStart(ctx, message) {
  process.stderr.write(`${message}\n`);
  const exit = ctx.get('appExit');
  if (typeof exit === 'function') {
    exit(1);
    return;
  }
  throw new Error(message);
}

/**
 * Run the check for this profile.
 * @param ctx - the plugin context injected with `profileContext`.
 * @param config - the bundle row's config; `manifestPath` overrides where the bundled manifest is read from.
 */
export function apply(ctx, config) {
  const profile = ctx.profileContext;
  const manifestPath = config?.manifestPath;
  if (
    manifestPath !== undefined &&
    (typeof manifestPath !== 'string' || manifestPath.trim() === '')
  ) {
    refuseStart(
      ctx,
      `${name}: startup check failed: config.manifestPath must be the absolute path of manifests/bundled.json, got ${JSON.stringify(manifestPath)}`,
    );
    return;
  }
  let result;
  try {
    result = runStartupCheck({ profile, manifestPath });
  } catch (error) {
    refuseStart(
      ctx,
      `${name}: startup check failed: the check threw before it could judge the part of this product called ${JSON.stringify(profile.name)}: ${describe(error)}`,
    );
    return;
  }
  if (!result.ok) {
    const failures = result.failures.map((failure) => failure.detail).join('; ');
    refuseStart(
      ctx,
      `${name}: startup check failed: this product cannot start, because the part called ${JSON.stringify(result.profile)} is incomplete (list of parts: ${result.manifestPath ?? 'not found'}): ${failures}. Nothing was repaired; rebuild the application to restore the parts of the product it brings.`,
    );
    return;
  }
  if (result.skipped !== undefined) {
    process.stderr.write(
      `${name}: the part called ${JSON.stringify(result.profile)} is not described in the list of parts this product brings (${result.skipped}); nothing to check\n`,
    );
    return;
  }
  for (const entry of result.disabled) {
    const verb = result.newlyDisabled.includes(entry.name)
      ? 'temporarily disabled'
      : 'still disabled';
    process.stderr.write(
      `${name}: ${verb} ${JSON.stringify(`${entry.name}@${entry.version}`)}: ${entry.reason}\n`,
    );
  }
  for (const entry of result.recovered) {
    process.stderr.write(
      `${name}: re-enabled ${JSON.stringify(`${entry.name}@${entry.version}`)}: its declared requirements are met again\n`,
    );
  }
}
