/**
 * The `desktop` verb: publish this checkout's application, install it where macOS
 * launches it from, and open it.
 *
 * The application is a packaged artifact, not a development launch. Packaging is
 * the vendored tree's own entry, run through the profile's environment, so this
 * module reimplements none of it; the product adds the identity it publishes
 * under and the record that says a publication finished.
 *
 * The first run of this verb is minutes: it builds the vendored tree when that
 * build is missing and packages the application into the checkout, and then
 * installs the copy the Finder opens. Every later run finds a recorded
 * publication and an installed copy and only opens it, so the desktop is an
 * ordinary macOS application from the first run on: it starts from the Dock, the
 * Finder or Spotlight with no terminal and no checkout in the picture.
 *
 * The environment the build and the packaging run in is not this module's: the
 * profile's `uniterraRuntime` service owns the node, the package manager and the
 * variables both receive. This module knows no version, and it starts no child
 * with the environment it inherited. The two things the product can neither ship
 * nor provision are checked before the build — the version-control client and a C
 * compiler — and a missing one is refused by name instead of being left to the
 * build's own error.
 *
 * The application's mark is the icon bundle's: this verb asks the profile's
 * `uniterraAppIcon` service for the artwork it brands the application with. A
 * publication without artwork is refused by name before the packaging run starts,
 * because an application that cannot say whose it is must not be installed.
 *
 * A build or a packaging run that does not exit zero ends the verb where it
 * stands: no window is opened, the reason is printed, and the exit code is
 * non-zero. The completion records are written only after the step that owns them
 * returned zero and its output is on disk, and a failed build deletes the build
 * record already on disk, so a failed or interrupted run leaves nothing that a
 * later run could mistake for a finished one.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { appRecordPath, readAppRecord } from './app-record.js';
import { PRODUCT_NAME } from './brand.js';
import { buildRecordPath, judgeBuildState, writeBuildRecord } from './build-state.js';
import { adoptDeliveryBuild } from './delivery.js';
import {
  installApplication,
  installedAppPath,
  installedAppState,
  removeLegacyApplications,
} from './install-app.js';
import { runOnTerminal } from './process.js';
import { publishApplication, publishedAppState } from './publish.js';
import { locateRepository, packagedAppPath } from './repository.js';

/** Diagnostic prefix, the form the other Uniterra bundles print their own lines in. */
const name = 'uniterra';

/** The exit code a verb that could not build, publish or open the application ends with. */
const FAILED_EXIT_CODE = 1;

/**
 * The machine-only tools a build needs, in the order the build meets them: the
 * product names a missing one and stops; it never installs one.
 *
 * Each is checked by running it, before any build step starts, and the sentence
 * it is refused with says what the build uses it for.
 */
const MACHINE_TOOLS = [
  {
    command: 'git',
    detail:
      'the vendored build fetches its dependencies from github: specs, and git is what resolves them; install git, then run the desktop verb again',
  },
  {
    command: 'cc',
    detail:
      'building the desktop application compiles native modules, and a C compiler is what builds them; install the Xcode Command Line Tools, then run the desktop verb again',
  },
];

/**
 * Write one of the verb's own lines.
 * @param stream - the stream to write to.
 * @param text - the line, without its newline.
 */
function say(stream, text) {
  stream.write(`${name}: ${text}\n`);
}

/**
 * A thrown value as one line, without losing a message that is not an `Error`.
 * @param error - the thrown or reported value.
 * @returns its text.
 */
