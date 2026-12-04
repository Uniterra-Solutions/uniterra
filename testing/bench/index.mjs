#!/usr/bin/env node
/**
 * The shared sampling bench: the one way a flow takes a sample of the application.
 *
 * Seven flows need the same action — put a named plugin set on a clean machine,
 * start the application once, optionally move to a second set or perform a user
 * action, read the start result and the inventory the plugin manager sees, then
 * throw the machine away. They all take it here instead of building their own
 * fixtures (`REQ-A-C-3`): one description shape, one observation shape, one
 * scratch home per sample.
 *
 *   import { takeSample, BenchFault } from '../bench/index.mjs';
 *   const sample = await takeSample({ id: 'first-start' });
 *
 *   node testing/bench/run.mjs testing/bench/samples/first-start-complete-set.json
 *
 * A sample is a **single flat description**, never one of two fixed variants:
 *
 *   { id, note?, profile?, launch?,
 *     args?:        [string],      // inner arguments handed to the booted application
 *     set?:         { absent?, version?, files?, declares?, notComposed?, user? },
 *     advance?:     { install?: true, set?: { … } },
 *     userAction?:  { bundle, do: 'keep' | 'remove' },
 *     checkout?:    { artifacts: 'present' | 'absent',
 *                     build: { outcome: 'ok' | 'exit' | 'signal', status?, signal?, produces: 'artifacts' | 'none' },
 *                     record?: { of: 'this-checkout' | 'foreign' | 'unreadable' } },
 *     application?: { published?: 'absent' | 'present' | 'unreadable' | 'foreign-product'
 *                              | 'foreign-repository' | 'shell-changed' | 'app-path-differs' | 'app-gone',
 *                     installed?: 'absent' | 'current' | 'another-publication' | 'foreign' | 'unreadable-info',
 *                     packaging?: { outcome: 'ok' | 'exit', status?, bundle? },
 *                     open?: { outcome: 'ok' | 'exit', status? },
 *                     legacy?: 'absent' | 'legacy' | 'foreign' },
 *     icon?:        { assets: 'unreadable' },
 *     environment?: { record: 'broken' } }
 *
 * `set` names the machine: the bundled set from `manifests/bundled.json` with
 * the deviations the description lists (a member absent, at another version,
 * with a file removed, with declared requirements that conflict, or not
 * selected) plus the user-installed plugins. An empty `set` is the declared set
 * exactly. `advance` moves the same scratch machine to a second state and/or
 * runs the app's own install phase (what an update does to a home).
 * `userAction` is what the user does after the last boot. `checkout` is the
 * checkout the machine carries — the build entry the `desktop` verb would run,
 * how that entry ends, the launch artifacts already there, and a build record —
 * which is what a machine without one cannot express. `application` is the
 * desktop application the machine carries — the publication record and its
 * bundle, the installed copy under the boot's scratch `HOME`, the stand-in
 * packaging command and `open`, and the development bundle an earlier delivery
 * staged. `environment` names an environment the machine already carries: a
 * record whose pieces are missing, so a consumer's `ready` rejects; without it
 * the boot provisions one. `launch` says how the application is started: `profile` (the launcher
 * with a profile flag, the default) or `shell` (the terminal entry,
 * `bin/uniterra`, as a user runs it).
 *
 * The result is the boot result per boot (started, exited, or failed with the
 * message), the installed profile's declaration after each boot (`dsh.profile.bundles`,
 * `dependencies`, `uniterra.ownVersions`), the manager's answer file, the two
 * classes the manager shows with each plugin's disabled marking, and what the
 * application named to the user. Nothing in the result is a default: an
 * inventory that does not exist is reported absent with its reason, and a sample
 * that cannot be taken throws a `BenchFault` instead of returning a plausible
 * record.
 *
 * What the bench never does: it does not decide any business rule, it does not
 * write a plugin's disabled state (a boot produces that, and the bench reads it
 * back), it writes the plugin manager's answer file only when a sample makes the
 * user keep a disablement, it writes nothing into the repository, and it reads no
 * real home. Its own timing budget is below; exceeding it ends the sample as a
 * fault and is not retried.
 *
 * See `docs/history/decisions.md` (`D016` — one bench for seven flows) and
 * `testing/bench/README.md`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readManagerAnswers } from './lib/answers.mjs';
import { membersOf, readBundledManifest } from './lib/bundled-manifest.mjs';
import { bootProfile, stageDeliveryCli, stageVendoredLauncher } from './lib/boot.mjs';
import { placeCheckout, readDesktopBuild } from './lib/checkout.mjs';
import { placeApplication, placeIconStub, readDesktopApp } from './lib/desktop-app.mjs';
import { placeEnvironment } from './lib/environment.mjs';
import { readAnnouncement } from './lib/dialog.mjs';
import { BenchFault, fault } from './lib/fault.mjs';
import { advanceMachine, installHome, performUserAction, placeState } from './lib/machine.mjs';
import { readManagerInventory } from './lib/observe.mjs';
import { installedProfileOf, profileManifestPath, readProfileManifest, readProfileManifestText } from './lib/profile-manifest.mjs';
import { normalizeSample } from './lib/sample.mjs';
import { assertInsideScratch, createScratch } from './lib/scratch.mjs';

export { BenchFault };

/**
 * The bench's timing budget, written here at the entry point and nowhere else.
 *
 * - `sampleBudgetMs` bounds one whole sample; a sample that has not finished
 *   throws `budget-exhausted` and is not retried.
 * - `bootWindowMs` bounds one boot: how long the application may take to become
 *   observable. A boot that has neither failed nor become ready in that window
 *   throws `boot-not-observable`.
 * - `graceMs` is how long a started application is left alone before it is
 *   ended, so a presentation it makes after mounting has a chance to happen.
 * - `killMs` is how long the application may take to exit after `SIGTERM`
 *   before it is force-killed.
 * - `pollMs` is the readiness poll interval.
 */
