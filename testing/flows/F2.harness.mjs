#!/usr/bin/env node
/**
 * F2 — the market's installable list, a user plugin across a start, and the
 * declaration a removal does not keep.
 *
 * Shape: verification A. This file is the reference model (transcribed from
 * `testing/flows/F2.md`), the generator of the two arrays, and the runner that
 * takes every sampled row through `testing/bench`.
 *
 * The flow has three decisions:
 *
 *   F2-M  what the profile's data says the market sees. An in-box member is
 *         installed and not a package-manager target. A third-party bundled
 *         member is installed AND a package-manager target: the amended
 *         `REQ-F-F2-1` (A15) lets the market offer removal for it, and the
 *         removal is not durable (F2-D). `dshmarket@1.85.1` is a third-party
 *         bundle with no exclusion entry we can drive (A5), and we do not
 *         fabricate a block state (D15). What we do write is the profile
 *         manifest the market reads: `dsh.profile.bundles` (the active set its
 *         Discover counts installed) and `dependencies` (the package-manager
 *         list its Installed page targets). F2 asserts those two fields; the
 *         market's rendering is not ours and is named untested in F2.md.
 *
 *   F2-S  a plugin the user installed survives a start: it stays in
 *         `dependencies` with its spec unchanged, and stays in
 *         `dsh.profile.bundles` unless the startup check disables it. The
 *         second boot runs the app's own install phase first, which is the sync
 *         a launch performs before handover; the user plugin must survive it.
 *
 *   F2-D  removal is not durable (PRD §3's fifth invariant): the machine a
 *         removal leaves — the package off the disk, the declaration's selection
 *         dropped — has its declaration restored by the next start's sync, and
 *         that start is then decided by whether the package is back. An in-box
 *         member's package is relinked from this tree by the install phase; a
 *         third-party member's is not fetched (A15), so its start refuses until
 *         the package is back.
 *
 * k = 2. The longest conjunction is `source=loaded ∧ membership=bundled` in
 * F2-M, `compatible ∧ start` in F2-S, and `membership ∧ package` in F2-D. The
 * class partitions, the array sizes and the flow's budget are below.
 *
 * The bench is the only machine: F2 places no fixture, starts nothing itself
 * and fabricates no plugin set. It takes one sample per distinct description and
 * reuses it across rows that share the same cells.
 *
 * The bench's public result carries the boot and the check's state record but
 * not the profile's `dependencies` / `dsh.profile.bundles` values, which are the
 * data surface F2 judges. F2 therefore takes each sample with `keep: true` (the
 * bench's documented "keep the machine for inspection") and reads those two
 * fields off the retained profile manifest after the boot, then discards the
 * retained machine with the same prefix guard the bench uses. That read is the
 * only thing this file does outside the bench's result shape.
 *
 * Run:
 *   node testing/flows/F2.harness.mjs
 *
 * It writes `testing/generated/F2.ptest.json` and `F2.ntest.json` first. Those
 * are generated artifacts and are not committed: the committed copy would be a
 * second copy of the model, and it would drift.
 *
 * Exit codes:
 *   0  every sampled row matched the model; every untested row carries a reason
 *   1  at least one sampled row contradicted the model (the row is printed whole)
 *   2  a sample could not be taken, the model is inconsistent, or the flow budget
 *      was exceeded; nothing is claimed green
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BenchFault, takeSample } from '../bench/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const generatedDir = join(repoRoot, 'testing', 'generated');

/**
 * The flow's declared budget. `k` is fixed by the tables, never by the budget;
 * `ptestRows` / `ntestRows` are the model's expected sizes (the run recomputes
 * them and refuses to proceed on a mismatch); `flowBudgetMs` bounds the whole
 * run, and `sampleBudgetMs` is the bench's own ceiling, inherited and not
 * raised.
 */
export const budget = Object.freeze({
  k: 2,
  ptestRows: 6,
  ntestRows: 10,
  samples: 12,
  flowBudgetMs: 900000,
  sampleBudgetMs: 180000,
});

/**
 * The declared equivalence classes. A class is not a value: every row uses one
 * representative, and the class is the unit the arrays enumerate.
 */
export const classPartition = Object.freeze({
  market: Object.freeze({
    source: Object.freeze(['loaded', 'failed']),
    membership: Object.freeze(['in-box-bundled', 'third-party-bundled', 'user-installed', 'catalog-only']),
    selection: Object.freeze(['selected', 'unselected']),
  }),
  survival: Object.freeze({
    compatibility: Object.freeze(['compatible', 'conflicting']),
    start: Object.freeze(['first', 'next']),
  }),
  durability: Object.freeze({
    membership: Object.freeze(['in-box-bundled', 'third-party-bundled']),
    package: Object.freeze(['gone', 'back']),
  }),
});

