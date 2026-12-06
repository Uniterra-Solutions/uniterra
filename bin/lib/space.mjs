/**
 * `uniterra space` — what this product occupies, in the three categories a
 * person can act on, read from the footprint record and never from a scan.
 *
 * The command has two halves and they are deliberately different:
 *
 *   look (default)  reads the record, judges freshness with one cheap check per
 *                   location, and prints. It writes nothing (REQ-F-F2-3): a
 *                   "just looking" command that writes fails on a read-only
 *                   disk, and it leaves a trace the user did not ask for.
 *   measure         walks the known locations once, at the user's request,
 *                   which is the only moment a walk is acceptable (REQ-F-F2-1).
 *
 * Three readings the command must never blur (I8): never measured, recorded but
 * damaged, and measured. Only the last one carries a size.
 */

import { homedir } from 'node:os';
import {
  bannerLinesOf,
  bannerOf,
  bannerVerdictOf,
  dismissBanner,
  readSpaceState,
  writeSpaceState,
} from './banner.mjs';
import { CliError } from './errors.mjs';
import {
  ageText,
  freshnessOf,
  readFootprint,
  sizeText,
  sizeText as sizeTextOf,
} from './footprint.mjs';
import { readUpdates, timelineLineOf } from './launches.mjs';
import {
  footprintBytesOf,
  groupsOf,
  overviewTextOf,
  reclaimableBytesOf,
  unmeasuredTextOf,
} from './overview.mjs';
import {
  RECLAIM_WORD,
  reclaimListingOf,
  reclaimPlanOf,
  reclaimRefusalLinesOf,
  reclaimVerdictOf,
} from './reclaim-space.mjs';

/** How fresh a reading has to be before the command says it is stale. */
const STALE_AFTER_MS = 10 * 60 * 1000;

/**
 * Free space on the volume a path lives on, when the platform reports it.
 *
 * `statfsSync` is one call with no walk, so the banner can ask "is this disk
 * nearly full" without paying for a scan.
 * @param {string} path - a path on the volume.
 * @returns {{free: number, total: number} | undefined} the space, or undefined when the platform cannot say.
 */
export function volumeSpaceOf(path) {
  const { statfsSync } = process.getBuiltinModule('node:fs');
  if (typeof statfsSync !== 'function') return undefined;
  let space;
  try {
    space = statfsSync(path);
  } catch {
    return undefined;
  }
  const free = Number(space.bavail) * Number(space.bsize);
  const total = Number(space.blocks) * Number(space.bsize);
  if (!Number.isFinite(free) || !Number.isFinite(total) || total <= 0) return undefined;
  return { free, total };
}

/**
 * Build the model every surface renders, from the record and nothing else.
 * @param {object} options - the reading's facts.
 * @param {string} options.home - the product home.
 * @param {Record<string, string>} [options.env] - the environment that resolves paths.
 * @param {Date} [options.now] - the clock.
 * @returns {object} the model.
 */
export function spaceModelOf({ home, env = process.env, now = new Date(), applicationPath }) {
  const reading = readFootprint(home);
  if (reading.kind !== 'ok') {
    // Nothing has been measured, so there is no covered range to name yet. This
    // must not be derived from the disk: listing the source root here would make
    // "merely looking" walk it, which is the cost REQ-F-F2-4 promises the person
    // will not pay for a machine that was never measured.
    return {
      home,
      reading,
      paths: [],
      totalBytes: 0,
      reclaimableBytes: 0,
      groups: [],
      age: '',
      anyStale: false,
      oldVersions: 0,
      timeline: timelineLineOf(readUpdates(home)),
      volume: volumeSpaceOf(home),
    };
  }
  const record = reading.record;
  const groups = groupsOf(record);
  const anyStale =
    record.entries.some((entry) => !freshnessOf(entry).fresh) ||
    now.getTime() - Date.parse(record.measuredAt) > STALE_AFTER_MS;
  return {
    home,
    reading,
    record,
    // The covered paths a person reconciles against come from the record when
    // there is one: a footnote built from the disk at read time would describe a
    // different machine than the total above it (REQ-A-C-1).
    paths: record.entries.map((entry) => entry.path),
    groups,
    totalBytes: footprintBytesOf(record),
    reclaimableBytes: reclaimableBytesOf(record),
    age: ageText(record.measuredAt, now),
    anyStale,
    timeline: timelineLineOf(readUpdates(home), now),
    oldVersions: record.entries
      .filter((entry) => entry.kind === 'trash')
      .reduce((sum, entry) => sum + entry.bytes, 0),
    volume: volumeSpaceOf(home),
  };
}

