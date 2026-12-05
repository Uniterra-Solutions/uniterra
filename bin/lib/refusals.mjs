/**
 * What the product says when something goes wrong.
 *
 * A person meeting a failure is frightened and out of patience, and the words
 * this product used to print described its own internals: a gateway, a record, a
 * home, a process number. None of them answered the question the person actually
 * has, which is "is my work still there?".
 *
 * So every user-facing failure says three things, in this order:
 *
 *   1. what went wrong, in the words a person uses;
 *   2. whether their data is safe;
 *   3. exactly one next step.
 *
 * The codes are unchanged, and the exit statuses are unchanged: a script that
 * matched on `state-unreadable` still matches, and an agent that branched on a
 * status still branches the same way. Only the sentence a person reads changed.
 *
 * `foreign-application` is deliberately not here (D13): it is outside the scope
 * of the four messages this release was approved to rewrite, and its wording is
 * asserted verbatim by an existing flow model.
 */

/**
 * One refusal, in the words the user reads.
 * @typedef {{message: string, safe: string, next: string}} PlainRefusal
 */

/** The refusals this release rewrites (PRD §5.1). */
const PLAIN = Object.freeze({
  'gateway-unverified': {
    message: 'uniterra cannot read the state of its background service.',
    safe: 'Nothing you saved has been lost.',
    next: 'Run `uniterra doctor`; if the problem continues, quit and reopen the app.',
  },
  'state-unreadable': {
    message: "The background service's status file is inconsistent.",
    safe: 'Your conversations and settings are intact.',
    next: 'Run `uniterra stop`, then reopen the app.',
  },
  'home-unavailable': {
    message: 'This app has not finished its first-time setup.',
    safe: 'Anything you have already saved is still there.',
    next: 'In Terminal, run `uniterra install` once, then reopen the app.',
  },
  'app-running': {
    message: 'Close the uniterra window before updating.',
    safe: 'Your work will not be lost.',
    next: 'Close the window from its menu, then run the command again.',
  },
  'gateway-running': {
    message: "uniterra's background service is still running.",
    safe: 'Your conversations and settings are kept.',
    next: 'Run `uniterra stop`, then try again.',
  },
  'gateway-exited': {
    message: "uniterra's background service did not start.",
    safe: 'Your conversations and settings are untouched.',
    next: 'Run `uniterra doctor` to see what is wrong.',
  },
  'gateway-not-ready': {
    message: "uniterra's background service did not finish starting in time.",
    safe: 'Your conversations and settings are untouched.',
    next: 'Run `uniterra doctor` to see what is wrong.',
  },
  'machine-tool-missing': {
    message: 'This machine needs the Xcode Command Line Tools to build uniterra.',
    safe: 'Nothing was downloaded.',
    next: 'Install them (`xcode-select --install`), then try again.',
  },
  'registration-conflict': {
    message: 'Another program already uses the command name `uniterra`.',
    safe: 'uniterra did not replace it, and nothing was changed.',
    next: 'Run `uniterra install --bin-dir <another folder>` to install it elsewhere.',
  },
  'home-unusable': {
    message: 'uniterra could not prepare its own folder.',
    safe: 'Your conversations and settings have not been touched.',
    next: 'Run `uniterra doctor` to see what is wrong.',
  },
  'installer-failed': {
    message: 'uniterra could not finish preparing its own folder.',
    safe: 'Your conversations and settings have not been touched.',
    next: 'Run `uniterra doctor` to see what is wrong.',
  },
});

/**
 * The plain-language form of a refusal, or undefined when this release does not
 * rewrite it.
 * @param {string} code - the stable refusal code.
 * @returns {PlainRefusal | undefined} the three parts, or undefined.
 */
export function plainRefusalOf(code) {
  return PLAIN[code];
}

/**
 * The three lines a refusal prints: what happened, whether the data is safe, and
 * the one next step.
 *
 * A refusal outside the rewritten set keeps the sentence its code path wrote:
 * rewriting a message this release did not agree to rewrite would be a silent
 * scope change, and some of those strings are asserted elsewhere.
 * @param {{code: string, message: string, safe?: string, hint?: string, detail?: string}} refusal - the refusal.
 * @returns {{lines: string[], detail: string | undefined}} what to print.
 */
export function refusalLines(refusal) {
  const plain = plainRefusalOf(refusal.code);
  if (plain === undefined) {
    const lines = [refusal.message];
    if (refusal.hint !== undefined) lines.push(refusal.hint);
    return { lines, detail: refusal.detail };
  }
  return { lines: [plain.message, plain.safe, plain.next], detail: refusal.detail };
}