/** The user-installed plugin the flow places, and the same one in conflict. */
const userPlugin = Object.freeze({ name: 'acme-notes', version: '1.2.0' });
const conflictingUserPlugin = Object.freeze({
  name: 'acme-notes',
  version: '1.2.0',
  declares: Object.freeze({ engines: Object.freeze({ dsh: '>=0.3.0' }) }),
});

/**
 * The two bundled members F2-D removes: one own member (the in-box
 * representative, linked from this tree) and one third-party member (a market
 * target). The installation member is not one: no machine can be made without it
 * (`set.absent` on it is a bench `impossible-placement`), so its declaration can
 * never be the one a removal drops.
 */
const removableOwnMember = 'uniterra-plugin-manager';
const removableThirdPartyMember = 'ds-bot';

/**
 * One machine per cell group. The descriptions are bench samples, not fixtures:
 * F2 writes no directory, places no package and starts nothing.
 */
const sampleDescriptions = Object.freeze({
  'complete-set': Object.freeze({
    id: 'f2-complete-set',
    note: 'The declared set exactly: every bundled member present at the pinned version and selected, no user plugin.',
    set: Object.freeze({}),
  }),
  'in-box-unselected': Object.freeze({
    id: 'f2-in-box-unselected',
    note: 'One in-box bundled member installed but not selected: the cell in which a bundled member would be offered as installable if the application started.',
    set: Object.freeze({ notComposed: Object.freeze(['uniterra-plugin-manager']) }),
  }),
  'third-party-unselected': Object.freeze({
    id: 'f2-third-party-unselected',
    note: 'The market bundle installed but not selected.',
    set: Object.freeze({ notComposed: Object.freeze(['dshmarket']) }),
  }),
  'user-installed': Object.freeze({
    id: 'f2-user-installed',
    note: 'A compatible user-installed plugin: installed, declared in dependencies and selected, the state a market install leaves.',
    set: Object.freeze({ user: Object.freeze([userPlugin]) }),
  }),
  'user-unselected': Object.freeze({
    id: 'f2-user-unselected',
    note: 'The same user plugin installed but not selected: the user disabled it, or a prior check did.',
    set: Object.freeze({ user: Object.freeze([userPlugin]), notComposed: Object.freeze(['acme-notes']) }),
  }),
  'user-installed-next': Object.freeze({
    id: 'f2-user-installed-next',
    note: 'The user plugin, then the app\'s own install phase (the sync a launch runs before handover), then a second boot.',
    set: Object.freeze({ user: Object.freeze([userPlugin]) }),
    advance: Object.freeze({ install: true }),
  }),
  'user-conflict': Object.freeze({
    id: 'f2-user-conflict',
    note: 'A user plugin whose declared engine the installation does not meet: the first boot disables it and keeps it.',
    set: Object.freeze({ user: Object.freeze([conflictingUserPlugin]) }),
  }),
  'user-conflict-next': Object.freeze({
    id: 'f2-user-conflict-next',
    note: 'The conflicting user plugin, the install phase, then a second boot: still installed, still disabled.',
    set: Object.freeze({ user: Object.freeze([conflictingUserPlugin]) }),
    advance: Object.freeze({ install: true }),
  }),
  // F2-D: the machine a removal leaves. The package is off the disk and the
  // declaration's selection is dropped; the next start's install phase is what
  // restores the declaration. `package: back` describes a second state in which
  // the package is on the machine again while the declaration is still without
  // it, so the start's decision is the package, not a placement of the
  // selection.
  'own-removed-gone': Object.freeze({
    id: 'f2-own-removed-gone',
    note: 'An own bundled member removed the way a removal leaves a machine (package off the disk, selection dropped), then the next start runs the app\'s install phase: the installer relinks our member from this tree.',
    set: Object.freeze({ absent: Object.freeze([removableOwnMember]), notComposed: Object.freeze([removableOwnMember]) }),
    advance: Object.freeze({ install: true }),
  }),
  'own-removed-back': Object.freeze({
    id: 'f2-own-removed-back',
    note: 'The same own member removed, its package put back on the machine but the declaration still without it, then the app\'s install phase.',
    set: Object.freeze({ absent: Object.freeze([removableOwnMember]), notComposed: Object.freeze([removableOwnMember]) }),
    advance: Object.freeze({ install: true, set: Object.freeze({ notComposed: Object.freeze([removableOwnMember]) }) }),
  }),
  'third-party-removed-gone': Object.freeze({
    id: 'f2-third-party-removed-gone',
    note: 'A third-party bundled member removed the way the market\'s uninstall would leave the machine (package off the disk, selection dropped), then the next start runs the app\'s install phase: the declaration comes back, the package does not, and the check refuses.',
    set: Object.freeze({ absent: Object.freeze([removableThirdPartyMember]), notComposed: Object.freeze([removableThirdPartyMember]) }),
    advance: Object.freeze({ install: true }),
  }),
  'third-party-removed-back': Object.freeze({
    id: 'f2-third-party-removed-back',
    note: 'The same third-party member removed, its package put back on the machine but the declaration still without it, then the app\'s install phase: the start proceeds once the package is back.',
    set: Object.freeze({ absent: Object.freeze([removableThirdPartyMember]), notComposed: Object.freeze([removableThirdPartyMember]) }),
    advance: Object.freeze({ install: true, set: Object.freeze({ notComposed: Object.freeze([removableThirdPartyMember]) }) }),
  }),
});

