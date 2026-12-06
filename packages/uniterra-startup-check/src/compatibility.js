/**
 * Judging one user-installed plugin's declared requirements.
 *
 * The judgement reads declarations only: a plugin's own `package.json` fields
 * against the versions the installation and the bundled members have on disk.
 * Nothing the plugin exports is imported, required, or executed, and nothing is
 * probed at run time.
 *
 * The installation's runtime version is the version the bundled manifest pins
 * for its `installation` member (`@deepseek-ai/dsh-base`), which is the same
 * release the running dsh was built from.
 *
 * Requirements are read the way the host reads them for a plugin's admission:
 * an own `engines.dsh` decides alone and `peerDependencies` are then ignored;
 * otherwise every `@deepseek-ai/dsh` or `@deepseek-ai/dsh-*` peer is a runtime
 * requirement, and `workspace:^`, `workspace:~`, `workspace:*` mean the running
 * runtime (`@deepseek-ai/dsh-app-boot`'s `evaluatePluginCompatibility`).
 *
 * A declared package that neither the installation nor a bundled member
 * provides is not a conflict: there is no declared provider to disagree with,
 * and the plugin's own installed copy is not part of the comparison. A range
 * form outside {@link ./semver.js}'s supported set is reported as unsupported
 * with its own reason rather than resolved either way.
 */

import { evaluateRange } from './semver.js';

/** The dsh runtime package name the host's own compatibility rule recognises. */
const DSH_PACKAGE = '@deepseek-ai/dsh';

/** Peer ranges that name the running runtime rather than a published version. */
const RUNTIME_WORKSPACE_RANGES = new Set(['workspace:^', 'workspace:~', 'workspace:*']);

/**
 * A version a plugin's declared requirement is compared with.
 * @typedef {{ label: string, version: string }} Provider
 */

/**
 * One unmet declared requirement.
 * @typedef {{
 *   requirement: string,
 *   range: string,
 *   provider: string,
 *   providerVersion: string,
 *   reason: string,
 * }} Conflict
 */

/**
 * One declaration the judgement could not decide, with the named reason.
 * @typedef {{ subject: string, reason: string, detail: string }} JudgementUnsupported
 */

/**
 * The judgement of one plugin.
 * @typedef {{ conflicts: Conflict[], unsupported: JudgementUnsupported[] }} Judgement
 */

/**
 * Whether a package name is the dsh runtime or one of its packages.
 * @param name - the package name.
 * @returns whether the name belongs to the dsh runtime family.
 */
function isDshPackageName(name) {
  return name === DSH_PACKAGE || name.startsWith(`${DSH_PACKAGE}-`);
}

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * An own field of a manifest, or undefined when the field is absent.
 * @param manifest - the plugin manifest.
 * @param field - the field name.
 * @returns the own value.
 */
function own(manifest, field) {
  return Object.hasOwn(manifest, field) ? manifest[field] : undefined;
}

/**
 * Judge one plugin's declared requirements.
 * @param manifest - the plugin's own `package.json` value.
 * @param options - the runtime version and the provider lookup.
 * @returns the unmet requirements and the declarations that could not be decided.
 */
export function judgePlugin(manifest, { runtimeVersion, providerOf }) {
  /** @type {Conflict[]} */
  const conflicts = [];
  /** @type {JudgementUnsupported[]} */
  const unsupported = [];

  /**
   * Compare one declared requirement with one provider.
   * @param requirement - the declared key, as the reason should name it.
   * @param range - the declared range.
   * @param provider - the version to compare with, or undefined for no declared provider.
   */
  const judge = (requirement, range, provider) => {
    if (provider === undefined) return;
    if (typeof range !== 'string') {
      unsupported.push({
        subject: requirement,
        reason: 'requirement-not-a-string',
        detail: `${requirement} is declared as ${JSON.stringify(range)} instead of a version range`,
      });
      return;
    }
    const verdict = evaluateRange(provider.version, range);
    if (verdict.kind === 'satisfied') return;
    if (verdict.kind === 'unsupported') {
      unsupported.push({
        subject: requirement,
        reason: `range-unsupported: ${verdict.reason}`,
        detail: `${requirement}@${range} cannot be decided against ${provider.label} at ${provider.version}`,
      });
      return;
    }
    conflicts.push({
      requirement,
      range,
      provider: provider.label,
      providerVersion: provider.version,
      reason: `${requirement}@${range} is not met by ${provider.label} at ${provider.version}`,
    });
  };

  const installation = { label: 'the installation', version: runtimeVersion };
  const engines = own(manifest, 'engines');
  const peers = own(manifest, 'peerDependencies');
  const dependencies = own(manifest, 'dependencies');

  if (engines !== undefined && !isPlainObject(engines)) {
    unsupported.push({
      subject: 'engines',
      reason: 'engines-not-an-object',
      detail: 'engines is declared but is not a JSON object',
    });
  } else {
    const dshRange = engines === undefined ? undefined : own(engines, 'dsh');
    if (dshRange !== undefined) {
      if (typeof dshRange === 'string') judge('engines.dsh', dshRange, installation);
      else
        unsupported.push({
          subject: 'engines.dsh',
          reason: 'requirement-not-a-string',
          detail: `engines.dsh is declared as ${JSON.stringify(dshRange)}`,
        });
    } else if (peers !== undefined && !isPlainObject(peers)) {
      unsupported.push({
        subject: 'peerDependencies',
        reason: 'peerDependencies-not-an-object',
        detail: 'peerDependencies is declared but is not a JSON object',
      });
    } else if (peers !== undefined) {
      for (const [name, range] of Object.entries(peers)) {
        if (!isDshPackageName(name)) continue;
        judge(name, RUNTIME_WORKSPACE_RANGES.has(range) ? '*' : range, installation);
      }
    }
  }

  if (dependencies !== undefined && !isPlainObject(dependencies)) {
    unsupported.push({
      subject: 'dependencies',
      reason: 'dependencies-not-an-object',
      detail: 'dependencies is declared but is not a JSON object',
    });
  } else if (dependencies !== undefined) {
    for (const [name, range] of Object.entries(dependencies)) {
      const dshPackage = isDshPackageName(name);
      if (typeof range === 'string' && RUNTIME_WORKSPACE_RANGES.has(range)) {
        if (!dshPackage) {
          unsupported.push({
            subject: name,
            reason: 'workspace-protocol-outside-an-installation',
            detail: `${name} is declared as ${range}, which only an installation checkout can resolve`,
          });
          continue;
        }
        judge(name, '*', installation);
        continue;
      }
      judge(name, range, dshPackage ? installation : providerOf(name));
    }
  }

  if (peers !== undefined && isPlainObject(peers)) {
    for (const [name, range] of Object.entries(peers)) {
      if (isDshPackageName(name)) continue;
      if (typeof range === 'string' && RUNTIME_WORKSPACE_RANGES.has(range)) {
        unsupported.push({
          subject: name,
          reason: 'workspace-protocol-outside-an-installation',
          detail: `${name} is declared as ${range}, which only an installation checkout can resolve`,
        });
        continue;
      }
      judge(name, range, providerOf(name));
    }
  }

  return { conflicts, unsupported };
}
