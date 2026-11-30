# dsh-goal

<!-- study:begin -->
## Scope

Callers get an event-sourced, compare-and-set goal lifecycle for exactly one session: `ctx.goals` turns a create request into a durable `goal/change` session event, returns a detached view (objective, durable phase, `roundsStarted` versus `maxGoalRounds`, blocker reason, and a process-local `activation` of `armed` / `disarmed`), and rejects every mutation whose `{ id, revision }` is not the current one. The service also registers the `goal` session projection, whose wire value is the current goal or `null`, and whose strict replay either advances `roundsStarted` on an admitted goal-sourced `user/message` or records a sticky `failure`. It does not decide *when* an armed goal continues: scheduling belongs to consumers such as `dsh-goal-round-driver` (`README.md:157`). The `./types` and `./client` subpaths are type-only re-exports (`src/types.ts:1`, `src/client.ts:10`) with no runtime branch; `tests/` is not a package root.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `ctx.goals` service (`GoalService`, default export) | `ctx.plugin(GoalService)`, then `ctx.goals.get(agent)` / `create` / `edit` / `pause` / `resume` / `complete` / `block` / `clear` / `disarm` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:236` |
| Remote goal operations | the `@Remote`-decorated host methods `get`, `edit`, `pause`, `resume`, `complete`, `clear`, plus `remoteExportCreate` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:278` |
| `goal` session projection | `ctx.sessionProjections.register(goalProjectionDefinition)` publishes projection key `goal` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:158` |
| `applyGoalProjection` export | fold one projection state over one `SessionEvent` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:142` |
| `decodeGoalChange` / `applyGoalChange` / `foldGoal` exports | replay helpers for importers that own their own event loop | `vendor/dsh-harness/packages/goal/goal/src/fold.ts:134` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | read with no current goal | `get` (and `disarm`) return `undefined`; the projection wire value is `null` | `state === null` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:629` | `ctx.goals.get(agent)` on a fresh session, and again after `clear` | default for `get`; wire value comes from `view: state => state.current` (`index.ts:163`) |
| `B02` | create rejected, goal exists | throws `GoalError` `GOAL_ALREADY_EXISTS`, message names the id and its phase; no event appended | `current !== undefined && current.phase !== 'complete'` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:309` | `create(agent, {objective:'b'})` while a goal is `active`, `paused` or `blocked` | only a `complete` goal is replaceable; input resolution (`index.ts:306`) and the live-agent check (`index.ts:307`) run before this gate |
| `B03` | create accepted | durable create at `revision: 1`, `phase: active`, `roundsStarted: 0`; view is `armed`; `goal/changed` emitted with the new ref | `request.maxGoalRounds ?? defaultMaxGoalRounds` plus config `defaultMaxGoalRounds` default `256` (`vendor/dsh-harness/packages/goal/goal/src/index.ts:240`) | `vendor/dsh-harness/packages/goal/goal/src/index.ts:214` | `create(agent, {objective:'ship the migration'})` yields `maxGoalRounds: 256` | default for `create`; an explicit cap takes the same commit with the caller's value; commit at `index.ts:320` |
| `B04` | edit with no replacement field | throws `GoalError` `GOAL_INVALID_EDIT`; revision unchanged | `request.objective === undefined && request.maxGoalRounds === undefined` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:335` | `edit(agent, ref, {})` | the CAS check at `index.ts:333` runs first, so a stale ref reports `GOAL_STALE_REVISION` instead; the accepted path replaces only the supplied fields (`index.ts:341`) |
| `B05` | mutation preconditions rejected | throws `GOAL_AGENT_NOT_LIVE`, `GOAL_NOT_FOUND`, or `GOAL_STALE_REVISION`; no append, no event | `ref.id !== current.id \|\| ref.revision !== current.revision` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:461` | `pause(agent, {id, revision: 1})` after an edit raised the goal to revision 2 | precedence: `this.ctx.agents.get(agent.id) !== agent` (`index.ts:472`) then `state === null` → `GOAL_NOT_FOUND` (`index.ts:459`) then this stale-ref gate |
| `B06` | accepted mutation applies activation | view carries the requested `activation` (`armed` after `create`/`resume`, `disarmed` after `pause`/`complete`/`block`/`clear`); `goal/changed` emitted after the append | `SessionSeq(runtime.pendingActivation.offset) === event.seq` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:614` | `resume` on a `paused` goal returns `activation: 'armed'` and revision +1 | default for every accepted mutation; `pendingActivation` is set before `append` (`index.ts:610`) and cleared in `finally` (`index.ts:616`); notification at `index.ts:624` |
| `B07` | pause / complete phase gate | throws `GoalError` `GOAL_INVALID_TRANSITION` naming the operation and the expected phases; revision unchanged | `!allowed.includes(current.phase)` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:539` | `pause` on a `paused` goal; `complete` on a `complete` goal | `allowed` is `['active']` for pause (`index.ts:355`) and `['active', 'paused', 'blocked']` for complete (`index.ts:398`) |
| `B08` | resume gates | throws `GoalError` `GOAL_INVALID_TRANSITION`: not resumable, already armed, or round budget exhausted | `!resumable.includes(current.phase)` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:371` | `resume` on a `complete` goal; then on an `active` + `armed` goal; then with `roundsStarted: 256` against `maxGoalRounds: 256` | `resumable` is `['active', 'paused', 'blocked']` (`index.ts:370`); later gates quote `current.phase === 'active' && runtime.activation === 'armed'` (`index.ts:374`) and `currentState.roundsStarted >= current.maxGoalRounds` (`index.ts:377`) |
| `B09` | block from a non-active phase | throws `GoalError` `GOAL_INVALID_TRANSITION`; blocker reason is not even validated | `current.phase !== 'active'` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:415` | `block(agent, ref, {code:'needs-input', message:'…'})` on a `paused` goal | the phase gate precedes `resolveBlockReason` (`index.ts:423`), so phase errors win over reason errors |
| `B10` | block reason malformed | throws `GoalError` `GOAL_INVALID_BLOCK_REASON`; no append | `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(code)` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:225` | `{code: 'Limit', message: 'x'}` or `{code: 'limit', message: '   '}` | the record check and empty-message test share the enclosing guard (`index.ts:225`); the accepted reason is trimmed (`index.ts:232`) |
| `B11` | clear | returns the tombstone `{ id, revision: current.revision + 1 }`; projection `current` becomes `null`; `goal/changed` carries no `goal` | `change.operation === 'clear'` | `vendor/dsh-harness/packages/goal/goal/src/fold.ts:261` | `clear(agent, {id, revision: 3})` returns revision 4 | default for `clear`; tombstone built at `index.ts:439`, commit at `index.ts:447`; a second clear reports `GOAL_NOT_FOUND` (`index.ts:459`); replay rejects a clear with no current goal (`fold.ts:275`) |
| `B12` | invalid objective or round cap | throws `GoalError` `GOAL_INVALID_MAX_ROUNDS`, or `GOAL_INVALID_OBJECTIVE` for a blank/non-string objective; no append | `!Number.isSafeInteger(value) \|\| value < 1` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:196` | `create(agent, {objective:'x', maxGoalRounds: 0})`, or `create(agent, {objective:'   '})` | the objective companion quotes `typeof value !== 'string' \|\| value.trim().length === 0` (`index.ts:204`) and the accepted objective is trimmed (`index.ts:207`); the same resolution serves `create` and `edit` (`index.ts:341`) |
| `B13` | goal round admission | a matching source advances `roundsStarted`; any mismatch throws inside the strict fold, so the projection records `failure` and `ctx.goals.get` then throws | `current === undefined \|\| current.phase !== 'active' \|\| source.goalId !== current.id \|\| source.revision !== current.revision \|\| source.round !== state.roundsStarted + 1 \|\| source.round > current.maxGoalRounds` | `vendor/dsh-harness/packages/goal/goal/src/fold.ts:325` | a goal-sourced `user/message` with `round: 3` while `roundsStarted` is 1 | quote spans `fold.ts:325-327`; only `source.kind === 'goal'` messages reach here (`fold.ts:321`, `fold.ts:176`); admission writes `state.roundsStarted = source.round` (`fold.ts:330`) |
| `B14` | projection ignores unrelated events | returns the same state reference; wire value unchanged | `event.type !== 'goal/change' && (event.type !== 'user/message' \|\| event.data.source.kind !== 'goal')` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:144` | an `assistant/message` or a non-goal `user/message` appended to the session | default for the projection; the sticky-failure short-circuit is checked first (`index.ts:143`) |
| `B15` | activation edge suppressed when unchanged | no `goal/activation-changed` emitted, so a UI listener sees no duplicate edge; otherwise the event carries `sessionId` plus the exact current `{ id, revision, activation }`, or no goal | `runtime.activation === activation` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:499` | two consecutive `agent/created` edges for the same session emit only the first disarm | guard at `index.ts:499`; emit at `index.ts:504`; a failed projection suppresses the event too (`index.ts:502`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.goals.get(agent)"])
  E2(["ctx.goals.create(agent, request)"])
  E3(["ctx.goals.edit / pause / resume / complete / block / clear"])
  E4(["agent/created or session/event activation edge"])
  A1{"state === null<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:629"}
  A1V["GoalView with activation<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:630"]
  A2{"!Number.isSafeInteger(value) || value < 1<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:196"}
  A3{"current !== undefined && current.phase !== 'complete'<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:309"}
  A4{"request.maxGoalRounds ?? defaultMaxGoalRounds<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:214"}
  A5{"this.ctx.agents.get(agent.id) !== agent<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:472"}
  A6{"ref.id !== current.id || ref.revision !== current.revision<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:461"}
  A7{"request.objective === undefined && request.maxGoalRounds === undefined<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:335"}
  A8{"!allowed.includes(current.phase)<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:539"}
  A9{"!resumable.includes(current.phase)<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:371"}
  A10{"current.phase !== 'active'<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:415"}
  A11{"regex lower-kebab-case code test<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:225"}
  A12{"change.operation === 'clear'<br/>vendor/dsh-harness/packages/goal/goal/src/fold.ts:261"}
  A13{"runtime.activation === activation<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:499"}
  A14["goal/activation-changed emitted<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:504"]
  B01["B01 get: no current goal returns undefined"]
  B02["B02 create rejected: GOAL_ALREADY_EXISTS"]
  B03["B03 create accepted, cap defaulted, armed"]
  B04["B04 edit rejected: GOAL_INVALID_EDIT"]
  B05["B05 precondition rejected: not live / not found / stale ref"]
  B06["B06 accepted mutation applies activation"]
  B07["B07 pause or complete rejected: GOAL_INVALID_TRANSITION"]
  B08["B08 resume rejected: GOAL_INVALID_TRANSITION"]
  B09["B09 block rejected from non-active phase"]
  B10["B10 block reason rejected: GOAL_INVALID_BLOCK_REASON"]
  B11["B11 clear tombstone returned, current becomes null"]
  B12["B12 input rejected: GOAL_INVALID_MAX_ROUNDS or GOAL_INVALID_OBJECTIVE"]
  B15["B15 activation edge suppressed, no event"]
  E1 --> A1
  A1 -- yes --> B01
  A1 -- no --> A1V
  E2 --> A2
  A2 -- yes --> B12
  A2 -- no --> A3
  A3 -- yes --> B02
  A3 -- no --> A4
  A4 -- "cap resolved" --> B03
  E3 --> A5
  A5 -- yes --> B05
  A5 -- no --> A6
  A6 -- yes --> B05
  A6 -- "no (edit)" --> A7
  A7 -- yes --> B04
  A7 -- no --> B06
  A6 -- "no (pause / complete)" --> A8
  A8 -- yes --> B07
  A8 -- no --> B06
  A6 -- "no (resume)" --> A9
  A9 -- yes --> B08
  A9 -- no --> B06
  A6 -- "no (block)" --> A10
  A10 -- yes --> B09
  A10 -- no --> A11
  A11 -- yes --> B10
  A11 -- no --> B06
  A6 -- "no (clear)" --> A12
  A12 -- yes --> B11
  E4 --> A13
  A13 -- yes --> B15
  A13 -- no --> A14
```

```mermaid
flowchart TD
  E5(["goal projection apply(state, event)"])
  C1{"state.failure !== null<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:143"}
  C1T["failure retained; ctx.goals.get throws<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:480"]
  C2{"event.type !== 'goal/change' && (event.type !== 'user/message' || event.data.source.kind !== 'goal')<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:144"}
  C3{"event.type === 'goal/change'<br/>vendor/dsh-harness/packages/goal/goal/src/fold.ts:314"}
  C3T["decodeGoalChange validates the change<br/>vendor/dsh-harness/packages/goal/goal/src/fold.ts:134"]
  C4{"current === undefined || current.phase !== 'active' || source.goalId !== current.id || source.revision !== current.revision || source.round !== state.roundsStarted + 1 || source.round > current.maxGoalRounds<br/>vendor/dsh-harness/packages/goal/goal/src/fold.ts:325"}
  C4T["round admitted: roundsStarted = source.round<br/>vendor/dsh-harness/packages/goal/goal/src/fold.ts:330"]
  B13["B13 goal round admission or replay failure"]
  B14["B14 unrelated event ignored, same state"]
  E5 --> C1
  C1 -- yes --> C1T
  C1 -- no --> C2
  C2 -- yes --> B14
  C2 -- no --> C3
  C3 -- yes --> C3T
  C3 -- no --> C4
  C4 -- yes --> B13
  C4 -- no --> C4T
```

## Invariants and traps

- Activation is never persisted: a new runtime state starts `disarmed` (`vendor/dsh-harness/packages/goal/goal/src/index.ts:489`) and every `agent/created` edge resets it to `disarmed` (`index.ts:259`), so after a session-start edge an active goal is inert until someone calls `resume`.
- A failed replay is sticky and poisons host access: `state.failure !== null` short-circuits every later event (`index.ts:143`) and `get` then throws a plain `Error`, not a coded `GoalError` (`index.ts:480`); a caller matching `GoalErrorCode` cannot catch it by code.
- A throwing append must not leave the goal armed: `commit` records `pendingActivation` before `append` (`index.ts:610`), applies activation only at the matching seq (`index.ts:614`), and clears the intent in `finally` (`index.ts:616`); the `session/event` listener derives activation from that same pending edge (`index.ts:265`).
- Mutation timestamps never move backward: `nextMutationTime` clamps to `Math.max(Date.now(), state.updatedAt)` (`index.ts:574`) because the fold rejects `change.updatedAt < state.updatedAt` (`fold.ts:210`).
- Objectives are stored trimmed (`index.ts:207`) and the fold demands exact trim equality (`fold.ts:94`): any writer that appends an untrimmed objective makes replay fail for that session.
- `seenGoalIds` outlives a clear (`types.ts:123`) and the fold rejects reuse (`fold.ts:292`), so a cleared id cannot be recreated; the checkpoint schema also requires the current id to stay in that set (`index.ts:88`). `stateVersion` is `6` (`index.ts:164`).
- Clear tombstones the *next* revision (`index.ts:439`) and the projection then holds `current: null`, so a repeated clear with the same ref reports `GOAL_NOT_FOUND` rather than `GOAL_STALE_REVISION`.
- Error precedence inside one call is fixed: `create` resolves input (`index.ts:306`) before the live-agent check (`index.ts:307`) before the existing-goal gate (`index.ts:309`); `block` checks the phase (`index.ts:415`) before the reason (`index.ts:423`).
- `create` returns the full view on the host path but only `{ ref }` through the remote wrapper (`index.ts:648`); a remote caller that needs `activation` or `roundsStarted` must call `get`.
- The projection's `failure` field is served to host consumers only; the wire value is just `state.current` (`index.ts:163`), so a UI keeps showing the last valid goal while every host mutation fails — not enforced by a type, only by that literal.

## Verify

```
pnpm vitest run packages/goal/goal/tests/goal.spec.ts
pnpm vitest run packages/goal/goal/tests/projection.spec.ts
pnpm run test:e2e -- packages/goal/goal/tests/goal.e2e.ts   # self-skips without DEEPSEEK_API_KEY
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/` is flat (`index.ts`, `fold.ts`, `domain.ts`, `types.ts`, `runtime.ts`, `client.ts`) and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/goal/goal`
<!-- study:end -->
