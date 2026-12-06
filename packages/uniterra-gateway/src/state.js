/**
 * The gateway's state record: the one file a running gateway publishes so the
 * CLI and the desktop shell can attach to it instead of starting a backend of
 * their own.
 *
 * The record is written by the gateway plugin on the activation that made it
 * ready, and removed by the same plugin when the Host disposes it. The CLI reads
 * it to answer `status`, to decide whether `start` is a second gateway, and to
 * carry the address and boot injections to the desktop shell; it never writes a
 * record itself, so a gateway that did not reach ready has no record and cannot
 * be mistaken for a running one.
 *
 * The file carries the launch URL, which authenticates its holder, so it is
 * created in a directory only the owner can enter and with a file mode only the
 * owner can read. A write goes through a temporary file in the same directory
 * and a rename, so a reader sees the old record or the new one, never a torn one.
 */

import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The record format this module reads and writes; a different number is a different format. */
export const STATE_SCHEMA_VERSION = 1;

/**
 * The directory the gateway owns inside a product home.
 * @param {string} home - the product home.
 * @returns {string} the gateway directory.
 */
export function gatewayDirOf(home) {
  return join(home, 'gateway');
}

/**
 * The state record's path.
 * @param {string} home - the product home.
 * @returns {string} the record path.
 */
export function statePathOf(home) {
  return join(gatewayDirOf(home), 'state.json');
}

/**
 * The gateway log's path.
 * @param {string} home - the product home.
 * @returns {string} the log path.
 */
export function logPathOf(home) {
  return join(gatewayDirOf(home), 'gateway.log');
}

/**
 * Whether a parsed value is a state record this module can hand out.
 * @param {unknown} value - the parsed JSON.
 * @returns {boolean} true only for a complete record of the current schema.
 */
export function isGatewayState(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (value.schemaVersion !== STATE_SCHEMA_VERSION) return false;
  if (!Number.isSafeInteger(value.pid) || value.pid <= 0) return false;
  if (typeof value.home !== 'string' || value.home === '') return false;
  if (typeof value.origin !== 'string' || value.origin === '') return false;
  if (typeof value.url !== 'string' || value.url === '') return false;
  if (typeof value.startedAt !== 'string' || value.startedAt === '') return false;
  if (typeof value.version !== 'string' || value.version === '') return false;
  if (!Array.isArray(value.injections)) return false;
  return true;
}

/**
 * Read the state record.
 * @param {string} path - the record path.
 * @returns {{kind: 'ok', state: object} | {kind: 'absent'} | {kind: 'unreadable', detail: string}} the reading.
 */
export function readState(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'absent' };
    return {
      kind: 'unreadable',
      detail: `cannot read ${path}: ${error?.message ?? String(error)}`,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      kind: 'unreadable',
      detail: `${path} is not JSON: ${error?.message ?? String(error)}`,
    };
  }
  if (!isGatewayState(parsed)) {
    return {
      kind: 'unreadable',
      detail: `${path} is not a schema-${String(STATE_SCHEMA_VERSION)} gateway state record`,
    };
  }
  return { kind: 'ok', state: parsed };
}

/**
 * Publish a state record atomically, with the directory and file modes the
 * launch URL requires.
 * @param {string} path - the record path.
 * @param {object} state - the record, already validated by its caller.
 */
export function writeState(path, state) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  chmodSync(dirname(path), 0o700);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
    chmodSync(temporary, 0o600);
    renameSync(temporary, path);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      /* the failure below is the one to report */
    }
    throw error;
  }
}

/**
 * Remove a state record only when it still belongs to the calling gateway.
 * A later gateway's record must survive an earlier one's disposal.
 * @param {string} path - the record path.
 * @param {number} pid - the caller's process id.
 * @returns {boolean} whether a record was removed.
 */
export function removeStateOf(path, pid) {
  const read = readState(path);
  if (read.kind === 'absent') return false;
  if (read.kind === 'unreadable') {
    // A record this module cannot read cannot be shown to belong to anyone, and
    // leaving it would make the next start see an unreadable gateway. The
    // caller names the removal.
    try {
      rmSync(path, { force: true });
      return true;
    } catch {
      return false;
    }
  }
  if (read.state.pid !== pid) return false;
  try {
    rmSync(path, { force: true });
    return true;
  } catch {
    return false;
  }
}