/**
 * F2-M's positive terms: a bundled member is not installable. The term's
 * literals are the longest conjunction of the table (k = 2).
 */
const marketTerms = Object.freeze([
  Object.freeze({ term: 'in-box-bundled-installed', literals: Object.freeze({ source: 'loaded', membership: 'in-box-bundled' }) }),
  Object.freeze({ term: 'third-party-bundled-installed', literals: Object.freeze({ source: 'loaded', membership: 'third-party-bundled' }) }),
]);

/**
 * F2-S's positive terms: a user plugin stays installed and enabled across a
 * start. The second literal is the start it crosses.
 */
const survivalTerms = Object.freeze([
  Object.freeze({ term: 'user-kept-first-start', literals: Object.freeze({ compatibility: 'compatible', start: 'first' }) }),
  Object.freeze({ term: 'user-kept-next-start', literals: Object.freeze({ compatibility: 'compatible', start: 'next' }) }),
]);

/**
 * F2-D's positive terms: the removal was undone — the next start restored the
 * declaration and the start proceeds because the package is on the machine. The
 * two `package=gone` cells are the table's named refusal class and are NTEST
 * rows, the way F2-M's unselected cells are.
 */
const durabilityTerms = Object.freeze([
  Object.freeze({ term: 'declaration-restored-own', literals: Object.freeze({ membership: 'in-box-bundled', package: 'back' }) }),
  Object.freeze({ term: 'declaration-restored-third-party', literals: Object.freeze({ membership: 'third-party-bundled', package: 'back' }) }),
]);

/**
 * The source-failed cell's reason. The market's catalog is third-party and the
 * bench carries no market at all; a load failure is a rendering state, not a
 * profile field.
 */
const failedSourceReason =
  'the bench carries no market and no catalog: `dshmarket` is a third-party bundle (A5), a load failure is the market\'s own rendering state, and no sample can make the catalog fail. The cell is named `市場載入失敗`; it is not claimed green.';

/**
 * The catalog-only cell's reason. The bench cannot carry a third-party catalog
 * entry that is not on the machine: the packages are not vendored and the
 * product's install path cannot run in a benched home (A13).
 */
const catalogOnlyReason =
  'the bench places a package only when the bundled manifest declares it or a user install put it on the machine; a catalog entry that is not on the machine has no machine representation (A13: the third-party packages are not vendored and the install path cannot run in a benched home). The cell is named `installable`; it is not claimed green.';

/**
 * The dependency spec F2 samples. The bench writes the sample's version as the
 * dependency spec, so the spec is an exact range (`1.2.0`); a caret range cannot
 * be placed without making it the package's version too.
 */
const sampledDependencySpec = userPlugin.version;

/**
 * Represent one string in a log line without losing whitespace.
 * @param value - the value.
 * @returns the value, JSON-quoted.
 */
function show(value) {
  return JSON.stringify(value);
}

/**
 * The sample one cell is observed on, or `null` when the bench cannot carry the
 * cell.
 * @param cell - the market cell.
 * @returns the sample key, or null.
 */
function sampleKeyForMarket(cell) {
  if (cell.source === 'failed' || cell.membership === 'catalog-only') return null;
  if (cell.membership === 'user-installed') {
    return cell.selection === 'selected' ? 'user-installed' : 'user-unselected';
  }
  if (cell.selection === 'selected') return 'complete-set';
  return cell.membership === 'in-box-bundled' ? 'in-box-unselected' : 'third-party-unselected';
}

