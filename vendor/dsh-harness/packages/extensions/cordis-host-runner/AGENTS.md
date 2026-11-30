# cordis-host-runner

<!-- study:begin -->
## Scope

The Host half of model-mounted dual-half packages: it owns the process-local registry of immutable Package definitions, the `node:vm` realm a Host half is evaluated in, the fiber lifecycle of that Host half, the `harness.handle` invoke table a browser half calls into, and the `ctx.cordisInspect` provider registry two read-only model tools query. Callers get three things: a receipt/refusal for `define`, `run`, `stop`, `undefine`, `runHostHalf`, `getClientCode`, `resolveRequestRun`, `settleUserRun` and `invoke`; four forwarded events (`cordis/request-run`, `cordis/request-run-resolved`, `cordis/dynamic-package`, `cordis/dynamic-retract`); and steered or injected user messages in the owning Session when an activation, render, guard, or Host handler fails. Nothing is durable: a restart clears every definition, and a Client-bearing Package suspends until a page answers or the asking turn is cancelled.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Export default service `DynamicCordisRunnerService` (`ctx.dynamicCordisRunner`, `inject = ['tools']`) | Loader mount; config `vmTimeoutMs=5000`, `clientInspectTimeoutMs=10000` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:141` |
| `define` | `dynamicCordisRunner.define({ sessionId, plugin, name, purpose, code })` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:169` |
| `run` | `dynamicCordisRunner.run(agent, pluginId, packageId, mode, signal?)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:266` |
| Remote `runHostHalf` | `ctx.remote.dynamicCordisRunner.runHostHalf(agent, pluginId, packageId, mode, requestId, approveFutureVersions)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:343` |
| Remote `getClientCode` | `ctx.remote.dynamicCordisRunner.getClientCode(agent, pluginId, pluginRunId)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:402` |
| Remote `resolveRequestRun` | `ctx.remote.dynamicCordisRunner.resolveRequestRun(requestId, resolution)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:431` |
| Remote `invoke` | `ctx.remote.dynamicCordisRunner.invoke(pluginId, pluginRunId, method, args)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:760` |
| Remote `stop` / `undefine` (agent-scoped) | `dynamicCordisRunner.stop(agent, pluginId)` / `.undefine(agent, pluginId)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:474` |
| Export `CordisInspectRegistryService` (`ctx.cordisInspect`) `query` | `ctx.cordisInspect.query(platform, providerId, methodName, input, agent, signal)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:119` |
| Export `CordisInspectRegistryService` `register` | `ctx.cordisInspect.register({ manifest, query })` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:72` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | define refuses unparseable half | `define` throws `dynamic package \`code.host\` failed to parse:` plus the vm caret prelude and a TypeScript-removal or bracket hint; no Plugin and no Package is minted | `request.code.host !== undefined` → `precheckCode(request.code.host, 'code.host')` (same for `code.client`) | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:177` | `code.host: "return { apply(ctx) { "` (unbalanced) | compile-only gate, nothing runs (`vendor/dsh-harness/packages/extensions/cordis-host-runner/src/sandbox.ts:189`); a `new Function` `EvalError` under a no-`unsafe-eval` CSP propagates unwrapped |
| `B02` | define targets a new vs existing Plugin | receipt carries a freshly minted `<prefix>-<n>` Plugin ID, or the ID of the Plugin named in the request; a Plugin owned by another Session throws `no dynamic plugin "…" in this process` | `request.plugin.kind === 'new'` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:181` | `plugin: { kind: 'new', idPrefix: 'chart' }` → `chart-1` | default is the `existing` arm, whose ownership test is `found.sessionId !== request.sessionId` (`…/src/index.ts:197`); `idPrefix` must match `/^[a-z]{3,6}$/` (`…/src/index.ts:183`) |
| `B03` | run refuses an invalid mode for the target version | `{ ok: false, reason: 'invalid-mode', message }` — either "has no successful version yet; start … with mode \"run\"" or "is already current; use mode \"run\"" | `mode === 'update' && (current === undefined \|\| current === packageId)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:801` | first `run` of `pkg-1` with `mode: 'update'` | the mirror arm `mode === 'run' && current !== undefined && current !== packageId` refuses with "use mode \"update\"" (`…/src/index.ts:813`); both are checked inside `resolvePlan` before any registry mutation |
| `B04` | run cancelled before activation | `{ ok: false, reason: 'cancelled', message }`, no attempt, no event, `latestRun` untouched | `signal?.aborted === true` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:275` | tool turn aborted while `run` is being prepared | a *suspended* approval has no timeout: cancellation is the only exit, and `run` has already returned `awaiting-approval` by then |
| `B05` | run refuses while a transition is in flight | `{ ok: false, reason: 'transition-in-flight', message }` | `this.registry.pendingRequestFor(pluginId) !== undefined` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:282` | second `run` for `chart-1` while its first approval is unanswered | the same refusal for a host half still starting comes from `this.starting.has(pluginId)` inside `resolvePlan` (`…/src/index.ts:823`), which `runHostHalf(null)` bypasses via `allowActiveAttach` |
| `B06` | run commits a Host-only Package immediately | `{ ok: true, status: 'running', currentPackageId, pluginRunId }`, `cordis/dynamic-package` emitted, no approval, no page needed | `plan.definition.clientCode === undefined` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:288` | `define` with only `code.host`, then `run(..., 'run')` | default of `run`; on Host failure the same call returns `{ ok: false, reason: 'host-half-failed', … }` (`…/src/index.ts:292`) |
| `B07` | run suspends a Client-bearing Package for approval | returns `{ ok: true, status: 'awaiting-approval', nextPackageId, … }` and emits `cordis/request-run`; a pre-authorized Package returns `status: 'starting'` and still emits the event | `!plan.plugin.clientVersionUpdatesApproved` and `!plan.plugin.approvedClientPackages.has(packageId)` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:296` | `define` with `code.client` (or both halves), first `run` in the Plugin's life | reachable only through the `clientCode !== undefined` arm (`…/src/index.ts:288`); the event carries metadata only, never code or `inject` (`…/src/index.ts:309`); `awaiting-approval` has no deadline |
| `B08` | runHostHalf refuses a request token that does not authorize this triple | `{ ok: false, message: 'run request "…" does not authorize <plugin>/<package>' }`, Host half not started; a token whose run is no longer latest returns the "no longer identifies the latest run" message instead | `pending === undefined \|\| pending.pluginId !== pluginId \|\| pending.packageId !== packageId \|\| pending.mode !== mode` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:356` | a stale page answering `approval-1` after the user started another version | the latest-run/status test is the next guard (`…/src/index.ts:361`); approving consumes the token only at `plan.plugin.approvedClientPackages.add(packageId)` (`…/src/index.ts:367`) |
| `B09` | runHostHalf attaches an already-active run (panel path) | `{ ok: true, startedHere: false, waitingFor }` and the live run is left alone; otherwise a fresh attempt is minted and `startedHere: true` | `plan.plugin.run?.packageId === packageId` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:373` | panel "open" on a Plugin whose Package is already running | default of `runHostHalf` when `requestId === null`; the attach also requires `plan.plugin.latestRun?.pluginRunId === plan.plugin.run.pluginRunId`, else a new attempt is created (`…/src/index.ts:377`); a pending request for the Plugin refuses the panel path (`…/src/index.ts:372`) |
| `B10` | Host-half start failure is a typed failure, not a half-mounted plugin | `run`/`runHostHalf` returns `{ ok: false, message, stack? }` (wrapped as `reason: 'host-half-failed'` on `run`), handlers registered by the failed half are disposed, `run.fiber` is never set, `plugin.currentPackageId` unchanged | `failure !== undefined` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:873` | a Host half returning a plain object with no `apply` | the failure is produced by the plugin-shape check (`…/src/index.ts:919`) or by the throw from `startHostHalf`, which disposes the fiber before rethrowing and rewrites `already registered` into the stop-then-replace recipe (`…/src/lifecycle.ts:36`) |
| `B11` | getClientCode refuses any run but the exact active one | throws `… is not running activation "…"` (or `package "…" has no Client half`); on success returns `{ code, name, pluginId, packageId, pluginRunId }` for that activation | `run === undefined \|\| run.pluginRunId !== pluginRunId` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:410` | a page that reloaded and asks again with the previous `run-1` | the Client half is served from the Package the *active* run names, never from `currentPackageId` (`…/src/index.ts:413`); ownership is checked first, so another Session gets the `plugin-missing` message |
| `B12` | resolveRequestRun settles a request once, first answer wins | second and later answers get `{ accepted: false }`; a success naming a run that is no longer active also gets `{ accepted: false }` and leaves the request answerable; the settling answer gets `{ accepted: true }` | `pending === undefined` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:436` | two pages both answering `approval-1` | claim deletes the pending entry (`vendor/dsh-harness/packages/extensions/cordis-host-runner/src/registry.ts:251`); the stale-success refusal is `resolution.ok && plugin?.run?.pluginRunId !== resolution.pluginRunId` (`…/src/index.ts:438`) and the browser half does not read the ack |
| `B13` | invoke refuses a method the active run never registered | `{ ok: false, code: 'method-not-found', message }`; no handler runs | `handler === undefined` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:775` | `host.call('draw')` on a run that registered only `read` | sibling codes from the same cascade: `plugin-not-running` when there is no run (`…/src/index.ts:767`), `stale-run` when the ID differs (`…/src/index.ts:771`), `handler-error` when the handler throws — the last one also steers the owning Session with a user message (`…/src/index.ts:783`); a non-JSON handler return fails inside `normalizeHandler`'s clone (`…/src/guard.ts:615`) |
| `B14` | a Plugin owned by another Session is absent | every agent-scoped verb reports it as missing — `{ ok: false, reason: 'plugin-missing' }` for `run`/`stop`/`undefine`/`settleUserRun`, a thrown `no dynamic plugin "…" in this process` for `getClientCode`/`inspectPlugin`/`inspectPackage`, `undefined` for `reference`, and an empty row set for `snapshot`/`listPlugins` | `plugin?.sessionId === agent.id` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:1250` | Session A calls `getClientCode` for a `chart-1` defined by Session B | default of every agent-scoped verb; `inventory()` is the exception — frame-wide, agent-agnostic (`…/src/index.ts:543`); `stop` additionally returns `reason: 'not-running'` when there is neither a run nor a pending request (`…/src/index.ts:478`) |
| `B15` | inspect query dispatch: hosted in-process vs round trip to a page | Host providers run inline and return the output-schema-validated JSON; Client providers emit `cordis/inspect-query` and wait for the first page answer, then reject with the first retained diagnostic or the timeout message | `platform === 'host'` | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:127` | `query('client', 'ui', 'listSlots', undefined, agent, signal)` with no page open | the Client arm fails fast when Gateway reports no live Client (`vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:185`), and hangs otherwise until `clientInspectTimeoutMs` (`…/src/inspect-registry.ts:218`); `resolveInspectQuery` answers `{ accepted: false }` for a foreign Session or any failure (`…/src/inspect-registry.ts:153`) |

