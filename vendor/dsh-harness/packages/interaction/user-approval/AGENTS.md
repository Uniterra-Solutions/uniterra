# @deepseek-ai/dsh-user-approval

<!-- study:begin -->
## Scope

The `ctx.approval` capability seam: a caller hands it a pending permission question (agent, tool, optional call id/reason, abort signal) and gets back one closed outcome — `allowed-once`, `rejected`, `cancelled`, or `unavailable` — after the question has been dispatched to composed `approval/request` waterfall answerers, gated by the session's `ask`/`never` policy, raced against the caller's signal, and recorded as an `approval/asked` + `approval/decided` audit pair on the requesting session. It also owns the durable policy write path, the projected policy/turn state that gates asks, and the model-facing `approval:policy` runtime-context statement. It never prompts a human itself and fails closed when no answerer is composed.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service method `request` | `await ctx.approval.request({ agent, toolName, callId?, reason?, signal? })` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:242` |
| exported service method `setPolicy` | `ctx.approval.setPolicy(agent, 'never')` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:211` |
| named export `setApprovalPolicy` | `setApprovalPolicy(session, 'ask')` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:117` |
| exported service method `overrideOf` | `ctx.approval.overrideOf(session)` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:279` |
| waterfall event `approval/request` (answerer side) | `ctx.on('approval/request', (req, next) => …)` | `vendor/dsh-harness/packages/interaction/user-approval/src/types.ts:87` |
| plugin config `policy` | `config: { policy: 'ask' \| 'never' }` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:171` |
| system-prompt contribution `approval:policy` | contributed via `scope.systemPrompt.context({ name: 'approval:policy', … })` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:190` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | idle / between-turn ask | `request()` rejects; **zero** session events appended (no audit pair) | `if (!this.approvalStateOf(session).turnOpen)` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:244` | ask before any `turn/start`, or after `turn/end` | `turnOpen` is projected, never replayed on demand; the flag itself is set by the `turn/start` and `turn/end` arms at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:101-104` |
| `B02` | already-aborted signal | resolves `'cancelled'`; no answerer is ever consulted, but the audit pair is still written | `if (signal?.aborted) return 'cancelled'` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:295` | `request({ agent, toolName: 'bash', signal: AbortSignal.abort() })` | fires before the policy gate, so `never` + aborted signal still reports `cancelled` |
| `B03` | `never` policy | resolves `'rejected'` deterministically, before any dispatch | `if (this.effectivePolicy(session) === 'never') return 'rejected'` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:301` | config `policy: 'never'`, or a session override set by `setApprovalPolicy` | enforcement is in this method, not a listener; a `prepend: true` answerer cannot bypass it |
| `B04` | no terminal answerer | resolves `'unavailable'` (fail closed); audit pair written with `unavailable` | `if (!callback) return inner()` | `vendor/dsh-harness/vendor/cordis/src/events.ts:251` | no `approval/request` listener, or every listener calls `next()` | cross: callback-chain predicate lives in cordis; the local `inner` is the `'unavailable'` terminal at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:309` |
| `B05` | verdict vocabulary gate | an in-vocabulary verdict is returned unchanged (`allowed-once` is one-shot, re-asked next call); anything else becomes `'unavailable'` | `OUTCOMES.includes(outcome)` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:314` | listener `async () => 'allowed-once'` → resolves `allowed-once`; next ask dispatches again | default of the dispatch path; the closed vocabulary is `OUTCOMES` at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:56` |
| `B06` | throwing answerer | resolves `'unavailable'`; the caller's tool call is not failed open | `() => 'unavailable',` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:317` | listener `() => { throw new Error('boom') }`, synchronous | containment covers sync throws only because dispatch enters via `Promise.resolve().then(` at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:306` |
| `B07` | no signal | verdict awaited directly; no cancellation window exists | `if (signal === undefined) return answer` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:319` | `request({ agent, toolName: 'echo' })` with no `signal` | default of the signal decision; most live consumers pass a signal |
| `B08` | abort mid-question | resolves `'cancelled'` immediately and discards a late answer; exactly one `approval/decided` is appended | `signal.addEventListener('abort', onAbort, { once: true })` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:325` | `controller.abort()` while an answerer is pending, then the answerer resolves `'rejected'` | late rejection is also swallowed (no unhandled rejection); an already-aborted signal short-circuits earlier, without a dispatch |
| `B09` | session override outranks config | the projected `approval/policy` override decides asks, in both directions | `return this.overrideOf(session) ?? this.config.policy ?? 'ask'` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:271` | session override `never` under config `ask` → `rejected`; override `ask` under config `never` → dispatches | last logged `approval/policy` wins (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:100`); `overrideOf` surfaces `undefined` only when none was logged |
| `B10` | configured default policy | with no override and no `policy` key, asks dispatch to answerers under `ask`; a configured `never` instead takes B03 on every ask | `.default('ask')` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:171` | mount with no `policy` config and no `approval/policy` event → `overrideOf` is `undefined`, asks dispatch | default; the schema default and the `?? 'ask'` at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:271` are two spellings of one value |
| `B11` | policy switch | repeat call is silent (no append, no message); a change appends `approval/policy` and queues one sourced user message for the next model step | `if (previous === policy) return` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:213` | `setPolicy(agent, 'never')` twice → one `inject` call, one switch notice | notice text is `The user changed the approval policy from "…" to "…"` with `POLICY_NOTICE_NAMES` (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:78-81`) |
| `B12` | invalid policy write | `TypeError` thrown before the log changes; caller sees no append | `if (!APPROVAL_POLICIES.includes(policy))` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:118` | `setApprovalPolicy(session, 'sometimes' as ApprovalPolicy)` | the only runtime validation in this package; `APPROVAL_POLICIES` is `['ask', 'never']` at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:71` |
| `B13` | prompt sentence | model context receives `NEVER_SENTENCE` under `never`, `ASK_SENTENCE` otherwise; a bare `assemble()` with no agent receives `''` | `policy === 'never'` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:198` | `never` session → `Approval prompts are disabled in this session…`; no-session assemble → empty string | no-agent arm at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:196`; byte-stable while the policy is unchanged |
| `B14` | audit field omission | `approval/asked` carries only `id`, `toolName`, and the optional fields the caller actually supplied | `req.callId !== undefined` | `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:255` | `request({ agent, toolName: 'echo' })` → event keys `['id','toolName']` | `reason` follows the same rule at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:256`; `displayReason` is never persisted |
| `B15` | answerer eligibility (scope routing) | untagged (global) listeners and listeners tagged with the request agent or an ancestor can claim the request; a foreign-scope listener never sees it | `if (tag === undefined) return true` | `vendor/dsh-harness/packages/core/scope/src/index.ts:176` | request from `agentA`: a global listener and an `agentA`-scoped listener both run, an `agentB`-scoped one does not | cross: `@deepseek-ai/dsh-scope` owns the predicate; local call site is `scopeTarget(req.agent, req.agent)` at `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:308`; exclusion at `vendor/dsh-harness/packages/core/scope/src/index.ts:180` |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.approval.request({ agent, toolName, signal? })"])
  P1{"if (!this.approvalStateOf(session).turnOpen)<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:244"}
  P2{"if (signal?.aborted) return 'cancelled'<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:295"}
  P3{"if (this.effectivePolicy(session) === 'never') return 'rejected'<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:301"}
  D1["this.ctx.waterfall(scopeTarget(req.agent, req.agent), 'approval/request', req, ...)<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:306"]
  P4{"if (!callback) return inner()<br/>vendor/dsh-harness/vendor/cordis/src/events.ts:251"}
  P5{"OUTCOMES.includes(outcome)<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:314"}
  P6{"if (signal === undefined) return answer<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:319"}
  P7{"signal.addEventListener('abort', onAbort, { once: true })<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:325"}
  B01["B01 idle ask throws"]
  B02["B02 cancelled at entry"]
  B03["B03 rejected by never"]
  B04["B04 unavailable, fail closed"]
  B05["B05 verdict returned or normalized"]
  B06["B06 throwing answerer unavailable"]
  B07["B07 verdict awaited"]
  B08["B08 cancelled, late answer discarded"]
  E1 --> P1
  P1 -- "false" --> P2
  P1 -- "true" --> B01
  P2 -- "false" --> P3
  P2 -- "true" --> B02
  P3 -- "false" --> D1
  P3 -- "true" --> B03
  D1 --> P4
  P4 -- "no callback" --> B04
  P4 -- "callback present" --> P5
  D1 -- "listener throws" --> B06
  P5 -- "in vocabulary" --> B05
  P5 -- "rogue value" --> B05
  D1 --> P6
  P6 -- "signal undefined" --> B07
  P6 -- "signal present" --> P7
  P7 -- "abort fires first" --> B08
  P7 -- "answer settles first" --> B07
```

```mermaid
flowchart TD
  E2(["ctx.approval.request(req) appends approval/asked"])
  P8{"req.callId !== undefined<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:255"}
  E3(["ctx.approval.setPolicy(agent, policy)"])
  P9{"if (previous === policy) return<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:213"}
  P10{"if (!APPROVAL_POLICIES.includes(policy))<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:118"}
  E4(["systemPrompt.context text(agent)"])
  P11{"policy === 'never'<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:198"}
  E5(["ctx.approval.effectivePolicy(session)"])
  P12{"return this.overrideOf(session) ?? this.config.policy ?? 'ask'<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:271"}
  P13{".default('ask')<br/>vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:171"}
  E6(["ctx.on('approval/request', ...) dispatch"])
  P14{"if (tag === undefined) return true<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:176"}
  B09["B09 session override outranks config"]
  B10["B10 configured default ask"]
  B11["B11 silent repeat or announced switch"]
  B12["B12 TypeError before append"]
  B13["B13 never or ask sentence"]
  B14["B14 audit fields omitted when absent"]
  B15["B15 global and agent-scoped answerers only"]
  E2 --> P8
  P8 -- "present or absent" --> B14
  E3 --> P9
  P9 -- "equal, silent" --> B11
  P9 -- "changed" --> P10
  P10 -- "true" --> B12
  P10 -- "false" --> B11
  E4 --> P11
  P11 -- "never" --> B13
  P11 -- "ask arm" --> B13
  E5 --> P12
  P12 -- "override present" --> B09
  P12 -- "no override" --> P13
  P13 -- "policy key omitted or ask" --> B10
  E6 --> P14
  P14 -- "tag undefined, global" --> B15
  P14 -- "tag matches agent or ancestor" --> B15
  P14 -- "foreign scope, return false" --> B15
```

## Invariants and traps

- The `never` gate is enforced inside the service's own request path, before waterfall dispatch — a listener-shape gate cannot keep the ordering promise once an answerer registers with `prepend: true` (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:296-301`; test `the gate decides FIRST even against an answerer registered before the service (prepend)` at `vendor/dsh-harness/packages/interaction/user-approval/tests/approval.spec.ts:419`).
- Dispatch is entered through `Promise.resolve().then(() => this.ctx.waterfall(…))` so a listener that throws *synchronously* lands in the same containment handler as an async one; replacing it with `Promise.resolve(call())` lets the throw escape to the caller (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:306-317`).
- Audit atomicity: `approval/asked` is appended before `decide()`, `approval/decided` after, sharing one `ApprovalRequestId`; a failure that prevents either append from committing rejects the request rather than returning an unlogged decision (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:251-260`). Post-commit observer throws are contained by Session and still complete the pair (`vendor/dsh-harness/packages/interaction/user-approval/tests/approval.spec.ts:124-165`).
- `displayReason` is presentation-only and never reaches the log; the append copies only `toolName`, `callId`, `reason` (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:252-257`, declared at `vendor/dsh-harness/packages/interaction/user-approval/src/types.ts:72-73`).
- `turnOpen` and the policy override exist only in the `approvalState` projection; synchronous readers never load or replay history (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:89-109`, `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:283-285`). The `approval/policy` arm keeps the *last* event as the override and returns the same state object when the policy is unchanged (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:99-100`).
- Registration race: after `sessionProjections.register` resolves, `if (this.ctx.fiber.uid === null) return` skips every further effect, so a handle delivered after unload never publishes the `approval:policy` contribution (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:181-183`; test `does not publish a handle delivered after its owning service is disposed` at `vendor/dsh-harness/packages/interaction/user-approval/tests/projection.spec.ts:212`).
- Grants are one-shot by construction: every `request()` mints a fresh id and re-dispatches, so `allowed-once` is never memoized (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:251`, `vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:306-310`). No cache or dedupe exists here — not enforced elsewhere either.

## Verify

```
pnpm vitest run packages/interaction/user-approval/tests/approval.spec.ts packages/interaction/user-approval/tests/projection.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/` holds two files (`index.ts`, `types.ts`) and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/interaction/user-approval`
<!-- study:end -->