function describe(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * How a child process ended, for a diagnostic.
 * @param outcome - how the child ended.
 * @returns `exit 3`, or `signal SIGINT` when a signal ended it.
 */
function endedAs(outcome) {
  if (outcome.signal !== null) return `signal ${outcome.signal}`;
  return `exit ${String(outcome.status)}`;
}

/**
 * Turn a child process's ending into this verb's exit code: its own status when
 * it exited with one, otherwise a failure.
 * @param outcome - how the child ended.
 * @returns the exit code this verb ends the start with.
 */
function exitCodeOf(outcome) {
  if (Number.isInteger(outcome.status) && outcome.status >= 0 && outcome.status < 256)
    return outcome.status;
  return FAILED_EXIT_CODE;
}

/**
 * The first machine-only tool this machine does not have, found by running it.
 *
 * The probe runs with the environment the build will run with, so the machine's
 * directories are behind the environment's on its PATH, exactly as they will be
 * for the build. A tool that cannot be started, or that exits non-zero, is
 * missing for this purpose.
 * @param env - the environment the build will run with.
 * @returns the missing tool, or `undefined` when the build may start.
 */
function missingMachineTool(env) {
  for (const tool of MACHINE_TOOLS) {
    const outcome = spawnSync(tool.command, ['--version'], { stdio: 'ignore', env });
    if (outcome.error !== undefined || outcome.status !== 0) return tool;
  }
  return undefined;
}

/**
 * Delete the completion record, so a build that did not finish cannot be
 * mistaken for a finished one by a later run.
 *
 * The record may predate this run: a checkout whose artifacts went missing is
 * judged "not built" while its old record is still on disk, and a failed build
 * can then write the very artifacts that record needs. Removing it is what makes
 * the refusal's own sentence — "the next run builds again" — true.
 * @param recordPath - the record's absolute path.
 * @returns `undefined` when no record is left; otherwise why it could not be removed.
 */
function dropBuildRecord(recordPath) {
  try {
    rmSync(recordPath, { force: true });
    return undefined;
  } catch (error) {
    return describe(error);
  }
}

/**
 * The sentence a failed build's diagnostic ends with: what the next run will do.
 * @param recordPath - the record's absolute path.
 * @returns `and the next run builds again.`, or the honest alternative when the
 *   record could not be invalidated.
 */
function afterFailedBuild(recordPath) {
  const kept = dropBuildRecord(recordPath);
  if (kept === undefined) return 'and the next run builds again.';
  // The path a person reads, under a name that does not repeat a word this
  // product keeps to itself.
  const noteAt = recordPath;
  return `but the note saying this build finished at ${noteAt} could not be removed (${kept}), so a later run may treat this build as finished.`;
}

/** The variables that make an Electron child believe it is a different process, or load code into it. */
const UNSAFE_LAUNCH_VARIABLE = [/^ELECTRON_/i, /^NODE_OPTIONS$/, /^NODE_PATH$/];

/**
 * The environment an application launch may inherit.
 *
 * The launcher can run inside an Electron process — a harness terminal, an
 * editor's task runner — and such a parent hands its children
 * `ELECTRON_RUN_AS_NODE=1`. `open` forwards its environment to the application,
 * where that variable turns the packaged Electron binary into a plain Node
 * process: the command reports success and no window ever opens. The environment
 * service already strips these variables from the environment it hands a child;
 * this pass keeps the same rule at the launch boundary and makes an unscrubbed
 * source impossible to pass by accident.
 * @param source - the environment the environment service handed the launch.
 * @returns a copy without the Electron and loader variables.
 */
export function launchEnvironment(source) {
  if (source === undefined || source === null) {
    throw new Error('openApplication: the launch environment is required');
  }
  const environment = { ...source };
  for (const key of Object.keys(environment)) {
    if (UNSAFE_LAUNCH_VARIABLE.some((pattern) => pattern.test(key))) delete environment[key];
  }
  return environment;
}

/**
 * Open an installed application through LaunchServices.
 *
 * `open` returns as soon as the application is launched: the window is the
 * application's, and this verb does not wait for it to close. The command is
 * resolved through the environment's `PATH`, like every other child this product
 * starts, so a machine that carries its own launcher can place one.
 * @param appPath - the installed `.app` directory.
 * @param environment - the environment the environment service provides.
 * @param spawn - the spawner, for the unit test; the launch uses `spawnSync`.
 * @returns how the launch command ended.
 */
export function openApplication(appPath, environment, spawn = spawnSync) {
  const outcome = spawn('open', [appPath], {
    encoding: 'utf8',
    env: launchEnvironment(environment),
  });
  return { status: outcome.status, error: outcome.error, detail: outcome.stderr.trim() };
}

/**
 * Build this checkout's desktop when it is not built.
 *
 * The environment is the profile's `uniterraRuntime` service: the verb waits for
 * it to be ready, runs the build entry on its node with its variables. A host
 * that supplies no such service is refused before anything is built.
 * @param options.profile - the launcher's profile facts: `home`, `installAnchor`
 *   and the optional `packageManager`.
 * @param options.runtime - the `uniterraRuntime` service.
 * @param options.repository - the checkout to build.
 * @param options.stdout - where the verb's progress lines go.
 * @param options.stderr - where the verb's failures go.
 * @param options.now - the clock reading recorded on a completed build.
 * @returns the exit code this verb ends with, or 0 when a build may proceed.
 */
function ensureBuilt({ profile, runtime, repository, stdout, stderr, now }) {
  const recordPath = buildRecordPath(profile.home);
  // The path a person reads, under a name that does not repeat a word this
  // product keeps to itself.
  const noteAt = recordPath;
  const state = judgeBuildState({
    recordPath,
    repository: repository.root,
    artifacts: repository.artifacts,
  });
  if (state.built) {
    say(stdout, `${state.detail}; using it without a build`);
    return 0;
  }
  say(stdout, `${state.detail}; building it from this checkout first`);
  const environment = runtime.environment();
  const absentTool = missingMachineTool(environment);
  if (absentTool !== undefined) {
    say(
      stderr,
      `machine-tool-missing: ${absentTool.command} — ${absentTool.detail}. No build was started, so no application was published.`,
    );
    return FAILED_EXIT_CODE;
  }
  say(stdout, `running ${repository.buildEntry}`);
  const outcome = runOnTerminal(runtime.node, [repository.buildEntry], {
    cwd: repository.root,
    env: environment,
  });
  if (outcome.error !== undefined) {
    dropBuildRecord(recordPath);
    say(
      stderr,
      `the desktop build could not start (${repository.buildEntry}): ${describe(outcome.error)}. No application was published.`,
    );
    return FAILED_EXIT_CODE;
  }
  if (outcome.status !== 0) {
    say(
      stderr,
      `the desktop build failed (${endedAs(outcome)}): ${repository.buildEntry}. No application was published, ${afterFailedBuild(noteAt)}`,
    );
    return exitCodeOf(outcome);
  }
  const missing = repository.artifacts.filter((artifact) => !existsSync(artifact));
  if (missing.length > 0) {
    say(
      stderr,
      `the desktop build exited 0 but did not produce the desktop it should have; missing ${missing.join(', ')}. No application was published, ${afterFailedBuild(noteAt)}`,
    );
    return FAILED_EXIT_CODE;
  }
  try {
    writeBuildRecord(recordPath, {
      repository: repository.root,
      entry: repository.buildEntry,
      completedAt: now,
    });
  } catch (error) {
    say(
      stderr,
      `the desktop build completed, but the note saying so could not be saved at ${noteAt} (${describe(error)}), so the next run builds again.`,
    );
  }
  return 0;
}

/**
 * Publish and install this checkout's desktop application.
 *
 * Publication is skipped when the record, the shell digest and the bundle on disk
 * all still describe this checkout; installation is skipped when the copy in the
 * applications directory came from this publication. Both skips are what make a
 * later run an ordinary application launch instead of a build.
 * @param options.profile - the launcher's profile facts: `home`, `installAnchor`
 *   and the optional `packageManager`.
 * @param options.runtime - the `uniterraRuntime` service.
 * @param options.icon - the `uniterraAppIcon` service, which supplies the artwork.
 * @param options.stdout - where the verb's progress lines go.
 * @param options.stderr - where the verb's failures go.
 * @param options.now - the clock reading recorded on a build and on a publication.
 * @param options.home - the user's home the application is installed under.
 * @returns the installed application's path, or the exit code that ended the verb.
 */
async function ensureApplication({ profile, runtime, icon, stdout, stderr, now, home }) {
  const repository = locateRepository(profile.installAnchor);
  // The anchor a person reads, under a name that does not repeat a word this
  // product keeps to itself.
  const installAnchor = profile.installAnchor;
  if (repository === undefined) {
    say(
      stderr,
      `no copy of the project carrying scripts/build-vendored-dsh.mjs was found above this installation (${installAnchor}), so there is nothing to build the desktop from. No application was published.`,
    );
    return { ok: false, code: FAILED_EXIT_CODE };
  }

  if (runtime === undefined) {
    say(
      stderr,
      'environment-not-configured: this host supplies no environment to the desktop verb, so nothing was built or published. Start the product once so its environment bundle can provision one (flow F1), then run the desktop verb again. No application was published.',
    );
    return { ok: false, code: FAILED_EXIT_CODE };
  }
  try {
    await runtime.ready;
  } catch (error) {
    say(
      stderr,
      `environment-not-configured: the working files this product installs into its own folder are not ready (${describe(error)}), so nothing was built or published. Start the product again so it can prepare them. No application was published.`,
    );
    return { ok: false, code: FAILED_EXIT_CODE };
  }

  const recordPath = appRecordPath(profile.home);
  const installPath = installedAppPath(home);

  // Adopting a delivered build is a step of the delivery machine, not of the
  // desktop application's life cycle: a remote entry that already built this
  // tree leaves its completion record, and this step turns that record into the
  // home's own before the build decision reads it. It is done here, before the
  // decision, because publication does not consult the build record at all: a
  // published application takes this path's build as settled, and a build is
  // adopted only when one is about to be decided.
  adoptDeliveryBuild({ repository, recordPath: buildRecordPath(profile.home) });

  const state = publishedAppState({ home: profile.home, repository });
  if (state.published) {
    say(stdout, `${state.detail}; using it without packaging`);
  } else {
    say(stdout, `${state.detail}; packaging it from this checkout first`);
    const built = ensureBuilt({ profile, runtime, repository, stdout, stderr, now });
    if (built !== 0) return { ok: false, code: built };
    const publication = publishApplication({ home: profile.home, repository, runtime, icon, now });
    if (!publication.ok) {
      say(stderr, `${publication.reason}: ${publication.detail}. No application was installed.`);
      return { ok: false, code: FAILED_EXIT_CODE };
    }
    say(stdout, publication.detail);
  }

  const recordRead = readAppRecord(recordPath);
  const record = recordRead.kind === 'ok' ? recordRead.record : undefined;
  const installed = installedAppState({ record, recordPath, destination: installPath });
  if (installed.foreign) {
    say(stderr, `foreign-application: ${installed.detail}. Nothing was replaced.`);
    return { ok: false, code: FAILED_EXIT_CODE };
  }
  if (installed.damaged) {
    // A path that is not a bundle cannot be another product's application, and
    // this product's own replacement is what can leave one (a deletion that did
    // not finish). It is replaced, not refused: refusing would wedge every later
    // start behind the same path.
    say(stdout, `app-damaged: ${installed.detail}; replacing it with a fresh copy`);
  }
  if (installed.installed) {
    say(stdout, `${installed.detail}; using it`);
    return { ok: true, installPath };
  }
  if (record === undefined) {
    say(stderr, `app-missing: ${installed.detail}, so there is no application to install.`);
    return { ok: false, code: FAILED_EXIT_CODE };
  }
  if (!installed.damaged) say(stdout, `${installed.detail}; installing it`);
  const installation = installApplication({
    publishedPath: packagedAppPath(repository, PRODUCT_NAME),
    destination: installPath,
    recordPath,
    record,
  });
  if (!installation.ok) {
    say(stderr, `${installation.reason}: ${installation.detail}. No application was installed.`);
    return { ok: false, code: FAILED_EXIT_CODE };
  }
  say(stdout, installation.detail);
  for (const note of removeLegacyApplications({ ...(home === undefined ? {} : { base: home }) })) {
    say(note.removed ? stdout : stderr, note.detail);
  }
  return { ok: true, installPath };
}

/**
 * The desktop verb: publish and install the application when needed, then open it.
 *
 * @param options.profile - the launcher's profile facts.
 * @param options.runtime - the `uniterraRuntime` service.
 * @param options.icon - the `uniterraAppIcon` service.
 * @param options.stdout - where the verb's progress lines go.
 * @param options.stderr - where the verb's failures go.
 * @param options.now - the clock reading recorded on a completed build and on a publication.
 * @param options.open - how the installed application is launched; a host may
 *   substitute it, and the flow model does. The default hands `openApplication`
 *   the environment service's variables, never this process's.
 * @param options.home - the user's home the application is installed under.
 * @returns the exit code this verb ends the start with.
 */
export async function runDesktopVerb({
  profile,
  runtime,
  icon,
  stdout = process.stdout,
  stderr = process.stderr,
  now = new Date().toISOString(),
  open,
  home,
}) {
  const application = await ensureApplication({
    profile,
    runtime,
    icon,
    stdout,
    stderr,
    now,
    home,
  });
  if (!application.ok) return application.code;
  const launch = open ?? ((path) => openApplication(path, runtime.environment()));
  const launched = launch(application.installPath);
  if (launched.error !== undefined) {
    say(
      stderr,
      `app-missing: the application at ${application.installPath} could not be opened (${describe(launched.error)})`,
    );
    return FAILED_EXIT_CODE;
  }
  if (launched.status !== 0) {
    say(
      stderr,
      `app-missing: the application at ${application.installPath} could not be opened${launched.detail === '' ? ` (open exit ${String(launched.status)})` : ` (${launched.detail})`}`,
    );
    return FAILED_EXIT_CODE;
  }
  say(stdout, `opened ${application.installPath}`);
  return 0;
}

/**
 * The `install-app` verb: publish and install, and open nothing.
 *
 * `uniterra install --app` runs this so an installation can finish without a
 * window taking the terminal and without a backend starting.
 * @param options - the same facts the desktop verb takes, without `open`.
 * @returns the exit code this verb ends the start with.
 */
export async function runInstallAppVerb({
  profile,
  runtime,
  icon,
  stdout = process.stdout,
  stderr = process.stderr,
  now = new Date().toISOString(),
  home,
}) {
  const application = await ensureApplication({
    profile,
    runtime,
    icon,
    stdout,
    stderr,
    now,
    home,
  });
  if (!application.ok) return application.code;
  say(
    stdout,
    `installed ${application.installPath}; the application can be opened from the Dock, the Finder or Spotlight`,
  );
  return 0;
}
