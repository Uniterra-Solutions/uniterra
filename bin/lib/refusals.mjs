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
    next: 'Run `uniterra doctor`.',
  },
  'state-unreadable': {
    message: "The background service's status file is inconsistent.",
    safe: 'Your conversations and settings are intact.',
    next: 'Run `uniterra stop`.',
  },
  'home-unavailable': {
    message: 'This app has not finished its first-time setup.',
    safe: 'Anything you have already saved is still there.',
    next: 'Run `uniterra install`.',
  },
  'app-running': {
    message: 'Close the uniterra window before updating.',
    safe: 'Your work will not be lost.',
    next: 'Close the window from its menu.',
  },
  'gateway-running': {
    message: "uniterra's background service is still running.",
    safe: 'Your conversations and settings are kept.',
    next: 'Run `uniterra stop`, then try again.',
  },
});

/**
 * The refusals this release deliberately did NOT rewrite.
 *
 * REQ-F-F8-3 names four messages and forbids widening the scope, and the reason
 * is in that requirement's failure shape: widening it broke a flow model's
 * verbatim assertion once already, for a message almost nobody meets. These
 * codes therefore keep the sentences their own code paths raise.
 */
export const OUT_OF_SCOPE = Object.freeze([
  'gateway-exited',
  'gateway-not-ready',
  'machine-tool-missing',
  'registration-conflict',
  'home-unusable',
  'installer-failed',
  'foreign-application',
]);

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
