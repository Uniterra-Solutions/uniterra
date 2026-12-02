# TASKS — isolated-dependency-environment

Source: `PRD.md` in this directory (2026-12-02). Requirements are quoted from it; nothing here restates a
requirement in other words.

## Contract (fixed here, so the tasks can run in parallel)

**The environment lives in the product home**, at `<home>/runtime/`:

| path | what it is |
| --- | --- |
| `runtime/bin/` | the PATH entry: `node`, `npm`, `npx` symlinked to the node distribution's own bin, `pnpm` symlinked to the package manager prefix's bin |
| `runtime/node/<version>/` | an unpacked Node distribution (its own `bin/node`, `bin/npm`, `bin/npx`) |
| `runtime/pnpm/` | an npm prefix holding `pnpm` (`bin/pnpm`, `lib/node_modules/pnpm`) |
| `runtime/store/` | the package store the package manager is told to use |
| `runtime/cache/` | the cache the package manager is told to use |
| `runtime/tmp/` | download scratch, under the home, emptied after use |
| `runtime/lock` | the provisioning lock; its existence means a provisioning is running |
| `runtime/record.json` | the record; written last, deleted first, and the only claim of configured-ness |

**`runtime/record.json`** (schemaVersion 1):

```json
{ "schemaVersion": 1,
  "node": { "version": "24.21.0", "root": "<absolute unpacked distribution root>" },
  "packageManager": { "name": "pnpm", "version": "11.28.5", "command": "<absolute pnpm>" },
  "completedAt": "<ISO 8601>" }
```

**Pinned versions live in one module**: `packages/uniterra-runtime/src/pin.js` exports `NODE_VERSION`,
`PNPM_VERSION`, and the home-derived paths (`runtimeRoot`, `binDir`, `recordPath`, `storeDir`, `cacheDir`,
`tmpDir`, `lockPath`, `nodeRoot`). No other file names a version or repeats a layout path, except the shell's
`runtime/bin` prefix, which task T04's gate pins.

**The service** (provided by the runtime bundle, consumed by the desktop verb):

```js
ctx.provide('uniterraRuntime', {
  home,                       // the product home
  ready,                      // Promise<void>; resolves when the environment is configured, rejects otherwise
  node,                       // absolute node binary (after ready)
  packageManager,             // { command, args } (after ready)
  environment(extra)          // Record<string,string>; the scrubbed environment, `extra` merged last
})
```

**The shell's whole use of the environment**: after the install step, if `<home>/runtime/bin/node` is
executable, prepend `<home>/runtime/bin` to PATH and export PATH, then hand over exactly as today. Nothing else.

**The refusal classes** (PRD §3, spelled the same everywhere): `provision-failed`, `environment-broken`,
`environment-not-configured`, `machine-tool-missing`.

## Trace matrix

