/**
 * The question a new capability has to answer before it is allowed to grow.
 *
 * Answering "does the remote feature still exist without this file?" — yes, and
 * that is the point: this file is not part of the feature at all. It is the
 * rule that keeps the feature from spreading again, written where the spreading
 * would happen.
 *
 * The rule
 * --------
 *
 * A new thing has exactly three honest places to go:
 *
 *   1. It is a question the core answers. It goes beside the other core modules
 *      of this directory, and it needs no door, because nothing outside the core
 *      is asked.
 *   2. It is part of reaching a machine. It joins one of the three domains in
 *      `transport.mjs` — `test`, `tunnel`, `credential` — and that file is where
 *      the whole interface is visible at once.
 *   3. It replaces the transport. It is another bundle exporting the same shape,
 *      and `transport.mjs`'s single address changes.
 *
 * What it cannot be is a second hand reaching through the bundle boundary: a
 * command module importing another file of the remote bundle directly. That is
 * how the feature grew four separate `loadTransportFrom` calls and a static
 * import that bypassed the "the bundle may not be installed" design entirely —
 * none of them wrong on their own, and together a door with no lock.
 *
 * Why it is data and not a paragraph
 * ----------------------------------
 *
 * A rule that lives only in a comment is a rule that holds until someone is in a
 * hurry. This file turns it into something a test can read, so `remote.test.mjs`
 * can refuse a violation without anyone remembering the rule.
 *
 * The probe is deliberately shallow: it reads the source of this directory, not
 * what the imports resolve to. It is a text check, and a text check can be
 * fooled by an import written in an unusual way. It is here because the failure
 * it prevents is the ordinary one — a person writing `import … from
 * '../../../packages/uniterra-remote/src/something.js'` while adding a feature —
 * and that failure it catches exactly.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This directory: the core's remote modules. */
export const REMOTE_DIRECTORY = dirname(fileURLToPath(import.meta.url));

/** The one file in this directory allowed to name the component. */
export const DOOR = 'transport.mjs';

/**
 * An import of another file of the component, wherever it is written from.
 *
 * The bundle is addressed as `packages/uniterra-remote/src/…`, which is how every
 * path in this repository reaches it. A relative path that climbs out of
 * `bin/lib/remote/` into the bundle is caught by the prefix; an absolute or
 * aliased one would not be, and none exists in this tree.
 */
