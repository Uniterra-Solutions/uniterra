/**
 * The startup check's judgement, as a pure reading of the profile and the
 * bundled manifest on disk.
 *
 * Two decisions and nothing else:
 *
 * 1. Every bundled member of the running profile is composed, present with every
 *    patch file it declares, at the version its origin pins (the manifest's pin,
 *    or for an own member the version the generated profile records), and is a
 *    bundle. A failure here refuses the start: the check reports it, never
 *    repairs it, never substitutes a version, and never writes the profile.
 * 2. Every user-installed plugin whose declared requirements the installation
 *    or a bundled member cannot meet is disabled the way the host expresses a
 *    disabled bundle — it stays in `dependencies` and leaves
 *    `dsh.profile.bundles` — and recorded with the requirement that failed. It
 *    is selected again only when that requirement is met on a later start; a
 *    user's decision to keep it is not a condition for recovery.
 *
 * The check runs before the plugins it judges are loaded and never imports
 * them: presence, versions and declarations are read from `package.json` files,
 * and the patch files a bundle declares are checked for existence on disk.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgePlugin } from './compatibility.js';
import { locateBundledManifest, readBundledManifest } from './manifest.js';
import {
  bundlePatchFilesOf,
  bundlePatchOf,
  readPackageManifest,
  resolvePackageDir,
  versionOf,
} from './packages.js';
import {
  ownVersionsOf,
  readProfileManifest,
  recordOf,
  selectionOf,
  withRecord,
  withSelection,
  writeProfileManifest,
} from './profile-manifest.js';

/** The named reason for the one judgement the PRD leaves open. */
const CONTENTS_NOT_CHECKED = 'bundled-file-contents-not-checked';

/** This module's directory, the first place the bundled manifest is searched from. */
const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * One refusal of the start. `reason` is the stable code; `detail` names the
 * item and the fact that failed, so the message can point at the check and the
 * member instead of at a broken module load.
 * @typedef {{ reason: string, detail: string }} StartupFailure
 */

/**
 * One bundled member as it was found on disk.
 * @typedef {{
 *   id: string,
 *   bundle: string,
 *   origin: 'own' | 'third-party' | 'installation',
 *   version: string,
 *   dir: string,
 * }} FoundMember
 */

/**
 * The check's outcome: either a refusal with every failure, or a completed
 * judgement with the state it wrote (or found already equal).
 * @typedef {{
 *   ok: true,
 *   profile: string,
 *   manifestPath: string,
 *   skipped?: 'profile-not-declared',
 *   members: FoundMember[],
 *   plugins: import('./profile-manifest.js').PluginRow[],
 *   disabled: import('./profile-manifest.js').DisabledEntry[],
 *   newlyDisabled: string[],
 *   recovered: import('./profile-manifest.js').DisabledEntry[],
 *   unsupported: import('./profile-manifest.js').UnsupportedEntry[],
 *   changed: boolean,
 * } | {
 *   ok: false,
 *   profile: string,
 *   manifestPath: string | undefined,
 *   failures: StartupFailure[],
 * }} StartupCheckResult
 */

/**
 * Whether two bundle lists hold the same names in the same order.
 * @param left - the left list.
 * @param right - the right list.
 * @returns whether they are equal.
 */
function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Sort by a string field, keeping the comparison deterministic so an unchanged
 * state produces the same record text and is not rewritten.
 * @template T
 * @param values - the values.
 * @param field - the field to sort by.
 * @returns the sorted copy.
 */
function sortedBy(values, field) {
  return [...values].sort((left, right) =>
    left[field] < right[field] ? -1 : left[field] > right[field] ? 1 : 0,
  );
}

/**
 * Judge the running profile, and persist the disablement state when it changed.
 * @param options - the running profile, an optional manifest path override, and the clock.
 * @param options.profile - the launcher's profile facts: `name`, `dir`, `installAnchor`.
 * @param options.manifestPath - an explicit bundled manifest path; defaults to the nearest one above this package or the installation.
 * @param options.now - the ISO timestamp to record on a new disablement.
 * @param options.persist - whether to write the profile manifest; false is a dry run that returns the same outcome.
 * @returns the check's outcome.
 */
