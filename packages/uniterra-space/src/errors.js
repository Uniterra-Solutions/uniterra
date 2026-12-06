/**
 * One refusal shape for the CLI: a code a script can match, a sentence a person
 * can read, optional detail printed under it, and the exit status.
 *
 * A refusal is printed by the entry, never by the module that raises it, so a
 * command can add context without the code path printing twice.
 */

/** A named refusal. */
export class CliError extends Error {
  /**
   * @param {string} code - the stable refusal code, lower-case kebab.
   * @param {string} message - the sentence a person reads.
   * @param {{detail?: string, exitCode?: number, hint?: string, safe?: string}} [options] - extra output and status.
   */
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    // Whether the user's own data is safe, in the words they read. A refusal
    // that could imply data loss says so explicitly (REQ-F-F8-1); a refusal
    // that was not in scope for this release leaves it undefined.
    this.safe = options.safe;
    this.detail = options.detail;
    this.hint = options.hint;
    this.exitCode = options.exitCode ?? 1;
  }
}
