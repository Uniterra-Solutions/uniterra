/**
 * What the product occupies, in the three categories the user is shown, derived
 * from the footprint record and from nothing else (REQ-A-C-1).
 *
 * The rule this module exists to keep is I1: "in use" + "reclaimable" + "trash"
 * equals the footprint, within 5%. That is an identity, so it can only be kept
 * by the one place that knows every entry. A surface that adds up its own items
 * would produce a total that is plausible and wrong, and nobody would notice.
 *
 * The record names, for every location, what kind of thing it is:
 *
 *   in-use        the running version's pieces and the user's own data;
 *   rebuildable   build output, rebuilt without a network;
 *   download-cache  what was downloaded, downloaded again on the next build;
 *   archive       the delivery archive, never used after it is unpacked;
 *   trash         a tree already marked for removal, not part of anything live.
 *
 * An application bundle is in-use and is never offered for removal (D1): it is
 * the user's daily entry point, and removing it is the uninstall flow's job.
 */

import { sizeText } from '../../packages/uniterra-space/src/index.js';

/** The three groups the overview shows. */
const GROUPS = Object.freeze({
  'in-use': 'in-use',
  rebuildable: 'reclaimable',
  'download-cache': 'reclaimable',
  archive: 'reclaimable',
  trash: 'trash',
});

/** The sentences that say what each kind costs when it is removed. */
const COST = Object.freeze({
  rebuildable: 'the next package build takes about 2.5 minutes longer; no download is needed',
  'download-cache':
    'the next package build downloads it again (about 234 MB of Electron plus 803 MB of packages)',
  archive: 'it is never used after it was unpacked',
  trash: 'it was already marked for removal; nothing is in use that needs it',
});

/**
 * One group of the overview.
 * @typedef {{
 *   key: 'in-use' | 'reclaimable' | 'trash',
 *   title: string,
 *   bytes: number,
 *   entries: object[],
 * }} Group
 */

/**
 * The record's entries, grouped the way the user is asked to think about them.
 * @param {object} record - a footprint record.
 * @returns {Group[]} the three groups, always all three, in display order.
 */
export function groupsOf(record) {
  const groups = [
    { key: 'in-use', title: 'In use', bytes: 0, entries: [] },
    { key: 'reclaimable', title: 'Reclaimable', bytes: 0, entries: [] },
    { key: 'trash', title: 'Left over from a removal', bytes: 0, entries: [] },
  ];
  for (const entry of record.entries) {
    const key = GROUPS[entry.kind];
    const group = groups.find((candidate) => candidate.key === key);
    group.entries.push(entry);
    group.bytes += entry.bytes;
  }
  return groups;
}

/**
 * The footprint total: every byte the record knows about, once.
 * @param {object} record - a footprint record.
 * @returns {number} the total in bytes.
 */
export function footprintBytesOf(record) {
  return record.entries.reduce((sum, entry) => sum + entry.bytes, 0);
}

/**
 * The reclaimable bytes, as the banner and the About panel report them.
 * @param {object} record - a footprint record.
 * @returns {number} the total in bytes.
 */
export function reclaimableBytesOf(record) {
  return record.entries
    .filter(
      (entry) =>
        entry.kind === 'rebuildable' || entry.kind === 'download-cache' || entry.kind === 'archive',
    )
    .reduce((sum, entry) => sum + entry.bytes, 0);
}

/**
 * Which entries an overview's "remove what can be removed" offers, in the order
 * it offers them.
 *
 * Rebuildable output and download cache are separate actions (D3, REQ-F-F3-4):
 * one costs time and no network, the other costs a download. A surface that
 * merges them tells the user "this is rebuilt next time" and then makes them
 * download a gigabyte on a hotel network.
 * @param {object} record - a footprint record.
 * @returns {{rebuildable: object[], download: object[], archive: object[]}} the offers.
 */
export function offersOf(record) {
  return {
    rebuildable: record.entries.filter((entry) => entry.kind === 'rebuildable'),
    download: record.entries.filter((entry) => entry.kind === 'download-cache'),
    archive: record.entries.filter((entry) => entry.kind === 'archive'),
  };
}

