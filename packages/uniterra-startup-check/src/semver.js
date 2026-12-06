/**
 * Version ranges for the declared-dependency judgement.
 *
 * The check compares a range a plugin declares with the version a provider —
 * the installation or a bundled member — actually has on disk. It reads only
 * `package.json` data, so it implements the range forms those declarations use
 * instead of taking a dependency on a full semver implementation. A form
 * outside the supported set is reported as unsupported with its own reason; it
 * is never guessed into "satisfied".
 *
 * Satisfied ranges follow the host's own rule for a plugin's declared
 * requirements: prereleases participate in ranges
 * (`semver.satisfies(..., { includePrerelease: true })` in
 * `@deepseek-ai/dsh-app-boot`'s plugin compatibility evaluator). An empty
 * range is unsatisfied, which is the host's reading too.
 *
 * Supported forms: `*`/`x`, a bare partial (`1`, `1.2`, `1.2.3`, `1.x`,
 * `1.2.x`), and `=`, `^`, `~`, `>`, `>=`, `<`, `<=` comparators over a
 * `major[.minor[.patch]][-prerelease]` version, space-separated for
 * conjunction and `||` for union.
 *
 * Unsupported forms, each named in the returned reason: hyphen ranges,
 * `!=`, wildcard components inside a comparator other than `^`/`~`/bare,
 * prereleases on a partial version, and any protocol specifier
 * (`workspace:` outside `^`/`~`/`*`, `npm:`, `file:`, `link:`, `portal:`,
 * `catalog:`, `git:`, `github:`, `http(s):`).
 */

/**
 * A parsed version.
 * @typedef {{ major: number, minor: number, patch: number, prerelease: string[], text: string }} Version
 */

/**
 * One bound a version must meet.
 * @typedef {{ operator: '=' | '>' | '>=' | '<' | '<=', version: Version }} Comparator
 */

/**
 * A parsed range: alternatives (`||`) of conjunction sets.
 * @typedef {{ kind: 'comparators', sets: Comparator[][] } | { kind: 'any' } | { kind: 'empty' } | { kind: 'unsupported', reason: string }} Range
 */

/**
 * The outcome of comparing one version with one range.
 * @typedef {{ kind: 'satisfied' } | { kind: 'unsatisfied', reason: 'empty-range' | 'range-not-met' } | { kind: 'unsupported', reason: string }} Verdict
 */

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const PARTIAL =
  /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const PROTOCOL = /^(?:workspace|npm|file|link|portal|catalog|git|git\+|github|https?):/i;
const HYPHEN = /\s+-\s+/;

/**
 * Parse a full version, including an optional prerelease.
 * @param text - the version string.
 * @returns the parsed version, or undefined when the text is not a version.
 */
function parseVersion(text) {
  if (typeof text !== 'string') return undefined;
  const match = VERSION.exec(text.trim());
  if (match === null) return undefined;
  const prerelease = match[4] === undefined ? [] : match[4].split('.');
  if (prerelease.some((identifier) => identifier === '')) return undefined;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease,
    text: text.trim(),
  };
}

/**
 * Order two versions the way semver does, prerelease identifiers included.
 * @param left - the left version.
 * @param right - the right version.
 * @returns a negative number, zero, or a positive number.
 */
function compareVersions(left, right) {
  for (const field of ['major', 'minor', 'patch']) {
    if (left[field] !== right[field]) return left[field] < right[field] ? -1 : 1;
  }
  return comparePrerelease(left.prerelease, right.prerelease);
}

/**
 * Order two prerelease identifier lists; an absent list is the release itself.
 * @param left - the left identifiers.
 * @param right - the right identifiers.
 * @returns a negative number, zero, or a positive number.
 */
function comparePrerelease(left, right) {
  if (left.length === 0 && right.length === 0) return 0;
  if (left.length === 0) return 1;
  if (right.length === 0) return -1;
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const leftIdentifier = left[index];
    const rightIdentifier = right[index];
    if (leftIdentifier === undefined) return -1;
    if (rightIdentifier === undefined) return 1;
    const leftNumeric = /^\d+$/.test(leftIdentifier);
    const rightNumeric = /^\d+$/.test(rightIdentifier);
    if (leftNumeric && rightNumeric) {
      const difference = Number(leftIdentifier) - Number(rightIdentifier);
      if (difference !== 0) return difference < 0 ? -1 : 1;
    } else if (leftNumeric) {
      return -1;
    } else if (rightNumeric) {
      return 1;
    } else if (leftIdentifier !== rightIdentifier) {
      return leftIdentifier < rightIdentifier ? -1 : 1;
    }
  }
  return 0;
}

/**
 * Parse a `major[.minor[.patch]]` component list, wildcards allowed.
 * @param text - the version text without an operator.
 * @returns the components and prerelease, or undefined when unsupported.
 */
function parsePartial(text) {
  const match = PARTIAL.exec(text);
  if (match === null) return undefined;
  const component = (value) =>
    value === undefined || /^[xX*]$/.test(value) ? undefined : Number(value);
  const major = component(match[1]);
  const minor = component(match[2]);
  const patch = component(match[3]);
  // A wildcard before a definite component ("1.x.3") has no meaning.
  if (major === undefined && (minor !== undefined || patch !== undefined)) return undefined;
  if (minor === undefined && patch !== undefined) return undefined;
  const prerelease = match[4] === undefined ? [] : match[4].split('.');
  if (prerelease.some((identifier) => identifier === '')) return undefined;
  // A prerelease needs all three components to name a version.
  if (prerelease.length > 0 && patch === undefined) return undefined;
  return { major, minor, patch, prerelease };
}