/**
 * The expected observation for one market cell, derived from the table, not
 * written per row.
 * @param cell - the market cell.
 * @returns the model's claim.
 */
function expectedMarket(cell) {
  if (cell.source === 'failed') {
    return { kind: 'untested', code: '市場載入失敗', reason: failedSourceReason };
  }
  if (cell.membership === 'catalog-only') {
    return { kind: 'untested', code: 'installable', reason: catalogOnlyReason };
  }
  if (cell.membership === 'user-installed') {
    return {
      kind: 'market',
      boot: 'started',
      marketClass: cell.selection === 'selected' ? 'installed-target' : 'installed-not-active',
      name: userPlugin.name,
      installed: cell.selection === 'selected',
      packageManagerTarget: true,
      dependencySpec: sampledDependencySpec,
    };
  }
  // A bundled member that is not selected is not a market cell: the startup
  // check refuses the start before any market exists (the operation's
  // precondition fails), so the cell is a named refusal.
  if (cell.selection === 'unselected') {
    return {
      kind: 'refused',
      code: 'refuse:啟動失敗',
      names: [cell.membership === 'in-box-bundled' ? 'uniterra-plugin-manager' : 'dshmarket'],
      why: 'a bundled member that is not selected in dsh.profile.bundles makes the startup check refuse; no started application reaches the market',
    };
  }
  return {
    kind: 'market',
    boot: 'started',
    marketClass: cell.membership === 'in-box-bundled' ? 'installed-not-a-target' : 'installed-target-not-durable',
    members: cell.membership === 'in-box-bundled' ? 'in-box' : 'third-party',
    installed: true,
    // The amended requirement (A15) in one field: our members and the in-box
    // ones hold no dependency entry, so the market has no action for them; a
    // third-party bundled member does, so the market may offer its removal —
    // and the removal is not durable, which F2-D samples.
    packageManagerTarget: cell.membership === 'third-party-bundled',
    ...(cell.membership === 'third-party-bundled'
      ? {
        disposition: 'accepted (A12): the six third-party members must be dependencies for pnpm to install them, so the market lists them as targets; the removal is not durable and F2-D samples the restore and the refusal',
      }
      : {}),
  };
}

/**
 * The expected observation for one durability cell, derived from the table. The
 * declaration is the selection (and, for a third-party member, the dependency
 * entry); what the start does afterwards is decided by whether the package is
 * back on the machine.
 * @param cell - the durability cell.
 * @returns the model's claim.
 */
function expectedDurability(cell) {
  const own = cell.membership === 'in-box-bundled';
  return {
    kind: 'durability',
    member: own ? removableOwnMember : removableThirdPartyMember,
    membership: cell.membership,
    packageDropped: cell.package === 'gone',
    // Our own members are relinked from this tree by the install phase, so their
    // package comes back with the declaration; a third-party package is not
    // fetched (the installer installs no packages, A15), so it only comes back
    // when a state puts it back.
    packageBack: own || cell.package === 'back',
    started: own || cell.package === 'back',
  };
}

/**
 * The sample key one durability cell is observed on.
 * @param cell - the durability cell.
 * @returns the sample key.
 */
function sampleKeyForDurability(cell) {
  const prefix = cell.membership === 'in-box-bundled' ? 'own' : 'third-party';
  return prefix + '-removed-' + cell.package;
}

/**
 * The expected observation for one survival cell, derived from the table.
 * @param cell - the survival cell.
 * @returns the model's claim.
 */
function expectedSurvival(cell) {
  const enabled = cell.compatibility === 'compatible';
  return {
    kind: 'kept',
    boot: 'started',
    user: {
      name: userPlugin.name,
      dependencySpec: sampledDependencySpec,
      selected: enabled,
      enabled,
    },
  };
}

/**
 * The sample key one survival cell is observed on.
 * @param cell - the survival cell.
 * @returns the sample key.
 */
function sampleKeyForSurvival(cell) {
  if (cell.compatibility === 'compatible') {
    return cell.start === 'first' ? 'user-installed' : 'user-installed-next';
  }
  return cell.start === 'first' ? 'user-conflict' : 'user-conflict-next';
}

/**
 * Describe the sample for a key, or null for an untested cell.
 * @param key - the sample key.
 * @returns the sample description, or null.
 */
function sampleOf(key) {
  return key === null ? null : JSON.parse(JSON.stringify(sampleDescriptions[key]));
}

/**
 * One array row.
 * @param options - the row's table, term, cell, array and model claim.
 * @returns the array row.
 */
