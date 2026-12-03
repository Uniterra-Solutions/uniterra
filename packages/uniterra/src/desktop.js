/**
 * The `desktop` verb: build the desktop from this checkout when that build is
 * missing, then launch it and return the launch's exit code.
 *
 * The build is the repository's own entry point into the vendored tree's install
 * and build, so the pipeline stays upstream's and this module reimplements none
 * of it. It runs with this terminal as its standard streams, which is how the
 * user watches it.
 *
 * The environment the build and the launch run in is not this module's: the
 * profile's `uniterraRuntime` service owns the node the build runs on, the
 * package manager the launch runs through, and the variables both receive. This
 * module knows no version, and it starts no child with the environment it
 * inherited. The two things the product can neither ship nor provision are
 * checked before the build — the version-control client and a C compiler — and a
 * missing one is refused by name instead of being left to the build's own error.
 *
 * The application's icon is not this module's either: the profile's
 * `uniterraAppIcon` service stages it into the application about to be launched,
 * and this module only asks for that and carries on. An icon this module cannot
 * stage is named and never changes whether the application is launched.
 *
 * A build that does not exit zero ends the verb where it stands: no window is
 * opened, the reason is printed, and the exit code is non-zero. The completion
 * record is written only after the build exited zero and the application it
 * should have produced is on disk, and a build that did not finish deletes any
 * record already on disk, so a failed or interrupted run leaves nothing that a
 * later run could mistake for a finished build.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { buildRecordPath, judgeBuildState, writeBuildRecord } from './build-state.js'
import { runOnTerminal } from './process.js'
import { locateRepository } from './repository.js'
import { adoptDeliveryBuild } from './delivery.js'

/** Diagnostic prefix, the form the other Uniterra bundles print their own lines in. */
const name = 'uniterra'

/** The exit code a verb that could not build or launch ends with. */
const FAILED_EXIT_CODE = 1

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
      'the vendored tree compiles native modules, and a C compiler is what builds them; install the Xcode Command Line Tools, then run the desktop verb again',
  },
]

/**
 * Write one of the verb's own lines.
 * @param stream - the stream to write to.
 * @param text - the line, without its newline.
 */
function say(stream, text) {
  stream.write(`${name}: ${text}\n`)
}

/**
 * A thrown value as one line, without losing a message that is not an `Error`.
 * @param error - the thrown or reported value.
 * @returns its text.
 */
function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * How a child process ended, for a diagnostic.
 * @param outcome - how the child ended.
 * @returns `exit 3`, or `signal SIGINT` when a signal ended it.
 */
function endedAs(outcome) {
  if (outcome.signal !== null) return `signal ${outcome.signal}`
  return `exit ${String(outcome.status)}`
}

/**
 * Turn a child process's ending into this verb's exit code: its own status when
 * it exited with one, otherwise a failure.
 * @param outcome - how the child ended.
 * @returns the exit code this verb ends the start with.
 */
function exitCodeOf(outcome) {
  if (Number.isInteger(outcome.status) && outcome.status >= 0 && outcome.status < 256) return outcome.status
  return FAILED_EXIT_CODE
}

/**
 * Stage the product's app icon into the application about to be launched.
 *
 * The icon is cosmetic: whatever this asks for and whatever comes back, the
 * launch goes ahead. A profile that supplies no service is named rather than
 * left to present the launcher's default icon as the product's.
 * @param icon - the `uniterraAppIcon` service; absent in a host that supplies none.
 * @param repositoryRoot - the checkout the launcher starts from.
 * @param stdout - where the success line goes.
 * @param stderr - where the refusal line goes.
 */
async function stageAppIcon(icon, repositoryRoot, stdout, stderr) {
  if (icon === undefined || typeof icon.stage !== 'function') {
    say(stderr, 'app-icon-unavailable: the profile supplies no app-icon bundle; launching with the built-in icon')
    return
  }
  try {
    const result = await icon.stage({ repositoryRoot })
    say(stdout, `app-icon: ${result.detail}`)
  } catch (error) {
    say(stderr, `app-icon-unavailable: ${describe(error)}; launching with the built-in icon`)
  }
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
    const outcome = spawnSync(tool.command, ['--version'], { stdio: 'ignore', env })
    if (outcome.error !== undefined || outcome.status !== 0) return tool
  }
  return undefined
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
    rmSync(recordPath, { force: true })
    return undefined
  } catch (error) {
    return describe(error)
  }
}

/**
 * The sentence a failed build's diagnostic ends with: what the next run will do.
 * @param recordPath - the record's absolute path.
 * @returns `and the next run builds again.`, or the honest alternative when the
 *   record could not be invalidated.
 */
function afterFailedBuild(recordPath) {
  const kept = dropBuildRecord(recordPath)
  if (kept === undefined) return 'and the next run builds again.'
  return `but the build record at ${recordPath} could not be removed (${kept}), so a later run may treat this build as finished.`
}

