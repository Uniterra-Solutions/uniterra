/**
 * The bench's own failure, as distinct from a sample's result.
 *
 * A sample result says what the application did: it started, or it failed with a
 * message. A `BenchFault` says the bench could not take the sample at all — the
 * machine could not be prepared, the launcher never became observable, the budget
 * ran out, or the description asked for something this contract cannot express.
 * It is thrown and never returned, so no caller can mistake a broken instrument
 * for a business outcome.
 */

/** The one error class a sample taker may see; every bench failure carries a stable code. */
export class BenchFault extends Error {
  /**
   * @param code - the stable failure code a caller may branch on.
   * @param message - the complete explanation, naming what could not be done.
   * @param detail - machine-readable evidence: the command, its output, its exit code.
   */
  constructor(code, message, detail = {}) {
    super(message);
    this.name = 'BenchFault';
    this.code = code;
    this.detail = detail;
  }
}

/**
 * Build a fault.
 * @param code - the stable failure code.
 * @param message - the explanation.
 * @param detail - the evidence.
 * @returns the fault, ready to throw.
 */
export function fault(code, message, detail) {
  return new BenchFault(code, message, detail);
}