function makeRow({ array, table, term, id, values, expect, sampleKey }) {
  return {
    index: -1,
    term,
    id,
    table,
    values,
    expect,
    sampleKey,
    sample: sampleOf(sampleKey),
  };
}

/**
 * Build both arrays from the model.
 * @returns {{ ptest: object[], ntest: object[] }} the two arrays.
 */
function buildArrays() {
  const marketCells = [];
  for (const source of classPartition.market.source) {
    if (source !== 'loaded') continue;
    for (const membership of classPartition.market.membership) {
      for (const selection of classPartition.market.selection) {
        if (membership === 'catalog-only' && selection === 'selected') continue;
        marketCells.push({ source, membership, selection });
      }
    }
  }
  // The failed source is one named cell, not a cross product: it short-circuits
  // every membership and selection.
  marketCells.push({ source: 'failed', membership: 'catalog-only', selection: 'unselected' });

  const marketPositive = new Set(marketTerms.map(term => term.literals.membership));
  const survivalCells = [];
  for (const compatibility of classPartition.survival.compatibility) {
    for (const start of classPartition.survival.start) survivalCells.push({ compatibility, start });
  }
  const survivalPositive = new Set(survivalTerms.map(term => term.literals.compatibility));

  const ptest = [];
  const ntest = [];
  for (const term of marketTerms) {
    ptest.push(makeRow({
      array: 'ptest',
      table: 'F2-M',
      term: term.term,
      id: 'market-' + term.literals.membership.replaceAll(' ', '-') + '-selected',
      values: { source: term.literals.source, membership: term.literals.membership, selection: 'selected' },
      expect: expectedMarket({ ...term.literals, selection: 'selected' }),
      sampleKey: sampleKeyForMarket({ ...term.literals, selection: 'selected' }),
    }));
  }
  for (const cell of marketCells) {
    if (marketPositive.has(cell.membership) && cell.source === 'loaded' && cell.selection === 'selected') continue;
    ntest.push(makeRow({
      array: 'ntest',
      table: 'F2-M',
      term: 'negation-constraint',
      id: cell.source === 'failed' ? 'market-source-failed' : 'market-' + cell.membership + '-' + cell.selection,
      values: cell,
      expect: expectedMarket(cell),
      sampleKey: sampleKeyForMarket(cell),
    }));
  }
  for (const term of survivalTerms) {
    ptest.push(makeRow({
      array: 'ptest',
      table: 'F2-S',
      term: term.term,
      id: 'survival-' + term.literals.start + '-start',
      values: term.literals,
      expect: expectedSurvival(term.literals),
      sampleKey: sampleKeyForSurvival(term.literals),
    }));
  }
  for (const cell of survivalCells) {
    if (survivalPositive.has(cell.compatibility)) continue;
    ntest.push(makeRow({
      array: 'ntest',
      table: 'F2-S',
      term: 'negation-constraint',
      id: 'survival-' + cell.start + '-start-disabled',
      values: cell,
      expect: expectedSurvival(cell),
      sampleKey: sampleKeyForSurvival(cell),
    }));
  }
  for (const term of durabilityTerms) {
    ptest.push(makeRow({
      array: 'ptest',
      table: 'F2-D',
      term: term.term,
      id: 'durability-' + term.literals.membership + '-' + term.literals.package,
      values: term.literals,
      expect: expectedDurability(term.literals),
      sampleKey: sampleKeyForDurability(term.literals),
    }));
  }
  // The two cells in which the removal is undone in the declaration but the
  // package is still off the machine: the table's named refusal class.
  for (const membership of classPartition.durability.membership) {
    const cell = { membership, package: 'gone' };
    ntest.push(makeRow({
      array: 'ntest',
      table: 'F2-D',
      term: 'negation-constraint',
      id: 'durability-' + membership + '-gone',
      values: cell,
      expect: expectedDurability(cell),
      sampleKey: sampleKeyForDurability(cell),
    }));
  }
  ptest.forEach((row, index) => { row.index = index; });
  ntest.forEach((row, index) => { row.index = index; });
  return { ptest, ntest };
}

/**
 * Write one array file. The header records the terms derivation so the file is
 * readable without the harness open.
 * @param name - `ptest` or `ntest`.
 * @param rows - the rows.
 */
