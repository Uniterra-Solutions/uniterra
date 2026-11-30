# @deepseek-ai/dsh-loader-smoke

<!-- study:begin -->
## Scope

This is the repo's shared keyless Loader smoke harness: a test author names an app bin and its real `cordis.yml`, and gets either a spawned child in an isolated world with both captured streams (clean exit) or a labelled rejection carrying both streams, or an in-process single-turn drive of the composition's one root agent returning final assistant text plus accumulated token usage. It also owns the mode-aware launch resolver that decides whether a bin boots from unbuilt `src` under tsx or from built `lib/` under plain Node, and three repository-only fixtures that other packages import by path: the shipped-profile compositor, the headless JSONL driver bin, and the `cli-mock` adapter plugin. It is test-support, not a product integration; `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/success.ts`, `fail.ts`, and `hang.ts` are deterministic child scripts for this package's own spec (constant behaviour per file, no caller-decided branch), so they get no branch rows.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `resolveExampleMode` | `resolveExampleMode(raw?)`, default argument `process.env[EXAMPLE_MODE_ENV]` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:44` |
| exported fn `resolveExampleLaunch` | `resolveExampleLaunch({ srcBin, libBin, configArgs, mode, tsconfigPath, sourceImport, env })` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:110` |
| exported fn `runLoaderSmoke` | `await runLoaderSmoke(LoaderSmokeOptions)` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:213` |
| exported fn `runFixtureTurn` | `await runFixtureTurn(ctx, { task, onEvent })` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:69` |
| exported fn `bootProductionProfile` (repo-only fixture) | `await bootProductionProfile({ binName, profile, overlayPaths, prepare })` | `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts:75` |
| fixture bin `headless-driver.ts` | `node --import tsx tests/fixtures/headless-driver.ts <config-path> <task...>` | `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:13` |
| Loader plugin `cli-mock-llm` | a `cordis.yml` entry whose `name` is the fixture path; `apply` registers adapter `cli-mock` | `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/cli-mock-llm.ts:74` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | source mode, absent value | mode resolves to `src`: the bin is booted from unbuilt source under tsx with `TSX_TSCONFIG_PATH` set | `case undefined:` + env `DSH_EXAMPLE_MODE` unset (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:35`) | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:46` | `resolveExampleMode()` with the env deleted returns `'src'` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:20`) | default; `case '':` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:47`) and `case 'src':` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:48`) share this arm, so an empty value also selects `src` |
| `B02` | built mode | mode resolves to `lib`: plain Node on the built `lib/` bin, no tsx hook and no paths map | `case 'lib':` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:50` | `DSH_EXAMPLE_MODE=lib` in CI, or `resolveExampleMode('lib')` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:25`) | requires a prior `pnpm run build` and a manifest declaring every config-named package (README limitations) |
| `B03` | invalid mode | `resolveExampleMode` throws `DSH_EXAMPLE_MODE must be 'src' or 'lib', got "<raw>".`; a smoke using it rejects | `default:` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:52` | `resolveExampleMode('prod')` throws (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:30`) | fails loud rather than falling back to `src`, so a typo in a gate's env is not silently a source run |
| `B04` | source launch | args are `['--import', <resolved tsx>, srcBin, ...configArgs]` and `env` gains `TSX_TSCONFIG_PATH`; command is `process.execPath` | `if (mode === 'src')` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:119` | `resolveExampleLaunch({ srcBin: '/repo/apps/cli/src/bin.ts', configArgs: ['./cordis.yml'], tsconfigPath: '/repo/tsconfig.json' })` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:42`) | default of this entry point: `const mode = options.mode ?? resolveExampleMode()` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:111`), and `resolveExampleMode` defaults to `src`; `options.sourceImport === 'tsx/esm'` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:123`) swaps the hook for the ESM-only `tsx/esm` resolver |
| `B05` | source without tsconfig | throws `resolveExampleLaunch: 'src' mode needs tsconfigPath for the workspace paths map.` | `if (options.tsconfigPath === undefined)` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:120` | `resolveExampleLaunch({ srcBin: '/repo/apps/cli/src/bin.ts', mode: 'src' })` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:57`) | `lib` mode ignores `tsconfigPath` entirely |
| `B06` | built launch and bin derivation | args are `[libBin-or-derived, ...configArgs]`, no `--import`, no `TSX_TSCONFIG_PATH`; derived path rewrites only the last `/src/` (or `\src\`) segment to `lib/` and `.ts` to `.js` | `options.libBin ?? toLibBin(options.srcBin)` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:130` | `resolveExampleLaunch({ srcBin: '/repo/src/apps/cli/src/bin.ts', mode: 'lib' })` yields `/repo/src/apps/cli/lib/bin.js` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:91`) | explicit `libBin` wins (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/example-launch.spec.ts:85`); derivation throws at `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:89` when no `/src/` segment exists (`/repo/lib/bin.js`) and matches Windows `\src\` at `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:88` |
| `B07` | generated isolated cwd | the child runs in a fresh `mkdtemp` directory that is removed after the run, so post-run `existsSync(cwd)` is `false` for the caller | `await mkdtemp(join(options.tempDirParent ?? tmpdir(), options.tempDirPrefix))` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:217` | success fixture with `tempDirPrefix: 'loader-smoke-success-'` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/loader-smoke.spec.ts:16`) | default; `tempDirParent` defaults to `tmpdir()`; removal happens in `finally` at `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:257` |
| `B08` | caller-provided cwd | the child runs in the caller's directory, which survives the run so consecutive smokes share one world | `return options.cwd !== undefined` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:201` | `runLoaderSmoke({ cwd, ... })` leaves `cwd` on disk (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/loader-smoke.spec.ts:50`) | `cwd` and `tempDirPrefix` are mutually exclusive in the `LoaderSmokeOptions` union (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:173`, members at `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:176` and `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:183`); cleanup ownership moves to the caller |
| `B09` | deadline hit | rejects `<label> did not exit within <n>s.` with both streams embedded; the child is killed with `SIGKILL` | `if (result.timedOut)` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:247` | hang fixture with `processTimeoutMs: 100` → `did not exit within 0.1s.` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/loader-smoke.spec.ts:129`) | `processTimeoutMs` defaults to `DEFAULT_PROCESS_TIMEOUT_MS = 30_000` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:26`); `killSignal: 'SIGKILL'` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:243`); only the direct child dies, a spawned tree can outlive the smoke |
| `B10` | unexpected exit code | rejects `<label> exited <n> (expected <m>).` with both streams; a clean exit fails when a nonzero code was declared | `if (result.exitCode !== expectedExitCode)` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:251` | success fixture with `expectedExitCode: 7` → `exited 0 (expected 7)` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/loader-smoke.spec.ts:118`) | `expectedExitCode ?? 0` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:250`), so the default is exactly `0`; both directions are rejected |
| `B11` | publication wait | a settled Loader with no root agent yet does not reject: the call waits for the next `agent/created`, then re-counts | `registry.list().filter(agent => agent.session.header.origin !== 'subagent').length === 0` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:47` | spec starts the turn with an empty registry, pushes two roots, fires `created()` → proceeds to the count gate (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/agent-turn.spec.ts:68`) | `origin !== 'subagent'` is the selection rule for "root"; the listener disposes itself before resolving (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:50`) |
| `B12` | exactly-one-root gate | rejects `fixture turn requires exactly one top-level agent, found <n>`; subagents never count toward `n` | `agent === undefined \|\| agents.length !== 1` | `vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:57` | registry with two roots → `found 2`; missing `agents` service → `found 0` at `vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:43` | default: exactly one root passes the gate and the turn is driven; `output` then comes from `assistant/message` text blocks, `usage` from the last per-`turn/step` record |
| `B13` | overlay suffix gate | rejects `<binName>: test overlay path must end in .patch.yml: <path>` before anything boots or is written | `!path.endsWith('.patch.yml')` | `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts:77` | `bootProductionProfile({ binName: 'x', profile: 'headless', overlayPaths: ['/repo/overlay.yml'] })` | every overlay is validated before `loadProfile` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts:81`), so a typo cannot produce a half-composed tree |
| `B14` | required-entry gate | with the env var set, the driver fails unless that Loader entry exists, imported, and reached `FIBER_ACTIVE`; a failure exits `1` with the message on stderr | `if (requiredEntryId !== undefined) {` | `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:28` | `DSH_LOADER_SMOKE_REQUIRED_ENTRY_ID=typo` → `required fixture entry not found: typo` | default (unset) adds no assertion at all; the three failure messages are `not found` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:30`), `failed to import` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:31`), `did not activate` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:34`) |
| `B15` | mock provider failure | the turn's model step finishes with a `SERVER` error (`CLI mock provider failed`) instead of a tool call, so the smoke observes a failed turn | `if (process.env.DSH_CLI_MOCK_FAILURE === '1') {` | `vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/cli-mock-llm.ts:37` | `DSH_CLI_MOCK_FAILURE=1` with a config selecting provider `cli-mock` | default (unset) emits reasoning plus one shell tool call, then a final answer (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/cli-mock-llm.ts:43`); the shell tool is `pwsh` on win32, `bash` elsewhere (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/cli-mock-llm.ts:14`) |