export const limits = Object.freeze({
  sampleBudgetMs: 180000,
  bootWindowMs: 45000,
  graceMs: 750,
  killMs: 5000,
  pollMs: 50,
});

/**
 * The launcher to boot. The bench runs the installed `dsh` from `PATH` unless a
 * caller names another one, so a sample runs the same launcher a user's shell
 * hands over to. The name `vendored` stages a copy of the repository's built
 * launcher inside the machine (see `stageVendoredLauncher`), which is what a
 * machine carrying a checkout needs: the real launcher's installation anchor is
 * inside the repository, so `locateRepository` would otherwise find this
 * repository as the machine's checkout.
 * @param options - the taker's options.
 * @returns the launcher path, the staging name, or a `PATH` name.
 */
function launcherOf(options) {
  const fromEnv = process.env.UNITERRA_BENCH_DSH;
  return options.launcher ?? (typeof fromEnv === 'string' && fromEnv !== '' ? fromEnv : 'dsh');
}

/**
 * Take one sample: build the machine, boot it, observe it, move it if the
 * description says so, boot again, and discard the machine.
 * @param sample - the sample description (see the module comment for its shape).
 * @param options - the taker's options.
 * @param options.launcher - the `dsh` executable, when it is not the one on `PATH`.
 * @param options.keep - keep the scratch machine instead of discarding it.
 * @param options.limits - override the timing budget (tests only).
 * @returns {Promise<object>} the sample result: `sample`, `profile`, `budgetMs`,
 *   `steps`, `sets`, `boots`, `action`, `machine`.
 * @throws {import('./lib/fault.mjs').BenchFault} when the sample cannot be taken.
 */