function writeArray(name, rows) {
  const document = {
    flow: 'F2 the market\'s installable list, a user plugin across a start, and the declaration a removal does not keep',
    operations: ['market.installable-list', 'start.user-plugin-persistence', 'removal.declaration-restore'],
    strength: budget.k,
    array: name,
    rows: rows.length,
    sampled: rows.filter(row => row.sampleKey !== null).length,
    untested: rows.filter(row => row.sampleKey === null).length,
    derived_by: name === 'ptest'
      ? 'one row per term producing the positive outcome, its own literals positive and every other term\'s literals negative; the state (`selection`, `start`, `package`) is chosen so the term is reachable. The expected observation is computed by the reference model, not written by hand.'
      : 'the negation constraint: the full product of the declared classes minus the positive cells, plus the one failed-source cell; every row expects the model\'s named non-positive class (`installed-target`, `installed-not-active`, `refuse:啟動失敗` for a dropped declaration whose package is gone, `kept`-but-disabled, or the named `市場載入失敗`). With these class counts the full product is the strength-2 covering array; no row reduction is needed.',
    classPartition,
    budget: { k: budget.k, flowBudgetMs: budget.flowBudgetMs, sampleBudgetMs: budget.sampleBudgetMs },
    arrayRows: rows,
  };
  mkdirSync(generatedDir, { recursive: true });
  writeFileSync(join(generatedDir, 'F2.' + name + '.json'), JSON.stringify(document, undefined, 2) + '\n');
}

/**
 * Take one sample and read the two profile fields the model judges off the
 * machine the bench retained. The bench keeps the machine only because this
 * call asks it to; the boot, the placement and the state record are the bench's.
 * @param description - the bench sample description.
 * @returns the observation.
 */
async function takeOne(description) {
  const result = await takeSample(description, { keep: true });
  try {
    const boot = result.boots.at(-1);
    const manifest = JSON.parse(readFileSync(join(result.machine.home, 'profiles', result.profile, 'package.json'), 'utf8'));
    // The selection the last placement left, before the install phase ran: the
    // state a removal leaves, which the last boot's manifest is compared against.
    const placed = result.sets.at(-1);
    return {
      boot: boot.outcome,
      failure: boot.failure === null ? null : boot.failure.message,
      declared: result.declared,
      selectedBefore: Array.isArray(placed?.selected) ? [...placed.selected] : [],
      selected: Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : [],
      dependencies: manifest?.dependencies !== null && typeof manifest?.dependencies === 'object' ? manifest.dependencies : {},
      userRows: Array.isArray(boot.manager?.user) ? boot.manager.user : [],
    };
  } finally {
    discardRetained(result.machine);
  }
}

/**
 * Discard the machine this harness asked the bench to retain. The guard is the
 * bench's: only its own scratch directory under the temporary directory is
 * removed, and anything else is left and named.
 * @param machine - the sample's machine.
 */
function discardRetained(machine) {
  const root = machine.root;
  const temporaryRoot = tmpdir() + sep;
  if (!root.startsWith(temporaryRoot) || !basename(root).startsWith('uniterra-bench-')) {
    process.stderr.write('F2: left a retained machine that is not a bench scratch directory: ' + root + '\n');
    return;
  }
  rmSync(root, { recursive: true, force: true });
}

/**
 * The observation every sample key produced, taken at most once.
 * @param key - the sample key.
 * @returns the observation.
 */
async function observe(key) {
  if (!observations.has(key)) observations.set(key, await takeOne(sampleDescriptions[key]));
  return observations.get(key);
}

/** The one observation per distinct sample. */
const observations = new Map();

/**
 * Compare one row against its observation.
 * @param row - the array row.
 * @param observed - the observation.
 * @returns the checks, each with its expected and observed value.
 */