/**
 * What removing an entry costs, in the user's words.
 * @param {object} entry - a record entry.
 * @returns {string} the sentence.
 */
export function costTextOf(entry) {
  return COST[entry.kind] ?? 'it is not in use';
}

/**
 * The sentence a surface shows when a record cannot be read (I8).
 *
 * Both arms name what to do next and neither reports a size: a number here
 * would be a number this product does not know.
 * @param {{kind: 'absent'} | {kind: 'corrupt', detail: string} | {kind: 'unknown-version', detail: string}} reading - the record reading.
 * @returns {{heading: string, detail: string, command: string}} the three lines to show.
 */
export function unmeasuredTextOf(reading) {
  if (reading.kind === 'absent') {
    return {
      heading: 'uniterra has not measured its disk use on this machine yet',
      detail:
        'nothing has been measured, so there is no number to show. Measuring takes a few seconds and changes nothing on disk.',
      command: 'uniterra space --refresh',
    };
  }
  return {
    heading: 'uniterra cannot read the note it saved about how much disk it uses',
    detail: `${reading.detail}. That note is damaged, so this product will not report a size it does not know. Measuring again saves a fresh note and changes nothing else on disk.`,
    command: 'uniterra space --refresh',
  };
}

/**
 * The footnote that says what the total covers, so a user comparing it with
 * their own tools can account for every byte (REQ-F-F2-2, I4, D9).
 * @param {string[]} paths - the locations the record covers.
 * @param {string} home - the product home this reading belongs to.
 * @param {string[]} uncategorised - ids of entries the record knows but cannot place.
 * @returns {string[]} the footnote lines.
 */
export function footnoteOf({ paths, home, uncategorised = [] }) {
  const lines = [
    `What this total covers (nothing outside it is counted):`,
    ...paths.map((path) => `  ${path}`),
    'The application itself is listed under "In use" and is never offered for removal; removing it is uninstall\'s job.',
    "This reading covers this machine's main installation only. Another installation that keeps its data elsewhere is not counted here, and this product cannot list those.",
  ];
  if (uncategorised.length > 0) {
    lines.push(
      `These locations are known but could not be placed in a category: ${uncategorised.join(', ')}`,
    );
  }
  return lines;
}

/**
 * The whole overview as text, for the terminal and for a person reading a log.
 * @param {object} model - the model built by the caller.
 * @returns {string} the text.
 */
export function overviewTextOf(model) {
  const lines = [];
  if (model.reading.kind !== 'ok') {
    const text = unmeasuredTextOf(model.reading);
    lines.push(text.heading, '', text.detail, '', `Run \`${text.command}\` to measure it.`);
    return `${lines.join('\n')}\n`;
  }
  lines.push(`uniterra uses ${sizeText(model.totalBytes)}`);
  lines.push('');
  for (const group of model.groups) {
    if (group.key === 'trash' && group.bytes === 0) continue;
    lines.push(`  ${group.title.padEnd(24)} ${sizeText(group.bytes)}`);
    for (const entry of group.entries) {
      const detail = entry.detail === undefined ? '' : `   ${entry.detail}`;
      lines.push(`    ${entry.label.padEnd(22)} ${sizeText(entry.bytes).padStart(9)}${detail}`);
    }
  }
  if (model.oldVersions > 0) {
    lines.push(`  ${'Old versions'.padEnd(24)} ${sizeText(model.oldVersions)}`);
  }
  lines.push('');
  lines.push(
    `  Measured ${model.age}${model.anyStale ? ' (some of it has changed since then)' : ''}.`,
  );
  if (model.anyStale) lines.push('  Run `uniterra space --refresh` to measure it again.');
  if (model.timeline !== undefined) {
    lines.push('');
    lines.push(`  ${model.timeline}`);
  }
  lines.push('');
  for (const line of footnoteOf({ paths: model.paths, home: model.home })) lines.push(line);
  return `${lines.join('\n')}\n`;
}