Excluded from the table, with reasons: the pre-receipt event guard (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:82`) and the foreign-session guard (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:81`) filter what an observer sees but are recorded as invariants below; `if (!providedCwd)` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:257`) is the removal half of `B07`/`B08`; `options.prepare?.(cwd)` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:220`) and `options.inspect?.(cwd)` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:254`) are optional hooks with no branch of their own (their ordering is the invariant); `if (cut === -1)` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:89`) and `if (registry === undefined)` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:43`) are rejections folded into `B06` and `B12` notes because the cap is 15 rows.

## Selection paths

```mermaid
flowchart TD
  E1(["resolveExampleMode(raw?)"])
  P1{"case undefined:<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:46"}
  P1B{"case 'lib':<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:50"}
  P1C{"default:<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:52"}
  B01["B01 src mode, absent value"]
  B02["B02 built mode"]
  B03["B03 invalid mode"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P1B
  P1B -- "yes" --> B02
  P1B -- "no" --> P1C
  P1C -- "yes" --> B03

  E2(["resolveExampleLaunch(options)"])
  P2{"if (mode === 'src')<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:119"}
  P2A{"if (options.tsconfigPath === undefined)<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:120"}
  P2B{"options.libBin ?? toLibBin(options.srcBin)<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:130"}
  B04["B04 source launch"]
  B05["B05 source without tsconfig"]
  B06["B06 built launch and bin derivation"]
  E2 --> P2
  P2 -- "yes" --> P2A
  P2A -- "no" --> B04
  P2A -- "yes" --> B05
  P2 -- "no" --> P2B
  P2B -- "evaluated" --> B06
```

```mermaid
flowchart TD
  E3(["runLoaderSmoke(options)"])
  P3{"return options.cwd !== undefined<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:201"}
  B07["B07 generated isolated cwd"]
  B08["B08 caller-provided cwd"]
  P4{"if (result.timedOut)<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:247"}
  B09["B09 deadline hit"]
  P5{"if (result.exitCode !== expectedExitCode)<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:251"}
  B10["B10 unexpected exit code"]
  OK3(["resolves { stdout, stderr }"])
  E3 --> P3
  P3 -- "no" --> B07
  P3 -- "yes" --> B08
  B07 --> P4
  B08 --> P4
  P4 -- "yes" --> B09
  P4 -- "no" --> P5
  P5 -- "yes" --> B10
  P5 -- "no" --> OK3

  E4(["runFixtureTurn(ctx, { task, onEvent })"])
  P6{"registry.list().filter(agent => agent.session.header.origin !== 'subagent').length === 0<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:47"}
  B11["B11 publication wait"]
  P7{"agent === undefined || agents.length !== 1<br/>vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:57"}
  B12["B12 exactly-one-root gate"]
  E4 --> P6
  P6 -- "yes" --> B11
  P6 -- "no" --> P7
  P7 -- "yes" --> B12

  E5(["bootProductionProfile(options)"])
  P8{"!path.endsWith('.patch.yml')<br/>vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts:77"}
  B13["B13 overlay suffix gate"]
  OK5(["boots the composed profile"])
  E5 --> P8
  P8 -- "yes" --> B13
  P8 -- "no" --> OK5

  E6(["headless-driver.ts config task..."])
  P9{"if (requiredEntryId !== undefined)<br/>vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:28"}
  B14["B14 required-entry gate"]
  OK6(["streams session_event JSONL, then result"])
  E6 --> P9
  P9 -- "yes" --> B14
  P9 -- "no" --> OK6

  E7(["cordis.yml mounts cli-mock-llm"])
  P10{"if (process.env.DSH_CLI_MOCK_FAILURE === '1')<br/>vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/cli-mock-llm.ts:37"}
  B15["B15 mock provider failure"]
  OK7(["tool-call round trip, then final answer"])
  E7 --> P10
  P10 -- "yes" --> B15
  P10 -- "no" --> OK7
```

## Invariants and traps

- The child never inherits the machine's proxy environment: `{ ...clearedProxyEnv(), ...options.env }` at `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:117` maps every proxy name to `undefined` (the names live in `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:366`), and `undefined` removes the name from the spawned child rather than blanking it; the caller's `env` is spread last, so a deliberate override can re-add one.
- Hook order is part of the contract: `prepare` runs in the cwd before spawn (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:220`), `inspect` runs after the exit check but before the `finally` cleanup (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:254` and `vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:257`), so `inspect` can read world state the run produced and a provided cwd can be inspected after the call returns.
- `input: ''` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:241`) writes nothing and closes stdin — the stdin-close contract fixtures read from; switching to `input: undefined` would leave a fixture that awaits EOF hanging until the deadline.
- `reject: false` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:244`) is what turns timeout and nonzero exit into data fields; removing it makes execa's own error replace the labelled diagnostics and the `expectedExitCode` check becomes unreachable.
- Per-run isolation is fixed: `DSH_HOME` → `<cwd>/.dsh` and `DSH_AGENTS_HOME` → `<cwd>/.agents` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:229`), both overridable by the caller's `env` because it is spread afterwards.
- `LOADER_SMOKE_TEST_TIMEOUT_MS` is `DEFAULT_PROCESS_TIMEOUT_MS + 15_000` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:29`): the vitest deadline must exceed the child deadline, otherwise the test-level timeout preempts the diagnostic rejection `B09` produces.
- `runFixtureTurn` computes `usage` as a last-write-wins map keyed `` `${turn}/${step}` ``: an `assistant/message` carrying `usage` sets the step (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:91`), and a later `assistant/attempt` stream usage overwrites it for the same step (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:97`); the reduced total is the sum over steps, omitted entirely when no step recorded any (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:114`).
- `output` only moves forward: it is replaced by joined text blocks of an `assistant/message` and left untouched when a message has none (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:38` and `vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:89`), so a trailing empty or tool-call message cannot erase an earlier answer.
- The observer is interval-scoped: events for any session other than `agent.session` are dropped (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:81`), and events before the task's own `agent/inbox/spliced` receipt are not forwarded (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:82`) even though the listener is already installed; the listener is always disposed in `finally` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:106`) and `flush` runs only on a successful turn (`vendor/dsh-harness/packages/test-support/loader-smoke/src/agent-turn.ts:108`).
- `headless-driver.ts` swallows every thrown error into `process.exitCode = 1` with only the message on stderr (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:45`) and always disposes the fiber and uninstalls `installFailLoud` in `finally` (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/headless-driver.ts:48`) — a smoke can only distinguish failures by exit code and message text.
- `bootProductionProfile` writes `[]` over the profile's root `cordis.yml` before booting (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts:83`): the composition comes from bundle patches plus overlays, so a shipped root config cannot leak into the test tree.
- `cli-mock-llm` selects reasoning effort `off` after every tool execution through a `tools/execute` listener (`vendor/dsh-harness/packages/test-support/loader-smoke/tests/fixtures/cli-mock-llm.ts:76`) — the second step's usage reflects that, so usage assertions are coupled to this listener.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/test-support/loader-smoke/tests/example-launch.spec.ts   # pure mode/launch resolution
pnpm exec vitest run packages/test-support/loader-smoke/tests/agent-turn.spec.ts      # in-process turn driver, mocked ctx
pnpm exec vitest run packages/test-support/loader-smoke/tests/loader-smoke.spec.ts     # spawns children; LOADER_SMOKE_TEST_TIMEOUT_MS
pnpm run build && DSH_EXAMPLE_MODE=lib pnpm exec vitest run packages/test-support/loader-smoke/tests   # built-mode path
```

Consumer-side evidence lives outside this unit: `vendor/dsh-harness/packages/test-support/session-snapshot/src/launcher.ts:41` and the subagent/host `tests/*.e2e.ts` suites import `resolveExampleLaunch`/`runLoaderSmoke`, and the `apps/cli` profile suites spawn `tests/fixtures/headless-driver.ts`, so a launch-resolution change is only fully exercised by `pnpm run test:snapshot` / `pnpm run test:e2e`.

## Nested package roots

None — this directory is a leaf; `tests/fixtures/` has no `package.json` and owns no entry point of its own, so its three helpers are documented here rather than in a child file.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/test-support/loader-smoke`
<!-- study:end -->
