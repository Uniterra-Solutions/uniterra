# sandbox-local

<!-- study:begin -->
## Scope

The local process-sandbox provider behind `ctx.sandbox`. A caller hands `confine()` an argv plus a `SandboxPolicy` and gets back the same argv wrapped in this platform's confinement runner, together with three facts about the wrap: how completely the backend enforces the promised file effects (`full` / `partial`), the stderr substrings a denied file effect produces under that runner, and the exit-code-gated signatures that distinguish "the runner refused its profile" from "the command was denied". When no rung on the platform is usable the call rejects with `SANDBOX_UNAVAILABLE` instead of returning the bare argv, so a caller never runs a command unconfined by accident. On the Windows rung the provider additionally owns the write grants (a standing per-workspace SID plus a random per-session private temp SID), so the runner itself stops managing DACLs. It shares the host kernel and filesystem; isolation is not a claim.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service `confine()` | `ctx.sandbox.confine(argv, { mode, workspaceRoot, sessionId }, signal)` — the `SandboxProvider` abstract the seam declares at `vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:225` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:343` |
| Provider mount (plugin) | `ctx.plugin(LocalSandboxProvider, { runnerCommand, runnerFailureSignatures, probeTimeoutMs })`; config defaults are the `static Config` schema | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:296` |
| Profile builders (source subpath) | `import { bwrapProfileArgs, landlockProfileArgs, seatbeltProfileArgs } from '@deepseek-ai/dsh-sandbox-local/src/profiles.ts'` — exported through the `./src/*` export map, consumed by `confine()` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:16` |

Default paths: a mount with the schema default `runnerCommand: []` is `B01`; a `confine()` call with no configured runner resolves through the chain, taking `B07` on the shipped darwin/win32 sole-candidate chains and `B08` (bwrap, else Landlock) on Linux.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty `runnerCommand` means unconfigured | the field is stored as `undefined`, so the first `confine()` takes the platform chain; nothing is probed at mount | `runner.length > 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:312` | `ctx.plugin(LocalSandboxProvider, {})` on darwin → `sandbox-exec` wrap, no probe spawn | default at mount; the schema default `runnerCommand: []` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:273`) is what makes this the shipped path |
| `B02` | runner / failure-signature pairing | the mount throws, so the provider never registers and every dependent executor has no sandbox | `runner.length === 0 && runnerFailureSignatures.length > 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:303` | `{ runnerFailureSignatures: ['boom'] }` → `Error: sandbox-local: runnerFailureSignatures requires runnerCommand` | the reverse arm, configured runner with no signatures, is `runner.length > 0 && runnerFailureSignatures.length === 0` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:306`) and throws the mirror message; both are plain `Error`, not coded |
| `B03` | failure-signature entry validation | the mount throws on a blank or multi-line signature instead of accepting a substring that can never match | `signature.trim().length === 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:309` | `{ runnerCommand: ['r'], runnerFailureSignatures: ['a\nb'] }` → `Error: … entries must be non-empty single-line strings` | the other operand on the same line is `/[\r\n]/u.test(signature)`; both cite `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:309` |
| `B04` | probe timeout bound | the mount throws rather than accept a zero that would mean "unbounded" | `value <= 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:215` | `{ probeTimeoutMs: 0 }` → `Error: sandbox-local: probeTimeoutMs must be a positive finite number` | the non-finite half of the same guard is `Number.isFinite(value)`; reason for the bound is `spawnSync({ timeout: 0 })` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:210`); schema default `5_000` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:275`) |
| `B05` | win32 ACL diagnosis skill | a side effect on the registry: the `skills` service gains the Windows ACL diagnosis skill (and loses it on dispose) | `process.platform === 'win32' && this.runnerCommand === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:319` | win32 host, `{}` mount, `skills` service mounted → skill registered; an operator `runnerCommand` → not registered | `cross:` the skill content and `registerAclDiagnosisSkill` are owned by `@deepseek-ai/dsh-sandbox-windows-acl`; registration is lazy through `ctx.inject(['skills'], …)` |
| `B06` | configured runner override wrap | `argv` becomes the configured prefix plus the **bwrap** profile plus `--` plus the caller argv; `enforcement` is asserted `'full'` with no probe; denial signatures are `['read-only file system', 'permission denied']`; failure rules are the operator's signatures only | `this.runnerCommand !== undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:346` | `{ runnerCommand: ['fake-runner'], runnerFailureSignatures: ['fake-runner: profile rejected'] }`, `confine(['true'], RO)` → `['fake-runner', '--ro-bind', '/', '/', …, '--', 'true']` | an operator assertion: the chain, the probes and every per-rung dialect are bypassed, and the custom runner must speak bwrap flags |
| `B07` | sole-candidate chain wrap | wraps with the platform's only rung without spawning its probe; enforcement comes from the static table (`seatbelt` `full`, `windows-acl` `partial`) | `rest.length === 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:558` | darwin `{}` → `argv[0] === 'sandbox-exec'`, `enforcement: 'full'`, zero probes; win32 → the ACL runner, `'partial'` | default for the shipped darwin and win32 chains; Linux has two rungs and always probes (`B08`); enforcement table at `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:196` |
| `B08` | multi-rung probe arbitration | the first rung whose probe is not `unusable` wraps the argv; enforcement is that probe's report, so an older Landlock ABI yields `'partial'` | `enforcement !== 'unusable'` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:561` | linux, `internals.probeBwrap: () => false`, landlock probe `'partial'` → launcher argv, `enforcement: 'partial'` | the full-vs-partial Landlock verdict is decided inside `@deepseek-ai/node-addon-system/landlock-run` `probe()`; local call site is `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:580` |
| `B09` | no usable runner, fail closed | `confine()` rejects `SandboxUnavailableError` with code `SANDBOX_UNAVAILABLE`; the caller's argv is never returned, so the command cannot run unconfined | `this.selectedRunner === 'unavailable'` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:548` | platform `'aix'` (no chain), or linux with both probes unusable → rejection, no argv | the verdict is produced by `first === undefined` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:556`) or by the exhausted probe loop (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:563`) |
| `B10` | bwrap workspace-write profile | read-only keeps the whole tree `--ro-bind / /` with no writable mount; workspace-write adds `--tmpfs /tmp` and one `--bind <root> <root>` per writable root | `policy.mode === 'workspace-write'` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:18` | mode `workspace-write`, root `/ws` → `--tmpfs /tmp --bind /ws /ws` appended; mode `read-only` → neither | roots come from `workspaceWritableRoots` (`cross:` `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:87`), which returns `[]` under read-only |
| `B11` | landlock workspace-write grants | read-only grants `readWrite = ['/dev/null']`; workspace-write adds `/tmp` and every writable root to the allow-list | `policy.mode === 'workspace-write'` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:32` | `confine(['true'], { mode: 'workspace-write', workspaceRoot: '/ws' })` under landlock → grants include `/tmp` and `/ws` | `cross:` the flag spelling is owned by `grantArgs` in `@deepseek-ai/node-addon-system/landlock-run` |
| `B12` | seatbelt extra-root allow | every profile carries `(deny file-write*)` plus a `/dev/null` literal allow; with writable roots it gains `(allow file-write* (subpath …))` per root | `roots.length > 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:56` | workspace-write with extra root `/extra` → profile contains `(subpath "/extra")`; read-only → `roots` empty, no allow beyond `/dev/null` | `cross:` `writableRoots` (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:103`) is shared with `dsh-fs-sandbox`, which is why the Seatbelt grant and the in-process write fence cannot drift |
| `B13` | windows-acl no-grant invocation | the runner receives `--temp tmpdir()` and **no** SID flags, and creates/removes its own private temp child per invocation | `sessionId === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:391` | win32, `confine(['true'], { mode: 'read-only', workspaceRoot: '/ws' })` → `[node, runner.js, '--workspace', '/ws', '--temp', <tmpdir>, '--mode', 'read-only', '--', 'true']` | the same arm also fires for `policy.mode === 'read-only'` on the same line; the grant arm instead passes `--write-sid` and `--temp-write-sid` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:405`) |
| `B14` | windows-acl preparation failure | `confine()` rejects `SandboxPreparationError` `SANDBOX_PREPARATION_FAILED`, the message names the failed step, and `cause` is the platform error or an `AggregateError` of it plus cleanup failures; the command did not run | `cleanupFailures.length === 0` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:53` | `TMPDIR` chmod `0o500` → `… private temp directory creation failed …`, `cause.code === 'EACCES'` | steps that report through it: temp/workspace resolution (`:431`), workspace grant (`:447`, `:452`, `:460`), temp dir creation (`:471`), temp grant (`:492`) |
| `B15` | temp root inside workspace | `confine()` rejects `SandboxPreparationError` `SANDBOX_INVALID_TEMP_ROOT` before any ACL mutation, because a private temp dir there would inherit the workspace grant | `tempInsideWorkspace` | `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:433` | `workspaceRoot: realpathSync.native(tmpdir())`, workspace-write with a `sessionId` → `SANDBOX_INVALID_TEMP_ROOT`, no grant created | `cross:` the containment predicate is `isTempRootInsideWorkspace` from `@deepseek-ai/dsh-sandbox-windows-acl`; the message states the `TEMP`/`TMP` remedy |

Excluded, so "no branch there" is distinguishable from "nobody looked":

- chain-verdict caching (`this.selectedRunner ??=`, `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:547`) and temp-capability reuse (`existing !== undefined`, `:466`) — caching: the only observable is that a probe or `mkdtemp` happens once per provider lifetime.
- grant-cleanup logging (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:528`) — logging only; the side effect (revocation, temp-dir removal) is recorded under Invariants because no predicate selects it.
- the empty-prefix guard in the default windows-acl probe (`if (program === undefined) return false`, `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:121`) — unreachable through the public surface, since the resolved invocation always starts with `process.execPath`.
- `assertNever` defaults in the two runner switches (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:371`, `:592`) — a closed-union exhaustiveness guard, reachable only through the test hook that injects a rogue chain entry.

## Selection paths

```mermaid
flowchart TD
  E0(["ctx.plugin(LocalSandboxProvider, config)"])
  C1{"runner.length === 0 && runnerFailureSignatures.length > 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:303"}
  C2{"runner.length > 0 && runnerFailureSignatures.length === 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:306"}
  C3{"signature.trim().length === 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:309"}
  C4{"value <= 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:215"}
  C5{"runner.length > 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:312"}
  C6{"process.platform === 'win32' && this.runnerCommand === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:319"}
  MOUNT(["provider mounted; chain verdict deferred to the first confine()"])
  E1(["ctx.sandbox.confine(argv, policy, signal)"])
  S1{"this.runnerCommand !== undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:346"}
  S2{"this.selectedRunner === 'unavailable'<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:548"}
  S3{"rest.length === 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:558"}
  S4{"enforcement !== 'unusable'<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:561"}
  B01["B01 empty runnerCommand means unconfigured"]
  B02["B02 runner and failure signatures must pair"]
  B03["B03 bad failure-signature entry rejects the mount"]
  B04["B04 probeTimeoutMs rejects the mount"]
  B05["B05 win32 ACL diagnosis skill registered"]
  B06["B06 configured runnerCommand wrap, full asserted"]
  B07["B07 sole-candidate chain wrap, unprobed"]
  B08["B08 first rung whose probe is usable"]
  B09["B09 fail closed: SANDBOX_UNAVAILABLE"]
  E0 --> C1
  C1 -- "yes" --> B02
  C1 -- "no" --> C2
  C2 -- "yes" --> B02
  C2 -- "no" --> C3
  C3 -- "yes" --> B03
  C3 -- "no" --> C4
  C4 -- "yes" --> B04
  C4 -- "no" --> C5
  C5 -- "yes" --> C6
  C5 -- "no" --> B01
  C6 -- "yes" --> B05
  C6 -- "no" --> MOUNT
  B01 --> MOUNT
  B05 --> MOUNT
  MOUNT --> E1
  E1 --> S1
  S1 -- "yes" --> B06
  S1 -- "no" --> S2
  S2 -- "yes" --> B09
  S2 -- "no" --> S3
  S3 -- "yes" --> B07
  S3 -- "no" --> S4
  S4 -- "yes" --> B08
  S4 -- "no" --> B09
```

```mermaid
flowchart TD
  E2(["confine(): runnerArgv(selected.runner, policy)"])
  P1{"policy.mode === 'workspace-write'<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:18"}
  P2{"policy.mode === 'workspace-write'<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:32"}
  P3{"roots.length > 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:56"}
  RO(["read-only profile: no writable root granted"])
  W1{"sessionId === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:391"}
  W2{"policy.mode === 'read-only'<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:391"}
  G1(["materializeAclGrant(): grant path"])
  W3{"tempInsideWorkspace<br/>vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:433"}
  F1(["AclWriteGrant.create / add"])
  OK(["wrap with --write-sid and --temp-write-sid"])
  B10["B10 bwrap workspace-write profile"]
  B11["B11 landlock workspace-write grants"]
  B12["B12 seatbelt extra-root allow"]
  B13["B13 windows-acl no-grant invocation"]
  B14["B14 windows-acl preparation failure"]
  B15["B15 temp root inside workspace"]
  E2 --> P1
  P1 -- "yes" --> B10
  P1 -- "no" --> RO
  E2 --> P2
  P2 -- "yes" --> B11
  P2 -- "no" --> RO
  E2 --> P3
  P3 -- "yes" --> B12
  P3 -- "no" --> RO
  E2 --> W1
  W1 -- "yes" --> B13
  W1 -- "no" --> W2
  W2 -- "yes" --> B13
  W2 -- "no" --> G1
  G1 --> W3
  W3 -- "yes" --> B15
  W3 -- "no" --> F1
  F1 -- "throws" --> B14
  F1 -- "ok" --> OK
```

## Invariants and traps

- **Fail closed by construction.** No path returns the caller's argv unwrapped: the unavailable verdict throws (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:548`) and a rung that starts but refuses its profile is classified through `RUNNER_FAILURE_RULES` / `DENIAL_SIGNATURES` (`:251`, `:225`) rather than through a status the backends do not reserve. A new rung must be added to `PLATFORM_CHAINS`, `STATIC_ENFORCEMENT`, `DENIAL_SIGNATURES` and `RUNNER_FAILURE_RULES` together, or the `assertNever` switches throw.
- **`workspaceRoot` is canonicalized before any profile or grant reads it** (`policy = { ...policy, workspaceRoot: canonicalPath(policy.workspaceRoot) }`, `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:345`). Seatbelt filters and the fs fence compare resolved paths, so a symlinked workspace root must be wrapped by its physical spelling; `canonicalPath` degrades to the as-spelled path when resolution fails (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:71`).
- **Cancellation precedes every side effect** — `signal?.throwIfAborted()` (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:344`) runs before canonicalization, probing (`B07`-`B09` run after it) and grant creation, so an aborted call mutates nothing.
- **The configured-runner path asserts enforcement it cannot check.** `enforcement: 'full'` and the `['read-only file system', 'permission denied']` denial set are literals on the operator-override return (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:349`); no probe and no rung dialect participates. A custom runner that speaks another flag dialect will still be advertised as full.
- **Windows grant lifetime is asymmetric, deliberately.** Provider dispose revokes every temp ACE and removes the private temp directories this provider created, while the standing workspace-root ACEs remain as the cross-session reuse cache (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:326`, `:508`). Cleanup failures are logged and never thrown (`:527`), because cordis teardown must not be aborted by grant cleanup; a crash leaves residue that a fresh provider never reuses, since the temp path and SID are random (`:469`, `:473`).
- **Half-materialized grants are rolled back before the error propagates** — the temp SID is disposed and the random directory removed on a `grant.add` failure (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:475`-`:492`); the workspace grant's failure path frees the SID without revoking a possibly-applied standing ACE (`:449`-`:461`).
- **The private temp directory must sit outside the workspace** (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:433`): inside it, the private temp would inherit the workspace write grant and the per-session capability would mean nothing. The check runs before any ACL mutation.
- **Selection is cached for the provider lifetime** (`this.selectedRunner ??= this.chainVerdict()`, `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:547`), including the `unavailable` verdict: a probe result cannot change between calls, and a host that gains a runner needs a new provider.
- **Seatbelt grants must come from `writableRoots`, not from a local list** (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/profiles.ts:55`); that helper is the one home of the mode's meaning and is shared with `dsh-fs-sandbox`, so a local grant spelling would let the write tool and bash disagree.
- **The windows-acl runner argv prefix must stay `[node, entry, ...]`** (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:614`): the built `lib/runner.js` is preferred and the source entry through `tsx` is the development fallback (`:618`-`:622`); a future native runner is expected to swap entries without changing the contract.
- **`probeTimeoutMs` must stay positive** (`vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:214`): Node reads `spawnSync({ timeout: 0 })` as no timeout, so an unvalidated zero would invert the field's promise.

## Verify

```sh
# from vendor/dsh-harness
pnpm exec vitest run packages/sandbox/sandbox-local/tests/local.spec.ts packages/sandbox/sandbox-local/tests/acl-grants.spec.ts
pnpm exec vitest run --config vitest.e2e.config.ts packages/sandbox/sandbox-local/tests/seatbelt.e2e.ts   # darwin; bwrap.e2e.ts / landlock.e2e.ts on linux
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The Windows SID/grant implementation it calls (`AclWriteGrant`, `workspaceWriteSid`, `tempWriteSid`, `isTempRootInsideWorkspace`, `registerAclDiagnosisSkill`) is a sibling package, `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/`, so those behaviours are `cross:` boundaries recorded above, not rows of this file.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/sandbox/sandbox-local`
<!-- study:end -->
