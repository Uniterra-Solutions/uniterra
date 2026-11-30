# action-cards

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-action-cards` is the Host service that lets an experimental package show one optional action card under an answer without shipping its own tool. A consuming plugin calls `register(kind)` with a skill name, a `details` schema, verbs and an `act` handler; the model loads that skill and calls the shared `propose_action` tool; the successful call becomes a card in the Session projection, and the user's click arrives on the Remote `act(...)` method, which reconciles, records a decision and (for kinds that do asynchronous work) returns `accepted`. Callers see: a `propose_action` result or a typed `ActionCardError` refusal, a `{status:'refused'|'settled'|'accepted'|'unconfirmed'}` action result, a folded `{proposals, decisions}` view, and one model-visible status notice per undelivered decision. The plugin-facing surface is `register` (`vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:270`), `record` (`.../src/index.ts:314`) and `view` (`.../src/index.ts:327`); `register` also throws on a duplicate action (`.../src/index.ts:298`) and its disposer retires the kind so later actions are refused but its in-flight work may still record (`.../src/index.ts:300`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Tool `propose_action` (model-facing) | `propose_action({action, title, brief, details})`, declared per step with `when: ({ agent }) => this.declares(agent)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:196` |
| Remote `actionCards.act` | `act(agent, callId, verb, payload?)` over the Remote wire | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:342` |
| Session projection `actionCards` | fold over Session events; wire view `{proposals, decisions}` | `vendor/dsh-harness/packages/experimental/action-cards/src/projection.ts:75` |
| Service `actionCards.record` | `record(agent, decision)` from a kind's `act`/`dismissal` path | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:314` |
| Hook `agent/pre-step` status notice | listener prepended (`{ prepend: true }`) that appends one user message | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:238` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | card offered | tool result `{action, title, invitation}`; render text is `Card shown below your answer. Do not restate it. ${value.invitation}`; the card enters `view.proposals` once its result is logged | `this.accepted.set(agent, { turn, callId: exec.callId })` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:446` | one `propose_action` call after loading the kind's skill in the same turn | default of the tool; every guard below throws instead |
| `B02` | not a live root | `ActionCardError` with code `ACTION_CARD_ROOT`, message `Cards are offered in the main conversation only.`; no card | `!this.isLiveRoot(agent)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:428` | a subagent calls `propose_action` | `isLiveRoot` also requires `this.ctx.agents.get(agent.id) === agent` (`.../src/index.ts:191`) |
| `B03` | queued-message limit | `ActionCardError` code `ACTION_CARD_QUEUED`, message `The user has queued more messages; show no card and answer briefly.` | `this.projection.stateOf(agent.session).queued >= this.config.queuedMessageLimit` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:429` | two messages queued for the next turn with the default value | config `queuedMessageLimit` default `2`, `.min(1)` (`.../src/index.ts:20`); `queued` folded from inbox splices (`.../src/projection.ts:82`) |
| `B04` | unknown action | `ActionCardError` code `ACTION_CARD_UNKNOWN`, message names the registered actions or `none` | `kind === undefined` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:434` | `propose_action` with `action: "deploy"` and no such kind | admission is decided at step start, so the last kind may unregister first |
| `B05` | kind skill not loaded this turn | `ActionCardError` code `ACTION_CARD_SKILL`, message `Load skill <skill> first, then call propose_action.` | `loads?.turn !== turn \|\| !loads.skills.has(kind.skill)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:437` | the skill was loaded in an earlier turn | `turn` is `turnBoundaryOf(agent.session).lastTurn` (`.../src/index.ts:435`); loads from code or subagents never count (`.../src/index.ts:224`) |
| `B06` | details fail the kind schema | `ActionCardError` code `ACTION_CARD_DETAILS`, message is the zod issues joined as `Invalid details: details.<path>: <message>` | `issues !== undefined` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:442` | `details:{}` for a kind whose schema requires `location` | issue text built at `.../src/index.ts:156` |
| `B07` | second card in the turn | `ActionCardError` code `ACTION_CARD_LIMIT`, message `One card per turn; the earlier card stands.` | `this.accepted.get(agent)?.turn === turn \|\| Object.values(this.view(agent.session).proposals).some(card => card.turn === turn)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:443` | two accepted calls in one turn | the logged-proposal half still fires after a restart, the in-memory half is cleared by a failed result (`.../src/index.ts:220`) |
| `B08` | tool not declared | no `propose_action` in the step's tool list, so no call and no card | `return skills !== undefined && [...this.kinds.values()].some(kind => skills.has(kind.skill))` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:416` | a fresh conversation before any card skill is loaded | feeds `when: ({ agent }) => this.declares(agent)` (`.../src/index.ts:215`); `loaded` is in-memory and survives kind unregistration only until the agent is disposed (`.../src/index.ts:233`) |
| `B09` | unknown card | Remote result `{status:'refused', reason:'unknown'}` | `proposal === undefined` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:346` | `act` with a `callId` whose proposal never logged | read from the wire-supplied id via `ownEntry`, so `toString` is not a card (`.../src/index.ts:148`) |
| `B10` | kind or verb unavailable | Remote result `{status:'refused', reason:'unavailable'}` | `kind === undefined \|\| policy === undefined` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:350` | a click on a card whose kind plugin unloaded, verb `approve` | `dismiss` is handled before this check (`.../src/index.ts:348`), which is why B11 still works without a kind |
| `B11` | dismissal settles an already-decided card | Remote result `{status:'settled', decision}` with the recorded decision; no plugin record appended | `decision !== undefined && (FINAL_PHASES.includes(decision.phase) \|\| kind?.openPhases.includes(decision.phase) !== true)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:388` | Not now on a card whose kind recorded `approved` and did not list it in `openPhases` | `FINAL_PHASES` is `['dismissed', ...DERIVED_PHASES]` (`.../src/index.ts:34`); without its kind `openPhases` is unknown, so a recorded card settles rather than being dismissed |
| `B12` | write verb in a read-only Session | Remote result `{status:'refused', reason:'read-only'}`; the kind handler never runs | `policy.writes === true && this.ctx.get('sandboxPolicy')?.resolve({ session: agent.session }).mode === 'read-only'` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:405` | kind verb `install` with `writes: true` while the Session is read-only | `sandboxPolicy` is read with `ctx.get`, so an absent service cannot refuse |
| `B13` | proposal admitted, unstarted cards replaced | the proposal joins `view.proposals`; every earlier proposal without a decision gains `{phase:'replaced'}` in `view.decisions` | `decisions[earlier.callId] === undefined` | `vendor/dsh-harness/packages/experimental/action-cards/src/projection.ts:107` | two successful calls in successive turns, the first card never clicked | admission itself is the complementary arm at `.../src/projection.ts:110`; `replaced` is derived and cannot be recorded (B14 note) |
| `B14` | recording an unknown or derived decision | `record` throws `Error`: `cannot record a decision for unregistered action "<action>"` or `phase "<phase>" is derived from the log and cannot be recorded` | `!this.kinds.has(decision.action) && !this.retired.has(decision.action)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:315` | a kind records `phase:'replaced'`, or an action that never registered | `retired` keeps an unloading kind able to record its in-flight outcome (`.../src/index.ts:300`); derived-phase throw at `.../src/index.ts:318` |
| `B15` | status notice | one user message is appended to the step's messages: summary `Action card status updated`, body `STATUS_PREAMBLE … STATUS_CLOSING` plus JSON `updates` | `Object.hasOwn(state.pendingStatus, receipt.callId)` | `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:244` | a dismissal recorded after the last notice | suppressed by `pending.length === 0` (`.../src/index.ts:243`) and by `decision.kind === 'reject' \|\| signal.aborted \|\| this.isStopping()` (`.../src/index.ts:240`); the notice's `through` seq clears `pendingStatus` at `.../src/projection.ts:87` |

Reviewed and excluded, because each adds no observable row beyond the one named: nested/code-dispatched call `agent === undefined || exec.parent !== undefined` (`.../src/index.ts:426`) — same `ACTION_CARD_*` refusal channel as B02; blank title/brief (`.../src/index.ts:440`) — same channel as B06; `refused('closing')` (`.../src/index.ts:343`) and `refused('access-denied')` (`.../src/index.ts:351`) — extra pre-handler refusal reasons on the B09/B10 path; reconcile failure and post-reconcile root closure (`.../src/index.ts:376`, `.../src/index.ts:378`) — sub-cases of B02/B10 reachable only for kinds with `reconcile`; coalescing (`.../src/index.ts:359`) — returns the in-flight promise, no change to the result; projection guards for other tool calls (`.../src/projection.ts:90`), malformed JSON (`.../src/projection.ts:92`), `isError === true` (`.../src/projection.ts:103`) and inherited events (`.../src/projection.ts:76`) — all observable as "no card, no decision"; `queued` splice arithmetic (`.../src/projection.ts:83`) — input to B03 only; duplicate kind registration throw (`.../src/index.ts:298`) — recorded under Invariants.

## Selection paths

```mermaid
flowchart TD
  E1(["propose_action(args)"])
  E2(["actionCards.act(agent, callId, verb, payload?)"])
  E3(["agent/pre-step"])
  E4(["actionCards projection fold"])
  E5(["actionCards.record(agent, decision)"])

  E1 --> D1{"skills !== undefined<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:416"}
  D1 -- "false" --> B08["B08 tool not declared"]
  D1 -- "true" --> P1{"!this.isLiveRoot(agent)<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:428"}
  P1 -- "true" --> B02["B02 not a live root"]
  P1 -- "false" --> P2{"queued >= this.config.queuedMessageLimit<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:429"}
  P2 -- "true" --> B03["B03 queued-message limit"]
  P2 -- "false" --> P3{"kind === undefined<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:434"}
  P3 -- "true" --> B04["B04 unknown action"]
  P3 -- "false" --> P4{"loads?.turn !== turn<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:437"}
  P4 -- "true" --> B05["B05 skill not loaded this turn"]
  P4 -- "false" --> P5{"issues !== undefined<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:442"}
  P5 -- "true" --> B06["B06 details fail the kind schema"]
  P5 -- "false" --> P6{"this.accepted.get(agent)?.turn === turn<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:443"}
  P6 -- "true" --> B07["B07 second card in the turn"]
  P6 -- "false" --> B01["B01 card offered"]

  E2 --> Q1{"proposal === undefined<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:346"}
  Q1 -- "true" --> B09["B09 unknown card"]
  Q1 -- "false" --> Q2{"policy === undefined<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:350"}
  Q2 -- "true" --> B10["B10 kind or verb unavailable"]
  Q2 -- "false" --> Q3{"FINAL_PHASES.includes(decision.phase)<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:388"}
  Q3 -- "true" --> B11["B11 dismissal settles an already-decided card"]
  Q3 -- "false" --> Q4{"policy.writes === true<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:405"}
  Q4 -- "true" --> B12["B12 write verb in a read-only Session"]
  Q4 -- "false" --> Z1(["kind.act result (accepted / settled / refused)"])

  E3 --> S1{"Object.hasOwn(state.pendingStatus, receipt.callId)<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:244"}
  S1 -- "true" --> B15["B15 status notice"]
  S1 -- "false" --> Z2(["no notice appended"])

  E4 --> R1{"decisions[earlier.callId] === undefined<br/>vendor/dsh-harness/packages/experimental/action-cards/src/projection.ts:107"}
  R1 -- "true" --> B13["B13 proposal admitted, unstarted cards replaced"]
  R1 -- "false" --> Z3(["recorded decision kept"])

  E5 --> T1{"!this.kinds.has(decision.action)<br/>vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:315"}
  T1 -- "true" --> B14["B14 recording an unknown or derived decision"]
  T1 -- "false" --> Z4(["plugin:action-cards/decision appended"])