| REQ | kind | rule | current state | seam | classes |
| --- | --- | --- | --- | --- | --- |
| REQ-F-F1-1 | F | a start provisions the pinned environment before any build | `absent` | `packages/uniterra-runtime/src/` | T01 |
| REQ-F-F1-2 | F | a failed step leaves no record and ends as `provision-failed` | `absent` | `packages/uniterra-runtime/src/` | T01 |
| REQ-F-F1-3 | F | a second start waits, never observes a partial environment | `absent` | `packages/uniterra-runtime/src/` | T01 |
| REQ-F-F2-1 | F | the kernel runs on the environment's node after the provisioning start | `bin/uniterra:71-73` hands over to `dsh` on the machine's PATH | `bin/uniterra` | T02 |
| REQ-F-F2-2 | F | every child gets the environment's path and scrubbed variables | `packages/uniterra/src/desktop.js:84-86,130-131` spread `process.env` | `packages/uniterra-runtime/src/`, `packages/uniterra/src/desktop.js` | T01, T03 |
| REQ-F-F2-3 | F | a broken environment is refused by name, never repaired | `absent` | `scripts/install-uniterra.mjs`, `packages/uniterra-runtime/src/` | T01, T02 |
| REQ-F-F3-1 | F | the build runs on the environment's node and package manager | `packages/uniterra/src/desktop.js:158` uses `process.execPath` | `packages/uniterra/src/desktop.js` | T03 |
| REQ-F-F3-2 | F | a declared dependency resolves from the home, never a global install | profile resolution by the installation's own loader | `packages/uniterra-runtime/src/` (store and cache are the environment's) | T01 |
| REQ-F-F3-3 | F | a missing machine-only tool fails by name | `absent` — the build's own error | `packages/uniterra/src/desktop.js` | T03 |
| REQ-A-C-1 | C | no module outside the runtime bundle assembles a child's environment from the ambient one | 4 sites, all `packages/uniterra/src/desktop.js:84,86,130,131` | `scripts/check-runtime-environment.mjs` (new) | T04 |
| REQ-A-C-2 | C | the shell keeps one sync and one handover, and its only environment change is the home's prefix | `bin/uniterra` has no prefix today | `scripts/check-shell-handover.mjs` | T04 |
| REQ-A-J-1 | J | the environment is a profile bundle, not code in the shell or the verb | today the verb owns the build environment | walk in T03's report | T03 |
| REQ-A-J-2 | J | the install step refuses but never provisions | today it installs bundles only | walk in T02's report | T02 |

## DAG

```mermaid
flowchart TD
  subgraph C["Construction"]
    T01["T01 construction · environment bundle"]
    T02["T02 construction · shell, install step, manifest, profiles"]
    T03["T03 construction · desktop verb through the service"]
  end
  subgraph V["Verification"]
    G1{"model gate"}
    V05["V05 verification A · F5 model cells, bench sample"]
    G2{"guard gate"}
    V04["V04 verification C · two checks"]
  end
  subgraph D["Docs"]
    T06["T06 study · new member AGENTS.md, shell and scripts rows, changelog"]
  end
  T01 --> G1
  T02 --> G1
  T03 --> G1
  G1 --> V05
  T01 --> G2
  T02 --> G2
  T03 --> G2
  G2 --> V04
  T01 --> T06
  T02 --> T06
  T03 --> T06
  V04 --> T06
  V05 --> T06
```

Waves: 1 = T01 T02 T03 · 2 = V05 V04 (both after the model gate; V04 may run after T02 alone) · 3 = T06.

## Register

| id | class | requirement | depends on | owned files |
| --- | --- | --- | --- | --- |
| T01 | construction | REQ-F-F1-1, -2, -3; REQ-F-F2-2, -3; REQ-F-F3-2 | — | `packages/uniterra-runtime/**` |
| T02 | construction | REQ-F-F2-1, -3; REQ-A-J-2 | — | `bin/uniterra`, `scripts/install-uniterra.mjs`, `manifests/bundled.json`, `profiles/**` |
| T03 | construction | REQ-F-F2-2, REQ-F-F3-1, -3; REQ-A-J-1 | T01 (service) | `packages/uniterra/src/desktop.js`, `packages/uniterra/src/index.js` |
| V04 | verification C | REQ-A-C-1, REQ-A-C-2 | T01, T02, T03 | `scripts/check-runtime-environment.mjs`, `scripts/check-shell-handover.mjs` |
| V05 | verification A | all `REQ-F` | T01, T02, T03 | `testing/flows/F5.md`, `testing/flows/F5.harness.mjs`, `testing/bench/samples/` |
| T06 | study | — (documentation of the change) | all | `packages/uniterra-runtime/AGENTS.md`, `AGENTS.md`, `bin/AGENTS.md`, `scripts/AGENTS.md`, `CHANGELOG.md` |

## Dispatch

- Each task file under `tasks/` states what it does, the requirement it serves, the design against the code as it
  stands, its owned files and the command that accepts it.
- One writer per file. A task that finds it needs a file another task owns reports back instead of editing it.
- Acceptance is decided by the main agent, against the task's own acceptance, not by a subagent's self-report.
