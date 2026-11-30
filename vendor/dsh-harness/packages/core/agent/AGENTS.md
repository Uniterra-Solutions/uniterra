# @deepseek-ai/dsh-agent

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-agent` is the service definition for live agents: it owns `ctx.agents`, the `Agent` / `AgentHandle` surface, the process-local initiator scope, agent-scoped event dispatch and prompt-assembly context, the durable model-selection projection, the consumed-work fold, and the Workspace archive-admission answers. It creates and drives nothing itself: `create()` and `resume()` delegate to a registered `AgentFactory` (shipped by `@deepseek-ai/dsh-agent-loop`), and the loop remains the only producer of status transitions, turns, model requests, and inbox claims. Callers get a stable API to create, resume, look up, and attribute agents, plus derived reads over the session log without importing the loop.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service `ctx.agents` | `ctx.plugin(AgentRegistry)` (with `sessionProjections` loaded) | `vendor/dsh-harness/packages/core/agent/src/index.ts:246` |
| Factory registration | `ctx.agents.setFactory(factory)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:377` |
| Create | `ctx.agents.create({ sessionId, agentOptions, setup })` | `vendor/dsh-harness/packages/core/agent/src/index.ts:410` |
| Resume | `ctx.agents.resume({ resumeSessionId, agentOptions, setup })` | `vendor/dsh-harness/packages/core/agent/src/index.ts:429` |
| Register existing agent | `await ctx.agents.register(agent)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:455` |
| Enter without announcing | `ctx.agents.enter(agent)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:474` |
| Announce an entered agent | `await ctx.agents.announce(agent, source)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:551` |
| Lookup | `ctx.agents.get(id)` / `ctx.agents.list()` | `vendor/dsh-harness/packages/core/agent/src/index.ts:580` |
| Turn-boundary read | `ctx.agents.turnBoundaryOf(session)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:300` |
| Optional initiator read | `ctx.agents.currentInitiator()` | `vendor/dsh-harness/packages/core/agent/src/index.ts:314` |
| Required initiator read | `ctx.agents.requireInitiator()` | `vendor/dsh-harness/packages/core/agent/src/index.ts:327` |
| Initiator boundary | `ctx.agents.withInitiator(agent, operation)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:346` |
| Clearing boundary | `ctx.agents.withoutInitiator(operation)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:361` |
| Agent-subject dispatch | `agentEvents(ctx, agent).emit \| serial \| waterfall(name, payload, ...)` | `vendor/dsh-harness/packages/core/agent/src/dispatch.ts:107` |
| Prompt-assembly context | `assembleContextFor(agent, signal?)` | `vendor/dsh-harness/packages/core/agent/src/dispatch.ts:174` |
| Consumed-work fold | `foldConsumedWork(events)` | `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:69` |
| Model selection | `new AgentModel(readState, session, options)`, then `.current()` / `.select()` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:98` |
| Scoped switch notices | `installModelSelection(agentCtx)` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:157` |
| Archive admission | `workspace/session-activity` / `workspace/session-stop` listeners mounted by the registry constructor | `vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:27` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no factory | `create()` and `resume()` reject; no session or agent is published | `if (this.factory === undefined)`; message `no agent factory registered (load an agent-loop plugin)` (`vendor/dsh-harness/packages/core/agent/src/index.ts:209`) | `vendor/dsh-harness/packages/core/agent/src/index.ts:397` | `ctx.agents.create({ sessionId })` with only `dsh-session-projection` loaded | default rejection; `cross: dsh-agent-loop` supplies the factory |
| `B02` | create dispatch | the caller's promise settles with the factory's `AgentHandle`; owner is the caller's context | `Reflect.apply(target.createAgent, receiver, [ownerCtx, options])` | `vendor/dsh-harness/packages/core/agent/src/index.ts:419` | `ctx.agents.create({ sessionId, agentOptions: { provider: 'deepseek', model: 'deepseek-chat' } })` | delegates to `@deepseek-ai/dsh-agent-loop` (`cross: dsh-agent-loop`); receiver re-traced at `vendor/dsh-harness/packages/core/agent/src/index.ts:417` |
| `B03` | resume dispatch | same contract as create, on a persisted session | `Reflect.apply(target.resume, receiver, [ownerCtx, options])` | `vendor/dsh-harness/packages/core/agent/src/index.ts:434` | `ctx.agents.resume({ resumeSessionId })` | delegates to `@deepseek-ai/dsh-agent-loop` (`cross: dsh-agent-loop`); the factory rejects when persistence is unconfigured |
| `B04` | duplicate factory | the second `setFactory` throws `an agent factory is already registered`; the first factory stays active | `if (this.factory !== undefined)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:379` | load two factory-providing plugins | the owning effect's disposer clears the slot (`vendor/dsh-harness/packages/core/agent/src/index.ts:385`) |
| `B05` | factory registered | subsequent `create`/`resume` resolve; a traced Service is called through its canonical `symbols.original` target | `(factory as AgentFactory & { [symbols.original]?: AgentFactory })[symbols.original] ?? factory` | `vendor/dsh-harness/packages/core/agent/src/index.ts:383` | `ctx.agents.setFactory(ctx.tracedFactory)` | default for `setFactory` |
| `B06` | identity mismatch | `enter()` throws `agent id "..." does not match session id "..."`; the store is unchanged | `if (id !== agent.session.id)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:476` | agent id `agent-id`, session id `session-id` | |
| `B07` | duplicate id | `enter()` throws `agent "..." is already registered`; the existing entry is untouched | `if (this.store.has(id))` | `vendor/dsh-harness/packages/core/agent/src/index.ts:482` | enter two agents whose id is `a1` | authoritative collision boundary |
| `B08` | unpublished entry | `enter()` returns a detacher; `get(id)` returns the agent, but no `agent/created` is emitted | `this.store.set(id, entry)` (insertion without `announce`) | `vendor/dsh-harness/packages/core/agent/src/index.ts:491` | `const detach = ctx.agents.enter(agent)`; then `ctx.agents.get(agent.id)` | default for `enter`; used by the async factory |
| `B09` | deferred detach | a detach requested during `agent/created` waits; `get()` still returns the agent until the serial dispatch settles | `if (entry.announcing)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:501` | call the detacher from an `agent/created` listener | applied in `finally` at `vendor/dsh-harness/packages/core/agent/src/index.ts:571` |
| `B10` | repeat detach | the same detacher called again is a no-op; no second `agent/disposed` | `if (!entered) return` | `vendor/dsh-harness/packages/core/agent/src/index.ts:494` | call `detach()` twice | single-shot capability; identity guard at `vendor/dsh-harness/packages/core/agent/src/index.ts:515` is defensive |
| `B11` | unannounced detach | an entry that never completed `announce()` disappears silently; no `agent/disposed` | `if (!entry.announced) return` | `vendor/dsh-harness/packages/core/agent/src/index.ts:522` | `enter(agent)` then detach without announce | a rolled-back insertion never invents a lifecycle edge |
| `B12` | announced detach | `agent/disposed` is emitted with the agent's scope carrier | `this.emitDisposed(entry)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:523` | `register(agent)` then dispose the owning fiber | default for the published lifecycle |
| `B13` | disposed-listener failure | remaining `agent/disposed` listeners still run; a warning is logged; detach returns | `void Promise.resolve(returned).catch((error: unknown) => {` | `vendor/dsh-harness/packages/core/agent/src/index.ts:532` | a listener throws and another returns a rejected promise during disposal | synchronous throw handled at `vendor/dsh-harness/packages/core/agent/src/index.ts:535-537` |
| `B14` | announce not live | `announce()` throws `agent "..." is not live in this registry` | `if (entry === undefined \|\| entry.agent !== agent)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:553` | announce after detach, or with a structurally equal replacement | |
| `B15` | already announced | `announce()` throws `agent "..." was already announced` | `if (entry.announced \|\| entry.announcing)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:556` | call `announce()` twice or reentrantly from a `agent/created` listener | marked before dispatch (`vendor/dsh-harness/packages/core/agent/src/index.ts:561-562`) |
| `B16` | serial creation default | `agent/created` runs serially, is awaited, and a listener failure rejects creation/registration; `register` uses source `startup` | `await this.ctx.serial(entry.carrier, 'agent/created', {` | `vendor/dsh-harness/packages/core/agent/src/index.ts:564` | `await ctx.agents.register(agent)` with two listeners, the second of which throws | default for `register` and `announce`; source constant at `vendor/dsh-harness/packages/core/agent/src/index.ts:458` |
| `B17` | closed boundary | `withInitiator` / `withoutInitiator` throw `agent initiator scope is disposed` while the scope is `closing` or `disposed` | `if (this.initiatorState !== 'active') throw new Error(DISPOSED_INITIATOR_MESSAGE)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:614` | start a boundary while the owning fiber unloads | state enters `closing` at `vendor/dsh-harness/packages/core/agent/src/index.ts:594` |
| `B18` | read after disposal | `currentInitiator` / `requireInitiator` throw the same message only when `disposed`, so `closing` is still readable | `if (this.initiatorState === 'disposed') throw new Error(DISPOSED_INITIATOR_MESSAGE)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:657` | `ctx.agents.currentInitiator()` after `fiber.dispose()` | |
| `B19` | inherited initiator | the operation sees the exact passed agent through `currentInitiator` / `requireInitiator` | `return this.runWithInitiator(agent, operation)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:347` | `withInitiator(a, () => requireInitiator())` returns `a` | default for `withInitiator` |
| `B20` | no initiator | `currentInitiator()` returns `undefined`; a cleared boundary restores the parent afterwards | `return this.runWithInitiator(undefined, operation)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:362` | `withoutInitiator` nested inside `withInitiator` | default for `withoutInitiator` and outside any boundary (`getStore`, `vendor/dsh-harness/packages/core/agent/src/index.ts:316`) |
| `B21` | require absent | `requireInitiator()` throws `no initiating agent is active` | `if (agent === undefined) throw new Error(NO_INITIATOR_MESSAGE)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:329` | `requireInitiator()` with no boundary | default rejection for `requireInitiator` |
| `B22` | teardown drain | disposal stays pending until every returned-Promise boundary settles; with none it completes immediately | `if (this.activeInitiatorRuns !== 0)` | `vendor/dsh-harness/packages/core/agent/src/index.ts:602` | boundary awaits `release.promise`; call `fiber.dispose()` and observe it stay pending | Promise registration at `vendor/dsh-harness/packages/core/agent/src/index.ts:627-638`; sync release at `vendor/dsh-harness/packages/core/agent/src/index.ts:640` |
| `B23` | reentrant chain excluded | a boundary that initiates its own teardown does not wait on itself | `this.releaseInitiatorRun(run)` (walk in `while (run !== undefined)`) | `vendor/dsh-harness/packages/core/agent/src/index.ts:664` | `withInitiator(a, () => ctx.fiber.dispose())` | chain walk at `vendor/dsh-harness/packages/core/agent/src/index.ts:661-667` |
| `B24` | unloading ancestor closes | owner unload flips the initiator state to `closing` before drain, so later boundaries reject via `B17` | `if (fiber.state === FiberState.UNLOADING && this.hasLifecycleAncestor(fiber))` | `vendor/dsh-harness/packages/core/agent/src/index.ts:278` | dispose the loop fiber while a boundary is active | ancestor walk at `vendor/dsh-harness/packages/core/agent/src/index.ts:646-654` |
| `B25` | recorded selection | `current()` returns a detached copy: pending first, then lastUsed | `if (recorded !== null) return { ...recorded }` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:107` | `select({ provider: 'beta', model: 'b1' })` then `current()` | `recordedSelection = pending ?? lastUsed` (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:117-120`) |
| `B26` | options fallback | both `agent.options.provider` and `.model` present gives a selection; otherwise `undefined` | `return provider && model ? toSelection(provider, model, reasoningEffort) : undefined` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:109` | fresh agent with `agentOptions: { provider: 'alpha', model: 'a0' }`, then with `{}` | default for `current` with no recorded choice |
| `B27` | equal selection no-op | `select()` returns without appending when the complete selection (including effort) equals the recorded one | `if (sameModelSelection(this.recordedSelection(), selection)) return` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:113` | call `select()` twice with the same object value | an options-only fallback still appends on first use |
| `B28` | select records | appends one `model/selection` event to the session and returns `void` | `this.session.append('model/selection', toSelection(selection.provider, selection.model, selection.reasoningEffort))` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:114` | `select({ provider: 'beta', model: 'b1' })` | `cross: dsh-session` owns the log |
| `B29` | fold selection event | a duplicate pending selection reuses the same state object; a different one replaces `pending` | `return sameModelSelection(state.pending, event.data) ? state : { ...state, pending: event.data }` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:79` | append duplicate `model/selection` events | |
| `B30` | fold request header | `lastUsed` becomes the header selection; a matching `pending` is retired, a non-matching one stays | `const pending = sameModelSelection(state.pending, lastUsed) ? null : state.pending` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:83` | header for the selected route, then header for a different route | `cross: dsh-session` records the header; adapter-defaulted effort omitted at `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:59` |
| `B31` | fold unrelated event | projection state is unchanged for every other event type | `if (event.type !== 'request/header') return state` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:81` | append a `user/message` after a selection | default; state identity is reused |
| `B32` | notice skipped: rejected/aborted | the pre-step decision is returned unchanged; no notice message | `if (decision.kind === 'reject' \|\| signal.aborted) return decision` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:162` | another `agent/pre-step` listener rejects; turn signal already aborted | |
| `B33` | notice skipped: empty no-call | an empty first step or an emptied offered continuation gets no notice | `if (decision.messages.length === 0 && (step === 1 \|\| messages.length > 0)) return decision` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:164` | step 1 with `messages: []` | |
| `B34` | notice skipped: same route | no previous request header, or the same provider and model, yields no notice (effort-only change included) | `previous === undefined \|\| (modelSelection.provider === previous.provider && modelSelection.model === previous.model)` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:167` | first request; same route with a new `reasoningEffort` | `cross: dsh-session` supplies `requestHeader()` |
| `B35` | model-switch notice | appends one `model-selection` user message after the batch; `startsRequestSeries` is preserved | `return { ...decision, messages: [...decision.messages, modelSwitchNotice(previous, modelSelection)] }` | `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:170` | step after an `alpha/a0` header with selection `beta/b1` | label is `provider/model` only cross-provider (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:129-131`); listener prepended (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:172`) |
| `B36` | dropped unrun | `droppedUnrun: true` when a cancel splice leaves nothing pending | `if (outcome === 'canceled') droppedUnrun \|\|= inserted.length === 0` | `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:88` | accept one message, then `inbox.clear()` | a replacement (`inserted.length > 0`) is not a drop |
| `B37` | claim credited | a splice with `removedCount` inside an open turn attributes the input to that turn | `else if (open !== undefined) claimed.add(open)` | `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:90` | `turn/start` then a claim splice | `cross: dsh-session` owns the log and inbox splices |
| `B38` | accounting turn | the latest stepped, or claimed-and-accounted, `turn/end` becomes `end` and clears an earlier `droppedUnrun` | `if (stepped.delete(turn) \|\| (claimed.delete(turn) && accountsForClaim(reason)))` | `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:96` | a turn with `step/start` followed by `turn/end` | clear at `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:100` |
| `B39` | completed end not accounting | a claimed turn ending `completed` is not an account; an earlier accounting turn stays | `case 'completed':` (returns `false` at `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:45`) | `vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:44` | claim input, then `turn/end { kind: 'completed' }` | |
| `B40` | turn start | `openTurnStartSeq` is the event seq and `lastTurn` is the turn number | `case 'turn/start':` | `vendor/dsh-harness/packages/core/agent/src/projection.ts:33` | append `turn/start { turn: 3 }` | `cross: dsh-session` appends the event |
| `B41` | turn end | `openTurnStartSeq` becomes `null`; `lastTurn` is retained | `case 'turn/end':` | `vendor/dsh-harness/packages/core/agent/src/projection.ts:39` | append `turn/end { turn: 3 }` | |
| `B42` | step start | `lastStepStartSeq` is the event seq and `lastStepBoundary` is `{ kind: 'start', seq }` | `case 'step/start':` | `vendor/dsh-harness/packages/core/agent/src/projection.ts:44` | append `step/start { turn: 3, step: 1 }` | |
| `B43` | step end | `lastStepBoundary` is `{ kind: 'end', seq }`; `lastStepStartSeq` is retained | `case 'step/end':` | `vendor/dsh-harness/packages/core/agent/src/projection.ts:50` | append `step/end { turn: 3, step: 1 }` | |
| `B44` | other events ignored | turn-boundary state is unchanged | `default:` | `vendor/dsh-harness/packages/core/agent/src/projection.ts:55` | append a `user/message` | default |
| `B45` | running activity | `workspace/session-activity` prepends `{ kind: 'turn' }`; a non-running or unknown Session contributes nothing and other providers still run | `const running = lookup(sessionId)?.status === 'running'`; `if (!running) return rest`; `return [own, ...rest]` | `vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:28` | query a Session whose Agent reports `status === 'running'` | `cross: dsh-agent-loop` owns `status`, `dsh-workspace` owns the activity family |
| `B46` | stop running | `workspace/session-stop` calls `agent.cancel({ kind: 'user' })` without `keepInbox`; idle or unknown Sessions are a no-op | `if (agent?.status === 'running') agent.cancel({ kind: 'user' })` | `vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:36` | archive a running Session | `cross: dsh-agent-loop`; nothing is awaited to settlement |
| `B47` | listener failure contained | an `agentEvents.emit` listener throw or rejection is logged; later listeners still run | `void Promise.resolve(returned).catch((error: unknown) => {` | `vendor/dsh-harness/packages/core/agent/src/dispatch.ts:130` | an `agent/status` listener throws and another rejects | synchronous throw handled at `vendor/dsh-harness/packages/core/agent/src/dispatch.ts:133-135` |

Excluded conditionals, because nothing a caller observes selects them: `ctx.inject(['typert'], ...)` adapter registration (`vendor/dsh-harness/packages/core/agent/src/index.ts:261`) — static type-adapter wiring; `scopeTarget(agent, agent)` (`vendor/dsh-harness/packages/core/agent/src/index.ts:479`) — the carrier is always the same object; `hasLifecycleAncestor`'s `if (fiber === candidate)` (`vendor/dsh-harness/packages/core/agent/src/index.ts:649`) — helper of `B24`; `assertInitiatorsReadable`'s `active`/`closing` pass-through (`vendor/dsh-harness/packages/core/agent/src/index.ts:657`) — the rejected arm is `B18`; the initiator-effect generator order (`vendor/dsh-harness/packages/core/agent/src/index.ts:282-285`) — teardown ordering, recorded as an invariant; `Service.init`'s projection registration (`vendor/dsh-harness/packages/core/agent/src/index.ts:291-293`) — service readiness, a failure is not a selectable branch; `sameRoute` / `sameModelSelection` null handling (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:42-55`) — helpers of `B27`, `B29`, `B30`; `routeLabel`'s provider comparison (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:130`) — changes notice text only, noted in `B35`; `assembleContextFor`'s omitted `signal` (`vendor/dsh-harness/packages/core/agent/src/dispatch.ts:175`) — optional-field omission with no other observable difference; `removedCount === undefined` (`vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:85`) — a non-splice mutation carries no accounting; the `agentEvents` `serial` / `waterfall` forwarders (`vendor/dsh-harness/packages/core/agent/src/dispatch.ts:138-147`) — pass-through dispatch, no branch.

## Selection paths

Factory registration and creation dispatch:

```mermaid
flowchart TD
  E1(["ctx.agents.setFactory(factory)"])
  E2(["ctx.agents.create(options)"])
  E3(["ctx.agents.resume(options)"])
  P1{"this.factory !== undefined?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:379"}
  P2{"this.factory === undefined?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:397"}
  P3{"this.factory === undefined?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:397"}
  B01["B01 no factory: create/resume reject"]
  B02["B02 create delegates to factory.createAgent"]
  B03["B03 resume delegates to factory.resume"]
  B04["B04 duplicate factory rejected"]
  B05["B05 factory registered, traced Service canonicalized"]
  E1 --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> B05
  E2 --> P2
  P2 -- "yes" --> B01
  P2 -- "no" --> B02
  E3 --> P3
  P3 -- "yes" --> B01
  P3 -- "no" --> B03
```

Registration and teardown:

```mermaid
flowchart TD
  E1(["ctx.agents.register(agent)"])
  E2(["ctx.agents.enter(agent)"])
  E3(["ctx.agents.announce(agent, source)"])
  E4(["detach() returned by enter()"])
  P1{"id !== agent.session.id?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:476"}
  P1b{"id !== agent.session.id?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:476"}
  P2{"this.store.has(id)?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:482"}
  P2b{"this.store.has(id)?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:482"}
  P3{"entry === undefined || entry.agent !== agent?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:553"}
  P4{"entry.announced || entry.announcing?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:556"}
  P5{"entered?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:494"}
  P6{"entry.announcing?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:501"}
  P7{"entry.announced?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:522"}
  P8{"a disposed listener throws or rejects?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:532"}
  B06["B06 id/session mismatch rejected"]
  B07["B07 duplicate id rejected"]
  B08["B08 unpublished entry"]
  B09["B09 detach deferred until creation dispatch settles"]
  B10["B10 repeat detach is a no-op"]
  B11["B11 unannounced detach: silent removal"]
  B12["B12 announced detach emits agent/disposed"]
  B13["B13 disposed-listener failure contained"]
  B14["B14 announce of a non-live agent rejected"]
  B15["B15 re-announce rejected"]
  B16["B16 serial agent/created dispatch, source startup"]
  E1 --> P1
  P1 -- "yes" --> B06
  P1 -- "no" --> P2
  P2 -- "yes" --> B07
  P2 -- "no" --> B16
  E2 --> P1b
  P1b -- "yes" --> B06
  P1b -- "no" --> P2b
  P2b -- "yes" --> B07
  P2b -- "no" --> B08
  E3 --> P3
  P3 -- "yes" --> B14
  P3 -- "no" --> P4
  P4 -- "yes" --> B15
  P4 -- "no" --> B16
  E4 --> P5
  P5 -- "no" --> B10
  P5 -- "yes" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "no" --> B11
  P7 -- "yes" --> P8
  P8 -- "yes" --> B13
  P8 -- "no" --> B12
```

Initiator scope:

```mermaid
flowchart TD
  E1(["ctx.agents.withInitiator(agent, operation)"])
  E2(["ctx.agents.withoutInitiator(operation)"])
  E3(["ctx.agents.currentInitiator()"])
  E4(["ctx.agents.requireInitiator()"])
  E5(["service teardown via fiber.dispose()"])
  E6(["owning fiber enters UNLOADING"])
  P1{"initiatorState !== 'active'?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:614"}
  P1b{"initiatorState !== 'active'?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:614"}
  P2{"initiatorState === 'disposed'?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:657"}
  P2b{"initiatorState === 'disposed'?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:657"}
  P3{"initiators.getStore() returns an agent?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:316"}
  P3b{"agent === undefined?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:329"}
  P4{"teardown starts inside an active boundary chain?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:664"}
  P5{"activeInitiatorRuns !== 0?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:602"}
  P6{"fiber.state === UNLOADING and owns this service?<br/>vendor/dsh-harness/packages/core/agent/src/index.ts:278"}
  B17["B17 closed boundary rejected"]
  B18["B18 read after disposal rejected"]
  B19["B19 boundary exposes the passed agent"]
  B20["B20 clearing boundary hides the inherited agent"]
  B21["B21 requireInitiator rejects without an initiator"]
  B22["B22 teardown drains returned-Promise boundaries"]
  B23["B23 reentrant chain excluded from its own drain"]
  B24["B24 unloading ancestor closes boundaries"]
  E1 --> P1
  P1 -- "yes" --> B17
  P1 -- "no" --> B19
  E2 --> P1b
  P1b -- "yes" --> B17
  P1b -- "no" --> B20
  E3 --> P2
  P2 -- "yes" --> B18
  P2 -- "no" --> P3
  P3 -- "yes" --> B19
  P3 -- "no" --> B20
  E4 --> P2b
  P2b -- "yes" --> B18
  P2b -- "no" --> P3b
  P3b -- "yes" --> B19
  P3b -- "no" --> B21
  E5 --> P4
  P4 -- "yes" --> B23
  P4 -- "no" --> P5
  P5 -- "yes" --> B22
  P5 -- "no, nothing active" --> B22
  E6 --> P6
  P6 -- "yes" --> B24
```

Model selection and its notice:

```mermaid
flowchart TD
  E1(["agent.model.current()"])
  E2(["agent.model.select(selection)"])
  E3(["installModelSelection(agentCtx) on agent/pre-step"])
  E4(["modelSelection projection fold"])
  P1{"recorded pending or lastUsed non-null?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:107"}
  P2{"sameModelSelection(recorded, selection)?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:113"}
  P3{"decision.kind === 'reject' || signal.aborted?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:162"}
  P4{"messages.length === 0 && (step === 1 || messages.length > 0)?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:164"}
  P5{"previous === undefined || same provider and model?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:167"}
  P6{"event.type === 'model/selection'?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:78"}
  P7{"event.type !== 'request/header'?<br/>vendor/dsh-harness/packages/core/agent/src/model-selection.ts:81"}
  B25["B25 recorded selection returned"]
  B26["B26 options fallback or undefined"]
  B27["B27 equal selection: no append"]
  B28["B28 selection appended to the session"]
  B29["B29 model/selection fold: pending replaced"]
  B30["B30 request/header fold: lastUsed recorded, matching pending retired"]
  B31["B31 other events: state unchanged"]
  B32["B32 notice skipped: rejected or aborted"]
  B33["B33 notice skipped: empty no-call"]
  B34["B34 notice skipped: first request or same route"]
  B35["B35 model-switch notice appended"]
  E1 --> P1
  P1 -- "yes" --> B25
  P1 -- "no" --> B26
  E2 --> P2
  P2 -- "yes" --> B27
  P2 -- "no" --> B28
  E3 --> P3
  P3 -- "yes" --> B32
  P3 -- "no" --> P4
  P4 -- "yes" --> B33
  P4 -- "no" --> P5
  P5 -- "yes" --> B34
  P5 -- "no" --> B35
  E4 --> P6
  P6 -- "yes" --> B29
  P6 -- "no" --> P7
  P7 -- "yes (not a header)" --> B31
  P7 -- "no (request/header)" --> B30
```

Derived session reads, archive admission, and event dispatch:

```mermaid
flowchart TD
  E1(["foldConsumedWork(events)"])
  E2(["ctx.agents.turnBoundaryOf(session)"])
  E3(["workspace/session-activity"])
  E4(["workspace/session-stop"])
  E5(["agentEvents(ctx, agent).emit(name, payload)"])
  P1{"spliced event carries removedCount?<br/>vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:85"}
  P2{"outcome === 'canceled'?<br/>vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:88"}
  P3{"an open turn exists?<br/>vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:90"}
  P4{"turn/end with stepped or claimed input?<br/>vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:96"}
  P5{"only claimed, and reason.kind === 'completed'?<br/>vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:44"}
  P6{"event.type === 'turn/start'?<br/>vendor/dsh-harness/packages/core/agent/src/projection.ts:33"}
  P7{"event.type === 'turn/end'?<br/>vendor/dsh-harness/packages/core/agent/src/projection.ts:39"}
  P8{"event.type === 'step/start'?<br/>vendor/dsh-harness/packages/core/agent/src/projection.ts:44"}
  P9{"event.type === 'step/end'?<br/>vendor/dsh-harness/packages/core/agent/src/projection.ts:50"}
  P10{"lookup(sessionId)?.status === 'running'?<br/>vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:28"}
  P11{"agent?.status === 'running'?<br/>vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:36"}
  P12{"a listener throws or rejects?<br/>vendor/dsh-harness/packages/core/agent/src/dispatch.ts:130"}
  B36["B36 dropped unrun"]
  B37["B37 claim credited to the open turn"]
  B38["B38 accounting turn recorded"]
  B39["B39 completed end does not account"]
  B40["B40 turn start records open turn"]
  B41["B41 turn end clears the open turn"]
  B42["B42 step start records start boundary"]
  B43["B43 step end records end boundary"]
  B44["B44 other events leave state unchanged"]
  B45["B45 running session answers the turn family"]
  B46["B46 stop cancels a running turn"]
  B47["B47 emit listener failure contained"]
  E1 -- "inbox splice" --> P1
  P1 -- "yes" --> P2
  P2 -- "yes" --> B36
  P2 -- "no" --> P3
  P3 -- "yes" --> B37
  E1 -- "turn/end" --> P4
  P4 -- "yes" --> P5
  P5 -- "yes" --> B39
  P5 -- "no" --> B38
  E2 --> P6
  P6 -- "yes" --> B40
  P6 -- "no" --> P7
  P7 -- "yes" --> B41
  P7 -- "no" --> P8
  P8 -- "yes" --> B42
  P8 -- "no" --> P9
  P9 -- "yes" --> B43
  P9 -- "no" --> B44
  E3 --> P10
  P10 -- "yes" --> B45
  E4 --> P11
  P11 -- "yes" --> B46
  E5 --> P12
  P12 -- "yes" --> B47
```

## Invariants and traps

- **Registrations are effects and the disposer identity is load-bearing.** `register()` returns the exact Cordis effect disposer; wrapping it leaves unregistration as a concurrent sibling, so `agent/disposed` can fire while the final turn is still draining — enforced by the direct return at `vendor/dsh-harness/packages/core/agent/src/index.ts:455-460` and its JSDoc at `vendor/dsh-harness/packages/core/agent/src/index.ts:442-454`.
- **Publication is a commit.** `enter()` may be rolled back; `announce()` sets `announcing`/`announced` before the serial dispatch (`vendor/dsh-harness/packages/core/agent/src/index.ts:561-562`), and a detach requested during that dispatch is deferred to the `finally` (`vendor/dsh-harness/packages/core/agent/src/index.ts:569-572`). Do not announce outside `enter()` or reorder those two writes.
- **A detacher is single-shot and entry-bound.** The `entered` flag (`vendor/dsh-harness/packages/core/agent/src/index.ts:493-495`) makes a repeat call a no-op; the entry-identity guard at `vendor/dsh-harness/packages/core/agent/src/index.ts:515-516` is v8-ignored defense, so a stale capability cannot remove a later same-id replacement.
- **`agent/disposed` exists only for announced entries** (`vendor/dsh-harness/packages/core/agent/src/index.ts:522-523`). A rolled-back `enter()` must not emit it; adding an unconditional emit would invent an impossible lifecycle edge.
- **Notifications cannot veto.** Both `emitDisposed` (`vendor/dsh-harness/packages/core/agent/src/index.ts:527-539`) and `agentEvents.emit` (`vendor/dsh-harness/packages/core/agent/src/dispatch.ts:120-137`) invoke every listener and contain synchronous throws and rejected promises per listener; a listener failure never rejects registration or starves a later observer.
- **The initiator scope is process-local attribution, not authorization.** Presence is neither liveness proof nor authorization; workers, processes, durable queues, and wire boundaries must carry identity explicitly. Not enforced by any line — it is the documented contract at `vendor/dsh-harness/packages/core/agent/src/index.ts:240-245` and the package README.
- **The three initiator states are not interchangeable.** `active` accepts boundaries, `closing` rejects new boundaries but still allows reads, and `disposed` rejects both (`vendor/dsh-harness/packages/core/agent/src/index.ts:593-609`, `vendor/dsh-harness/packages/core/agent/src/index.ts:614`, `vendor/dsh-harness/packages/core/agent/src/index.ts:657`). Code that treats `closing` as disposed will break draining work.
- **Promise tracking deliberately bypasses overridable members.** The drain observer uses `Promise.prototype.then.call` (`vendor/dsh-harness/packages/core/agent/src/index.ts:629`), not `result.then`, and the species-failure `catch` releases the run (`vendor/dsh-harness/packages/core/agent/src/index.ts:634-638`); replacing it with `void result.then(...)` reopens both leaks.
- **Teardown releases the initiating chain before draining** (`vendor/dsh-harness/packages/core/agent/src/index.ts:661-667`); removing that exclusion makes a boundary that disposes its own owner deadlock.
- **`agent` is injected after the payload spread** (`vendor/dsh-harness/packages/core/agent/src/dispatch.ts:118`), so the dispatcher's subject and the scope carrier cannot diverge even when a structurally acceptable payload carries another `agent`.
- **Selection equality is complete equality.** `select()` is a no-op only when provider, model, and effort all agree (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:52-55`, `vendor/dsh-harness/packages/core/agent/src/model-selection.ts:113`); an effort-only difference is a new selection.
- **An adapter-defaulted effort is omitted from `lastUsed`** (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:59`) so later requests resolve the adapter default again rather than pinning it; explicit effort is retained.
- **`installModelSelection` must be installed in unpublished setup.** The listener is `{ prepend: true }` (`vendor/dsh-harness/packages/core/agent/src/model-selection.ts:172`) and only observes `agent/pre-step`; installing it after publication misses initialization and every step already admitted.
- **`foldConsumedWork` expects the full log or an owned suffix and is single-pass.** A claim outside an open turn is uncreditable (`vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:90`), and only a later accounting turn clears `droppedUnrun` (`vendor/dsh-harness/packages/core/agent/src/consumed-work.ts:100`); do not sample live inbox state to compensate.
- **`workspace/session-stop` is not the user stop button.** It cancels with `{ kind: 'user' }` and deliberately omits `keepInbox` (`vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:36`), so queued input is discarded; nothing is awaited to settlement.
- **`workspace/session-activity` delegates before adding its own family** (`vendor/dsh-harness/packages/core/agent/src/archive-admission.ts:29-32`): the `turn` entry is prepended, but every other provider's answer is still collected.
- **`turnBoundaryOf` requires the projection owner.** `AgentRegistry` declares `static inject = ['sessionProjections']` (`vendor/dsh-harness/packages/core/agent/src/index.ts:247`); without it the service is not constructed, and the projection handle is assigned only in `Service.init` (`vendor/dsh-harness/packages/core/agent/src/index.ts:291-293`).

## Verify

```sh
pnpm exec vitest run packages/core/agent
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds the package's own modules, `tests/` holds its specs, and `locale/` holds translation JSON; none of them has a `package.json` or an independent invocation surface.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/core/agent`
<!-- study:end -->