/**
 * Build this checkout's desktop when it is not built, then launch it.
 *
 * The environment is the profile's `uniterraRuntime` service: the verb waits for
 * it to be ready, runs the build entry on its node with its variables, and runs
 * the launch through its package manager with the same variables (plus the
 * packaged application's own package-manager environment, when it supplies one).
 * A host that supplies no such service is refused before anything is built.
 * @param options.profile - the launcher's profile facts: `home`, `installAnchor`
 *   and the optional `packageManager`.
 * @param options.runtime - the `uniterraRuntime` service: `ready`, `node`,
 *   `packageManager` and `environment`; absent in a host that supplies none.
 * @param options.icon - the `uniterraAppIcon` service: `stage`, which puts the
 *   product's icon into the application about to be launched; absent in a host
 *   that supplies none, and never a reason to keep the window closed.
 * @param options.stdout - where the verb's progress lines go.
 * @param options.stderr - where the verb's failures go.
 * @param options.now - the clock reading recorded on a completed build.
 * @returns the exit code this verb ends the start with; the desktop's own code
 *   once it was launched.
 */
export async function runDesktopVerb({ profile, runtime, icon, stdout = process.stdout, stderr = process.stderr, now = new Date().toISOString() }) {
  const repository = locateRepository(profile.installAnchor)
  if (repository === undefined) {
    say(stderr, `no checkout carrying scripts/build-vendored-dsh.mjs was found above this bundle or the installation (${profile.installAnchor}), so there is nothing to build the desktop from. No desktop window was opened.`)
    return FAILED_EXIT_CODE
  }

  if (runtime === undefined) {
    say(stderr, 'environment-not-configured: this host supplies no environment to the desktop verb, so nothing was built or launched. Start the product once so its environment bundle can provision one (flow F1), then run the desktop verb again. No desktop window was opened.')
    return FAILED_EXIT_CODE
  }
  try {
    await runtime.ready
  } catch (error) {
    say(stderr, `environment-not-configured: the environment this product installs into its home is not ready (${describe(error)}), so nothing was built or launched. Start the product again so its environment bundle can provision one (flow F1). No desktop window was opened.`)
    return FAILED_EXIT_CODE
  }

  const recordPath = buildRecordPath(profile.home)
  adoptDeliveryBuild({ repository, recordPath })
  const state = judgeBuildState({ recordPath, repository: repository.root, artifacts: repository.artifacts })
  if (state.built) {
    say(stdout, `${state.detail}; launching it without a build`)
  } else {
    say(stdout, `${state.detail}; building it from this checkout first`)
    const environment = runtime.environment()
    const absentTool = missingMachineTool(environment)
    if (absentTool !== undefined) {
      say(stderr, `machine-tool-missing: ${absentTool.command} — ${absentTool.detail}. No build was started, so no desktop window was opened.`)
      return FAILED_EXIT_CODE
    }
    say(stdout, `running ${repository.buildEntry}`)
    const outcome = runOnTerminal(runtime.node, [repository.buildEntry], { cwd: repository.root, env: environment })
    if (outcome.error !== undefined) {
      dropBuildRecord(recordPath)
      say(stderr, `the desktop build could not start (${repository.buildEntry}): ${describe(outcome.error)}. No desktop window was opened.`)
      return FAILED_EXIT_CODE
    }
    if (outcome.status !== 0) {
      say(stderr, `the desktop build failed (${endedAs(outcome)}): ${repository.buildEntry}. No desktop window was opened, ${afterFailedBuild(recordPath)}`)
      return exitCodeOf(outcome)
    }
    const missing = repository.artifacts.filter(artifact => !existsSync(artifact))
    if (missing.length > 0) {
      say(stderr, `the desktop build exited 0 but did not produce the desktop it should have; missing ${missing.join(', ')}. No desktop window was opened, ${afterFailedBuild(recordPath)}`)
      return FAILED_EXIT_CODE
    }
    try {
      writeBuildRecord(recordPath, { repository: repository.root, entry: repository.buildEntry, completedAt: now })
    } catch (error) {
      say(stderr, `the desktop build completed, but its completion could not be recorded at ${recordPath} (${describe(error)}), so the next run builds again.`)
    }
  }

  // The icon is cosmetic and the stage is the icon bundle's, not this module's:
  // whatever it answers, the launch below runs exactly as it would have.
  await stageAppIcon(icon, repository.root, stdout, stderr)

  const launcher = runtime.packageManager
  say(stdout, `launching the desktop application (${launcher.command} run ${repository.launchScript}, in ${repository.vendoredRoot})`)
  const outcome = runOnTerminal(launcher.command, [...launcher.args, 'run', repository.launchScript], { cwd: repository.vendoredRoot, env: runtime.environment(profile.packageManager?.env) })
  if (outcome.error !== undefined) {
    say(stderr, `the desktop application could not start (${launcher.command}): ${describe(outcome.error)}`)
    return FAILED_EXIT_CODE
  }
  if (outcome.status !== 0) say(stderr, `the desktop application ended with ${endedAs(outcome)}`)
  return exitCodeOf(outcome)
}