function check(row, observed) {
  const expect = row.expect;
  if (expect.kind === 'refused') {
    const failure = String(observed.failure ?? '');
    return [
      {
        name: 'the start is refused with the named class ' + expect.code,
        expected: 'failed',
        observed: observed.boot,
        pass: observed.boot === 'failed',
      },
      {
        name: 'the refusal names ' + expect.names[0],
        expected: true,
        observed: failure.includes(expect.names[0]),
        pass: failure.includes(expect.names[0]),
      },
    ];
  }
  if (expect.kind === 'durability') {
    const name = expect.member;
    const dropped = !observed.selectedBefore.includes(name);
    const restored = observed.selected.includes(name);
    const hasEntry = Object.hasOwn(observed.dependencies, name);
    return [
      {
        name: 'the removal left ' + name + ' out of dsh.profile.bundles (the state the next start inherits)',
        expected: false,
        observed: observed.selectedBefore.includes(name),
        pass: dropped,
      },
      {
        name: 'the next start restored ' + name + ' to dsh.profile.bundles',
        expected: true,
        observed: restored,
        pass: restored,
      },
      expect.membership === 'third-party-bundled'
        ? {
          name: name + ' holds a dependency entry after the start — the other half of its declaration',
          expected: true,
          observed: hasEntry,
          pass: hasEntry,
        }
        : {
          name: name + ' holds no dependency entry, as an in-box member must not',
          expected: false,
          observed: hasEntry,
          pass: !hasEntry,
        },
      expect.started
        ? {
          name: 'the start proceeds: the package is on the machine',
          expected: 'started',
          observed: observed.boot,
          pass: observed.boot === 'started',
        }
        : {
          name: 'the start is refused until the package is back, and the refusal names ' + name,
          expected: 'failed',
          observed: observed.boot,
          pass: observed.boot === 'failed' && String(observed.failure ?? '').includes(name),
        },
    ];
  }
  if (observed.boot !== 'started') {
    return [{
      name: 'the start is a start',
      expected: 'started',
      observed: observed.boot,
      pass: false,
    }];
  }
  if (expect.kind === 'market') {
    if (expect.members !== undefined) {
      const origins = expect.members === 'in-box' ? ['own', 'installation'] : ['third-party'];
      const members = observed.declared.filter(member => origins.includes(member.origin)).map(member => member.bundle);
      const active = members.filter(name => observed.selected.includes(name));
      const targets = members.filter(name => Object.hasOwn(observed.dependencies, name));
      const targetCheck = expect.packageManagerTarget === true
        ? {
          name: 'every ' + expect.members + ' bundled member is a package-manager target, and it is accepted (A12; the amended REQ-F-F2-1 lets the market offer the removal, and F2-D samples that it is not durable)',
          expected: members,
          observed: targets.map(name => name + '@' + observed.dependencies[name]),
          pass: members.length > 0 && targets.length === members.length,
        }
        : {
          name: 'no ' + expect.members + ' bundled member is a package-manager target',
          expected: [],
          observed: targets.map(name => name + '@' + observed.dependencies[name]),
          pass: targets.length === 0,
        };
      return [
        {
          name: 'every ' + expect.members + ' bundled member is installed (selected)',
          expected: members,
          observed: active,
          pass: members.length > 0 && active.length === members.length,
        },
        targetCheck,
      ];
    }
    const name = expect.name;
    const inDependencies = Object.hasOwn(observed.dependencies, name);
    const spec = inDependencies ? observed.dependencies[name] : null;
    const selected = observed.selected.includes(name);
    const managerRow = observed.userRows.find(row => row.name === name);
    return [
      { name: name + ' is a dependency entry', expected: true, observed: inDependencies, pass: inDependencies },
      { name: 'the dependency spec is ' + show(expect.dependencySpec), expected: expect.dependencySpec, observed: spec, pass: spec === expect.dependencySpec },
      { name: name + (expect.installed ? ' is selected' : ' is not selected'), expected: expect.installed, observed: selected, pass: selected === expect.installed },
      {
        name: 'the manager row marks it ' + (expect.installed ? 'enabled' : 'disabled'),
        expected: expect.installed,
        observed: managerRow === undefined ? null : managerRow.enabled,
        pass: managerRow !== undefined && managerRow.enabled === expect.installed,
      },
    ];
  }
  const name = expect.user.name;
  const inDependencies = Object.hasOwn(observed.dependencies, name);
  const spec = inDependencies ? observed.dependencies[name] : null;
  const selected = observed.selected.includes(name);
  const managerRow = observed.userRows.find(row => row.name === name);
  return [
    { name: name + ' is still a dependency entry', expected: true, observed: inDependencies, pass: inDependencies },
    { name: 'the dependency spec is unchanged', expected: expect.user.dependencySpec, observed: spec, pass: spec === expect.user.dependencySpec },
    {
      name: name + (expect.user.selected ? ' is still selected' : ' has left dsh.profile.bundles'),
      expected: expect.user.selected,
      observed: selected,
      pass: selected === expect.user.selected,
    },
    {
      name: 'the manager row marks it ' + (expect.user.enabled ? 'enabled' : 'disabled'),
      expected: expect.user.enabled,
      observed: managerRow === undefined ? null : managerRow.enabled,
      pass: managerRow !== undefined && managerRow.enabled === expect.user.enabled,
    },
  ];
}

/**
 * Print one row's result, and the whole row when it contradicts the model.
 * @param row - the array row.
 * @param status - `passed` | `failed` | `untested`.
 * @param checks - the checks, when sampled.
 */