/**
 * The model as JSON, for an agent that must answer without parsing prose
 * (REQ-F-F2-1, REQ-A-J-2).
 * @param {object} model - the model.
 * @returns {object} the JSON body.
 */
export function spaceJsonOf(model) {
  const base = {
    command: 'space',
    schemaVersion: 1,
    home: model.home,
    covers: model.paths,
    state: model.reading.kind,
  };
  if (model.reading.kind !== 'ok') {
    const text = unmeasuredTextOf(model.reading);
    return {
      ...base,
      measuredAt: null,
      totalBytes: null,
      reclaimableBytes: null,
      categories: null,
      message: text.heading,
      detail: text.detail,
      next: text.command,
      ...(model.volume === undefined ? {} : { volume: model.volume }),
    };
  }
  return {
    ...base,
    measuredAt: model.record.measuredAt,
    stale: model.anyStale,
    totalBytes: model.totalBytes,
    reclaimableBytes: model.reclaimableBytes,
    categories: model.groups.map((group) => ({
      key: group.key,
      title: group.title,
      bytes: group.bytes,
      items: group.entries.map((entry) => ({
        id: entry.id,
        label: entry.label,
        path: entry.path,
        kind: entry.kind,
        bytes: entry.bytes,
        ...(entry.detail === undefined ? {} : { detail: entry.detail }),
      })),
    })),
    ...(model.timeline === undefined ? {} : { timeline: model.timeline }),
    ...(model.volume === undefined ? {} : { volume: model.volume }),
  };
}

/**
 * The number of things a reader can act on, for a command that tried to look
 * at a record it cannot read.
 * @param {object} reading - the record reading.
 * @returns {number} the exit status.
 */
function exitFor(reading) {
  return reading.kind === 'ok' ? 0 : 1;
}

/**
 * `uniterra space [--json] [--refresh]`
 * @param {object} options - the command's facts.
 * @param {string[]} options.args - the arguments after `space`.
 * @param {string} options.home - the product home.
 * @param {(text: string) => void} options.stdout - where the answer goes.
 * @param {(text: string) => void} options.stderr - where a refusal goes.
 * @param {Record<string, string>} [options.env] - the environment.
 * @param {(options: object) => object} [options.measure] - the writer's measurement, needed only for `--refresh`; this module never measures by itself.
 * @param {(options: object) => object} [options.reclaimItems] - the writer's removal, needed only for `--reclaim`.
 * @returns {{status: number}} the command's exit status.
 */
