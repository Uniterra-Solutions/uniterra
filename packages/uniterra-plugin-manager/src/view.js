/**
 * The screen model: what the manager page presents, as data.
 *
 * Two classes and one dialog, and nothing else. The class of every plugin comes
 * from one field of one file — `uniterra.bundled` in the profile manifest, the
 * field the profile generator writes — and the check's record repeats that
 * split in `source`, so a record whose row disagrees with it is refused instead
 * of being presented. There is no name list in this module: the page cannot
 * name a plugin the state does not name.
 *
 * What each class carries is the rule, expressed as data rather than as a
 * branch in the view:
 *
 * - a bundled plugin has `controls: []` — no remove and no switch-off, because
 *   there is no such control to render, not because one is refused;
 * - a user-installed plugin has `remove`;
 * - a plugin the startup check disabled carries the requirement that failed and
 *   one extra control, `keep`, which answers the question without touching the
 *   disablement.
 *
 * The dialog names every disablement the user has not answered yet. A
 * disablement this start produced is always unanswered, so "this start disabled
 * something" is covered without persisting a flag; an answer the user never
 * gave stays unanswered, so the next start asks again; an answer "keep" is
 * remembered against that disablement's stamp, so it is not asked again.
 */

import { answeredStampOf } from './decisions.js';

/** This package's own name: the manager presents itself in the class it cannot touch. */
const MANAGER_PACKAGE = 'uniterra-plugin-manager';

/**
 * One row the page renders.
 * @typedef {{
 *   name: string,
 *   version: string,
 *   class: 'bundled' | 'user',
 *   state: 'enabled' | 'off' | 'disabled',
 *   reason?: string,
 *   disabledAt?: string,
 *   controls: ('remove' | 'keep')[],
 * }} PluginRowView
 */

/**
 * One class of the page.
 * @typedef {{ id: 'bundled' | 'user', rows: PluginRowView[] }} ClassView
 */

/**
 * The dialog, when some disablement is unanswered.
 * @typedef {{
 *   entries: {
 *     name: string,
 *     version: string,
 *     reason: string,
 *     disabledAt: string,
 *     controls: ('remove' | 'keep')[],
 *   }[],
 * }} DialogView
 */

/**
 * The model the page renders, or the reason it cannot present one.
 * @typedef {{
 *   status: 'ok',
 *   profile: string,
 *   classes: [ClassView, ClassView],
 *   dialog: DialogView | null,
 *   warnings: { reason: string, detail: string }[],
 * }} View
 * @typedef {{ status: 'unreadable', profile: string, detail: string }} UnreadableView
 */

/**
 * One row, with the controls its class allows.
 * @param row - the record's plugin row.
 * @param ours - whether `uniterra.bundled` names this plugin.
 * @param disabled - the check's disablement record for this plugin, when it has one.
 * @returns the row the page renders.
 */
function rowOf(row, ours, disabled) {
  if (ours) {
    return {
      name: row.name,
      version: row.version,
      class: 'bundled',
      state: 'enabled',
      controls: [],
    };
  }
  if (disabled !== undefined) {
    return {
      name: row.name,
      version: row.version,
      class: 'user',
      state: 'disabled',
      reason: disabled.reason,
      disabledAt: disabled.disabledAt,
      controls: ['remove', 'keep'],
    };
  }
  return {
    name: row.name,
    version: row.version,
    class: 'user',
    state: row.enabled ? 'enabled' : 'off',
    controls: ['remove'],
  };
}

/**
 * Build the model the page renders.
 * @param options - the read profile manifest fields.
 * @param options.profile - the running profile's name.
 * @param options.record - the startup check's validated record.
 * @param options.bundled - `uniterra.bundled`, the names of ours.
 * @param options.dependencies - the profile's dependency table.
 * @param options.answers - the disablements the user already answered.
 * @param options.warnings - judgements this model could not make.
 * @returns the model, or the reason it cannot be presented.
 */
export function viewOf({ profile, record, bundled, dependencies, answers, warnings = [] }) {
  const ours = new Set(bundled);
  const disabledByName = new Map(record.disabled.map((entry) => [entry.name, entry]));

  /** @type {PluginRowView[]} */
  const rows = [];
  for (const row of record.plugins) {
    const isOurs = ours.has(row.name);
    if (isOurs !== (row.source === 'bundled')) {
      return {
        status: 'unreadable',
        profile,
        detail: `the last start classed the plugin ${JSON.stringify(row.name)} as "${row.source}", but the list of plugins this product brings ${isOurs ? 'names it' : 'does not name it'}; the two disagree, so the plugin list cannot be shown`,
      };
    }
    if (isOurs && (!row.enabled || disabledByName.has(row.name))) {
      return {
        status: 'unreadable',
        profile,
        detail: `the last start reports the plugin ${JSON.stringify(row.name)}, which this product brings, as switched off; a plugin that comes with the product has no switch, so this state cannot be shown`,
      };
    }
    rows.push(rowOf(row, isOurs, disabledByName.get(row.name)));
  }

  // A disablement the check recorded for a package the record has no row for:
  // the check keeps one when it cannot inspect the package's own manifest.
  for (const entry of record.disabled) {
    if (record.plugins.some((row) => row.name === entry.name)) continue;
    if (ours.has(entry.name)) {
      return {
        status: 'unreadable',
        profile,
        detail: `the saved settings switch off ${JSON.stringify(entry.name)}, which this product brings; a plugin that comes with the product has no switch, so this state cannot be shown`,
      };
    }
    if (!Object.hasOwn(dependencies, entry.name)) {
      return {
        status: 'unreadable',
        profile,
        detail: `the saved settings switch off ${JSON.stringify(entry.name)}, which is not among the packages installed here ("dependencies"), so the switch refers to no installed plugin`,
      };
    }
    rows.push(
      rowOf(
        { name: entry.name, version: entry.version, source: 'user', enabled: false },
        false,
        entry,
      ),
    );
  }

  const bundledRows = rows.filter((row) => row.class === 'bundled');
  if (!bundledRows.some((row) => row.name === MANAGER_PACKAGE)) {
    return {
      status: 'unreadable',
      profile,
      detail: `the bundled class does not list ${JSON.stringify(MANAGER_PACKAGE)} itself, so the manager would hide its own presence from the page it opens`,
    };
  }

  const pending = rows
    .filter(
      (row) => row.state === 'disabled' && answeredStampOf(answers, row.name) !== row.disabledAt,
    )
    .map((row) => ({
      name: row.name,
      version: row.version,
      reason: row.reason,
      disabledAt: row.disabledAt,
      controls: ['remove', 'keep'],
    }));

  return {
    status: 'ok',
    profile,
    classes: [
      { id: 'bundled', rows: bundledRows },
      { id: 'user', rows: rows.filter((row) => row.class === 'user') },
    ],
    dialog: pending.length === 0 ? null : { entries: pending },
    warnings,
  };
}
