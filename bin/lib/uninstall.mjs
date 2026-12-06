/**
 * What an uninstall has to say, and what a purge has to ask first.
 *
 * Uninstalling is the moment a person expects to be done. Being quietly left
 * with several gigabytes in hidden directories, after a command that said
 * "removed", is the same silent charge this feature exists to end — and the
 * reverse, deleting gigabytes someone thought was a small folder, is worse.
 *
 * So:
 *
 *   - an uninstall always ends by saying what is still on disk, measured, with
 *     one line of description each (REQ-F-F7-1);
 *   - a purge lists every path and its size, separated into what is lost and
 *     what is safe, and requires the user to type a word (REQ-F-F7-2, D10);
 *   - a purge with no terminal and no explicit confirmation flag refuses and
 *     prints the same list (REQ-F-F7-3).
 *
 * The sizes come from a measurement taken at that moment, not from the
 * footprint record: whatever is left after an uninstall is what is there, and a
 * stale record would report a total the user cannot reconcile with their disk.
 */

import { resolve as resolvePath } from 'node:path';

import { sizeText } from '../../packages/uniterra-space/src/index.js';

/** The word a person types to confirm an irreversible purge. */
export const PURGE_WORD = 'DELETE';

/** What each thing left on disk is, in the user's words. */
function descriptionOf(id) {
  switch (id) {
    case 'home':
      return 'your conversations, settings and credentials — not recoverable';
    case 'source-root':
      return 'the source this was built from — safe to delete once the product is uninstalled';
    default:
      return 'left on disk';
  }
}

/**
 * One residual thing, as the user is shown it.
 * @typedef {{id: string, path: string, bytes: number, description: string}} Residual
 */

/**
 * The paths to delete, resolved from a delivery record and a home.
 *
 * A delivery record that cannot be read is not a reason to guess (the old
 * behaviour fell back to a computed source root, which is how a purge left
 * gigabytes behind): the candidates are named and the user decides.
 * @param {object} options - the facts.
 * @param {string} options.home - the product home.
 * @param {{root?: string} | undefined} options.delivery - the delivery record.
 * @param {string} options.defaultSourceRoot - where trees live when no record names a place.
 * @returns {{id: string, path: string, fromRecord: boolean}[]} the paths.
 */
export function purgePathsOf({ home, delivery, defaultSourceRoot }) {
  const paths = [{ id: 'home', path: home, fromRecord: true }];
  if (delivery !== undefined && typeof delivery.root === 'string' && delivery.root !== '') {
    paths.push({ id: 'source-root', path: delivery.root, fromRecord: true });
    return paths;
  }
  paths.push({ id: 'source-root', path: defaultSourceRoot, fromRecord: false });
  return paths;
}

/**
 * A path this must refuse whatever else is true: the filesystem root and the
 * user's home are never a product path.
 * @param {string} path - the candidate.
 * @param {string} userHome - the user's home.
 * @returns {boolean} whether the path must not be removed.
 */
export function tooDangerousToRemove(path, userHome) {
  const target = resolvePath(path);
  const root = resolvePath('/');
  const user = resolvePath(userHome);
  return target === root || target === user || target === '';
}

/**
 * The lines an uninstall prints about what remains.
 * @param {object[]} residuals - what remains, already measured.
 * @param {string} home - the product home, for the "to remove all" line.
 * @returns {string[]} the lines.
 */
export function residualLinesOf(residuals, home) {
  if (residuals.length === 0) {
    return ['uniterra: nothing is left on disk for this product.'];
  }
  const lines = [`uniterra: these remain on disk, ${sizeText(totalOf(residuals))} in total:`];
  const width = Math.max(...residuals.map((residual) => residual.path.length));
  for (const residual of residuals) {
    lines.push(
      `  ${residual.path.padEnd(width)}  ${sizeText(residual.bytes).padStart(9)}  ${residual.description}`,
    );
  }
  lines.push(`uniterra: to remove all of it, run \`uniterra uninstall --purge\``);
  void home;
  return lines;
}

/**
 * The sum of a residual list.
 * @param {object[]} residuals - the residuals.
 * @returns {number} the bytes.
 */
function totalOf(residuals) {
  return residuals.reduce((sum, residual) => sum + residual.bytes, 0);
}

/**
 * The listing a purge prints before it deletes anything.
 * @param {object[]} residuals - what would be deleted, measured.
 * @returns {string[]} the lines.
 */
export function purgeListingOf(residuals) {
  if (residuals.length === 0) return ['Nothing would be deleted.'];
  const lines = [`This will delete ${sizeText(totalOf(residuals))}:`];
  const width = Math.max(...residuals.map((residual) => residual.path.length));
  for (const residual of residuals) {
    lines.push(
      `  ${residual.path.padEnd(width)}  ${sizeText(residual.bytes).padStart(9)}  ${residual.description}`,
    );
  }
  lines.push(`Type the word ${PURGE_WORD} to confirm, or press Enter to cancel.`);
  return lines;
}

/**
 * Whether a purge may proceed, given how it was invoked.
 * @param {object} options - the invocation.
 * @param {boolean} options.terminal - whether a terminal is attached.
 * @param {boolean} options.confirmedFlag - whether the explicit non-interactive flag was given.
 * @param {string} [options.answer] - what the user typed.
 * @returns {{proceed: boolean, reason?: 'cancelled' | 'needs-confirmation'}} the verdict.
 */
export function purgeVerdictOf({ terminal, confirmedFlag, answer }) {
  if (confirmedFlag) return { proceed: true };
  if (!terminal) return { proceed: false, reason: 'needs-confirmation' };
  if ((answer ?? '').trim() !== PURGE_WORD) return { proceed: false, reason: 'cancelled' };
  return { proceed: true };
}

/**
 * The sentence a purge that did not run prints.
 * @param {'cancelled' | 'needs-confirmation'} reason - why it did not run.
 * @param {string[]} listing - the listing to print under it.
 * @returns {string[]} the lines.
 */
export function purgeRefusalLinesOf(reason, listing) {
  // Both arms say that nothing was deleted (PRD §3.1: "refuse and print the
  // list; never delete by default"). A refusal that only explains itself leaves
  // the person unsure whether the deletion happened anyway.
  const head =
    reason === 'cancelled'
      ? ['uniterra: cancelled. Nothing was deleted and the product is still registered.']
      : [
          'uniterra: this would delete everything above, so it needs a confirmation this terminal cannot ask for. Nothing was deleted, and the product is still registered.',
        ];
  if (reason === 'needs-confirmation') {
    head.push(
      `uniterra: run it where you can type the word, or add the non-interactive flag if you are certain.`,
    );
  }
  return [...head, ...listing];
}