const COMPONENT_IMPORT = /(?:from|import)\s*\(?\s*['"][^\n]*packages\/uniterra-remote\/src\//u;

/**
 * Every module of the core's remote feature.
 *
 * Tests are not modules of the feature: they are read by `node --test` rather
 * than by anything a person runs, and a sentence in one is a failure message
 * for a developer, not a line the product prints.
 * @returns the file names, sorted.
 */
export function remoteModuleNames() {
  return readdirSync(REMOTE_DIRECTORY)
    .filter((name) => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
    .sort();
}

/**
 * Read one module of the core's remote feature.
 * @param name - the file name.
 * @returns the source.
 */
export function readRemoteModule(name) {
  return readFileSync(join(REMOTE_DIRECTORY, name), 'utf8');
}

/**
 * The imports of the component written outside the one door.
 *
 * Each is one place where the feature grows a hand through the bundle boundary
 * that nobody had to argue for.
 * @returns one entry per violating line: the file, the line number and the text.
 */
export function strayComponentImports() {
  const stray = [];
  for (const name of remoteModuleNames()) {
    if (name === DOOR) continue;
    readRemoteModule(name)
      .split('\n')
      .forEach((text, index) => {
        if (COMPONENT_IMPORT.test(text))
          stray.push({ file: name, line: index + 1, text: text.trim() });
      });
  }
  return stray;
}

/**
 * The domains the one door declares, in the order it declares them.
 *
 * A byte-for-byte slice rather than a parse, because the shape is plain data:
 * the door writes `TRANSPORT_INTERFACE = { domain: ['method', …], … }` and this
 * reads exactly that.
 * @returns the interface as `{ domain: [methods] }`, or undefined when the
 *   declaration is gone.
 */
export function declaredInterface() {
  return interfaceNamed('TRANSPORT_INTERFACE');
}

/**
 * What a bundle must hand over, as the door declares it.
 *
 * The narrower half of the one interface: a bundle brings a store, and the door
 * turns it into the six questions the commands ask. Read the same way as
 * `TRANSPORT_INTERFACE`, so the two cannot be updated out of step.
 * @returns the shape as `{ domain: [methods] }`, or undefined when it is gone.
 */
export function bundleInterfaceDeclared() {
  return interfaceNamed('BUNDLE_INTERFACE');
}

/**
 * Read one `export const NAME = { … }` interface out of the door.
 * @param name - the exported constant's name.
 * @returns the shape as `{ domain: [methods] }`, or undefined when it is gone.
 */
function interfaceNamed(name) {
  const source = readRemoteModule(DOOR);
  const start = source.indexOf(`export const ${name} = {`);
  if (start === -1) return undefined;
  const end = source.indexOf('\n};', start);
  if (end === -1) return undefined;
  const body = source.slice(start, end);
  const shape = {};
  for (const match of body.matchAll(/^\s{2}([A-Za-z]+):\s*\[([^\]]*)\],/gmu)) {
    shape[match[1]] = match[2]
      .split(',')
      .map((one) => one.trim().replace(/^['"]|['"]$/gu, ''))
      .filter((one) => one !== '');
  }
  return shape;
}

/**
 * The address the door loads the transport from, as this module's own string.
 *
 * Kept in the door so a second transport is one line; read here so a test can
 * hold the one address against what it should be.
 * @returns the specifier, or undefined when the door no longer declares one.
 */
export function doorAddress() {
  const match = /export const TRANSPORT_ENTRY = '([^']+)'/u.exec(readRemoteModule(DOOR));
  return match === null ? undefined : match[1];
}

/**
 * What the bundle's transport exports, read as text.
 *
 * The bundle is parsed by hand rather than imported: importing it would need
 * `ssh2`, which is installed for the bundle's own package and not for the core,
 * and the test that uses this runs in the core. The shape is a literal written
 * in one place, and it is read the same way the door's own is.
 * @param bundleRoot - the repository's `packages/uniterra-remote` directory.
 * @returns the shape as `{ domain: [methods] }`, or undefined when it is gone.
 */
export function bundleInterface(bundleRoot) {
  let source;
  try {
    source = readFileSync(join(bundleRoot, 'src', 'transport.js'), 'utf8');
  } catch {
    return undefined;
  }
  const start = source.indexOf('export const remoteTransport = Object.freeze({');
  if (start === -1) return undefined;
  const body = source.slice(start);
  // The declaration ends at the `})` that closes `Object.freeze(` — not at the
  // first `})` after it, which is the first domain's own close. Reading too far
  // only widens the window; shortening the slice is what made an added method
  // invisible.
  const end = body.indexOf('\n})');
  const shape = {};
  let domain;
  for (const line of (end === -1 ? body : body.slice(0, end)).split('\n')) {
    const opened = /^\s{2}([A-Za-z]+):\s*Object\.freeze\(\{/u.exec(line);
    if (opened !== null) {
      domain = opened[1];
      shape[domain] = [];
      continue;
    }
    // Only the name is required after the colon. The first version of this
    // line also required a plain identifier, so a method wired to an arrow
    // function (`jumper: () => {}`) was invisible to the check — a rule that
    // silently skipped exactly the shape a hurried edit writes.
    const method = /^\s{4}([A-Za-z]+):/u.exec(line);
    if (method !== null && domain !== undefined) shape[domain].push(method[1]);
  }
  // A domain may also be a frozen object declared elsewhere and wired in by
  // name — `credential: credentialStore` — which is how a domain whose contents
  // belong to another module is written. The methods are then in that module,
  // so the shape of the domain is read from `credentials.js` rather than being
  // allowed to escape the check: a domain that was skipped here would be the one
  // the contract stops covering at all.
  // A domain wired in by name never opened with `Object.freeze(`, so the loop
  // above did not create it at all. Every `name: something` at this depth is
  // therefore asked about, and the ones that were frozen literals answer for
  // themselves.
  for (const line of (end === -1 ? body : body.slice(0, end)).split('\n')) {
    const wired = /^\s{2}([A-Za-z_$][\w$]*):\s*[A-Za-z_$][\w$]*,?\s*$/u.exec(line);
    if (wired === null || shape[wired[1]] !== undefined) continue;
    shape[wired[1]] = methodsOfWiredDomain(bundleRoot, source, wired[1]);
  }
  return shape;
}

/**
 * The methods of a domain wired in by another module's name.
 *
 * The name is whatever `credential: someObject` says, and the object is looked
 * for in the bundle's `credentials.js` — the one place a wired-in domain is
 * declared here today. A name this cannot find is reported as an empty list, so
 * the contract test fails on it rather than quietly passing a domain it never
 * read.
 * @param bundleRoot - the repository's `packages/uniterra-remote` directory.
 * @param transportSource - the bundle entry's text.
 * @param domain - the domain name to resolve.
 * @returns the method names, or an empty list.
 */
function methodsOfWiredDomain(bundleRoot, transportSource, domain) {
  const wired = new RegExp(`^\\s{2}${domain}:\\s*([A-Za-z_$][\\w$]*),?$`, 'mu').exec(
    transportSource,
  );
  if (wired === null) return [];
  const name = wired[1];
  let source;
  try {
    source = readFileSync(join(bundleRoot, 'src', 'credentials.js'), 'utf8');
  } catch {
    return [];
  }
  const start = source.indexOf(`export const ${name} = Object.freeze({`);
  if (start === -1) return [];
  const body = source.slice(start);
  const end = body.indexOf('\n})');
  const window = end === -1 ? body : body.slice(0, end);
  const methods = [];
  for (const line of window.split('\n').slice(1)) {
    const method = /^\s{2}([A-Za-z_$][\w$]*),?\s*$/u.exec(line);
    if (method !== null) methods.push(method[1]);
  }
  return methods;
}
