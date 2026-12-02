# T03 — construction · the desktop verb through the service

| Field | Value |
| --- | --- |
| Task | `T03` — make the build and the launch run on the environment the service describes |
| Class | construction |
| Requirements | `REQ-F-F2-2`, `REQ-F-F3-1`, `REQ-F-F3-3`, `REQ-A-J-1` |
| Depends on | T01 (the `uniterraRuntime` service, per `TASKS.md` §Contract) |
| Owned files | `packages/uniterra/src/desktop.js`, `packages/uniterra/src/index.js` |
| Plan | `.plan/02-12-2026/isolated-dependency-environment/` |

## What it does

The desktop verb stops assembling an environment out of its own process: it awaits the environment service, runs
the build with the environment's node, runs the build and the launch with the environment's variables and package
manager, and fails by name when a machine-only tool is missing. Nothing in the package reads the ambient
environment any more.

## Why it exists

`REQ-F-F3-1`: the build runs on the environment's node and package manager. Today
`packages/uniterra/src/desktop.js:158` starts the build with `process.execPath` and `:84-86` prefixes PATH with
that node's directory, so the build runs on whatever node the kernel happens to be on — the failure the PRD exists
to remove. `REQ-F-F2-2`: every child process gets the environment's path and scrubbed variables; today `:86`
spreads the whole ambient environment into the build and `:130-131` into the launch, which is how
`ELECTRON_RUN_AS_NODE=1` reached the app and ended a launch with exit 9 on 2026-12-02. `REQ-F-F3-3`: a machine-only
tool missing fails as `machine-tool-missing`, naming it. `REQ-A-J-1`: the verb knows no version and assembles no
environment.

## How it is done

Against the code as it stands:

- `runDesktopVerb` (`packages/uniterra/src/desktop.js:144`) becomes `async`. Its options gain `runtime` — the
  service object `ctx.get('uniterraRuntime')`. The order is: locate the repository (unchanged), `await
  runtime.ready` (so a start that is provisioning waits exactly once, and a configured start pays nothing), judge
  the build state (unchanged), pre-flight the machine-only tools only when the build will run, then build, then
  launch.
- `buildEnvironment(profile)` (`:82-87`) is deleted; the build's interpreter and environment come from the
  service (next two bullets).
- `launchCommand(profile)` (`:128-132`) is deleted. The launch's command is `runtime.packageManager.command` with
  `runtime.packageManager.args`, and its environment is `runtime.environment(supplied)` where `supplied` is
  `profile.packageManager?.env` — the packaged application's own package-manager environment, which is a supplied
  fact and not the ambient environment.
- The build's interpreter is `runtime.node`:
  `runOnTerminal(runtime.node, [repository.buildEntry], { cwd: repository.root, env: runtime.environment() })`.
  The build entry then spawns `pnpm` from its PATH, which the environment's `binDir` heads.
- A missing `runtime` (a host that supplies no environment) is refused before anything runs, in the existing voice,
  as `environment-not-configured`, pointing at the flow that makes one. A `ready` rejection is caught and reported
  the same way; the runtime bundle has already printed the provisioning diagnostic.
- Pre-flight, before a build: the version-control client (the dependency specs are `github:` pins) and a C
  compiler (the vendored tree compiles native modules), each checked by running it. A missing one is
  `machine-tool-missing: <tool> — …` naming what it is used for, and no build starts. Keep the check inside the
  build branch so a configured, built checkout launches without it.
- `packages/uniterra/src/index.js:74` calls the verb synchronously today; make `apply` async and `await` it, so the
  blocking behaviour that the file's own comment describes (`index.js:55-59`) is preserved. The launcher awaits a
  fiber's setup (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:546`), and `appExit` still ends the start.

Traps:

- No `process.env` and no `process.execPath` may remain in `packages/uniterra/src/` — T04's check refuses both
  outside the runtime bundle. `runOnTerminal` (`packages/uniterra/src/process.js`) takes an environment and does
  not read one; leave it alone.
- Keep every diagnostic line and the exit-code mapping (`exitCodeOf`, `endedAs`, `afterFailedBuild`); they are
  cited in `packages/uniterra/AGENTS.md` and T06 re-maps them.
- The desktop verb's `post` behaviour is unchanged: a failed build opens no window and drops the record.

## Acceptance

- `node --check` clean on both files; `grep -n 'process\.env\|process\.execPath' packages/uniterra/src/*.js` is
  empty.
- On a machine whose environment is configured (T01 and T02 landed): `uniterra desktop` reaches the build with
  `runtime.node` — the build's own `cli --version` line and the vendored preflight both report the environment's
  node version, not the machine's.
- With `ELECTRON_RUN_AS_NODE=1` exported before the start, the launch still opens: the variable is gone from the
  launch's environment.
- A deliberate red: rename `git` out of PATH (a scratch PATH) and confirm the build refuses with
  `machine-tool-missing` naming it, before any build step runs.
- The report walks `REQ-A-J-1` explicitly: for each of the four files in its scope, what could carry a version,
  a download or a scrubbed variable, and why the file does not.
