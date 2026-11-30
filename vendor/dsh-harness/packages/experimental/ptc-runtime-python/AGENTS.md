# @deepseek-ai/dsh-experimental-ptc-runtime-python

<!-- study:begin -->
## Scope

The CPython subprocess backend of the PTC execution seam: `run()` spawns one fresh `python3` process per call, feeds it the program body on stdin and the binding namespace on fd 3, and returns captured `logs`, the returned JSON value, and the child-side failure. Callers get three things they cannot get from the worker backend: real top-level `await` in CPython, PATH-level filesystem effects confined by the shared `sandbox` provider, and the versionless fd-3 wire vocabulary (`validateChildFrame`, `encodeJsonPlain`, `checkDoneValue`) that every consumer of the wire imports. Nothing persists between runs; a run either resolves with a result or rejects for caller misuse.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `PythonPtcRuntime` (default export) | `ctx.plugin(PythonPtcRuntime, { cpuSeconds, maxWallMs, addressSpaceMb, maxLogBytes, maxValueBytes, graceMs, pythonBin })` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:2382` |
| `resolve(request): PtcRunSpec` | `runtime.resolve(request)`, normally immediately before `run` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:979` |
| `run(spec): Promise<PtcRunResult>` | `await runtime.run(spec)` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:993` |
| `validateChildFrame(raw)` and the fd-3 codec re-exports | `import { validateChildFrame, checkDoneValue, encodeJsonPlain } from '@deepseek-ai/dsh-experimental-ptc-runtime-python'` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/protocol.ts:661` (re-exported at `.../src/index.ts:35`) |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Windows load rejection | plugin load throws; `ctx.ptcRuntime` never registers, so `run_code` sees no python backend | `if (process.platform === 'win32') {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:784` | any composition loading the plugin under Windows | environment; POSIX rlimits, fd-3, process-group signals — the worker backend stays cross-platform on purpose |
| `B02` | default config registered | plugin registers with `cpuSeconds` 60, `maxWallMs` 600000, `addressSpaceMb` 512, `maxLogBytes` 65536, `maxValueBytes` 32768, `graceMs` 3000, `pythonBin` `'python3'` | no config gate fires; defaults come from `pythonBin: z.string().default('python3'),` and the sibling `.default(...)` arms | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:753` | `ctx.plugin(PythonPtcRuntime, {})` | default path of the plugin entry point; `pythonBin: z.string().default('python3'),` sits at `.../src/index.ts:753`, `cpuSeconds: z.number().default(60),` at `.../src/index.ts:747` |
| `B03` | pythonBin unresolvable | plugin load throws `config.pythonBin ... is not an executable regular file` or `... does not resolve on PATH` | `if (pythonBin === undefined) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:949` | `pythonBin: '/opt/py3/py'` where no such file exists | the lookup itself skips empty and relative `PATH` segments (`.../src/index.ts:429`); a resolved binary then faces the CPython 3.10+ probe |
| `B04` | per-call timeout rejected | `resolve()` throws; no child is spawned | `if (request.timeoutMs !== undefined) throw new Error('dsh-ptc-runtime-python: per-call timeout is unsupported')` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:981` | `resolve({ program, bindings, timeoutMs: 5000 })` | `run()` re-checks the same value against `maxWallMs` (`.../src/index.ts:995`) |
| `B05` | default authority and cwd | spec carries the deployment policy, `cwd` = that policy's `workspaceRoot`, `timeoutMs` = `maxWallMs` | `const cwd = request.cwd ?? sandboxPolicy.workspaceRoot` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:983` | `resolve({ program, bindings })` with neither `cwd` nor `sandboxPolicy` | default path of `resolve()`; policy falls back at `.../src/index.ts:982`, a relative `cwd` is refused at `.../src/index.ts:984` |
| `B06` | danger-full-access bypass | no `ctx.sandbox.confine` call; `argv` stays plain `python3 -u -I -c`; `result.sandbox.enforcement` is left unset | `if (policy.mode !== 'danger-full-access') {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1029` | PTC escalation granting `danger-full-access` for one program | mode is selected by the caller's policy; `sandboxMode` getter only advertises `ctx.sandboxPolicy.defaultMode` (`.../src/index.ts:759`) |
| `B07` | confinement unavailable | `result.error.kind === 'sandbox-unavailable'` and the program never runs | `if (runner === undefined) throw new SandboxUnavailableError(policy.mode, 'sandbox runner argv is empty')` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1035` | a sandbox provider that returns no runner argv | never retried unconfined; the same kind is produced from the `catch` at `.../src/index.ts:1049` and from a spawn failure classified at `.../src/index.ts:1179` |
| `B08` | malformed binding namespace | `run()` REJECTS instead of resolving a result | `if (!IDENTIFIER.test(global) \|\| RESERVED_NAMES.has(global)) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1092` | a binding whose `global` is `'typeof'` (portable reserved word) or `'not-an-identifier'` | other misuse rejections in the same pass: duplicate global `.../src/index.ts:1095`, runtime-owned/duplicate injected global `.../src/index.ts:1073` |
| `B09` | successful completion (default) | `result.value` is the returned JSON value, `result.error` is undefined, `logs` holds the captured lines | no `done.error` and `checkDoneValue` passes — the arm after `if (!check.ok) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1840` | `return {"ok": True}` | default path of `run()`; a bare `return`/`None` resolves `{}` at `.../src/index.ts:1814` |
| `B10` | child-reported failure | `result.error.kind` is one of `exception`, `invalid-output`, `output-limit`, `timeout`; message capped to `maxValueBytes` | `if (message.error) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1805` | `raise ValueError('boom')` | the kind set is gated on the wire at `.../src/protocol.ts:710`; a confined run also sets `sandbox.denied` when the message matches a denial signature (`.../src/index.ts:1808`) |
| `B11` | completion over budget or non-lossless | `result.error.kind` = `output-limit` past `maxValueBytes`, `invalid-output` on a NaN/Infinity/-0 anywhere in the value | `if (!check.ok) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1834` | `return float('inf')` | over-budget wins over non-lossless regardless of member order (`.../src/protocol.ts:512`) |
| `B12` | oversized fd-3 frame | run settles `worker-exit` with `protocol frame exceeded N bytes on fd 3`; pending replies are dropped | `if (pendingBytes > this.frameParseCapBytes && !chunk.includes(0x0a)) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1544` | a program looping `os.write(3, b"A"*65536)` with no newline | newline-bearing chunks take the first-frame check instead (`.../src/index.ts:1603`); a config budget above the cap is refused at load (`.../src/index.ts:878`) |
| `B13` | log ledger exhausted | the last entry of `logs` is the truncation marker and all later output is dropped | `if (text.length + 3 > logBudget) {` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1270` | `while True: print('x' * 1000)` under `maxLogBytes` 65536 | the child's own marker arrives as a `truncated` log frame (`.../src/index.ts:1701`) and the host emits ITS marker, never the frame text |
| `B14` | child closed before `done` | `error.kind === 'timeout'` on SIGXCPU, otherwise `worker-exit` with `code=`/`signal=` | `: signal === 'SIGXCPU'` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:2312` | a program that loops past `cpuSeconds` 60 | settlement keys off `close`, not `exit`, so a buffered `done` frame is handled first (`.../src/index.ts:2295`); a decisive `done`/abort already recorded wins (`.../src/index.ts:2310`) |
| `B15` | junk frame dropped | nothing at all: no reply, no log entry, no result field; the run continues | `default:` | `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/protocol.ts:715` | a forged `{"type":"bogus"}` line on fd 3 | the exported gate's default path; a non-object `raw` drops at `.../src/protocol.ts:662`, a non-string `log.text` at `.../src/protocol.ts:668` |

## Selection paths

```mermaid
flowchart TD
  P(["ctx.plugin(PythonPtcRuntime, config)"]) --> PW{"if (process.platform === 'win32') {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:784"}
  PW -- "yes" --> B01["B01 Windows load rejection"]
  PW -- "no" --> PB{"if (pythonBin === undefined) {<br/>.../src/index.ts:949"}
  PB -- "yes" --> B03["B03 pythonBin unresolvable"]
  PB -- "no" --> B02["B02 default config registered"]
  B02 --> R(["resolve(request)"])
  R --> RT{"if (request.timeoutMs !== undefined)<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:981"}
  RT -- "yes" --> B04["B04 per-call timeout rejected"]
  RT -- "no" --> B05["B05 default authority and cwd"]
  B05 --> RN(["run(spec)"])
  RN --> RB{"if (!IDENTIFIER.test(global) || RESERVED_NAMES.has(global)) {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1092"}
  RB -- "yes" --> B08["B08 malformed binding namespace"]
  RB -- "no" --> RM{"if (policy.mode !== 'danger-full-access') {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1029"}
  RM -- "no" --> B06["B06 danger-full-access bypass"]
  RM -- "yes" --> RS{"if (runner === undefined)<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1035"}
  RS -- "yes" --> B07["B07 confinement unavailable"]
  RS -- "no" --> DW["fd-3 frame reader"]
  B06 --> DW
  DW --> DF{"if (pendingBytes > this.frameParseCapBytes && !chunk.includes(0x0a)) {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1544"}
  DF -- "yes" --> B12["B12 oversized fd-3 frame"]
  DF -- "no" --> DL{"if (text.length + 3 > logBudget) {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1270"}
  DL -- "yes" --> B13["B13 log ledger exhausted"]
  DL -- "no" --> DD{"case 'done':<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1791"}
  DD -- "error" --> DE{"if (message.error) {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1805"}
  DE -- "yes" --> B10["B10 child-reported failure"]
  DE -- "no" --> DV{"if (!check.ok) {<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:1834"}
  DV -- "yes" --> B11["B11 completion over budget or non-lossless"]
  DV -- "no" --> B09["B09 successful completion"]
  DD -- "no done frame" --> CL{"signal === 'SIGXCPU'<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:2312"}
  CL -- "yes" --> B14["B14 child closed before done"]
  CL -- "no" --> B14
  V(["validateChildFrame(raw)"]) --> VD{"default:<br/>vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/protocol.ts:715"}
  VD -- "no case matches" --> B15["B15 junk frame dropped"]
  VD -- "a case matches" --> VO["rebuilt frame handed to the host handler"]
```

## Invariants and traps

- `run()` rejects only for caller misuse — a nullish `sandboxPolicy`, a foreign `timeoutMs`, a relative `cwd`, a post-dispose call, a malformed binding. Every dependency and child failure settles as a result with `error.kind`; the throw sites are `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:980` through `.../src/index.ts:997` and `.../src/index.ts:1092`.
- Settlement is single-shot and idempotent: `settled` guards `finish`, `resolved` guards `settle`, so a later `close` after `done`/timeout/abort is absorbed — enforced at `.../src/index.ts:2242` and `.../src/index.ts:2154`.
- A `done` frame the child wrote just before exiting must still be handled: settlement is triggered by `close`, which fires only after the fd-3 pipe drains, never by `exit` — `.../src/index.ts:2295`.
- The `run` frame is withheld until `boot-ack`, so a namespace-rejection boot failure cannot race the program — `.../src/index.ts:2368`.
- `logs` entries are one line each; the consumer joins them with `\n`. Pushing a raw pipe chunk would turn every transport boundary into a model-visible newline — `.../src/index.ts:1292`.
- The truncation marker is always the LAST entry and rides uncharged; the ledger starts one byte below `maxLogBytes` so an exactly-exhausted result serializes to exactly the cap — `.../src/index.ts:1215` and `.../src/index.ts:1229`.
- The binding snapshot taken in `validateBindings` is simultaneously the name list the boot frame advertises and the key set dispatch reads; a getter that changes between reads cannot desynchronise them — `.../src/index.ts:1137` and `.../src/index.ts:2350`.
- A `call` for a name outside that snapshot gets a `ok:false` reply (`unknown binding ...`) which surfaces as a Python exception in the program, not as a `result.error` — `.../src/index.ts:1848`.
- A `call` frame whose id is not exactly `nextCallId` is dropped silently, so the program awaits forever until `maxWallMs`; the exact-successor rule is what bounds hostile id floods to one integer — `.../src/index.ts:1844`.
- A run leaves `live` and resolves `finished` only after its process group is empty, which is what makes a concurrent `teardown`'s "no same-group subprocess outlives the fiber" true — `.../src/index.ts:2168`.
- A descendant that calls `setsid()` / `start_new_session=True` is unreachable by `kill(-pid)` and is NOT reaped; only the `closeDeadline` at `.../src/index.ts:2279` bounds the wait so `run()` still settles.
- Output budgets above `frameParseCapBytes - 64` must be refused at load, or the cap that describes an `output-limit` would instead surface as `worker-exit` — `.../src/index.ts:878`.

## Verify

```
pnpm run test -- packages/experimental/ptc-runtime-python/tests/protocol.spec.ts
pnpm run test -- packages/experimental/ptc-runtime-python/tests/runtime.spec.ts
pnpm run typecheck
```

Not executed during this study: the unit is a read-only vendored snapshot, and the platform-dependent suites (`sandbox.spec.ts`, `boot-write-failure.spec.ts`, `residual-detach.spec.ts`) need a POSIX host with real subprocesses.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/ptc-runtime-python/py/` | child-side interpreter: `py/bootstrap.py` owns program compilation, rlimit setup, binding dispatch, and the child's own done/log framing; its entry is `asyncio.run(_run(channel))` at `py/bootstrap.py:2595`, reached from `PYTHON_BOOTSTRAP_LOADER` (`src/launch.ts:8`). Not a package root — no manifest — but 2 738 lines of mirrored protocol with its own failure taxonomy | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/ptc-runtime-python`
<!-- study:end -->