```

## Invariants and traps

- The tool is declared per step from an in-memory map of skills loaded by a direct `skill` call; a subagent load and a code-dispatched load are both dropped, so a PTC preset never sees the tool — enforced at `vendor/dsh-harness/packages/experimental/action-cards/src/index.ts:224`.
- `propose_action` result and proposal are two different records: the tool result is what the model reads, the projection admission at `.../src/projection.ts:110` is what the browser reads. Editing only one leaves a card the model denies or a refusal with a visible card.
- The one-card rule is split across memory and log (`.../src/index.ts:443`); the `accepted` mark is cleared only when that call's own result is an error (`.../src/index.ts:220`), so a retry after a failed call is admitted while a success from a previous process lifetime still blocks.
- `record` accepts an action in `retired` but `act` refuses it (`.../src/index.ts:315`, `.../src/index.ts:302`): an unloading kind finishes its in-flight work yet no new user action reaches it.
- The projection's `apply` never throws on unknown records — malformed or newer decision records are skipped so one bad event cannot fail every later read of the Session (`.../src/projection.ts:116`).
- Forked Sessions inherit events below `inheritedEventCount` and fold them to no proposals and no decisions (`.../src/projection.ts:76`); a change that moves this check above the `switch` changes what a forked conversation displays.
- `pendingStatus` is acknowledged only by a `user/message` whose `source.kind === 'action-cards'` and whose `through` covers the record's seq (`.../src/projection.ts:87`); a notice written by any other producer leaves the decision pending forever.
- One operation per card is shared by `JSON.stringify([agent.id, callId])` (`.../src/index.ts:357`) and runs under `withInitiator`, so two concurrent clicks act once.
- `stateVersion: 2` on the projection (`.../src/projection.ts:71`) is the compatibility marker for the persisted fold; the wire view is summary-excluded (`.../src/types.ts:77`).
- The status-notice listener must prepend and must call `next()` (`.../src/index.ts:238`–`239`); returning without `next()` would short-circuit every later `agent/pre-step` listener.

## Verify

```
sed -n '428p;429p;434p;437p;442p;443p;446p' vendor/dsh-harness/packages/experimental/action-cards/src/index.ts
sed -n '107p;110p' vendor/dsh-harness/packages/experimental/action-cards/src/projection.ts
# from the deepseek-harness repo root (this snapshot is vendored read-only)
pnpm exec vitest run packages/experimental/action-cards/tests/tool.spec.ts
pnpm exec vitest run packages/experimental/action-cards/tests
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (`src/`, `tests/` and `locale/` only).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/action-cards`
<!-- study:end -->
