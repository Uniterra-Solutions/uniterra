/**
 * What a home says about its gateway, decided from facts already read.
 *
 * The answer to "is a gateway running for this home" is a function of four
 * readings and nothing else: the record on disk, the home that asks, whether the
 * recorded pid is alive, whether the gateway answered its health route, and
 * whether the recorded pid's command line is a gateway's. This module holds that
 * decision and no way to take any reading, so every branch is reachable in
 * memory and a branch cannot be exercised by accident of what the machine
 * happens to be running.
 *
 * It reads no file, makes no request, signals no process and reads no clock. A
 * caller that wants an answer takes the readings itself and passes them in; a
 * caller that wants to know what the answer would be under other readings passes
 * other values.
 */

/**
 * The state of a home's gateway.
 *
 * - `running` — the record describes a live gateway. Carries the record.
 * - `stopped` — no gateway runs for this home. `stale` says whether a record
 *   was there and is now wrong, which is what lets `stop` remove it. A `detail`
 *   names why, for the reader.
 * - `unreadable` — a record exists and cannot be trusted. Never treated as
 *   running, never quietly removed.
 * - `unverified` — a live process holds the recorded pid and nothing can say
 *   whether it is this home's gateway. The caller must refuse rather than guess.
 *
 * The detail sentences are the ones `uniterra status` prints. They are asserted
 * verbatim by `state-of.test.mjs`; changing one changes what a person is told.
 *
 * @param {object} facts - everything the answer depends on.
 * @param {{kind: 'absent'} | {kind: 'unreadable', detail: string} | {kind: 'ok', state: object}} facts.record - the record as `readState` returned it.
 * @param {string} facts.home - the home that is asking.
 * @param {boolean} facts.pidAlive - whether the recorded pid names a live process.
 * @param {boolean | undefined} facts.probe - true when the gateway answered for this record, false when another process owns the port, undefined when the answer could not be read.
 * @param {boolean} facts.commandIsGateway - whether the recorded pid's command line names the gateway profile.
 * @returns {{kind: 'running', state: object} | {kind: 'stopped', stale: boolean, detail?: string} | {kind: 'unreadable', detail: string} | {kind: 'unverified', detail: string}} the reading.
 */
export function stateOf({ record, home, pidAlive, probe, commandIsGateway }) {
  if (record.kind === 'absent') return { kind: 'stopped', stale: false };
  if (record.kind === 'unreadable') return { kind: 'unreadable', detail: record.detail };
  const state = record.state;
  if (state.home !== home)
    return {
      kind: 'stopped',
      stale: true,
      detail: 'the background service belongs to a different installation',
    };
  if (!pidAlive)
    return { kind: 'stopped', stale: true, detail: 'the background service is no longer running' };
  if (probe === true) return { kind: 'running', state };
  if (probe === false) {
    return { kind: 'stopped', stale: true, detail: 'the background service stopped answering' };
  }
  if (commandIsGateway) return { kind: 'running', state };
  return {
    kind: 'unverified',
    detail: 'uniterra cannot read the state of its background service.',
  };
}
