/**
 * The `desktop` verb: build the desktop from this checkout when that build is
 * missing, then launch it and return the launch's exit code.
 *
 * The build is the repository's own entry point into the vendored tree's install
 * and build, so the pipeline stays upstream's and this module reimplements none
 * of it. It runs with this terminal as its standard streams, which is how the
 * user watches it.
 *
 * A build that does not exit zero ends the verb where it stands: no window is
 * opened, the reason is printed, and the exit code is non-zero. The completion
 * record is written only after the build exited zero and the application it
 * should have produced is on disk, and a build that did not finish deletes any
 * record already on disk, so a failed or interrupted run leaves nothing that a
 * later run could mistake for a finished build.
 */

import { existsSync, rmSync } from 'node:fs'
import { delimiter, dirname } from 'node:path'
import { buildRecordPath, judgeBuildState, writeBuildRecord } from './build-state.js'
import { runOnTerminal } from './process.js'
import { locateRepository } from './repository.js'

/** Diagnostic prefix, the form the other Uniterra bundles print their own lines in. */
const name = 'uniterra-cli'

/** The exit code a verb that could not build or launch ends with. */
const FAILED_EXIT_CODE = 1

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
 * The environment the build runs with: this process's, with the Node that runs
 * this harness first on PATH.
 *
 * The build entry starts its package manager and that manager's scripts through
 * the shell, and the vendored tree refuses to build on a Node older than 24.9,
 * so the build must not pick up a different Node from PATH than the one the user
 * is running. A launcher that supplies a package manager's environment brings
 * its own PATH, and that one is kept ahead of this process's.
 * @param profile - the launcher's profile facts.
 * @returns the build's whole environment.
 */
function buildEnvironment(profile) {
  const supplied = profile.packageManager?.env ?? {}
  const path = [dirname(process.execPath), supplied.PATH, process.env.PATH]
    .filter(entry => typeof entry === 'string' && entry !== '')
  return { ...process.env, ...supplied, PATH: path.join(delimiter) }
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
 * The command that launches a desktop this checkout has built: the launcher's
 * own package manager when it supplies one (a packaged application does), else
 * `pnpm` from PATH, which is what the rest of this repository's scripts assume.
 * @param profile - the launcher's profile facts.
 * @returns the executable, its prefix arguments, and its environment.
 */
function launchCommand(profile) {
  const supplied = profile.packageManager
  if (supplied === undefined) return { command: 'pnpm', args: [], env: process.env }
  return { command: supplied.command, args: [...supplied.args], env: { ...process.env, ...supplied.env } }
}

/**
 * Build this checkout's desktop when it is not built, then launch it.
 * @param options.profile - the launcher's profile facts: `home`, `installAnchor`
 *   and the optional `packageManager`.
 * @param options.stdout - where the verb's progress lines go.
 * @param options.stderr - where the verb's failures go.
 * @param options.now - the clock reading recorded on a completed build.
 * @returns the exit code this verb ends the start with; the desktop's own code
 *   once it was launched.
 */
export function runDesktopVerb({ profile, stdout = process.stdout, stderr = process.stderr, now = new Date().toISOString() }) {
  const repository = locateRepository(profile.installAnchor)
  if (repository === undefined) {
    say(stderr, `no checkout carrying scripts/build-vendored-dsh.mjs was found above this bundle or the installation (${profile.installAnchor}), so there is nothing to build the desktop from. No desktop window was opened.`)
    return FAILED_EXIT_CODE
  }

  const recordPath = buildRecordPath(profile.home)
  const state = judgeBuildState({ recordPath, repository: repository.root, artifacts: repository.artifacts })
  if (state.built) {
    say(stdout, `${state.detail}; launching it without a build`)
  } else {
    say(stdout, `${state.detail}; building it from this checkout first`)
    say(stdout, `running ${repository.buildEntry}`)
    const outcome = runOnTerminal(process.execPath, [repository.buildEntry], { cwd: repository.root, env: buildEnvironment(profile) })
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

  const launch = launchCommand(profile)
  say(stdout, `launching the desktop application (${launch.command} run ${repository.launchScript}, in ${repository.vendoredRoot})`)
  const outcome = runOnTerminal(launch.command, [...launch.args, 'run', repository.launchScript], { cwd: repository.vendoredRoot, env: launch.env })
  if (outcome.error !== undefined) {
    say(stderr, `the desktop application could not start (${launch.command}): ${describe(outcome.error)}`)
    return FAILED_EXIT_CODE
  }
  if (outcome.status !== 0) say(stderr, `the desktop application ended with ${endedAs(outcome)}`)
  return exitCodeOf(outcome)
}
