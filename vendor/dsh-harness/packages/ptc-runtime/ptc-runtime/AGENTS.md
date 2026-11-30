# ptc-runtime

<!-- study:begin -->
## Scope

The Service Definition half of the PTC execution capability seam (`ctx.ptcRuntime`). A caller imports it to get the abstract `PtcRuntime` service class it subclasses or resolves, the request/result/failure vocabulary its provider and consumers exchange, and the four portable-identifier exclusion sets every backend imports so one `bindings` list is valid on every backend. This directory ships no provider: nothing here executes a program, so every row below is either a default descriptor a caller reads off the registered service, a shape a provider must fill in, or a set member that decides whether a caller's namespace is refused.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service registration | `await ctx.plugin(MyPtcRuntime)` → `ctx.get('ptcRuntime')` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:150` |
| `resolve(request)` | `ctx.ptcRuntime.resolve({ program, bindings })` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:159` |
| `run(spec)` | `await ctx.ptcRuntime.run(spec)` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:166` |
| `release(owner)` | `await ctx.ptcRuntime.release(owner)` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:138` |
| Provider descriptors | `runtime.programFormat`, `.retainsState`, `.sandboxMode`, `.timeout`, `.executionInstructions` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:126` |
| Exported exclusion sets | `import { PORTABLE_RESERVED_WORDS, RESERVED_BINDING_GLOBALS, RESERVED_ERROR_MEMBERS, DUNDER_MEMBER } from '@deepseek-ai/dsh-ptc-runtime'` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:43` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | duplicate provider | a second plugin registering the same service name rejects with `/registered/`; disposing the providing fiber removes `ctx.get('ptcRuntime')` | `super(ctx, 'ptcRuntime')` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:150` | `ctx.plugin(StubRuntime)` twice in one `Context` | cross: `@deepseek-ai/cordis` owns the duplicate check and disposal; pinned by `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/tests/service.spec.ts:91` |
| `B02` | default program format | caller reads `programFormat === 'function-body'`, so generated instructions and examples use top-level `await`/`return`; overriding to `'repl'`/`'script'` changes the rendered SDK text | `return 'function-body'` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:126` | a provider that does not override the getter | default; cross: `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ts-types.ts:313`, gate at `.../src/ptc.ts:131` |
| `B03` | stateless default | `retainsState === false`, so the consumer's environment-reset control throws “The PTC runtime does not retain an environment” and abort feedback stays generic | `return false` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:129` | provider not overriding `retainsState` | default; cross: `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:75`, `.../src/ptc.ts:713` |
| `B04` | release no-op | `await runtime.release(owner)` resolves `undefined` without touching the owner, so a consumer may call it for every owner without checking `retainsState` | `return Promise.resolve()` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:138` | `await runtime.release({})` on a stateless provider | default; pinned by `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/tests/service.spec.ts:51` |
| `B05` | no usage instructions | `executionInstructions === ''`, so the consumer's program presentation appends nothing provider-specific | `return ''` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:141` | provider with no own guidance | default; cross: `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:755` appends it to the `run_code` description |
| `B06` | no file-policy mode | `sandboxMode === undefined` → consumer omits the sandbox field from the tool schema, skips policy resolution, prints no escalation guidance; an explicit `sandboxPolicy` is the provider's to reject | `return undefined` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:144` | provider without confinement support | default; cross: `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:117`, `.../src/ptc.ts:357`, `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:285` |
| `B07` | no timeout descriptor | `timeout === undefined` → consumer omits `timeoutMs` from the tool schema and rejects a numeric override even though the seam request type accepts one | `return undefined` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:147` | provider without a numeric budget default | default; cross: `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:113`, `.../src/ptc.ts:351` |
| `B08` | run resolves, error is a field | every program outcome arrives as a resolved `PtcRunResult`; an absent `error` means success and `value`/`logs` are the only outputs — a caller using `catch` as the failure path loses both | `error?: PtcRunFailure` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:173` | `run(resolve({ program: 'return 1', bindings: [] }))` → `{ logs: [] }` | default path of `run`; rejections are seam misuse only (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/README.md:55`) |
| `B09` | failure kind taxonomy | caller switches `result.error.kind` over eight orthogonal kinds; each renders its own message, so a timeout is never reported as an exception or an abort | `kind: 'exception' \| 'timeout' \| 'abort' \| 'worker-exit' \| 'invalid-output' \| 'output-limit' \| 'protocol' \| 'sandbox-unavailable'` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:146` | pre-aborted signal → `{ kind: 'abort', message: 'cancelled' }` | kinds documented at `.../src/types.ts:136`; pinned by `.../tests/service.spec.ts:74` |
| `B10` | sandbox fact absent | `result.sandbox` is missing for a non-confining provider, so the caller cannot report an applied mode or a denial; a confining provider adds `mode`/`denied`/`enforcement` | `sandbox?: PtcRunSandbox` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:158` | run through a provider whose `sandboxMode` is `undefined` | cross: `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:340` reads `value.sandbox?.denied` |
| `B11` | backend-owned global refused | a namespace `global` (or error-class `name`) in this set makes `run()` reject as seam misuse on every backend — “reserved binding global” — before the program starts | `'console',` (`'__dsh_main__', '__builtins__', '__name__', '__debug__',` on the next line) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:44` | `bindings: [{ global: '__dsh_main__', functions: {} }]` | cross: enforced at `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/bindings.ts:24` and `vendor/dsh-harness/packages/experimental/ptc-runtime-python/src/index.ts:126`; pinned by `.../tests/reserved.spec.ts:16` |
| `B12` | reserved error member refused | `errorClass.memberNameProperty` in this set → `run()` rejects (“binding error member property … is not usable”), so the namespace's typed rejection constructor is never created | `'name', 'message', 'stack',` (`'args', 'with_traceback', 'add_note',` on the next line) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:59` | `errorClass: { name: 'ToolsError', memberNameProperty: 'message' }` | cross: enforced at `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/bindings.ts:47`; pinned by `.../tests/reserved.spec.ts:25` |
| `B13` | dunder member refused wholesale | any `__x__` member name rejects; `__`, `____` and `_private` pass this test, so the empty-middle forms stay usable | `/^__.+__$/` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:67` | `memberNameProperty: '__init__'` | cross: enforced at `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/bindings.ts:47`; empty-middle cases pinned by `.../tests/reserved.spec.ts:38` |
| `B14` | non-portable keyword refused | a `global` or error-class `name` in the ECMAScript ∪ Python reserved union rejects even on the TypeScript backend, keeping one binding list valid on both | `'global', 'is', 'lambda',` (union opens at `.../src/index.ts:79`) | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:89` | `bindings: [{ global: 'lambda', functions: {} }]` | cross: enforced at `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/src/bindings.ts:15`; the identifier regex itself is provider-side (`.../src/bindings.ts:6`) |
| `B15` | resolve is provider-owned | the caller always receives a `PtcRunSpec` whose `cwd` and `timeoutMs` are filled in; no seam-level default exists, so a provider cannot return an unresolved spec without a type error | `abstract resolve(request: PtcRunRequest): PtcRunSpec` | `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:159` | `resolve({ program, bindings })` → `{ ...request, cwd: process.cwd(), timeoutMs: 120_000 }` | required fields at `.../src/types.ts:115` and `.../src/types.ts:117`; `tests/service.spec.ts:13` is the smallest implementation |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(MyPtcRuntime)"])
  E2(["import the four exclusion sets from '@deepseek-ai/dsh-ptc-runtime'"])
  P0{"super(ctx, 'ptcRuntime')<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:150"}
  P1{"return 'function-body'<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:126"}
  P2{"return Promise.resolve()<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:138"}
  P3{"abstract resolve(request: PtcRunRequest): PtcRunSpec<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:159"}
  P4{"error?: PtcRunFailure<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:173"}
  P5{"sandbox?: PtcRunSandbox<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:158"}
  P6{"kind: 'exception'<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:146"}
  Q1{"'global', 'is', 'lambda',<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:89"}
  Q2{"'console',<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:44"}
  Q3{"'name', 'message', 'stack',<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:59"}
  Q4{"/^__.+__$/<br/>vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/index.ts:67"}
  OK(["namespaces accepted; provider runs the program"])

  E1 --> P0
  P0 -- "already registered" --> B01["B01 duplicate provider"]
  P0 -- "name free" --> P1
  P1 -- "not overridden (format)" --> B02["B02 default program format"]
  P1 -- "not overridden (state)" --> B03["B03 stateless default"]
  P1 -- "not overridden (guidance)" --> B05["B05 no usage instructions"]
  P1 -- "not overridden (mode)" --> B06["B06 no file-policy mode"]
  P1 -- "not overridden (budget)" --> B07["B07 no timeout descriptor"]
  P0 -- "name free" --> P2
  P2 -- "not overridden" --> B04["B04 release no-op"]
  P2 -- "retained-state provider overrides" --> P3
  P3 -- "abstract, no seam default" --> B15["B15 resolve is provider-owned"]
  P3 --> P5
  P5 -- "confining provider adds mode/denied" --> B10["B10 sandbox fact absent"]
  P5 --> P4
  P4 -- "no error property" --> B08["B08 run resolves, error is a field"]
  P4 -- "error set" --> P6
  P6 -- "one of eight kinds" --> B09["B09 failure kind taxonomy"]

  E2 --> Q1
  Q1 -- "in set" --> B14["B14 non-portable keyword refused"]
  Q1 -- "not reserved" --> Q2
  Q2 -- "in set" --> B11["B11 backend-owned global refused"]
  Q2 -- "not backend-owned" --> Q3
  Q3 -- "in set" --> B12["B12 reserved error member refused"]
  Q3 -- "not an Error member" --> Q4
  Q4 -- "dunder form" --> B13["B13 dunder member refused wholesale"]
  Q4 -- "ordinary member" --> OK
```

## Invariants and traps

- `run()` must not reject for a program outcome: result, failure and sandbox facts all travel on the resolved value, so anything that throws from `run()` is a seam-misuse signal the consumer reports as a tool crash — stated at `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:152`; not enforced (the interface cannot).
- The exclusion sets are the single home for the portable-name contract: providers import them and never re-declare (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/README.md:87`). Adding a member silently starts rejecting names that deployments use today, on every backend at once — a breaking change by design (`.../src/index.ts:77`, `.../src/index.ts:29`).
- `DUNDER_MEMBER` uses `.+`, so `__` and `____` (empty middle) are not dunders and must keep passing — `.../src/index.ts:67`, cases pinned at `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/tests/reserved.spec.ts:38`. Widening it to `.*` would refuse names that are valid today.
- `PtcRunSpec` narrows `cwd` and `timeoutMs` to required (`.../src/types.ts:115`, `.../src/types.ts:117`), which is what keeps "run never supplies a missing directory or deadline choice" (`.../src/types.ts:112`) true; a provider that spreads a `PtcRunRequest` straight into `run()` fails the type check, not at runtime.
- `release(owner)` is defaulted to a no-op so callers may call it unconditionally, but `stateOwner` identity is the caller's contract: "Consumers must await runtime.release(owner) when the owner ends" (`.../src/types.ts:89`) — not enforced anywhere in this package.
- `src/types.ts` must stay type-only: the exclusion sets are runtime values and live in `index.ts` (`vendor/dsh-harness/packages/ptc-runtime/ptc-runtime/src/types.ts:3`); importing a value from `types.ts` breaks that file's purpose with no gate here to catch it.
- `language` and `isolation` are free-form lowercase descriptors, not enums (`.../src/index.ts:115`, `.../src/index.ts:123`): a consumer that switches on them fails loud on an unknown value, and neither is authority or confinement proof.

## Verify

```
pnpm exec vitest run packages/ptc-runtime/ptc-runtime/tests
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The providers that enforce the exclusion sets and implement `resolve`/`run` are sibling units, not children: `vendor/dsh-harness/packages/ptc-runtime/ptc-runtime-node/` and `vendor/dsh-harness/packages/experimental/ptc-runtime-python/`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/ptc-runtime/ptc-runtime`
<!-- study:end -->
