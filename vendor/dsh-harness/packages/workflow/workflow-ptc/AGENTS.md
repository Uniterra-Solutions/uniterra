# @deepseek-ai/dsh-workflow-ptc

<!-- study:begin -->
## Scope

This package is the workflow engine that runs a caller-supplied JavaScript script body inside a fresh, sandboxed Node PTC process and returns one JSON result. A caller gets: synchronous admission errors for a request that cannot begin (`META_INVALID`, `SCRIPT_PARSE`, `INVALID_ARGUMENT`, `AGENT_START`), a `WorkflowRun` whose `result` never rejects and whose terminal `stopReason` is `completed`, `error` or `cancelled`, `workflow/*` events for narration and child lifecycle, and child agents owned by the run rather than by the parent. The script keeps the `agent()`, `parallel()`, `pipeline()`, `phase()` and `log()` hooks; the engine's job is deciding what a script's request may do and turning the script's world into lossless JSON at every process boundary.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `PtcWorkflowEngine` (default export) | `- name: '@deepseek-ai/dsh-workflow-ptc'` row in a cordis composition | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:192` |
| engine `start(request)` | a consumer (e.g. `dsh-tool-workflow`) calls `engine.start({ meta, script, args, parent, signal })` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:134` |
| `WorkflowRun` handle | `run.result` / `run.cancel(reason)` / `run.dispose()` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:151` |
| `workflow/*` events | `ctx.on('workflow/start' \| 'workflow/phase' \| 'workflow/log' \| 'workflow/agent-start' \| 'workflow/agent-end' \| 'workflow/end')` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:177` |
| `validateMeta` (named export) | `import { validateMeta } from '@deepseek-ai/dsh-workflow-ptc'` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:76` |
| `materializeFromRealm` / `MaterializeError` (named exports) | `import { materializeFromRealm, MaterializeError } from '@deepseek-ai/dsh-workflow-ptc'` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/realm.ts:62` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid meta | `start()` throws `WorkflowError('META_INVALID')` listing every violation; no run, no `workflow/start` | `meta === undefined` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:78` | `meta: { name: 'x' }` → `invalid meta: meta.description must be a non-empty string` | violations collected at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:55`, unknown fields named at `:21`; **default**: valid meta returns a normalized copy built from validated fields (`:56-63`), never the caller's object |
| `B02` | body is not a plain script | `start()` throws `SCRIPT_PARSE` naming the meta statement; no run | `META_STATEMENT.test(body)` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:56` | body beginning `export const meta = { name: 'x' }` | any other compile failure gets the same code with `workflow script does not parse:` from `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:63`; the run's id is minted only after both admission gates (`:139`) |
| `B03` | provider route unresolved | `start()` throws `AGENT_START`; no run | `ctx.subagents.getProvider(provider) === undefined` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:76` | config `provider: 'nope'` and no `subagentProvider` override | `const provider = override ?? configured` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:69`) — the request override wins over config; blank or untrimmed route is `INVALID_ARGUMENT` at `:70` |
| `B04` | per-run agent cap above ceiling | `start()` throws `INVALID_ARGUMENT`; no run | `requested > ceiling` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:88` | `maxTotalAgents: 5000` against the default ceiling `1000` | unset keeps the ceiling (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:84`); config default `maxTotalAgents` `1000` (`:109`); non-integer or `< 1` rejects at `:85`; an override can only lower |
| `B05` | concurrency auto-resolution | `agent()` concurrency becomes `min(16, max(1, cores - 2))` instead of a configured number | `this.config.maxConcurrentAgents === 0` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:142` | `maxConcurrentAgents` unset (default `0`, `:108`) on an 8-core host → 6 slots | slots gate child starts FIFO at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:144`; `agentsStarted` counts attempts, not slots |
| `B06` | non-TypeScript PTC runtime | plugin construction throws, so the composition fails to load and every workflow caller in that profile is unavailable | `ctx.ptcRuntime.language !== 'typescript'` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:118` | mount this row next to a Python PTC provider | load-time guard, not a per-request branch |
| `B07` | `args` handed to the script | `args` becomes a structured-cloned VM global (`undefined` when absent); later caller mutation is invisible to the run | `request.args !== undefined` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:152` | `args: { files: ['a'] }` → the script reads `args.files` | cloned again as JSON on the way to the guest at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:180` |
| `B08` | file policy not enforceable | the run ends `stopReason: 'error'` with `workflow runtime cannot enforce the {mode} file policy`; nothing executes | `this.runtime.sandboxMode === undefined && this.policy.mode !== 'danger-full-access'` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:285` | `workspace-write` session under a PTC provider without a sandbox mode | policy snapshot taken at start from `ctx.sandboxPolicy.resolve({ session: request.parent.session })` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:167`); `danger-full-access` is the accepted other side |
| `B09` | cancellation wins | `result` resolves `stopReason: 'cancelled'` with `workflow run cancelled: {reason}`; the first reason wins, and cancellation beats an execution error from the same settle | `this.cancelReason !== undefined` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:301` | `run.cancel('user stop')`, then the PTC process fails → `cancelled`, not `error` | first-request-wins guard at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:152`; an already-aborted `signal` cancels at construction (`:140`); the non-cancelled error arm adds the PTC kind at `:302`; `workflow/end` carries `stopReason`/`error`/`agentsStarted` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:181`) |
| `B10` | default: script value is the result | `result` resolves `stopReason: 'completed'` with the script's returned value (`null` when it returned nothing); a value that is not lossless JSON instead fails `RESULT_UNSERIALIZABLE` | `else result = workflowResult(outcome.value)` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:303` | `return { ok: true }` → `result.value` is `{ ok: true }` | **default**; `raw === undefined` maps to `null` at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:109`; non-JSON return throws `RESULT_UNSERIALIZABLE` at `:134`; guest result re-validated at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:95` |
| `B11` | child stop reason decides | a `completed` child yields its concatenated text blocks, or the structured value when a schema was passed; any other stop reason yields `null` plus `agent-end` with `outcome: 'failed'` | `result.stopReason === 'completed'` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:207` | child cancelled by its own provider → `await agent('x')` is `null` | schema path returns `result.structured`, and a completed run without it also yields `null` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:211`); a rejected child result is fatal `AGENT_RESULT` at `:205` |
| `B12` | combinator item discipline | a non-fatal throw drops only that item to `null`; a `WorkflowError` with `fatal` kills the whole script | `isFatalWorkflowError(error)` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:304` | a stage throwing `new Error('boom')` → that item `null`; `agent()` over the total cap → the script fails | `pipeline()` repeats it per stage chain at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:336`; cross: `vendor/dsh-harness/packages/workflow/workflow` owns `isFatalWorkflowError` and the `fatal` flag (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:146`) |
| `B13` | total agent cap | the offending `agent()` throws `AGENT_CAP`, which is fatal, so the workflow fails; `agentsStarted` reports the count reached | `this.started >= this.limits.maxTotalAgents` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:168` | a loop calling `agent()` 1000 times with the default cap | the counter increments after the cap check and before the slot wait (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:174`); the per-call item cap is `ITEM_CAP` at `:343` |
| `B14` | `agent()` option gate | an option outside `label`/`phase`/`schema`/`provider`/`model` rejects fatally: `UNSUPPORTED_OPTION` for deferred or unknown keys, `INVALID_ARGUMENT` for a non-string, `UNSUPPORTED_SCHEMA` for a schema outside the object-root subset | `DEFERRED_AGENT_OPTIONS.has(key)` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:254` | `agent('x', { effort: 'high' })` → ``agent() option "effort" is deferred`` | unknown keys at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:257`, non-string fields at `:260`, schema subset at `:272` (`{ type: 'string' }` rejects on the object-root rule); an empty prompt rejects at `:164` |
| `B15` | `materializeFromRealm` rejects non-JSON | a plain JSON copy is returned; anything JSON cannot round-trip throws `MaterializeError` naming the offending path | `!hasPlainPrototype(value)` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/realm.ts:127` | `materializeFromRealm(new Date())` → `value: only plain objects and arrays are JSON data (exotic prototype)` | **default**: root `undefined` passes through unchanged (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/realm.ts:63`); siblings: non-finite `:80`, bigint `:84`, function `:86`, symbol `:88`, nested `undefined` `:90`, cycle `:96`, sparse array `:109`, non-index array property `:117`, symbol key `:120` |

Excluded, because …

- the three-way `programFormat` wrapper dispatch (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:288-299`): all three wrappers run the identical `PROGRAM` text, so a script cannot observe which one was chosen.
- the FIFO concurrency queue internals (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:144-153`): ordering only; no field reports a queue position (`B13` counts attempts).
- progress batch coalescing (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/guest.ts:21-33`): one batch in flight; event order and content are unchanged.
- duplicate/unknown `agent-end` suppression (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:272`): unreachable through the hook sequence, which emits one end per start.
- child-dispose failure logging (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:249`): logging only, swallowed so settlement cannot be blocked.
- `renderThrown`'s catch-all (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/realm.ts:31`): total-ization for the never-reject contract; it only substitutes `[unrenderable thrown value]` as error text.
- `hasPlainPrototype`'s chain walk (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/realm.ts:44`): same `MaterializeError` family as `B15`.

## Selection paths

```mermaid
flowchart TD
  L1(["plugin construct — vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:116"])
  P0{"ctx.ptcRuntime.language !== 'typescript'<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:118"}
  B06["B06 plugin refuses to load"]
  E1(["start(request) — vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:134"])
  P1{"meta === undefined<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:78"}
  B01["B01 META_INVALID"]
  P2{"META_STATEMENT.test(body)<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:56"}
  B02["B02 SCRIPT_PARSE"]
  P3{"ctx.subagents.getProvider(provider) === undefined<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:76"}
  B03["B03 AGENT_START"]
  P4{"requested > ceiling<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:88"}
  B04["B04 INVALID_ARGUMENT"]
  P5{"this.config.maxConcurrentAgents === 0<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:142"}
  B05["B05 concurrency from cores"]
  P6{"request.args !== undefined<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:152"}
  B07["B07 args cloned into the VM"]
  RUN(["run published — vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:177"])
  L1 --> P0
  P0 -- "yes" --> B06
  P0 -- "no" --> E1
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "auto-resolve" --> B05
  P5 -- "explicit" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> RUN
```

```mermaid
flowchart TD
  R1(["run drive() — vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:280"])
  P8{"this.runtime.sandboxMode === undefined && this.policy.mode !== 'danger-full-access'<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:285"}
  B08["B08 policy unenforceable"]
  P9{"this.cancelReason !== undefined<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:301"}
  B09["B09 cancelled"]
  P10{"else result = workflowResult(outcome.value)<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:303"}
  B10["B10 script value is the result"]
  S1(["script body runs — vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:107"])
  P11{"result.stopReason === 'completed'<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:207"}
  B11["B11 child result shape"]
  OK1(["text blocks or structured value"])
  P12{"isFatalWorkflowError(error)<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:304"}
  B12["B12 whole script fails"]
  OK2(["item becomes null"])
  P13{"this.started >= this.limits.maxTotalAgents<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:168"}
  B13["B13 AGENT_CAP"]
  OK3(["agent() attempts a child"])
  P14{"DEFERRED_AGENT_OPTIONS.has(key)<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:254"}
  B14["B14 option rejected"]
  OK4(["options accepted"])
  P15{"!hasPlainPrototype(value)<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/realm.ts:127"}
  B15["B15 MaterializeError"]
  OK5(["plain JSON copy"])
  R1 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P10
  P10 -- "value arm" --> B10
  R1 --> S1
  S1 --> P11
  P11 -- "yes" --> OK1
  P11 -- "no" --> B11
  S1 --> P12
  P12 -- "fatal" --> B12
  P12 -- "ordinary" --> OK2
  S1 --> P13
  P13 -- "at cap" --> B13
  P13 -- "below cap" --> OK3
  S1 --> P14
  P14 -- "deferred key" --> B14
  P14 -- "supported key" --> OK4
  S1 --> P15
  P15 -- "exotic value" --> B15
  P15 -- "plain value" --> OK5
```

## Invariants and traps

- `start()` throws only before a run exists. Once `PtcWorkflowRun` is constructed, every failure resolves through `result.stopReason`; `drive()` catches all of it and `this.result = Promise.resolve().then(() => this.drive())` makes `result` a never-rejecting promise — enforced at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:144`. A throw moved into that deferred body silently becomes an `error` result instead of an admission failure.
- Cancellation is first-request-wins and is re-checked at settle (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:152`, `:301`), and `terminal` is set in `finally` (`:310`). A cancel that arrives after settlement cannot flip an already-decided result.
- One Activation's disposal is shared: `record.disposal ??=` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:248`) is the single disposer for cancel, settlement and the guest's `disposeChild`; disposal must stay idempotent or cleanup paths race.
- Each live agent is paired with exactly one `agent-end`: `endAgent` deletes before observing (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:272`) and a settling run closes every remaining live agent as `cancelled` (`:318`). An `agent-end` for an unknown `seq` is dropped, not forwarded.
- `begin` returns `json(this.init)` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:180`), so init crosses to the guest as JSON on top of the `structuredClone` at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:152`: `args` must survive both, and the script never aliases the caller's object.
- Script function globals are frozen (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:97`), so assigning to `agent`/`parallel`/`pipeline`/`phase`/`log` is silently ignored in the sloppy-mode wrapper; `args` is a plain data property and is overwritable.
- `timeoutMs: null` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:297`) means no overall deadline: only `syncTimeoutMs` bounds the initial synchronous slice (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:107`, default `5000` at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:111`) and cancellation is the only stop for an awaited script.
- The sandbox policy and the working directory are captured at start (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:167`, `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:142`), so a parent that later moves directory does not move the run or its children.
- `WorkflowError.fatal` is the only bit the combinators read (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:304`, `:336`); any ordinary `Error` becomes a `null` item. Fatality is host-realm `instanceof`, so a script-built error object cannot forge it.
- `started` increments after the cap check but before the slot wait (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:174`), so `agentsStarted` counts attempted starts — including ones still queued for a slot or later failing — never completed children.
- `src/guest-source.ts` is generated: change `src/guest.ts`/`src/runtime.ts` and run `pnpm run gen-workflow-guest`; `pnpm run verify-workflow-guest` fails when it is stale (`vendor/dsh-harness/scripts/gen-workflow-guest.ts:63`).
- A `progress()` delivery failure is not thrown at the script: it is recorded and replaces the run result after the script settles (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/guest.ts:69`), keeping the host's progress stream authoritative over the returned value.

## Verify

```
pnpm exec vitest run packages/workflow/workflow-ptc/tests
pnpm run verify-workflow-guest          # guest-source.ts freshness
pnpm run test:e2e -- packages/workflow/workflow-ptc/tests/built-runtime.e2e.ts   # needs DEEPSEEK_API_KEY
pnpm run typecheck
```

`pnpm run test:coverage` is the CI gate and enforces per-file 100% coverage on `packages/*/*/src`.

## Nested package roots

None — this directory is a leaf. `locale/` holds eight UI catalogs with no entry point, and `tests/` is the package's own suite, not a unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/workflow/workflow-ptc`
<!-- study:end -->