/**
 * Build a version from partial components, defaulting the absent ones to zero.
 * @param parts - the partial components.
 * @returns the version.
 */
function versionOf(parts) {
  return {
    major: parts.major ?? 0,
    minor: parts.minor ?? 0,
    patch: parts.patch ?? 0,
    prerelease: parts.prerelease,
    text:
      `${parts.major ?? 0}.${parts.minor ?? 0}.${parts.patch ?? 0}` +
      (parts.prerelease.length === 0 ? '' : `-${parts.prerelease.join('.')}`),
  };
}

/**
 * One comparator over a definite version text.
 * @param operator - the comparison.
 * @param text - the definite version text.
 * @returns the comparator.
 */
function comparator(operator, text) {
  const version = parseVersion(text);
  if (version === undefined)
    throw new Error(`generated comparator version ${JSON.stringify(text)} is invalid`);
  return { operator, version };
}

/**
 * Expand one whitespace-separated range token into its comparators.
 * @param token - the token.
 * @returns the comparators, an empty list for "any", or undefined when unsupported.
 */
function expandToken(token) {
  if (/^(?:\*|x|X)$/.test(token)) return [];
  const match = /^(\^|~|>=|<=|>|<|=)?(.*)$/.exec(token);
  if (match === null) return undefined;
  const operator = match[1] ?? '';
  const parts = parsePartial(match[2]);
  if (parts === undefined) return undefined;
  const { major, minor, patch } = parts;
  if (major === undefined) {
    // "=*" and friends name no version.
    return operator === '' ? [] : undefined;
  }
  const lower = versionOf(parts);
  if (operator === '' || operator === '=') {
    if (minor === undefined || patch === undefined) {
      if (operator === '=') return undefined;
      if (minor === undefined)
        return [comparator('>=', `${major}.0.0`), comparator('<', `${major + 1}.0.0`)];
      return [comparator('>=', `${major}.${minor}.0`), comparator('<', `${major}.${minor + 1}.0`)];
    }
    return [comparator('=', lower.text)];
  }
  if (operator === '^') {
    let upper;
    if (major > 0) upper = `${major + 1}.0.0`;
    else if (minor === undefined) upper = '1.0.0';
    else if (minor > 0) upper = `0.${minor + 1}.0`;
    else if (patch === undefined) upper = '0.1.0';
    else upper = `0.0.${patch + 1}`;
    return [comparator('>=', lower.text), comparator('<', upper)];
  }
  if (operator === '~') {
    const upper = minor === undefined ? `${major + 1}.0.0` : `${major}.${minor + 1}.0`;
    return [comparator('>=', lower.text), comparator('<', upper)];
  }
  // A wildcard inside a strict bound names a range, not a bound.
  if (minor === undefined || patch === undefined) return undefined;
  return [comparator(operator, lower.text)];
}

/**
 * Parse a declared range.
 * @param text - the declared range.
 * @returns the parsed range.
 */
function parseRange(text) {
  if (typeof text !== 'string') return { kind: 'unsupported', reason: 'range is not a string' };
  const trimmed = text.trim();
  if (trimmed === '') return { kind: 'empty' };
  if (PROTOCOL.test(trimmed))
    return { kind: 'unsupported', reason: `protocol specifier ${JSON.stringify(trimmed)}` };
  const sets = [];
  for (const alternative of trimmed.split('||')) {
    const candidate = alternative.trim();
    if (candidate === '') return { kind: 'unsupported', reason: 'empty alternative' };
    if (HYPHEN.test(candidate))
      return { kind: 'unsupported', reason: `hyphen range ${JSON.stringify(candidate)}` };
    const comparators = [];
    for (const token of candidate.split(/\s+/)) {
      const expanded = expandToken(token);
      if (expanded === undefined)
        return { kind: 'unsupported', reason: `range token ${JSON.stringify(token)}` };
      comparators.push(...expanded);
    }
    sets.push(comparators);
  }
  return { kind: 'comparators', sets };
}

/**
 * Whether a version meets one comparator.
 * @param bound - the comparator.
 * @param version - the version to test.
 * @returns whether the comparator holds.
 */
function holds(bound, version) {
  const order = compareVersions(version, bound.version);
  switch (bound.operator) {
    case '=':
      return order === 0;
    case '>':
      return order > 0;
    case '>=':
      return order >= 0;
    case '<':
      return order < 0;
    case '<=':
      return order <= 0;
  }
}

/**
 * Compare one version with one declared range.
 * @param version - the provider's version.
 * @param range - the declared range.
 * @returns whether the range is satisfied, unsatisfied, or unsupported.
 */
export function evaluateRange(version, range) {
  const parsed = parseVersion(version);
  if (parsed === undefined)
    return {
      kind: 'unsupported',
      reason: `provider version ${JSON.stringify(version)} is not a version`,
    };
  const parsedRange = parseRange(range);
  switch (parsedRange.kind) {
    case 'empty':
      return { kind: 'unsatisfied', reason: 'empty-range' };
    case 'unsupported':
      return { kind: 'unsupported', reason: parsedRange.reason };
    case 'any':
      return { kind: 'satisfied' };
    case 'comparators':
      return parsedRange.sets.some((set) => set.every((bound) => holds(bound, parsed)))
        ? { kind: 'satisfied' }
        : { kind: 'unsatisfied', reason: 'range-not-met' };
  }
}
