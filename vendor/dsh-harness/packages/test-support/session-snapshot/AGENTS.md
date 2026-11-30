# @deepseek-ai/dsh-session-snapshot

<!-- study:begin -->
## Scope

This package is the support tier behind the keyless recorded-session snapshot tests (`pnpm run test:snapshot`). An importer gets four things it cannot get from a plain vitest spec: a closed `snapshot.yml` manifest parser, generation-qualified Session fixture grammar with highest-role selection, a real-subprocess ACP driver (`launchAcpTestAgent` + `runScenario`) that harvests the persisted JSONL a profile wrote, and the normalizers that turn volatile captures (cwd, ids, system prompts, tool schemas, clocks) into stable expected output. `defineAcpSnapshotSuite` composes those into one describe/it tree that either compares against committed fixtures or writes them back, depending on the `mode` the caller derives from `$DSH_SNAPSHOT`. The package entry imports vitest, so it is importable only inside a vitest run (`vendor/dsh-harness/packages/test-support/session-snapshot/src/index.ts:14`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `defineAcpSnapshotSuite` (exports fn) | `defineAcpSnapshotSuite({ agent, snapshotsDir, scenarios, mode })` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1230` |
| `runScenario` (exports fn) | `runScenario(input, { agent, mode, fixtureFile, workspaceDir, childFiles })` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:248` |
| `launchAcpTestAgent` (exports fn) | `launchAcpTestAgent({ agent, cwd, env, requestPermission })` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/launcher.ts:119` |
| `parseSnapshotManifest` (exports fn) | `parseSnapshotManifest(yamlText, manifestPath)` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:201` |
| `sessionFixtureFiles` / `sessionFixtureNames` | `sessionFixtureFiles(readdirSync(scenarioDir))` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/session-files.ts:89` |
| `normalizeStdout` / `normalizeSessionSnapshot` / `scrubSessionSnapshot` | `normalizeSessionSnapshot(log, ctx, { cwdPathMode, identityMode })` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/normalize.ts:467` |
| `captureWorkspaceSnapshot` / `captureExpectedWorkspaceSnapshot` | `captureWorkspaceSnapshot(cwd, { ignoredRootEntries })` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/workspace.ts:72` |
| `redactSessionSnapshotIds` | `redactSessionSnapshotIds(logs)` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/identity.ts:48` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | replay (default tier) | every scenario only compares against committed fixtures; nothing under `snapshots/` is written; scenarios run as `describe.concurrent` | `mode === 'replay'` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1235` | `DSH_SNAPSHOT` unset, caller passes `mode: 'replay'` | default; write-back needs `record` or `refresh` |
| `B02` | record | runs the live model, then writes current-generation Session fixtures plus expected outputs for `recorded` + `hasModelTurn` scenarios; committed fixtures are not compared first | `mode === 'record'` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1232` | `DSH_SNAPSHOT=record pnpm run test:snapshot:record` on `{ recorded: true, hasModelTurn: true }` | the per-scenario write gate is `(RECORDING && scenario.recorded && scenario.hasModelTurn)` (`suite.ts:1376`) |
| `B03` | refresh | keyless replay rewrites stdout expected outputs, prompt/schema sidecars, and a fresh current-generation Session fixture reusing replayed volatile values | `mode === 'refresh'` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1233` | `DSH_SNAPSHOT=refresh pnpm run test:snapshot:refresh` | only scenarios whose `comparesLog` is true are rewritten (`suite.ts:1330`: `scenario.comparesLog ?? (scenario.hasModelTurn && manifest.sessionFormat === undefined)`) |
| `B04` | retained generation is immutable | canonical Session files stay byte-identical on record/refresh; only `writer.expected.jsonl` oracles and non-Session outputs change | `mode !== 'replay' && manifest.session === undefined && manifest.sessionFormat === undefined` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:143` | `snapshot.yml` carrying `sessionFormat: { version: 2, coverage: [packed-row] }`, or `session: { source: … }` | called from `suite.ts:1375`; owns the "never move a completed generation" rule |
| `B05` | scenario skipped in record | the test is reported skipped and no fixture is touched | `recording && (!scenario.recorded \|\| scenario.sessionFormat !== undefined)` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:234` | an `authored` scenario or a `sessionFormat` scenario under `DSH_SNAPSHOT=record` | host skips follow in the same function: `scenario.posixOnly === true && platform === 'win32'` (`suite.ts:235`) and `scenario.pwshOnly === true && hasPwsh !== true` (`suite.ts:236`); guards still run |
| `B06` | replay patch sibling | the spawned profile is patched with `[base, <selected>.cordis.snapshot.yml]`; the live scenario patch is not applied at all | `snapshotMode === 'replay'` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/launcher.ts:355` | `configPath` ending `cordis.yml` → replay loads `cordis.snapshot.yml` beside it (`launcher.ts:367`) | a missing sibling is a load failure; record path uses `[...new Set([base, selected])]` (`launcher.ts:357`) |
| `B07` | child fixtures forwarded | `DSH_SNAPSHOT_CHILD_FILES` is set, so each subagent child session replays from its own recorded script | `!RECORDING && childFixtureFiles.length > 0` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1340` | scenario dir with `session.jsonl` and `session.1.jsonl` | env is assembled at `harness.ts:287`; in record children are harvested, not replayed |
| `B08` | permission answers exhausted | the agent's `session/requestPermission` is answered `{ outcome: 'cancelled' }` and the run continues as a denial | `answer === undefined` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:310` | input script with fewer `permissionAnswers` entries than the agent asks for | queue is FIFO across the whole run (`harness.ts:294`); a scripted kind the agent never offered answers `cancelled` **and** fails the run at `harness.ts:349` |
| `B09` | wait deadline | the step rejects with an error naming the session/child, the turn, and the deadline, keeping the underlying failure as `cause` | `timeoutMs = DEFAULT_WAIT_TIMEOUT_MS` (`const DEFAULT_WAIT_TIMEOUT_MS = 10_000`, `harness.ts:47`) | `vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:565` | a turn that never closes within 10 s | the same default is taken by all eight waiters (`harness.ts:565,603,628,660,682,720,738,755`) |
| `B10` | unknown manifest field | `parseSnapshotManifest` throws `session-snapshot: <path>: manifest has unknown field(s): …`, so the suite fails at collection | `unknown.length > 0` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:169` | a `snapshot.yml` with a stray `platfrom: posix` | `exactKeys` is re-applied to root (`manifest.ts:211`) and every section; JS YAML tags are refused by `schema: yaml.JSON_SCHEMA` (`manifest.ts:204`) |
| `B11` | undeclared manifest section (default) | the section is absent from the returned object and the suite falls back to the scenario table for that fact | `root.header !== undefined` (its else-arm) | `vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:245` | `snapshot.yml` with only `version: 1` and `profile: acp` | default; `version` and `profile` are the only required fields (`manifest.ts:227`), and `root.version !== 1` throws |
| `B12` | highest generation per role | one fixture per parent/ordinal index is selected; older generations stay on disk but are not compared or counted as extra Sessions | `previous === undefined \|\| fixture.version > previous.version` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/session-files.ts:99` | dir with `session.jsonl`, `session.v2.jsonl`, `session.v3.jsonl` → `session.v3.jsonl` | default when no parent exists: throw `missing parent session fixture` (`session-files.ts:102`); non-contiguous child indexes throw (`session-files.ts:105`) |
| `B13` | canonical cwd mode (default) | separators inside `{{cwd}}`-rooted paths become `/`, `path` keys are rewritten, and only `stdout.expected.jsonl` is compared | `cwdPathMode === 'canonical'` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/normalize.ts:186` | Windows run without `pinsNativeWindowsStdout` → single canonical variant (`suite.ts:257`) | default assigned at `normalize.ts:312`; the Windows-native variant is added only when `platform !== 'win32'` and `scenario.pinsNativeWindowsStdout === true` (`suite.ts:257-258`) |
| `B14` | binary vs text workspace entry | the captured entry carries `kind: 'binary'` with base64, or `kind: 'text'` with exact UTF-8; empty dirs become `empty-directory`, links keep their raw target | `bytes.includes(0)` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/workspace.ts:61` | a UTF-8 file that is not byte-round-trip clean is captured as base64 | `.empty` inside `workspace.expected/` maps to `empty-directory` (`workspace.ts:113`); `.empty` at the expected root is ignored (`workspace.ts:112`) |
| `B15` | identity token claim | volatile-looking ids become typed `{{session:1}}` / `{{message:2}}` tokens in first-seen order across parent and child logs; any other string keeps its bytes | `!always && !redactedCandidate(value)` | `vendor/dsh-harness/packages/test-support/session-snapshot/src/identity.ts:55` | a session header id that is a UUID becomes `{{session:1}}` (claimed unconditionally at `identity.ts:71`) | already-canonical tokens keep their ordinal and are never renumbered (`identity.ts:56-62`); redaction is a fixed point, asserted at `suite.ts:1215` |

## Selection paths

```mermaid
flowchart TD
  E1(["defineAcpSnapshotSuite(options)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1230"])
  P1{"mode === 'replay'<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1235"}
  P2{"mode === 'record'<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1232"}
  P3{"mode === 'refresh'<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1233"}
  P4{"recording && (!scenario.recorded || scenario.sessionFormat !== undefined)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:234"}
  P5{"mode !== 'replay' && manifest.session === undefined && manifest.sessionFormat === undefined<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:143"}
  E1 --> P1
  P1 -- "yes (default)" --> B01["B01 replay: compare only, nothing written"]
  P1 -- "no" --> P2
  P2 -- "yes" --> P4
  P2 -- "yes" --> P5
  P2 -- "no" --> P3
  P3 --> P5
  P5 -- "yes" --> B02["B02 record/refresh writes current generation"]
  P5 -- "no" --> B04["B04 retained generation untouched"]
  P4 -- "yes" --> B05["B05 scenario skipped in record"]
  P4 -- "no" --> B02
  P3 --> B03["B03 refresh rewrites comparable fixtures"]
  B02 --> R1
  B03 --> R1
  R1(["runScenario(input, opts)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:248"])
  R1 --> P6{"answer === undefined<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:310"}
  P6 -- "yes" --> B08["B08 permission answered cancelled"]
  P6 -- "no" --> P7{"timeoutMs = DEFAULT_WAIT_TIMEOUT_MS<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:565"}
  P7 -- "deadline passes" --> B09["B09 wait fails naming session/turn/deadline"]
  R1 --> P8{"!RECORDING && childFixtureFiles.length > 0<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1340"}
  P8 -- "yes" --> B07["B07 child fixtures forwarded"]
  R1 --> L1(["launchAcpTestAgent(options)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/launcher.ts:119"])
  L1 --> P9{"snapshotMode === 'replay'<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/launcher.ts:355"}
  P9 -- "yes" --> B06["B06 replay sibling patch"]
  P9 -- "no" --> LIVE["base + live scenario patch"]
  M1(["parseSnapshotManifest(source, path)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:201"])
  M1 --> P10{"unknown.length > 0<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:169"}
  P10 -- "yes" --> B10["B10 manifest rejected"]
  P10 -- "no" --> P11{"root.header !== undefined<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:245"}
  P11 -- "no (default)" --> B11["B11 section absent from result"]
  P11 -- "yes" --> SECT["section validated and returned"]
  F1(["sessionFixtureFiles(names)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/session-files.ts:89"])
  F1 --> P12{"previous === undefined || fixture.version > previous.version<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/session-files.ts:99"}
  P12 -- "wins" --> B12["B12 highest generation selected"]
  N1(["normalizeStdout / normalizeSessionSnapshot<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/normalize.ts:467"])
  N1 --> P13{"cwdPathMode === 'canonical'<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/normalize.ts:186"}
  P13 -- "default" --> B13["B13 separators canonical under cwd token"]
  P13 -- "native" --> NATIVE["host spelling kept"]
  W1(["captureWorkspaceSnapshot(root)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/workspace.ts:72"])
  W1 --> P14{"bytes.includes(0)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/workspace.ts:61"}
  P14 -- "yes" --> B14["B14 binary entry as base64"]
  P14 -- "no" --> TEXT["text entry verbatim"]
  I1(["redactSessionSnapshotIds(logs)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/identity.ts:48"])
  I1 --> P15{"!always && !redactedCandidate(value)<br/>vendor/dsh-harness/packages/test-support/session-snapshot/src/identity.ts:55"}
  P15 -- "no token" --> VERBATIM["string keeps its bytes"]
  P15 -- "claimed" --> B15["B15 typed identity token"]
```

## Invariants and traps

- **The manifest is closed, for every section.** `exactKeys` runs on root and each nested mapping, so a new YAML key without a matching parser branch is a hard failure, not an ignored field — enforced at `vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:167-170` (root call `manifest.ts:211`).
- **Only the numerically highest generation is ever harvested or compared.** `latestPersistedSessionPaths` keeps one path per Session directory (`vendor/dsh-harness/packages/test-support/session-snapshot/src/session-files.ts:229-231`); a second `v3` plus `v4` pair in one directory is not noise, the higher one silently replaces the lower.
- **Roles must be contiguous, parent first.** `session.jsonl` + `session.2.jsonl` with no `.1` throws rather than being treated as one Session — `vendor/dsh-harness/packages/test-support/session-snapshot/src/session-files.ts:105`.
- **`workspaceParent` disables cwd tokenization.** `const portableFixture = scenario.workspaceParent === undefined ? tokenizeSessionFixtureCwd : (log) => log` means such a scenario's fixtures keep the real generated cwd and cannot move between hosts — `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1372-1374`.
- **A cwd already covered by automatic temp write grants is rejected** rather than silently used, which is what `workspace.parent: outside-temp` exists for (`vendor/dsh-harness/packages/test-support/session-snapshot/src/manifest.ts:325`).
- **Refresh preserves committed volatile fields.** `stabilizeRefreshLog(log.content, existingFixtures[index], refreshReplacements, ctx)` reuses the existing fixture's job ids and clocks before normalization, so a refresh diff shows behaviour changes only — `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1396-1401`.
- **The source-vs-lib launch mode is owned elsewhere.** `launchAcpTestAgent` delegates the decision at `vendor/dsh-harness/packages/test-support/session-snapshot/src/launcher.ts:122` to `resolveExampleLaunch`, whose predicate is `if (mode === 'src')` (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:119`) with `DSH_EXAMPLE_MODE` defaulting to `src` (`loader-smoke/src/index.ts:44-55`); a missing build surfaces as a launch failure here, not as a diagnostic.
- **The permission queue is FIFO, not per-request.** Answers are shifted in arrival order across the whole run (`vendor/dsh-harness/packages/test-support/session-snapshot/src/harness.ts:294`), so inserting an extra request early in a scenario silently steals later answers.
- **Scenario order cannot decide a shared sidecar's content.** Two claimants generating different bytes throw `shared snapshot … diverged between` (`vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:317-322`), and byte-identical sidecars under two paths are rejected (`suite.ts:339-344`).
- **A fixture must be a redaction fixed point.** Re-running `redactSessionSnapshotIds` on committed current-generation fixtures must not change them — `vendor/dsh-harness/packages/test-support/session-snapshot/src/suite.ts:1215`.

## Verify

```
pnpm run test:snapshot -t <scenario-name>          # keyless replay, one scenario
pnpm run test:snapshot                             # whole keyless tier
pnpm exec vitest run packages/test-support/session-snapshot/tests/suite.spec.ts    # this unit's own specs
pnpm run test -- packages/test-support/session-snapshot                            # unit tests for this package
pnpm run test:snapshot:refresh                     # keyless rewrite of expected outputs (writes files)
pnpm run test:snapshot:record                      # live-API re-record (needs DEEPSEEK_API_KEY, writes files)
pnpm run build                                     # required before DSH_EXAMPLE_MODE=lib
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling packages it depends on (`loader-smoke`, `llm-replay`, `session-format`) are separate units under `vendor/dsh-harness/packages/test-support/` and `vendor/dsh-harness/packages/session/`, not nested roots of this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/session-snapshot`
<!-- study:end -->
