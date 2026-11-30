# @deepseek-ai/dsh-ssh-helper-runtime

<!-- study:begin -->
## Scope

This private carrier turns one packaged single-executable Node binary (`dsh-ssh-helper`, built by the repo's `pkg --sea` pipeline) into three different processes depending on what the parent put in the environment at spawn time: the SSH helper server that speaks the SSH JSON-RPC protocol on stdio, a managed-subprocess runner that becomes a target command, or an embedded PTC worker. It owns nothing but the first few milliseconds: validate that it is running inside SEA, point the native-addon resolution at the co-shipped `native/system/` directory (the OS must execute the Landlock/PTY launchers from real files, not from the SEA virtual filesystem), then hand the process over by dynamic import. Callers get either a role selection or a thrown startup error; they get no service, no plugin and no CLI arguments. All behaviour of the three roles lives in the packages it imports.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported function `runSshHelperRuntime()` | the packaged binary's generated `runtime-bootstrap.mjs` (`import { runSshHelperRuntime } from "./lib/index.js"; await runSshHelperRuntime();`) — written at `vendor/dsh-harness/scripts/build-exe-for-ssh-helper.ts:144` | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:14` |
| Packaged process: PTC worker selector | `dsh-ssh-helper` re-entered by the PTC provider with `DSH_PTC_RUNTIME_NODE=1` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:294`, embedded launch on `process.execPath`) | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:30` |
| Packaged process: managed-subprocess runner | `dsh-ssh-helper` re-entered with `DSH_SUBPROCESS_RUNNER=<selector or Linux launch-request locator>` (`vendor/dsh-harness/packages/subprocess/subprocess-local/src/runner-launch.ts:82`) | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:33` |
| Packaged process: SSH helper server (default) | `dsh-ssh-helper` with no selector variable; stdio JSON-RPC, first request `hello` (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/tests/fixtures/direct-helper.ts:44`) | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:37` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | not-packaged | startup aborts before any role runs; the caller's `await runSshHelperRuntime()` rejects with `SSH helper runtime must run from its packaged executable` | `!isSea()` | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:15` | importing the package from a plain Node process and awaiting the function | the only non-SEA surface; the whole file is `v8 ignore`d at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:2` because the artifact suite runs the entry through the SEA loader |
| `B02` | ptc-worker | the process becomes the embedded PTC worker: `@deepseek-ai/dsh-ptc-runtime-node/process` is imported and runs on this executable, with `DSH_PTC_RUNTIME_NODE` removed from its environment | `process.env.DSH_PTC_RUNTIME_NODE === '1'` | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:30` | PTC `run()` under an `embedded` launch: a program returning `{executable: process.execPath}` reports the helper binary (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/tests/fixtures/driver.ts:101`) | cross: `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:294` sets the value, only when packaged. Precedence: tested before the runner selection, so a process carrying both becomes the PTC worker |
| `B03` | managed-runner | the process becomes the spawned target command (or reports a spawn failure); the selector value is never visible to the target's environment | `selection !== undefined` | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:33` | `DSH_SUBPROCESS_RUNNER=<launch-request locator> dsh-ssh-helper`, as the `systemd-run`/execve bootstrap | cross: `selection` is read at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:28` and removed at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:29`; `vendor/dsh-harness/packages/subprocess/subprocess-local/src/runner-launch.ts:14` owns the name. Empty string still takes this arm (`'' !== undefined`), so the runner is handed an empty selector |
| `B04` | ssh-helper (default) | the process becomes the SSH helper server: `@deepseek-ai/dsh-ssh/helper` is imported and serves the JSON-RPC protocol, so the client's `hello` handshake succeeds and reports `kind: 'executable'` | `} else {` | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:36` | `dsh-ssh-helper` launched with an empty argv and no selector in the environment (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/tests/fixtures/direct-helper.ts:27`) | default; reached when `DSH_PTC_RUNTIME_NODE` is not `'1'` and `DSH_SUBPROCESS_RUNNER` is unset |
| `B05` | native-resolve | any import of the platform native package resolves to the co-shipped `native/system/package.json` instead of the (absent) node_modules copy, so Landlock/flock loads from a real file beside the executable; every other specifier resolves normally | `specifier === platformPackage` | `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:23` | a PTC program importing `@deepseek-ai/node-addon-system/flock` and taking an exclusive lock (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/tests/fixtures/driver.ts:105`) | `platformPackage` is `@deepseek-ai/node-addon-system-${process.platform}-${process.arch}/package.json` (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:20`); the hook is process-wide for the rest of the process (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:21`), and a specifier that does not match falls through `nextResolve` to a normal module-not-found inside the SEA blob |

Excluded: the `Reflect.deleteProperty` calls at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:29` and `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:31` are side effects with no branch (they always run on their arm); `statSync(nativeManifest)` at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:19` is a startup precondition rather than a caller-selectable decision, recorded under Invariants.

## Selection paths

```mermaid
flowchart TD
  E1(["dsh-ssh-helper<br/>SEA bootstrap calls runSshHelperRuntime()"])
  P0{"!isSea()<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:15"}
  N0["statSync(nativeManifest)<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:19"]
  P5{"specifier === platformPackage<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:23"}
  P1{"process.env.DSH_PTC_RUNTIME_NODE === '1'<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:30"}
  P2{"selection !== undefined<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:33"}
  B01["B01 not-packaged<br/>throws"]
  B05["B05 native-resolve<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:23"]
  B02["B02 ptc-worker<br/>PTC process entry"]
  B03["B03 managed-runner<br/>runSelectedSubprocessRunner(selection)"]
  B04["B04 ssh-helper (default)<br/>} else {<br/>vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:36"]
  E1 --> P0
  P0 -- "no" --> B01
  P0 -- "yes" --> N0
  N0 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> B04
```

## Invariants and traps

- The native payload must sit at `native/system/` beside the executable: `statSync(nativeManifest)` at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:19` throws before any hook registration or role dispatch, so a relocated binary that dropped `native/` fails at startup rather than at the first Landlock call.
- Both private selectors are read and then deleted before the dynamic import (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:28` through `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:31`); deleting after the dispatch would let the imported role, and every child it spawns, inherit the selector. `DSH_SUBPROCESS_RUNNER` is deleted unconditionally at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:29`, so even the PTC arm never sees it.
- `DSH_PTC_RUNTIME_NODE` is deleted only inside its own arm (`vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:31`), so a value other than exactly `'1'` (for example `0`) falls through to the runner or helper arm with the variable still present in that process's environment.
- Ordering is the precedence: the PTC test at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:30` precedes the runner test at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:33`, so PTC wins when both selectors are present, and both win over the helper default.
- The resolve hook compares against the exact string built at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:20` from `process.platform` and `process.arch`; anything that asks for a different platform package name reaches `nextResolve` and cannot load, because a SEA blob has no node_modules.
- `isSea()` at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:15` has no fallback path — this module is deliberately unusable outside the packaged executable, and `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:2` opts the whole file out of unit coverage, so only the artifact suites can observe it.

## Verify

```
pnpm exec tsx scripts/build-exe-for-ssh-helper.ts --dry-run
pnpm exec tsx scripts/build-exe-for-ssh-helper.ts --target node24-macos-arm64 --skip-build
pnpm exec tsx scripts/verify-ssh-helper-artifact.ts --archive dist-exe/ssh-helper/dsh-ssh-helper-<version>-macos-arm64.tar.gz --sandbox=required
pnpm run typecheck
```

The artifact verifier boots the packaged binary through `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/tests/fixtures/driver.ts` (files, managed processes, PTY, native flock, PTC, sandbox lanes); `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/tests/fixtures/direct-helper.ts` connects to it over raw stdio when a real `ssh` server is not needed. Unit coverage is intentionally not the gate for the entry (see the `v8 ignore` at `vendor/dsh-harness/packages/ssh/ssh-helper-runtime/src/index.ts:2`).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` Its three roles are imported from sibling packages (`dsh-ssh/helper`, `dsh-subprocess-local/runner`, `dsh-ptc-runtime-node/process`), which own their own branch inventories.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/ssh/ssh-helper-runtime`
<!-- study:end -->