export function commandSpace({
  args,
  home,
  stdout,
  stderr,
  env = process.env,
  applicationPath,
  signal,
  measure,
  reclaimItems,
}) {
  const json = args.includes('--json');
  const refresh = args.includes('--refresh');
  // Two small verbs for the surface that has to decide, on launch, whether to
  // say anything at all. They live here so the decision is one implementation
  // and can be tested without a window (REQ-F-F6-1..F6-3).
  const banner = args.includes('--banner');
  const dismiss = args.includes('--dismiss');
  const keepIndex = args.indexOf('--keep-versions');
  const reclaimIndex = args.indexOf('--reclaim');
  const answerIndex = args.indexOf('--answer');
  const keepValue = keepIndex < 0 ? undefined : args[keepIndex + 1];
  const reclaimValue = reclaimIndex < 0 ? undefined : args[reclaimIndex + 1];
  const answerValue = answerIndex < 0 ? undefined : args[answerIndex + 1];
  const acceptable = new Set([
    '--json',
    '--refresh',
    '--details',
    '--banner',
    '--dismiss',
    '--keep-versions',
    keepValue,
    '--reclaim',
    reclaimValue,
    '--yes',
    '--answer',
    ...(answerValue === undefined ? [] : [answerValue]),
  ]);
  const unknown = args.filter((argument) => argument !== undefined && !acceptable.has(argument));
  if (unknown.length > 0) {
    throw new CliError('unknown-option', `\`space\` does not take ${unknown.join(' ')}`, {
      hint: 'run `uniterra help space` for the options',
    });
  }
  if (refresh) {
    // Measuring is the writer's job and this module does not import it: a caller
    // that wants a fresh measurement hands one in. That is what keeps every
    // presenting path structurally unable to walk the disk (REQ-A-C-1).
    if (typeof measure === 'function') {
      const outcome = measure({
        home,
        env,
        applicationPath,
        ...(signal === undefined ? {} : { signal }),
        report: (line) => {
          if (!json) stderr(`${line}\n`);
        },
      });
      if (!outcome.written && outcome.reason !== undefined) {
        stderr(`uniterra: ${outcome.reason}\n`);
      }
    }
  }
  const model = spaceModelOf({ home, env, applicationPath });
  if (reclaimIndex >= 0) {
    // The one action that deletes. Everything it takes is listed and confirmed
    // first, and it deletes only what that listing showed (REQ-F-F3-1).
    const what = reclaimValue === undefined || reclaimValue.startsWith('--') ? 'all' : reclaimValue;
    if (!['all', 'rebuildable', 'download'].includes(what)) {
      throw new CliError(
        'unknown-reclaim-target',
        `--reclaim takes rebuildable or download, not ${JSON.stringify(what)}`,
        {
          hint: 'run `uniterra help space` for the options',
        },
      );
    }
    const plan = reclaimPlanOf({ home, what });
    if (!plan.ok) {
      stderr(`uniterra: ${plan.reason}. Nothing was deleted.\n`);
      return { status: 1 };
    }
    const listing = reclaimListingOf(plan.items, sizeTextOf);
    const terminal = process.stdin.isTTY === true;
    const confirmedFlag = args.includes('--yes');
    let answer = answerValue;
    if (!confirmedFlag && terminal && answer === undefined) {
      for (const line of listing) stdout(`${line}\n`);
      stdout(`Type the word ${RECLAIM_WORD} to remove them, or press Enter to cancel.\n`);
      answer = readAnswer();
    }
    const verdict = reclaimVerdictOf({ terminal, confirmedFlag, answer });
    if (!verdict.proceed) {
      for (const line of reclaimRefusalLinesOf(verdict.reason, listing)) stderr(`${line}\n`);
      return { status: 1 };
    }
    // Removing is the writer's job and this module does not import it (REQ-A-C-1).
    const outcome =
      typeof reclaimItems === 'function'
        ? reclaimItems({ home, items: plan.items })
        : { removed: [], kept: plan.items, bytes: 0, busy: false, unavailable: true };
    if (outcome.busy === true) {
      stderr(
        'uniterra: another uniterra command is changing the disk use right now, so nothing was removed.\n',
      );
      return { status: 1 };
    }
    if (json) {
      stdout(
        `${JSON.stringify(
          {
            command: 'space',
            reclaimed: {
              removed: outcome.removed.map((item) => ({
                id: item.id,
                path: item.path,
                bytes: item.bytes,
              })),
              kept: outcome.kept.map((item) => ({
                id: item.id,
                path: item.path,
                reason: item.reason,
              })),
              bytes: outcome.bytes,
            },
          },
          null,
          2,
        )}\n`,
      );
    } else {
      stdout(`uniterra: removed ${sizeTextOf(outcome.bytes)}.\n`);
      for (const item of outcome.kept) stdout(`uniterra: kept ${item.path} (${item.reason})\n`);
      stdout(
        'uniterra: nothing you are using was changed. Run `uniterra space` to see the new figure.\n',
      );
    }
    return { status: 0 };
  }
  if (keepIndex >= 0) {
    // How many trees to keep is the user's decision, and it belongs with the
    // other decisions this file owns (REQ-F-F5 retention preference, D6).
    const count = Number(keepValue);
    if (!Number.isSafeInteger(count) || count < 1) {
      throw new CliError(
        'invalid-keep-versions',
        `--keep-versions needs a whole number of versions to keep, got ${JSON.stringify(keepValue)}`,
        {
          hint: 'run `uniterra help space` for the options',
        },
      );
    }
    const state = readSpaceState(home);
    writeSpaceState(home, { ...state, keepVersions: count });
    if (json) stdout(`${JSON.stringify({ command: 'space', keepVersions: count }, null, 2)}\n`);
    else stdout(`uniterra: keeping the last ${String(count)} versions from now on.\n`);
    return { status: 0 };
  }
  if (dismiss) {
    if (model.reading.kind !== 'ok') {
      // Dismissing belongs to a banner that was shown, and a banner is only
      // shown from a reading. Nothing to dismiss, nothing written.
      if (json)
        stdout(
          `${JSON.stringify({ command: 'space', dismissed: false, reason: 'nothing has been measured' }, null, 2)}\n`,
        );
      else stdout('uniterra: there was nothing to dismiss.\n');
      return { status: 0 };
    }
    dismissBanner(home, { totalBytes: model.totalBytes });
    if (json) stdout(`${JSON.stringify({ command: 'space', dismissed: true }, null, 2)}\n`);
    else stdout('uniterra: okay, this will not be mentioned again for thirty days.\n');
    return { status: 0 };
  }
  if (banner) {
    const verdict =
      model.reading.kind === 'ok'
        ? bannerVerdictOf({
            totalBytes: model.totalBytes,
            reclaimableBytes: model.reclaimableBytes,
            volume: model.volume,
            state: readSpaceState(home),
          })
        : { show: false, reason: 'there is no usable measurement to speak about' };
    const text = verdict.show
      ? bannerOf(
          { totalBytes: model.totalBytes, reclaimableBytes: model.reclaimableBytes },
          sizeTextOf,
        )
      : undefined;
    // A record that cannot be read is not the same as one that was never
    // taken, and this surface must say which (I8, REQ-F-F2-5). Saying "not
    // measured yet" here would send the person to measure again over a record
    // that is damaged, which is the failure the invariant exists to prevent.
    const notice = model.reading.kind === 'ok' ? undefined : unmeasuredTextOf(model.reading);
    if (json) {
      stdout(
        `${JSON.stringify(
          {
            command: 'space',
            banner: verdict.show
              ? { show: true, reason: verdict.reason, ...text }
              : { show: false, reason: verdict.reason },
            ...(notice === undefined
              ? {}
              : {
                  state: model.reading.kind === 'absent' ? 'unmeasured' : 'damaged',
                  notice: { heading: notice.heading, detail: notice.detail, next: notice.command },
                }),
          },
          null,
          2,
        )}\n`,
      );
    } else {
      if (text !== undefined) for (const line of bannerLinesOf(text)) stdout(`${line}\n`);
      if (notice !== undefined) {
        stdout(`${notice.heading}\n`);
        stdout(`${notice.detail}\n`);
        stdout(`Run \`${notice.command}\` to measure it.\n`);
      }
    }
    return { status: 0 };
  }
  if (json) {
    stdout(`${JSON.stringify(spaceJsonOf(model), null, 2)}\n`);
    return { status: exitFor(model.reading) };
  }
  stdout(overviewTextOf(model));
  return { status: exitFor(model.reading) };
}

/**
 * Read one line from the terminal for a confirmation.
 * @returns {string} the line, or the empty string at end of input.
 */
function readAnswer() {
  const { readSync } = process.getBuiltinModule('node:fs');
  const buffer = Buffer.alloc(1024);
  let read;
  try {
    read = readSync(0, buffer, 0, buffer.length, null);
  } catch {
    return '';
  }
  return read > 0 ? buffer.subarray(0, read).toString('utf8') : '';
}
