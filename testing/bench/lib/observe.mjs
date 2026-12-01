/**
 * The inventory the plugin manager reads, read back off the machine.
 *
 * The manager does not keep a second list: it reads the state the startup check
 * wrote into the profile manifest, under `uniterra.startupCheck` (PRD §5,
 * "the manager reads the same plugin state"). That record is the manager-visible
 * inventory, and it is the only place the two classes and each plugin's disabled
 * marking exist as data:
 *
 *   plugins[].source   `bundled` — the application brought it
 *                      `user`    — the user installed it
 *   plugins[].enabled  whether it is selected in `dsh.profile.bundles`
 *   disabled[]         the check's own record: which plugin is disabled and the
 *                      requirement that failed
 *
 * The bench reads this file after a boot and never writes it. When the record is
 * absent the inventory is reported as absent with the evidence, never as an
 * empty list: "nothing disabled" and "nothing was judged" are different answers.
 */

import { profileManifestPath, readProfileManifest } from './profile-manifest.mjs';

/**
 * One plugin row as the manager receives it.
 * @param row - the record's row.
 * @returns the row's name, version, class and disabled marking.
 */
function pluginRow(row) {
  return {
    name: row.name,
    version: row.version,
    source: row.source,
    enabled: row.enabled,
    ...(row.reason === undefined ? {} : { reason: row.reason }),
    // A row the record gives controls for keeps them: the manager's view model
    // decides which rows carry a remove or switch-off control, and a flow that
    // asserts a bundled row carries none must be able to see the field.
    ...(row.controls === undefined ? {} : { controls: row.controls }),
  };
}

/**
 * Read the manager-visible inventory off one machine.
 * @param options - the machine and the profile manifest the caller already read.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @param options.manifest - the profile manifest as the boot left it; read from
 *   disk when it is not given.
 * @returns {{
 *   kind: 'record' | 'absent',
 *   file: string,
 *   source: string,
 *   bundled: object[],
 *   user: object[],
 *   disabled: object[],
 *   unsupported: object[],
 *   why?: string,
 * }} the inventory, split into the two classes the manager presents.
 */
export function readManagerInventory({ home, profile, manifest }) {
  const file = profileManifestPath(home, profile);
  const parsed = manifest ?? readProfileManifest(file);
  const record = parsed?.uniterra?.startupCheck;
  const source = 'profiles/' + profile + '/package.json · uniterra.startupCheck (written by the boot, read by the plugin manager)';
  if (record === undefined) {
    return {
      kind: 'absent',
      file,
      source,
      bundled: [],
      user: [],
      disabled: [],
      unsupported: [],
      why: 'the profile manifest carries no uniterra.startupCheck record: no judgement completed on this machine — the check is not on it, or it refused the start before writing — so there is no inventory to read',
    };
  }
  if (record === null || typeof record !== 'object' || !Array.isArray(record.plugins)) {
    return {
      kind: 'absent',
      file,
      source,
      bundled: [],
      user: [],
      disabled: [],
      unsupported: [],
      why: 'the profile manifest carries an uniterra.startupCheck record the bench cannot read (no plugins list)',
    };
  }
  const plugins = record.plugins.map(pluginRow);
  return {
    kind: 'record',
    file,
    source,
    bundled: plugins.filter(row => row.source === 'bundled'),
    user: plugins.filter(row => row.source === 'user'),
    disabled: Array.isArray(record.disabled) ? record.disabled.map(entry => ({ ...entry })) : [],
    unsupported: Array.isArray(record.unsupported) ? record.unsupported.map(entry => ({ ...entry })) : [],
  };
}
