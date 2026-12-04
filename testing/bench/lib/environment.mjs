/**
 * The environment a machine already claims to have.
 *
 * The product's environment bundle reads `<home>/runtime/record.json` and, when
 * the record names the pinned versions, checks that the pieces it names run. A
 * record whose pieces are missing is `environment-broken`: the service is
 * provided, its `ready` rejects, and the desktop verb refuses with its own
 * `environment-not-configured: … is not ready (…)` sentence. That is the arm a
 * normal machine cannot reach (it provisions a working environment on its first
 * boot), and this module places it: the record with the pinned versions, the
 * runtime directories, and no node or package manager.
 *
 * A sample that does not name this state carries no record and lets the boot
 * provision the environment, which is every other sample in the bench.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './bundled-manifest.mjs';
import { fault } from './fault.mjs';

/** The record format the environment bundle reads (`packages/uniterra-runtime/src/record.js`). */
const RECORD_SCHEMA_VERSION = 1;

/** The record's directory inside a home (`packages/uniterra-runtime/src/pin.js`). */
const RUNTIME_DIRECTORY = 'runtime';

/** What the machine's environment may already be. */
const recordStates = ['broken'];

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The pinned versions, read from the repository's own pins. The runtime bundle's
 * `pin.js` is the authority; these are the same values the tree builds with.
 * @returns {{ node: string, pnpm: string }} the versions.
 */
function pinsOf() {
  const node = readFileSync(join(repoRoot, '.nvmrc'), 'utf8').trim().replace(/^v/, '');
  const spec = String(JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).packageManager ?? '');
  const pnpm = spec.slice(spec.lastIndexOf('@') + 1);
  if (node === '' || pnpm === '') {
    throw fault('machine-not-prepared', 'the environment pins cannot be read from .nvmrc and package.json, so a broken environment cannot be placed');
  }
  return { node, pnpm };
}

/**
 * Normalise one sample's `environment` description.
 * @param value - the parsed `environment` value, or undefined.
 * @returns {null | { record: 'broken' }} the environment state to place.
 * @throws {import('./fault.mjs').BenchFault} when the description is not one this contract can express.
 */
export function describeEnvironment(value) {
  if (value === undefined) return null;
  if (!isPlainObject(value)) throw fault('sample-unreadable', 'environment must be an object describing the environment the machine already carries');
  for (const field of Object.keys(value)) {
    if (field !== 'record') throw fault('sample-unreadable', 'environment carries ' + JSON.stringify(field) + '; accepted: record');
  }
  if (!recordStates.includes(value.record)) {
    throw fault('sample-unreadable', 'environment.record must be one of ' + recordStates.join(', ') + ', got ' + JSON.stringify(value.record));
  }
  return { record: value.record };
}

/**
 * Place one sample's pre-existing environment on a machine.
 *
 * `broken` writes a record that names the pinned versions and the standard
 * paths, with the runtime directories present and no pieces: the first check the
 * environment bundle makes (the PATH entry) fails, so a consumer's `ready`
 * rejects with `environment-broken`.
 * @param options - the machine and the environment description.
 * @param options.machine - the sample's scratch machine.
 * @param options.environment - the normalised environment, or null.
 * @param steps - the sample's step log to append to.
 * @returns {null | object} what the machine now carries.
 * @throws {import('./fault.mjs').BenchFault} when the record cannot be written.
 */
export function placeEnvironment({ machine, environment }, steps) {
  if (environment === null) return null;
  const pins = pinsOf();
  const root = join(machine.home, RUNTIME_DIRECTORY);
  const recordPath = join(root, 'record.json');
  try {
    mkdirSync(join(root, 'bin'), { recursive: true });
    mkdirSync(join(root, 'store'), { recursive: true });
    mkdirSync(join(root, 'cache'), { recursive: true });
    writeFileSync(
      recordPath,
      JSON.stringify(
        {
          schemaVersion: RECORD_SCHEMA_VERSION,
          node: { version: pins.node, root: join(root, 'node', pins.node) },
          packageManager: { name: 'pnpm', version: pins.pnpm, command: join(root, 'pnpm', 'bin', 'pnpm') },
          completedAt: new Date().toISOString(),
        },
        undefined,
        2,
      ) + '\n',
    );
  } catch (error) {
    throw fault('machine-not-prepared', 'the environment record could not be placed at ' + recordPath, {
      path: recordPath,
      message: error.message,
    });
  }
  steps.push({
    kind: 'environment',
    detail: 'placed a ' + environment.record + ' environment record at ' + recordPath + ': the record names node ' + pins.node + ' and pnpm ' + pins.pnpm + ' but no piece runs',
  });
  return { record: environment.record, recordPath, node: pins.node, pnpm: pins.pnpm };
}
