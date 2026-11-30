# @deepseek-ai/dsh-ptc-runtime-node

<!-- study:begin -->
## Scope

Turns a model-written TypeScript program into one managed Node process, evaluates it there, and returns captured logs plus a lossless-JSON value or a structured `PtcRunFailure`. The provider chooses the syntax at mount time from `executionMode`, resolves directory/deadline/file policy in a separate `resolve` step, and either spawns a fresh process per call or retains one per `stateOwner`. Callers get `programFormat`, `retainsState`, `executionInstructions`, `{ logs, value?, error?, sandbox }`, and a `sandbox` report whose `mode`/`enforcement`/`denied` describe confinement independently of the program outcome.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service provider (default export) | mount `@deepseek-ai/dsh-ptc-runtime-node` in a composition supplying `fs`, `subprocess`, `sandbox`, `sandboxPolicy` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/index.ts:19` |
| `resolve(request)` | `provider.resolve({ program, bindings, stateOwner?, cwd?, timeoutMs?, sandboxPolicy? })` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/index.ts:65` |
| `run(spec)` | `provider.run(spec)` with the object returned by `resolve` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/index.ts:79` |
| `release(owner)` | `provider.release(stateOwnerObject)` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/index.ts:52` |
| `resolvePersistentExecution(programFormat?)` | `import { resolvePersistentExecution } from '@deepseek-ai/dsh-ptc-runtime-node/configuration'` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/configuration.ts:11` |
| Child entry `runPersistentMain` / `runNodeMain` | spawned as `node process.js <maxMessageBytes>` over an inherited control channel | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/persistent-process.ts:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | per-call (default mode) | `programFormat` = `function-body`, `retainsState` false, instructions promise "Each call runs in a fresh Node process." | `case 'per-call': return {` + config `executionMode=per-call` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:36`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:134` | cordis row with no `executionMode` key | default; `resolvePersistentExecution('function-body')` also lands here (`src/configuration.ts:15`) |
| `B02` | `persistent-in-memory` | `programFormat` = `repl`, `retainsState` true, retained variables/imports survive for one owner | `case 'persistent-in-memory': return {` + config `executionMode=per-call` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:36`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:143` | `executionMode: persistent-in-memory` with a per-Agent owner object | state lives until `release`, a policy change, or process failure |
| `B03` | `vm-script` | `programFormat` = `script`; retention follows `scriptPersistence` (`retainsState: config.scriptPersistence`) | `case 'vm-script': {` + config `scriptPersistence=false` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:37`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:149` | `executionMode: vm-script` with top-level `var fs = await import("node:fs/promises")` | `retainsState` read at `src/execution.ts:163` |
| `B04` | scriptPersistence needs vm-script | mount fails, no process ever starts: `ptc-runtime-node: scriptPersistence requires executionMode: vm-script` | `if (config.scriptPersistence && config.executionMode !== 'vm-script') throw new Error('ptc-runtime-node: scriptPersistence requires executionMode: vm-script')` + config `scriptPersistence=false` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:37`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:57` | `{ executionMode: 'per-call', scriptPersistence: true }` | checked before any spawn; `resolvePersistentExecution` is the producer that keeps the pair legal (`src/configuration.ts:13`) |
| `B05` | fresh process per run (default) | every `run` creates and terminates its own `ProgramWorker`; `stateOwner` is ignored | `const owner = this.mode.retainsState ? spec.stateOwner : undefined` + config `executionMode=per-call` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:36`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:88` | per-call `run` passed a `stateOwner` | default path of `run` |
| `B06` | concurrent run on one owner rejected | second overlapping `run` rejects with `persistent PTC does not accept concurrent runs for one state owner` | `if (this.running) throw new Error('persistent PTC does not accept concurrent runs for one state owner')` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:77` | two concurrent `run` calls sharing one `stateOwner` in `vm-script`+`scriptPersistence: true` | cleanup-pending variant one line below (`src/worker.ts:78`) |
| `B07` | timeout | result carries `error.kind = 'timeout'`, message `execution timed out during execution (Nms)`; retained message gains `; retained variables were preserved\|cleared` | `const timer = spec.timeoutMs === null ? undefined : setTimeout(() => {` + config `timeoutMs=120000` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:38`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:126` | `timeoutMs: 50` with `await new Promise(() => {})` | `timeoutMs: null` disables the timer; ceiling `maxTimeoutMs=600000` (`src/config.ts:39`) |
| `B08` | cancellation | run returns `error.kind = 'abort'`; an already-aborted signal settles without ever starting the process | `if (spec.signal?.aborted) onAbort()` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:186` | `run` with an already-aborted `signal` | provider disposal aborts every live run first (`src/index.ts:43`) |
| `B09` | output limit | result carries `error.kind = 'output-limit'` and logs truncated to fit `maxOutputBytes` | `if (!output.admit(text, logs)) {` + config `maxOutputBytes=67108864` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:40`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:147` | one `console.log` of a 70 MiB string | retained form appends `retained variables were cleared` (`src/worker.ts:103`) |
| `B10` | sandbox mode change invalidates processes | a live run is aborted with `sandbox mode changed`, and the next `run` waits for that cleanup | `if (process.sessionId !== session.id \|\| process.mode === event.data.mode) continue` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/policy-processes.ts:27` | a `sandbox/mode` session event while a retained program is mid-`await` | cross: `dsh-sandbox-policy` owns the event; registration site `src/index.ts:83` |
| `B11` | launch carrier default | argv becomes `[execPath, --max-old-space-size=512, --experimental-vm-modules, process.js, maxMessageBytes]` for `node-script`; `embedded` gets `[maxMessageBytes]` only | `const launch: LaunchConfig = config ?? { kind: 'pkg' in process ? 'embedded' : 'node-script', executable: process.execPath }` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/launch.ts:28` | source launch with no `launch` key → `node-script` on `process.execPath` | embedded adds `DSH_PTC_RUNTIME_NODE=1` and `NODE_OPTIONS` (`src/worker.ts:293`); argv built at `src/launch.ts:43` |
| `B12` | bootstrap protocol mismatch | run fails `error.kind = 'protocol'`: `bootstrap protocol mismatch; upgrade launch.bootstrapPath with the host` | `if (version !== PROGRAM_PROTOCOL_VERSION) {` (`PROGRAM_PROTOCOL_VERSION = 2`, `src/protocol.ts:6`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:312` | preinstalled `bootstrapPath` built against protocol 1 | both sides announce it: child at `src/process.ts:160` |
| `B13` | undeclared binding refused | the program's binding call rejects (`program requested an undeclared binding`), so the program fails with `exception` | `if (!this.mode.retainsState && typeof fn !== 'function') return refuse('program requested an undeclared binding')` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:334` | program calls `tools.now()` while `bindings` omits the `tools` namespace | retained mode instead reaches `binding is unavailable in this evaluation` (`src/bindings.ts:62`); concurrency/byte cap at `src/worker.ts:338` |
| `B14` | resolve defaults cwd and deadline | `spec.cwd` = policy workspace root, `spec.timeoutMs` clamped into `(0, maxTimeoutMs]` or passed through as `null`; a relative cwd makes `resolve` throw | `const cwd = request.cwd ?? sandboxPolicy.workspaceRoot` + config `timeoutMs=120000` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/config.ts:38`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:74` | `resolve({ program, bindings })` with no cwd or deadline | absolute-cwd rejection at `src/execution.ts:75`; policy default from `ctx.sandboxPolicy.resolve()` at `src/execution.ts:73` |
| `B15` | evaluator format dispatch (child) | the child builds the evaluator named by `data.programFormat`, else its own default (`function-body` from the plain entry, `repl` from `runPersistentMain`); a mismatch changes which syntax is accepted | `const format = data.programFormat ?? defaultFormat` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/process.ts:83` | host omits `programFormat` and the bootstrap is `persistent-process.js` → `repl` | table at `src/evaluators/index.ts:8`; default parameter `src/process.ts:42` |

## Selection paths

```mermaid
flowchart TD
  E1(["resolve(request) — vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/index.ts:65"])
  P0{"const cwd = request.cwd ?? sandboxPolicy.workspaceRoot<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:74"}
  P0 -- "default: no cwd" --> B14["B14 workspaceRoot cwd, deadline clamped"]
  P0 -- "caller supplies cwd" --> P0b{"if (!isAbsolute(cwd)) throw new Error(...)<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:75"}
  P0b -- "true" --> X1(["resolve rejects: cwd must be absolute"])
  P0b -- "false" --> B14
  E2(["mount provider — src/index.ts:19"]) --> P1{"case 'per-call': return {<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:134"}
  P1 -- "yes: executionMode omitted" --> B01["B01 function-body, fresh process"]
  P1 -- "no" --> P2{"case 'persistent-in-memory': return {<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:143"}
  P2 -- "yes" --> B02["B02 repl, retained per owner"]
  P2 -- "no" --> P3{"case 'vm-script': {<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:149"}
  P3 -- "yes" --> B03["B03 script, retention from scriptPersistence"]
  P3 -- "no" --> B04["B04 scriptPersistence without vm-script rejected<br/>src/config.ts:57"]
  E3(["run(spec) — src/index.ts:79"]) --> P4{"const owner = this.mode.retainsState ? spec.stateOwner : undefined<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:88"}
  P4 -- "retainsState false" --> B05["B05 own process per run; stateOwner ignored"]
  P4 -- "owner looked up" --> P5{"if (this.running) throw new Error('persistent PTC does not accept concurrent runs for one state owner')<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:77"}
  P5 -- "true" --> B06["B06 second concurrent run rejects"]
  P5 -- "false" --> W(["worker.run(spec) — src/worker.ts:87"])
```

```mermaid
flowchart TD
  E4(["program dispatched to the child — src/worker.ts:259"]) --> P6{"const timer = spec.timeoutMs === null ? undefined : setTimeout(() => {<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:126"}
  P6 -- "deadline elapsed" --> B07["B07 timeout result; retained vars preserved or cleared"]
  P6 -- "timeoutMs null or not elapsed" --> P7{"if (spec.signal?.aborted) onAbort()<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:186"}
  P7 -- "true" --> B08["B08 abort result; nothing spawned"]
  P7 -- "false" --> P8{"if (!output.admit(text, logs)) {<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:147"}
  P8 -- "cap crossed" --> B09["B09 output-limit result, logs truncated"]
  P8 -- "within cap" --> P9{"if (process.sessionId !== session.id || process.mode === event.data.mode) continue<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/policy-processes.ts:27"}
  P9 -- "same session, other mode" --> B10["B10 live run aborted: sandbox mode changed"]
  P9 -- "unaffected" --> P10{"if (version !== PROGRAM_PROTOCOL_VERSION) {<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:312"}
  P10 -- "mismatch" --> B12["B12 protocol failure: bootstrap mismatch"]
  P10 -- "match" --> P11{"const launch: LaunchConfig = config ?? { kind: 'pkg' in process ? 'embedded' : 'node-script', executable: process.execPath }<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/launch.ts:28"}
  P11 -- "launch omitted" --> B11["B11 node-script, or embedded when packaged"]
  P11 -- "launch explicit" --> P12{"if (!this.mode.retainsState && typeof fn !== 'function') return refuse('program requested an undeclared binding')<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:334"}
  P12 -- "undeclared, non-retained" --> B13["B13 binding call rejects; program fails"]
  P12 -- "declared or retained" --> P13{"const format = data.programFormat ?? defaultFormat<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/process.ts:83"}
  P13 -- "programFormat sent" --> B15["B15 evaluator chosen by programFormat"]
  P13 -- "omitted" --> B15
```

## Invariants and traps

- `programFormat`, `retainsState` and `executionInstructions` are derived once from `executionMode` at construction; changing the mode means re-mounting the plugin — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/index.ts:27`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:37`
- A retained worker snapshots its authority at creation (including a copied `additionalWritableRoots`); presenting a different `mode`/`workspaceRoot`/`sessionId` for a live owner throws `release the retained environment before changing its sandbox policy` — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:91`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:100`
- One evaluation per process at a time: the host `running` gate plus the child's `current?.active` check must both hold, or a second `run` overlaps state — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:88`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/process.ts:79`
- The output ledger counts logs **and** the final diagnostic; the extra `; retained variables were …` interruption text can itself cross the cap and force termination of an otherwise preserved environment — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:168`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/output-ledger.ts:30`
- `output-limit` always clears retained variables regardless of the `preserved` gate — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:163`
- The program environment starts empty except `PATH`, `PATHEXT`, `SYSTEMROOT`, `WINDIR`, `TEMP`, `TMP`; `ELECTRON_RUN_AS_NODE` is dropped even though it is inherited — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/environment.ts:5`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:291`
- Wire revision 2 is announced by both sides; a host/child build skew fails before any program code runs — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/protocol.ts:6`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/process.ts:160`
- Queued control writes and every inbound frame are bounded by `maxMessageBytes`; a non-`{` first byte is a protocol error, not a length-prefixed frame — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/rpc.ts:43`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/rpc.ts:62`
- Any policy other than `danger-full-access` must go through `ctx.sandbox.confine`, and a spawn/exit matching the runner rules reports `sandbox-unavailable` instead of `worker-exit` — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:287`, `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/worker.ts:373`
- `run` never fills missing inputs: unexplained `undefined` cwd/policy is a rejection, so callers must use `resolve` first — `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/execution.ts:85`

## Verify

```sh
pnpm run typecheck
pnpm vitest run packages/ptc-runtime/ptc-runtime-node/tests/execution-mode.spec.ts
pnpm vitest run packages/ptc-runtime/ptc-runtime-node/tests
```

`tests/built-lib.e2e.ts` and `tests/persistent-built.e2e.ts` exercise the published `lib/` paths and need `pnpm run build:artifacts` first; `tests/runtime.spec.ts` and `tests/host-failures.spec.ts` cover the spawn/failure surface, `tests/persistent-host.spec.ts` the retained lifecycle.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/evaluators/` | owns child-side per-format evaluation and import handling behind `createProgramEvaluator` (`src/evaluators/index.ts:21`); five evaluator modules, ~460 lines | 2 |
| `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/imports/` | owns program-world module resolution and import decisions (`src/imports/module-hooks.ts`, `src/imports/vm-modules.ts`); ~360 lines | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node`
<!-- study:end -->
