# @deepseek-ai/dsh-agent-loop

<!-- study:begin -->
## Scope

The concrete agent loop: mounting the plugin makes `ctx.agentLoop` the `AgentFactory` that `ctx.agents` dispatches to, and hands callers a live `Agent` that turns each Session's queued input into model requests, streamed `assistant/message` events, tool batches, and durable session history. Callers get three choices — create a fresh agent, resume a persisted one, or declare config agents that start at boot — and one teardown contract (`AgentHandle.dispose()`). The loop owns the session write handle when a persistence backend is mounted, registers the `modelSelection` and `inbox` session projections, and publishes the provider/model system-prompt variables; what the model sees is derived from the session log, never from in-memory copies.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service method `create` | `ctx.agentLoop.create(id, options?, meta?)` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:670` |
| exported service method `createAgent` | `ctx.agents.create(ownerCtx, options)` (factory arm, `src/index.ts:719` delegated from `ctx.agents`) | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:719` |
| exported service method `resume` | `ctx.agents.resume(ownerCtx, options)` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:755` |
| plugin config `agents[]` read at mount | `cordis.yml` `agentLoop: { agents: [{ id, provider, model, sessionId?, resumeSessionId?, cwd? }] }` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:339` |
| event `agent-loop/config-start-failed` | `ctx.on('agent-loop/config-start-failed', ({ sessionId, error }) => …)`, emitted at `src/index.ts:394` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:198` |
| agent input surface | `agent.send(msg, target, wakeup)` / `followup` / `steer` / `inject`, plus `agent.inbox.splice/replace/remove` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:171` |
| agent cancellation | `agent.cancel(cause, { keepInbox? })` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:192` |
| waterfall `agent/pre-step` | `ctx.on('agent/pre-step', …)`; decision resolved at `src/agent.ts:302` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:302` |
| waterfall `agent/request-error` | `ctx.on('agent/request-error', …)`; decided at `src/agent.ts:554` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:554` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | resume without a persistence backend | `resume()` rejects before touching any session, with `cannot resume: session persistence is not configured (load a dsh-session-persistence backend)` | `if (persistence === undefined) {` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:757` | `ctx.agents.resume(ownerCtx, { resumeSessionId })` in a headless profile with no backend mounted | default for `resume` when nothing else can match; message body at `src/index.ts:758` |
| `B02` | interrupted-turn repair on resume | the resumed log gains synthetic closers (missing tool errors, `step/end`, `turn/end`) before the agent is published, so the next request sees a closed turn; a clean log publishes unchanged | `if (closers.length > 0) await handle.append(closers)` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:804` | resume a session whose final turn crashed with an unanswered tool call | clean-log resume is the default arm; `interruptedTurnClosers` owns the closing set; write ownership is taken first at `src/index.ts:790` |
| `B03` | config agent created fresh | startup publishes a new agent whose session id is the configured `sessionId`, or `${id}-session-${randomUUID()}` when none is given | `if (resumeSessionId === undefined \|\| resumeSessionId === '') {` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:341` | `agents: [{ id: 'reviewer', provider, model }]` with no identity keys | default for config agents; the minted id is at `src/index.ts:342`, so every mount starts a new session |
| `B04` | config agent resumed or created under an exact identity | with a backend mounted, a remount under the same `sessionId` resumes the materialized history and records the configured route as the model selection; the first mount creates it, so the caller sees one stable session id across restarts | `if (persistence === undefined) {` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:344` | `agents: [{ id: 'reviewer', sessionId: 'reviewer-session', provider, model }]` | the `yes` arm calls `create` (memory-only, `B06`); route recorded by `applyConfiguredRoute` at `src/index.ts:362` |
| `B05` | config startup failure contained and emitted | the plugin mount still succeeds; listeners receive `agent-loop/config-start-failed` with `{ sessionId, error }`; the emit is skipped while the factory is tearing down | `if (!this.ownership.isActive()) return` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:392` | a configured `resumeSessionId` whose stored log is corrupt | emit at `src/index.ts:394`; only `SessionPersistenceNotFoundError` is swallowed into a fresh create (`src/index.ts:428`), so corruption and ownership conflicts stay loud |
| `B06` | create without a persistence backend | `create`/`createAgent` publish a live agent but nothing is durable: no write handle is opened and the session stays memory-only | `if (persistence === undefined) return undefined` | `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:692` | `createAgent(ownerCtx, options)` on a context with no `sessionPersistence` | default for `create`/`createAgent` on such a context; with a backend the header is stored before setup (`src/index.ts:693`) and a failed init closes the handle while retaining written events (`src/index.ts:535`) |
| `B07` | waking input re-targeted after abort | a `wakeup: true` message that arrives while the current activity is already aborted lands in `next-turn` (a later turn) instead of the requested `next-step` | `const wakingAfterAbort = wakeup && this.phase.kind !== 'idle' && this.phase.abort.signal.aborted` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:174` | `agent.steer(msg)` fired after `agent.cancel({ kind: 'user' })` but before the driver converges | default keeps the caller's `target` (`src/agent.ts:175`); classification is captured before the inbox insert so a reentrant cancel cannot reclassify (`src/agent.ts:176`) |
| `B08` | cancel keeping queued input | with `keepInbox: true` pending messages survive the abort and can open the next turn; without it both lists are drained before the abort | `if (!options.keepInbox) this.inbox.clear()` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:194` | teardown of an agent whose publication never completed — `cancel({ kind: 'disposed' }, { keepInbox: true })` at `src/index.ts:645` and `{ keepInbox: !ready }` at `src/index.ts:515` | `clear()` empties `next-step` before `next-turn` (`src/inbox.ts:98`); keepInbox also leaves `wakeRequested` untouched (`src/agent.ts:198`) |
| `B09` | pre-step rejection blocks the turn | a listener returning `{ kind: 'reject' }` ends the turn as `turn/end { kind: 'blocked' }`, with no model request and no tool execution | `if (decision.kind === 'reject') {` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:354` | a guard plugin rejecting a step whose claimed messages fail admission | the same decision is applied first at `src/agent.ts:314` (tool admission disposed, claimed input not re-queued); default `enter` also returns false when an empty rewrite leaves nothing to send, but records `completed` (`src/agent.ts:362`) |
| `B10` | request failure with no retry listener | the step throws `LlmError.fromFailure`, the turn records `turn/end { kind: 'error' }`, and `agent/error` fires | `if (action?.kind !== 'retry') {` | `vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:566` | an adapter error and no `agent/request-error` listener returning `{ kind: 'retry' }` | the retry arm at `src/agent.ts:569` re-enters the attempt loop without ending the step; the durable `assistant/attempt` record is appended first (`src/agent.ts:550`) |

Excluded, because only internal helpers differ or nothing is observable: `FactoryOwnership` bookkeeping (`src/index.ts:54`), `raceAbort`/`raceAbortCall` listener plumbing (`src/index.ts:112`), the inbox splice normalization arithmetic (`src/inbox.ts:193`), and `AssistantStreamAttempt` frame revision counters (`src/assistant-stream.ts:60`).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.agentLoop.create / ctx.agents.create"])
  E2(["ctx.agents.resume"])
  E3(["agentLoop config agents[] at mount"])
  E4(["agent.send / cancel / pre-step / request-error"])

  P1["if (persistence === undefined) return undefined<br/>vendor/dsh-harness/packages/core/agent-loop/src/index.ts:692"]
  P2["if (persistence === undefined) {<br/>vendor/dsh-harness/packages/core/agent-loop/src/index.ts:757"]
  P3["if (closers.length > 0) await handle.append(closers)<br/>vendor/dsh-harness/packages/core/agent-loop/src/index.ts:804"]
  P4["if (resumeSessionId === undefined || resumeSessionId === '') {<br/>vendor/dsh-harness/packages/core/agent-loop/src/index.ts:341"]
  P5["if (persistence === undefined) {<br/>vendor/dsh-harness/packages/core/agent-loop/src/index.ts:344"]
  P6["if (!this.ownership.isActive()) return<br/>vendor/dsh-harness/packages/core/agent-loop/src/index.ts:392"]
  P7["const wakingAfterAbort = wakeup && this.phase.kind !== 'idle' && this.phase.abort.signal.aborted<br/>vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:174"]
  P8["if (!options.keepInbox) this.inbox.clear()<br/>vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:194"]
  P9["if (decision.kind === 'reject') {<br/>vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:354"]
  P10["if (action?.kind !== 'retry') {<br/>vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:566"]

  E1 --> P1
  P1 -- "yes" --> B06["B06 unpersisted publish"]
  P1 -- "no" --> N1["header stored before setup<br/>src/index.ts:693"]
  E2 --> P2
  P2 -- "yes" --> B01["B01 resume rejected"]
  P2 -- "no" --> P3
  P3 -- "yes" --> B02["B02 interrupted-turn repair"]
  P3 -- "no" --> N2["resumed agent published from stored log<br/>src/index.ts:820"]
  E3 --> P4
  P4 -- "yes" --> B03["B03 fresh create"]
  P4 -- "no" --> P5
  P5 -- "no: backend mounted" --> B04["B04 exact-identity resume-or-create"]
  P5 -- "yes" --> N3["create() with no backend, memory-only<br/>src/index.ts:430"]
  E3 --> R1["config startup failure caught<br/>src/index.ts:346"]
  R1 --> P6
  P6 -- "yes" --> B05["B05 config-start-failed emitted"]
  P6 -- "no" --> N4["report suppressed during teardown<br/>src/index.ts:392"]
  E4 --> P7
  P7 -- "yes" --> B07["B07 waking input to next-turn"]
  P7 -- "no" --> N5["caller's target kept<br/>src/agent.ts:175"]
  E4 --> P8
  P8 -- "yes" --> N6["inbox cleared, then abort<br/>src/agent.ts:194"]
  P8 -- "no" --> B08["B08 cancel keeping input"]
  E4 --> P9
  P9 -- "yes" --> B09["B09 blocked turn"]
  P9 -- "no" --> N7["enter proceeds to a request<br/>src/agent.ts:318"]
  E4 --> P10
  P10 -- "yes" --> B10["B10 failed request, no retry"]
  P10 -- "no" --> N8["attempt retried, step continues<br/>src/agent.ts:569"]
```

## Invariants and traps

- Write ownership is taken before publication — `persistence.create` at `src/index.ts:693`, `persistence.open(id, 'write')` at `src/index.ts:790`; a live handle for the same id is what excludes a concurrent resume, so anything that opens the session separately breaks that exclusion.
- A failed initialization must not release queued input into a new turn: `agent.cancel({ kind: 'disposed' }, { keepInbox: true })` at `src/index.ts:645`, and teardown uses `{ keepInbox: !ready }` at `src/index.ts:515`.
- Teardown is reverse-ordered and memoized once: `machine.cancel` → `whenIdle` → `machine.scope.dispose()` → `stored.handle.close()` → `detachAgent`/`detachSession` → `untrack` (`src/index.ts:494`–`src/index.ts:546`); failures are collected, never swallowed (`throwCollectedFailures`, `src/index.ts:48`).
- Launcher identities win over config identities and delete *both* identity keys before re-adding one (`src/index.ts:244`), applied in the constructor ahead of validation (`src/index.ts:320`); `sessionId` and `resumeSessionId` are mutually exclusive and duplicate exact identities throw before any agent starts (`src/index.ts:276`, `src/index.ts:282`).
- `maxParallelToolCalls` defaults to `10` (`src/index.ts:295`, `src/constants.ts:6`), is volatile, and is read per batch from live config at `src/agent.ts:594` — capturing it elsewhere makes a config edit apply to the wrong point in time.
- The model route is fixed before step preparation: `agent/request` may not change `provider`, `model`, or `reasoningEffort` (`src/agent.ts:641`, `src/agent.ts:644`), so a listener attempting a mid-step switch turns the step into an error instead of a request.
- Requests are derived from the log and frozen: messages come from `session.deriveMessages()` and each message is `deepFreeze`d once per loop instance (`src/agent.ts:734`); a model-visible input added without a session event does not round-trip and violates the repo's model-visible⟺logged rule.
- `agent-loop/config-start-failed` is transient: it is emitted only while the factory is active (`src/index.ts:392`), so a consumer buffering work for a configured identity must also handle factory teardown rather than wait for an event.
- Config startup work that begins before any agent exists is joined through `trackStartup`/`trackWrapper` (`src/index.ts:79`, `src/index.ts:745`), and `dispose()` awaits it — not enforced elsewhere.
- The inbox projection rejects a durable splice that duplicates a pending message id (`src/inbox.ts:211`, `src/inbox.ts:46`); nothing else protects the "one pending copy per message" assumption.

## Verify

```
pnpm vitest run packages/core/agent-loop/tests/resume.spec.ts packages/core/agent-loop/tests/config-session-id.spec.ts
pnpm vitest run packages/core/agent-loop
pnpm run typecheck
pnpm run test:coverage -- packages/core/agent-loop   # CI gate: per-file 100% on src
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/core/agent-loop`
<!-- study:end -->