function printRow(row, status, checks) {
  process.stdout.write(status.toUpperCase().padEnd(8) + ' ' + row.table + '  ' + row.id + '\n');
  if (status === 'untested') {
    process.stdout.write('         class: ' + row.expect.code + '\n');
    process.stdout.write('         why: ' + row.expect.reason + '\n');
    return;
  }
  if (row.expect.disposition !== undefined) {
    process.stdout.write('  disposition: ' + row.expect.disposition + '\n');
  }
  if (status === 'passed') {
    process.stdout.write('  ' + checks.map(entry => entry.name + ': ' + JSON.stringify(entry.observed)).join('; ') + '\n');
    return;
  }
  if (status === 'failed') {
    process.stdout.write('  failing row, verbatim:\n');
    process.stdout.write(JSON.stringify(row, undefined, 2).replace(/^/gm, '    ') + '\n');
    for (const failed of checks.filter(entry => !entry.pass)) {
      process.stdout.write('  check: ' + failed.name + '\n');
      process.stdout.write('    expected: ' + JSON.stringify(failed.expected) + '\n');
      process.stdout.write('    observed: ' + JSON.stringify(failed.observed) + '\n');
    }
  }
}

/**
 * Run the flow: generate, sample, compare, report.
 * @returns the exit code.
 */
async function main() {
  const arrays = buildArrays();
  if (arrays.ptest.length !== budget.ptestRows || arrays.ntest.length !== budget.ntestRows) {
    process.stderr.write(
      'F2: the model generated ' + String(arrays.ptest.length) + ' PTEST and ' + String(arrays.ntest.length) +
        ' NTEST rows, but the budget declares ' + String(budget.ptestRows) + ' and ' + String(budget.ntestRows) + '; refusing to run.\n',
    );
    return 2;
  }
  const distinctSamples = new Set([...arrays.ptest, ...arrays.ntest].map(row => row.sampleKey).filter(key => key !== null));
  if (distinctSamples.size !== budget.samples) {
    process.stderr.write(
      'F2: the model uses ' + String(distinctSamples.size) + ' distinct samples, but the budget declares ' + String(budget.samples) + '; refusing to run.\n',
    );
    return 2;
  }
  writeArray('ptest', arrays.ptest);
  writeArray('ntest', arrays.ntest);

  process.stdout.write('F2 — the market\'s installable list, a user plugin across a start, and the declaration a removal does not keep\n');
  process.stdout.write('k = ' + String(budget.k) + '; PTEST ' + String(arrays.ptest.length) + ' rows; NTEST ' + String(arrays.ntest.length) + ' rows; ' +
    String(distinctSamples.size) + ' distinct samples; flow budget ' + String(budget.flowBudgetMs) + ' ms; sample ceiling ' + String(budget.sampleBudgetMs) + ' ms\n');
  process.stdout.write('class partition: ' + JSON.stringify(classPartition) + '\n\n');

  const startedAt = Date.now();
  const results = [];
  for (const row of [...arrays.ptest, ...arrays.ntest]) {
    if (row.sampleKey === null) {
      results.push({ row, status: 'untested', checks: [] });
      printRow(row, 'untested', []);
      continue;
    }
    if (Date.now() - startedAt > budget.flowBudgetMs) {
      process.stderr.write('F2: the flow budget of ' + String(budget.flowBudgetMs) + ' ms was exceeded before row ' + row.id + '; no result is claimed.\n');
      return 2;
    }
    let observed;
    try {
      observed = await observe(row.sampleKey);
    } catch (error) {
      if (error instanceof BenchFault) {
        process.stderr.write('F2: the bench could not take sample ' + show(row.sampleKey) + ' for row ' + row.id + ': ' +
          error.code + ': ' + error.message + '\n' + JSON.stringify(error.detail ?? null, undefined, 2) + '\n');
        return 2;
      }
      throw error;
    }
    const checks = check(row, observed);
    const failed = checks.filter(entry => !entry.pass);
    const status = failed.length === 0 ? 'passed' : 'failed';
    results.push({ row, status, checks });
    printRow(row, status, checks);
  }

  const passed = results.filter(entry => entry.status === 'passed').length;
  const failed = results.filter(entry => entry.status === 'failed').length;
  const untested = results.filter(entry => entry.status === 'untested').length;
  process.stdout.write('\n' + String(passed) + ' passed, ' + String(failed) + ' failed, ' + String(untested) + ' untested; ' +
    String(Date.now() - startedAt) + ' ms\n');
  process.stdout.write('arrays written: testing/generated/F2.ptest.json, testing/generated/F2.ntest.json (generated, not committed)\n');
  return failed === 0 ? 0 : 1;
}

process.exitCode = await main();