## Selection paths

```mermaid
flowchart TD
  E1(["define({ sessionId, plugin, name, purpose, code })"]) --> P1{"`request.code.host !== undefined`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:177"}
  P1 -- "SyntaxError" --> B01["B01 define refuses unparseable half"]
  P1 -- "parses" --> P2{"`request.plugin.kind === 'new'`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:181"}
  P2 -- "new or existing arm" --> B02["B02 define targets a new vs existing Plugin"]

  E2(["run(agent, pluginId, packageId, mode, signal?)"]) --> P3{"`plugin?.sessionId === agent.id`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:1250"}
  P3 -- "no" --> B14["B14 a Plugin owned by another Session is absent"]
  P3 -- "yes" --> P4{"`mode === 'update' && (current === undefined || current === packageId)`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:801"}
  P4 -- "yes" --> B03["B03 run refuses an invalid mode for the target version"]
  P4 -- "no" --> P5{"`signal?.aborted === true`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:275"}
  P5 -- "yes" --> B04["B04 run cancelled before activation"]
  P5 -- "no" --> P6{"`this.registry.pendingRequestFor(pluginId) !== undefined`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:282"}
  P6 -- "yes" --> B05["B05 run refuses while a transition is in flight"]
  P6 -- "no" --> P7{"`plan.definition.clientCode === undefined`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:288"}
  P7 -- "yes, no Client half" --> B06["B06 run commits a Host-only Package immediately"]
  P7 -- "no, Client half exists" --> P8{"`!plan.plugin.clientVersionUpdatesApproved`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:296"}
  P8 -- "approval required or already authorized" --> B07["B07 run suspends a Client-bearing Package for approval"]

  E3(["runHostHalf(..., requestId, approveFutureVersions)"]) --> P9{"`pending === undefined || pending.pluginId !== pluginId || pending.packageId !== packageId || pending.mode !== mode`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:356"}
  P9 -- "mismatch" --> B08["B08 runHostHalf refuses a request token that does not authorize this triple"]
  P9 -- "token authorizes" --> P10{"`plan.plugin.run?.packageId === packageId`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:373"}
  P10 -- "attach the live run" --> B09["B09 runHostHalf attaches an already-active run (panel path)"]
  P10 -- "fresh attempt" --> P11{"`failure !== undefined`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:873"}
  P11 -- "yes" --> B10["B10 Host-half start failure is a typed failure, not a half-mounted plugin"]

  E4(["getClientCode(agent, pluginId, pluginRunId)"]) --> P12{"`run === undefined || run.pluginRunId !== pluginRunId`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:410"}
  P12 -- "either arm" --> B11["B11 getClientCode refuses any run but the exact active one"]

  E5(["resolveRequestRun(requestId, resolution)"]) --> P13{"`pending === undefined`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:436"}
  P13 -- "unknown, or the second answer" --> B12["B12 resolveRequestRun settles a request once, first answer wins"]

  E6(["invoke(pluginId, pluginRunId, method, args)"]) --> P14{"`handler === undefined`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:775"}
  P14 -- "either arm" --> B13["B13 invoke refuses a method the active run never registered"]

  E7(["cordisInspect.query(platform, providerId, methodName, input, agent, signal)"]) --> P15{"`platform === 'host'`<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:127"}
  P15 -- "host or client" --> B15["B15 inspect query dispatch: hosted in-process vs round trip to a page"]

  E8(["stop(agent, pluginId) / undefine(agent, pluginId)"]) --> P3
```