export async function takeSample(sample, options = {}) {
  const manifest = readBundledManifest();
  const plan = normalizeSample(sample, manifest);
  const budget = { ...limits, ...(options.limits ?? {}) };
  const requestedLauncher = launcherOf(options);
  const deadline = Date.now() + budget.sampleBudgetMs;

  const machine = createScratch(plan.id);
  assertInsideScratch(machine.root, machine.home);
  let launcher = requestedLauncher;
  const result = {
    sample: plan.id,
    ...(plan.note === null ? {} : { note: plan.note }),
    profile: plan.profile,
    launch: plan.launch,
    args: [...plan.args],
    // The declaration the machine was built against: the same authority the
    // generator and the check read, handed over so no flow parses the manifest a
    // seventh time. It is data, not a judgement.
    declared: membersOf(manifest, plan.profile).map(member => ({
      id: member.id,
      bundle: member.bundle,
      version: member.version,
      origin: member.origin,
    })),
    budgetMs: budget.sampleBudgetMs,
    machine: { root: machine.root, home: machine.home, discarded: false },
    steps: [],
    sets: [],
    boots: [],
    action: null,
    // Which delivery the sample boots: the repository's terminal entry, or a copy
    // staged inside the machine (so its installation root carries no checkout).
    delivery: plan.delivery,
    // The checkout the machine carries, when the sample places one: the machine
    // fact the `desktop` verb reads before it builds. Without it the verb refuses,
    // so its absence is reported as null and never filled in.
    checkout: null,
    // The desktop application the machine carries: the publication record, the
    // published bundle and the installed copy as they were placed (each boot's
    // read-back is on that boot's `desktopApp`). It is null only before the
    // application state is placed.
    application: null,
    // The environment record the machine already carries, when the sample
    // places one (`environment: { record: "broken" }`); null lets the boot
    // provision the environment.
    environment: null,
    // The stand-in icon service the machine carries, when the sample places one.
    icon: null,
  };
  const manifestPath = profileManifestPath(machine.home, plan.profile);
  // The delivery a `shell` sample boots from, when it asked for a staged copy:
  // its installation root is inside the machine, so the installer links the
  // machine's own bundles there and no checkout exists above the entry.
  let stagedDelivery = null;

  /**
   * Boot the machine once and read back everything the boot produced.
   * @param phase - the boot's label.
   * @param after - what happened on the machine just before this boot.
   * @returns the boot result with the installed profile, the answers, the
   *   manager's inventory, the desktop build's state and the announcement.
   */
  const takeBoot = async (phase, after) => {
    const remaining = deadline - Date.now();
    if (remaining <= 1000) {
      throw fault('budget-exhausted', 'the sample\'s ' + String(budget.sampleBudgetMs) + 'ms budget was used up before boot ' + phase + ' could start', {
        sample: plan.id,
        phase,
        steps: result.steps,
      });
    }
    const before = readProfileManifestText(manifestPath);
    const boot = await bootProfile({
      launcher,
      home: machine.home,
      profile: plan.profile,
      scratchRoot: machine.root,
      phase,
      windowMs: Math.min(budget.bootWindowMs, remaining),
      // The sample's own deadline: the boot's compose pre-flight and its
      // observation window are bounded by it, so no second budget exists.
      deadline,
      launch: plan.launch,
      limits: budget,
      args: plan.args,
      userHome: machine.userHome,
      toolsDirectory: join(machine.root, 'tools'),
      ...(stagedDelivery === null ? {} : { shellEntry: stagedDelivery.entry }),
    });
    const afterText = readProfileManifestText(manifestPath);
    result.steps.push({ kind: 'boot', detail: 'boot ' + phase + ': ' + boot.outcome + ' in ' + String(boot.elapsedMs) + 'ms' });
    const installed = readProfileManifest(manifestPath);
    const manager = readManagerInventory({ home: machine.home, profile: plan.profile, manifest: installed });
    return {
      phase,
      after,
      ...boot,
      profileManifestChanged: before !== afterText,
      // The profile as this boot left it: the two fields a flow had to keep the
      // machine to read, and the own-version record when the generator wrote one.
      installed: installedProfileOf({ path: manifestPath, profile: plan.profile, phase, manifest: installed }),
      // The manager's own file: which disablements the user has already answered.
      answers: readManagerAnswers({ home: machine.home, profile: plan.profile }),
      manager,
      // The environment record and the stand-in icon service the machine carries.
      environment: sample.environment,
      icon: sample.icon,
      // What the checkout left behind, when the machine carries one.
      desktopBuild: result.checkout === null ? null : readDesktopBuild({ home: machine.home, checkout: result.checkout }),
      // What the desktop application looks like after this boot: the record,
      // the published bundle, the installed copy and the development bundle.
      desktopApp: readDesktopApp({
        home: machine.home,
        userHome: machine.userHome,
        application: result.application,
        checkout: result.checkout,
      }),
      dialog: readAnnouncement({ stderr: boot.stderr, manager }),
    };
  };

  try {
    if (requestedLauncher === 'vendored') {
      launcher = stageVendoredLauncher(machine.root);
      result.steps.push({ kind: 'launcher', detail: 'staged the vendored launcher at ' + launcher + ' (its installation anchor is inside the machine, not this repository)' });
    }
    if (plan.checkout !== null) {
      result.checkout = placeCheckout({ machine, checkout: plan.checkout }, result.steps);
    }
    installHome(machine.home, result.steps, machine.userHome);
    if (plan.delivery === 'staged') {
      stagedDelivery = stageDeliveryCli(machine.root);
      result.steps.push({ kind: 'delivery', detail: 'staged the delivery at ' + stagedDelivery.root + ' (its installation root carries no checkout)' });
    }
    result.environment = placeEnvironment({ machine, environment: plan.environment }, result.steps);
    result.application = placeApplication({ machine, application: plan.application, checkout: result.checkout }, result.steps);
    result.sets.push(placeState({ home: machine.home, profile: plan.profile, state: plan.set, phase: 'A' }, result.steps));
    result.icon = placeIconStub({ machine, profile: plan.profile, icon: plan.icon }, result.steps);
    result.boots.push(await takeBoot('A', 'set A'));

    if (plan.advance !== null) {
      const placed = advanceMachine({ home: machine.home, profile: plan.profile, advance: plan.advance, userHome: machine.userHome }, result.steps);
      if (placed !== null) result.sets.push(placed);
      result.icon = placeIconStub({ machine, profile: plan.profile, icon: plan.icon }, result.steps);
      const after = plan.advance.set !== null && plan.advance.install
        ? 'advance (second set, then the app\'s install phase)'
        : plan.advance.set !== null
          ? 'advance (second set)'
          : 'advance (the app\'s install phase)';
      result.boots.push(await takeBoot('B', after));
    }

    if (plan.userAction !== null) {
      result.action = await performUserAction({ home: machine.home, profile: plan.profile, userAction: plan.userAction }, result.steps);
      result.boots.push(await takeBoot('C', 'user action: ' + plan.userAction.do + ' ' + plan.userAction.bundle));
    }
    return result;
  } finally {
    result.machine.discarded = machine.discard({ keep: options.keep === true });
  }
}

/**
 * Read a sample description from a JSON file, for the command-line runner.
 * @param path - the file's absolute or relative path.
 * @returns the parsed description.
 */
export function readSampleFile(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw fault('sample-unreadable', 'the sample description cannot be read: ' + path, { message: error.message });
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw fault('sample-unreadable', 'the sample description is not valid JSON: ' + path, { message: error.message });
  }
}