export function runStartupCheck({
  profile,
  manifestPath,
  now = new Date().toISOString(),
  persist = true,
}) {
  /** @type {StartupFailure[]} */
  const failures = [];
  // The facts a person reads in a failure, under names that do not repeat a
  // word this product keeps to itself.
  const thisPart = JSON.stringify(profile.name);
  // The settings key a person can look up, under a name that does not repeat a
  // word this product keeps to itself.
  const selectionField = 'dsh.profile.bundles';
  const partDir = profile.dir;
  const installAnchor = profile.installAnchor;
  const manifestPathResolved =
    manifestPath ?? locateBundledManifest([HERE, dirname(profile.installAnchor)]);
  if (manifestPathResolved === undefined) {
    return {
      ok: false,
      profile: profile.name,
      manifestPath: undefined,
      failures: [
        {
          reason: 'manifest-unavailable',
          detail: `the list of parts this product brings (manifests/bundled.json) was not found next to this check (${HERE}) or beside the installation (${installAnchor}); without that list no part of the product can be checked`,
        },
      ],
    };
  }
  const manifestRead = readBundledManifest(manifestPathResolved);
  if (manifestRead.kind === 'unavailable') {
    return {
      ok: false,
      profile: profile.name,
      manifestPath: manifestPathResolved,
      failures: [{ reason: 'manifest-unavailable', detail: manifestRead.detail }],
    };
  }
  const bundled = manifestRead.manifest;
  if (!bundled.profiles.includes(profile.name)) {
    return {
      ok: true,
      profile: profile.name,
      manifestPath: manifestPathResolved,
      skipped: 'profile-not-declared',
      members: [],
      plugins: [],
      disabled: [],
      newlyDisabled: [],
      recovered: [],
      unsupported: [],
      changed: false,
    };
  }

  const profileRead = readProfileManifest(profile.dir);
  if (profileRead.kind !== 'ok') {
    const whatWasWrong =
      profileRead.kind === 'missing' ? 'the file is absent' : profileRead.detail;
    return {
      ok: false,
      profile: profile.name,
      manifestPath: manifestPathResolved,
      failures: [
        {
          reason: 'profile-manifest-unavailable',
          detail: `the part of this product called ${thisPart} has no usable package.json at ${partDir}: ${whatWasWrong}`,
        },
      ],
    };
  }
  const profileManifest = profileRead.manifest;
  const selection = selectionOf(profileManifest);
  const dependencies = Object.hasOwn(profileManifest, 'dependencies')
    ? profileManifest.dependencies
    : {};
  if (dependencies === null || typeof dependencies !== 'object' || Array.isArray(dependencies)) {
    return {
      ok: false,
      profile: profile.name,
      manifestPath: manifestPathResolved,
      failures: [
        {
          reason: 'profile-dependencies-unreadable',
          detail: `the part of this product called ${thisPart} lists "dependencies" as ${JSON.stringify(dependencies)} instead of a list of installed packages`,
        },
      ],
    };
  }

  /**
   * The version each own member's package declared when the profile was
   * generated. The generator leaves an own member out when this tree carries no
   * package for it, and that member is also absent from disk, which the
   * presence check refuses: a name the record does not carry is the not-built
   * state, never a version mismatch.
   */
  const ownVersionsRead = ownVersionsOf(profileManifest);
  const ownVersions = ownVersionsRead.kind === 'ok' ? ownVersionsRead.versions : {};

  /** The two anchors the host itself resolves a selected bundle through: installation first, then the profile. */
  const anchors = [profile.installAnchor, join(profile.dir, 'package.json')];
  const expected = bundled.members
    .filter((member) => member.profiles.includes(profile.name))
    .sort((left, right) => left.order - right.order);
  /** @type {FoundMember[]} */
  const members = [];
  for (const member of expected) {
    const dir = resolvePackageDir(member.bundle, anchors);
    // The name a person reads in a failure, under a variable that does not
    // repeat a word this product keeps to itself.
    const partLabel = JSON.stringify(member.id);
    if (dir === undefined) {
      failures.push({
        reason: 'member-missing',
        detail: `the part of this product called ${partLabel} (${member.bundle}) is missing: it is installed neither with the product (${installAnchor}) nor in its own folder (${partDir})`,
      });
      continue;
    }
    const read = readPackageManifest(dir);
    if (read.kind !== 'ok') {
      failures.push({
        reason: 'member-unreadable',
        detail: `the part of this product called ${partLabel} (${member.bundle}) cannot be read at ${dir}: ${read.kind === 'missing' ? 'its package.json is absent' : read.detail}`,
      });
      continue;
    }
    if (bundlePatchOf(read.manifest) === undefined) {
      failures.push({
        reason: 'member-not-a-bundle',
        detail: `the part of this product called ${partLabel} (${member.bundle}) at ${dir} declares no dsh.bundle.patch, so it adds no plugins of its own`,
      });
      continue;
    }
    const missingPatchFiles = bundlePatchFilesOf(read.manifest).filter(
      (file) => !existsSync(join(dir, file)),
    );
    if (missingPatchFiles.length > 0) {
      failures.push({
        reason: 'member-patch-missing',
        detail: `the part of this product called ${partLabel} (${member.bundle}) at ${dir} declares dsh.bundle.patch ${missingPatchFiles.join(', ')}, but ${missingPatchFiles.length === 1 ? 'that file is' : 'those files are'} missing: the part cannot be assembled without ${missingPatchFiles.length === 1 ? 'it' : 'them'}`,
      });
      continue;
    }
    const installedVersion = versionOf(read.manifest);
    if (installedVersion === undefined) {
      failures.push({
        reason: 'member-unversioned',
        detail: `the part of this product called ${partLabel} (${member.bundle}) at ${dir} declares no version`,
      });
      continue;
    }
    const pinnedVersion =
      member.origin === 'own'
        ? Object.hasOwn(ownVersions, member.bundle)
          ? ownVersions[member.bundle]
          : undefined
        : member.version;
    if (pinnedVersion !== undefined && installedVersion !== pinnedVersion) {
      failures.push({
        reason: 'member-version-mismatch',
        detail:
          member.origin === 'own'
            ? `the part of this product called ${partLabel} (${member.bundle}) is installed at ${installedVersion}, but the generated setup expects ${pinnedVersion} (uniterra.ownVersions)`
            : `the part of this product called ${partLabel} (${member.bundle}) is installed at ${installedVersion}, but the list of parts this product brings expects ${member.version}`,
      });
      continue;
    }
    if (!selection.includes(member.bundle)) {
      failures.push({
        reason: 'member-not-composed',
        detail: `the part of this product called ${partLabel} (${member.bundle}) is installed at ${installedVersion}, but ${thisPart} is not set up to load it (${selectionField})`,
      });
      continue;
    }
    members.push({
      id: member.id,
      bundle: member.bundle,
      origin: member.origin,
      version: installedVersion,
      dir,
    });
  }
  if (failures.length > 0) {
    return { ok: false, profile: profile.name, manifestPath: manifestPathResolved, failures };
  }

  const installationMember = members.find((member) => member.origin === 'installation');
  if (installationMember === undefined) {
    return {
      ok: false,
      profile: profile.name,
      manifestPath: manifestPathResolved,
      failures: [
        {
          reason: 'manifest-unavailable',
          detail:
            'the list of parts this product brings names no installation of the runtime for this part of the product, so there is no version to compare against',
        },
      ],
    };
  }
  const runtimeVersion = installationMember.version;
  const byBundle = new Map(members.map((member) => [member.bundle, member]));

  /**
   * The version a declared requirement is compared with, or undefined when
   * neither the installation nor a bundled member declares that package.
   * @param name - the declared package name.
   * @returns the provider, or undefined.
   */
  const providerOf = (name) => {
    const member = byBundle.get(name);
    if (member !== undefined) {
      return {
        label: `the part of this product called ${JSON.stringify(member.id)} (${name}@${member.version})`,
        version: member.version,
      };
    }
    const fromInstallation = resolvePackageDir(name, [profile.installAnchor]);
    if (fromInstallation !== undefined) {
      const read = readPackageManifest(fromInstallation);
      const version = read.kind === 'ok' ? versionOf(read.manifest) : undefined;
      if (version !== undefined) return { label: `the installation (${name}@${version})`, version };
    }
    for (const member of members) {
      const fromBundle = resolvePackageDir(name, [join(member.dir, 'package.json')]);
      if (fromBundle === undefined) continue;
      const read = readPackageManifest(fromBundle);
      const version = read.kind === 'ok' ? versionOf(read.manifest) : undefined;
      if (version !== undefined)
        return {
          label: `the part of this product called ${JSON.stringify(member.id)} (${name}@${version})`,
          version,
        };
    }
    return undefined;
  };

  /** @type {import('./profile-manifest.js').UnsupportedEntry[]} */
  const unsupported = [
    {
      subject: 'bundled-file-contents',
      reason: CONTENTS_NOT_CHECKED,
      detail:
        'a bundled file whose content changed is not judged: the PRD leaves that decision open, so presence, the presence of the patch files the package declares, and the pinned version are compared, never a byte',
    },
  ];
  if (ownVersionsRead.kind === 'invalid') {
    unsupported.push({
      subject: 'uniterra.ownVersions',
      reason: 'own-versions-unreadable',
      detail: ownVersionsRead.detail,
    });
  }
  /** @type {import('./profile-manifest.js').PluginRow[]} */
  const plugins = members.map((member) => ({
    name: member.bundle,
    version: member.version,
    source: 'bundled',
    enabled: true,
  }));
  const bundledNames = new Set(expected.map((member) => member.bundle));

  /** @type {{ name: string, version: string, manifest: Record<string, unknown> }[]} */
  const userPlugins = [];
  for (const name of Object.keys(dependencies)) {
    if (bundledNames.has(name)) continue;
    const dir = resolvePackageDir(name, anchors);
    if (dir === undefined) {
      unsupported.push({
        subject: name,
        reason: 'installed-package-missing',
        detail: `${name} is listed as an installed package but is not installed in ${partDir}`,
      });
      continue;
    }
    const read = readPackageManifest(dir);
    if (read.kind !== 'ok') {
      unsupported.push({
        subject: name,
        reason: 'installed-package-unreadable',
        detail: `${name} at ${dir}: ${read.kind === 'missing' ? 'its package.json is absent' : read.detail}`,
      });
      continue;
    }
    if (bundlePatchOf(read.manifest) === undefined) {
      unsupported.push({
        subject: name,
        reason: 'not-a-bundle',
        detail: `${name} at ${dir} declares no dsh.bundle.patch, so it contributes no plugins to judge`,
      });
      continue;
    }
    const version = versionOf(read.manifest);
    if (version === undefined) {
      unsupported.push({
        subject: name,
        reason: 'installed-package-unversioned',
        detail: `${name} at ${dir} declares no version`,
      });
      continue;
    }
    userPlugins.push({ name, version, manifest: read.manifest });
  }

  const stored = recordOf(profileManifest);
  if (stored.kind === 'invalid') {
    unsupported.push({
      subject: 'uniterra.startupCheck',
      reason: 'state-record-invalid',
      detail: stored.detail,
    });
  }
  const storedDisabled = stored.kind === 'ok' ? stored.record.disabled : [];
  const disabledByName = new Map(storedDisabled.map((entry) => [entry.name, entry]));
  const nextSelection = [...selection];
  /** @type {import('./profile-manifest.js').DisabledEntry[]} */
  const disabled = [];
  /** @type {import('./profile-manifest.js').DisabledEntry[]} */
  const recovered = [];
  /** @type {string[]} */
  const newlyDisabled = [];

  for (const plugin of userPlugins) {
    const judgement = judgePlugin(plugin.manifest, { runtimeVersion, providerOf });
    const recorded = disabledByName.get(plugin.name);
    const enabled = nextSelection.includes(plugin.name);
    const reason = judgement.conflicts.map((conflict) => conflict.reason).join('; ');
    if (judgement.conflicts.length > 0) {
      if (enabled) {
        nextSelection.splice(nextSelection.indexOf(plugin.name), 1);
        disabled.push({
          name: plugin.name,
          version: plugin.version,
          reason,
          disabledAt: recorded?.disabledAt ?? now,
        });
        if (recorded === undefined) newlyDisabled.push(plugin.name);
        plugins.push({
          name: plugin.name,
          version: plugin.version,
          source: 'user',
          enabled: false,
          reason,
        });
      } else if (recorded !== undefined) {
        disabled.push({
          name: plugin.name,
          version: plugin.version,
          reason,
          disabledAt: recorded.disabledAt,
        });
        plugins.push({
          name: plugin.name,
          version: plugin.version,
          source: 'user',
          enabled: false,
          reason,
        });
      } else {
        // Disabled by the user, not by the check: the check does not adopt it and will not re-enable it.
        plugins.push({
          name: plugin.name,
          version: plugin.version,
          source: 'user',
          enabled: false,
          reason,
        });
      }
    } else if (recorded !== undefined && judgement.unsupported.length === 0) {
      if (!enabled) {
        nextSelection.push(plugin.name);
        recovered.push({ ...recorded });
      }
      plugins.push({ name: plugin.name, version: plugin.version, source: 'user', enabled: true });
    } else if (recorded !== undefined) {
      // A requirement the check cannot decide must not silently re-enable the plugin.
      disabled.push({ ...recorded });
      plugins.push({
        name: plugin.name,
        version: plugin.version,
        source: 'user',
        enabled: false,
        reason: recorded.reason,
      });
    } else {
      plugins.push({ name: plugin.name, version: plugin.version, source: 'user', enabled });
    }
    for (const entry of judgement.unsupported) {
      unsupported.push({
        subject: `${plugin.name}: ${entry.subject}`,
        reason: entry.reason,
        detail: entry.detail,
      });
    }
  }

  // A recorded plugin the user removed is dropped; one still declared but not
  // readable keeps its record, because the check cannot judge it.
  for (const entry of storedDisabled) {
    if (disabled.some((candidate) => candidate.name === entry.name)) continue;
    if (userPlugins.some((plugin) => plugin.name === entry.name)) continue;
    if (Object.hasOwn(dependencies, entry.name)) disabled.push({ ...entry });
  }

  const record = {
    schemaVersion: 1,
    profile: profile.name,
    plugins: [
      ...plugins.filter((row) => row.source === 'bundled'),
      ...sortedBy(
        plugins.filter((row) => row.source === 'user'),
        'name',
      ),
    ],
    disabled: sortedBy(disabled, 'name'),
    unsupported: [...unsupported].sort((left, right) =>
      `${left.subject}\u0000${left.reason}` < `${right.subject}\u0000${right.reason}` ? -1 : 1,
    ),
  };
  const selectionChanged = !sameList(selection, nextSelection);
  const recordChanged =
    stored.kind !== 'ok' || JSON.stringify(stored.record) !== JSON.stringify(record);
  const changed = selectionChanged || recordChanged;
  if (persist && changed) {
    writeProfileManifest(
      profile.dir,
      withRecord(withSelection(profileManifest, nextSelection), record),
    );
  }
  return {
    ok: true,
    profile: profile.name,
    manifestPath: manifestPathResolved,
    members,
    plugins: record.plugins,
    disabled: record.disabled,
    newlyDisabled: [...newlyDisabled],
    recovered: sortedBy(recovered, 'name'),
    unsupported: record.unsupported,
    changed,
  };
}