## Invariants and traps

- `plugin.run` is replaced only after the Host half's fiber settled, so a mid-start `invoke` sees the previous run or none — `plugin.run = run` happens after `startHost`, `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:875`.
- Retract order is observable: `delete plugin.run` first, then handler disposers, then `await fiber.dispose()`, then the `cordis/dynamic-retract` event — a concurrent `invoke` during teardown gets `plugin-not-running`, not `handler-error` (`vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:1238`).
- Handlers registered by a Host half that then fails to start are spliced and disposed; leaving them would let a failed activation answer `invoke` — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:931`.
- One Host half is in flight per Plugin: `this.starting` holds the promise and `finally` deletes it, so two concurrent `runHostHalf` calls share one activation — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:835`.
- An approval request is single-claim: `claimRequest` deletes on read, so "first answer wins" is enforced by the map, not by the callers — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/registry.ts:251`.
- `vmTimeoutMs` bounds only the synchronous portion of evaluation (`timeout: vmTimeoutMs` on the `runInContext` call); an async Host-half body escapes it. Not enforced — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/sandbox.ts:231`.
- A suspended approval has no timeout at all: `run` returns `awaiting-approval` and only a page verdict or the caller's `AbortSignal` ends it. Not enforced — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:321`.
- A tool reaches the registry only through `harness.defineTool`'s symbol marker; `harness.registerTool` on a hand-built object throws `dynamic tool registration must use a tool returned by harness.defineTool(...)` — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/guard.ts:496`.
- The sandbox `ctx` façade is read-only and serves only declared services: an undeclared service read throws the "Declare it: inject: [...]" teaching error, and `set` always throws — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/guard.ts:740`.
- No service may hand sandboxed code a `Context`; a returned `Context` (also through a resolved Promise) fails loud — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/guard.ts:670`.
- Declared services are read from `ctx.fiber.inject` *before* `apply` runs, so a Host half cannot widen its own reach at runtime — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/guard.ts:710`.
- Every message this unit sends the model carries `source: { kind: 'cordis-host-runner' }` via the merge-declared `MessageSourceMap`, which is what makes it reconstructable from the session log — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:12`.
- A runtime failure steers the model at most once per `(platform, phase, message)` key per activation — `run.reportedRuntimeErrors` — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/index.ts:1140`.
- Client inspect queries keep only the first failure diagnostic and let a later valid page answer win; the manifest is frozen at sync time — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:156`.
- The sandbox is not containment: host-realm helper functions remain an escape route, and the vm shares no birth realm but does share the process. Not enforced — `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/sandbox.ts:7`.

## Verify

```
pnpm run typecheck
pnpm exec vitest run packages/extensions/cordis-host-runner/tests
pnpm run test:coverage      # per-file 100% gate over packages/*/*/src, this unit included
```

Suite-to-concern map: `tests/runner.spec.ts` (define/run/stop/invoke lifecycle), `tests/versioning.spec.ts` (mode and `currentPackageId`/`nextPackageId`), `tests/sandbox.spec.ts` + `tests/sandbox-context.spec.ts` (vm realm, guards, ctx façade), `tests/inspect-registry.spec.ts` (host/client dispatch, timeout), `tests/composition.spec.ts` (real loader composition). No command above was run by this study; the tree is read-only.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/inspect-registry.ts`, `src/guard.ts`, `src/sandbox.ts`, `src/lifecycle.ts` and `src/registry.ts` are modules of this package, not separate units.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/extensions/cordis-host-runner`
<!-- study:end -->
