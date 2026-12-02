# T01 — construction · the environment bundle

| Field | Value |
| --- | --- |
| Task | `T01` — build `packages/uniterra-runtime`, the bundle that owns the environment |
| Class | construction |
| Requirements | `REQ-F-F1-1`, `REQ-F-F1-2`, `REQ-F-F1-3`, `REQ-F-F2-2`, `REQ-F-F2-3`, `REQ-F-F3-2` |
| Depends on | — |
| Owned files | `packages/uniterra-runtime/**` (new) |
| Plan | `.plan/02-12-2026/isolated-dependency-environment/` |

## What it does

Creates the fourth own bundle, `uniterra-runtime`, as a profile plugin: on every start it makes the environment
described in `TASKS.md` §Contract usable, and it provides the `uniterraRuntime` service every other bundle's child
process takes its environment from. It owns the pinned versions, the download, the record, the lock, and the
variable scrubbing; it owns nothing else — no launcher, no build, no profile.

## Why it exists

The PRD's F1: a start whose environment is absent or made for another version provisions the pinned one before any
build runs (`REQ-F-F1-1`); a failed step leaves no record and ends the start as `provision-failed`
(`REQ-F-F1-2`); a second start waits for the first and never observes a partial environment (`REQ-F-F1-3`); and
every child process the product starts gets the environment's path and scrubbed variables (`REQ-F-F2-2`), with the
environment's package store and cache, so a declared dependency never resolves outside the home
(`REQ-F-F3-2`). A configured environment with a piece missing is refused as `environment-broken`
(`REQ-F-F2-3`).

This bundle is one seam because all six claims are one thing: who knows what the environment is.

## How it is done

The fifth member of the manifest, loaded at order 25 — after `@deepseek-ai/dsh-base` (10) and
`uniterra-startup-check` (20), before `uniterra-plugin-manager` (30). Position is decided (PRD D7); this task does
not touch the manifest (T02 does).

Model the package on `packages/uniterra-startup-check/`: `package.json` (`private`, `version` `0.0.0`,
`type: module`, `main` `src/index.js`, `exports`, `files`, `dsh.bundle.patch: ./cordis.patch.yml`, no
`dependencies` and no `peerDependencies`), and a `cordis.patch.yml` whose one inserted row is disabled when
`!ctx.get('profileContext')`. That guard is the pattern `packages/uniterra/cordis.patch.yml:9` and
`packages/uniterra-startup-check/cordis.patch.yml:8` use.

Files, each with one responsibility:

- `src/pin.js` — `NODE_VERSION` (`24.21.0`, the repository's `.nvmrc`), `PNPM_VERSION` (`11.28.5`, the
  repository's `packageManager`), and every home-derived path. Comments cite `.nvmrc:1` and `package.json:6`.
- `src/record.js` — read, validate, write, delete. Write is a temporary in the same directory and a rename, the
  way `scripts/build-bundled.mjs:565-583` writes a profile. Delete before any provisioning step and write last.
- `src/provision.js` — the steps: make the directories, take the lock, fetch, verify, unpack, install the package
  manager, check both pieces run, write the record. Every step that can fail throws a value carrying the class
  and the step name.
- `src/environment.js` — `environment(extra)`: from the ambient environment, remove the machine's overrides, put
  `binDir` first on PATH, set the store and cache, then merge `extra` last.
- `src/index.js` — the plugin: provide the service synchronously, start provisioning as a promise, refuse the start
  when it rejects (the `refuseStart` shape at `packages/uniterra-startup-check/src/index.js:45-52`), report which
  environment the start runs on when it was provisioned by this start.

Design decisions already settled:

- **Fetch with the Node built-ins only** — global `fetch` for the Node distribution archive, its `SHASUMS256.txt`
  and the package manager's registry document. No dependency, no `curl`, no npm.
- **Verify before unpack** — the archive's SHA-256 against the official digest list that sits beside it; the package
  manager's tarball against the registry document's own integrity field. A mismatch is a `provision-failed` naming
  the piece, and nothing is unpacked.
- **The package manager is unpacked, not installed by a package manager.** The pinned `pnpm` tarball is unpacked
  under `runtime/pnpm/`, and `runtime/bin/pnpm` is a generated `sh` shim that execs the environment's node on the
  unpacked entry. This keeps npm — and every npm setting — out of the provisioning path. If the tarball's layout
  differs from `bin/pnpm.cjs`, adapt and say so in the report.
- **The lock is a file, created with the exclusive flag** (`openSync(path, 'wx')`). A second process that meets the
  lock polls for the record (and observes the first process's failure by the record's continued absence) rather than
  provisioning twice; a lock older than fifteen minutes is removed and the start provisions again. This is
  `REQ-F-F1-3`.
- **The record's absence is the only "not configured"** — a start whose record matches the pinned versions resolves
  `ready` with no network at all; a record for another version provisions the pinned one; a record with a piece
  missing rejects as `environment-broken` and is not repaired (PRD D6).
- **Scrubbing is a list in one place**, each entry with a comment saying what it breaks: the variables that make a
  process believe it is Electron, the ones that inject loader options or a module path, and every
  package-manager configuration variable (both spellings), which are then replaced by the environment's own store
  and cache.

Traps:

- The plugin's `apply` may be async and the launcher awaits a fiber's setup (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:546`).
  Do not rely on that alone: expose `ready` and let every consumer await it, because a start that is configured
  must not pay for network and a consumer that runs first must not race the provisioning.
- Never write the record before the last piece runs. The record is read by `scripts/install-uniterra.mjs` on the
  next start (T02) and a false claim there turns a provisioning failure into an `environment-broken` refusal.
- Nothing under `runtime/` may escape the home: every temporary is created under `runtime/tmp/`.
- No `process.env` read outside `src/environment.js` — T04's check refuses it.

## Acceptance

- `node --check` clean on every source file.
- `node -e` against a scratch home (`DSH_HOME`-style, under the repository's ignored paths) shows: first call
  provisions and writes a record naming the pinned versions; second call resolves without network; a record with
  `runtime/bin/node` removed rejects with a message containing `environment-broken`; a record naming another node
  version provisions the pinned one.
- A deliberate red: corrupt one byte of a downloaded archive (or point the digest check at the wrong list) and
  confirm the start reports `provision-failed` naming the step and writes no record.
- The report names the files created, the exact commands run and their output, and any place where the real
  archive layout differed from this file's assumption.
