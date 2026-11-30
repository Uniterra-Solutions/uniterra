# @deepseek-ai/dsh-agent-team

<!-- study:begin -->
## Scope

This package is the `agentTeams` Cordis service: one durable shared task board per subagent-tree root, plus that root's saved Team mode. The board is not a side store — every task revision and every mode change is an event (`team/task`, `team/mode`) appended to the *root* Session log, and reads fold the same projection the browser sees, so durability and the client view cannot disagree about what a task is. Callers (the `dsh-tool-agent-team` tools, the SDK, the GUI) get: a mode bit resolved through `ctx.subagents.rootOf`, create/get/list, an eight-action compare-and-set `updateTask` that returns runtime-enriched views (`ready`, `writeScopeWarnings`), typed `TeamError` codes on every rejection, and the `agentTeam` wire projection (`enabled`, non-deleted `tasks`, optional `failure`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `agentTeams` (plugin default export) | `- name: '@deepseek-ai/dsh-agent-team'` with `{ maxTasks, defaultEnabled }` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:46` |
| `setEnabled` (remote method) | `ctx.agentTeams.setEnabled(agent, true, signal?)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:112` |
| `isEnabled` | `ctx.agentTeams.isEnabled(caller)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:94` |
| `createTask` | `ctx.agentTeams.createTask(caller, { subject, description, blockedBy?, writeScopes? }, signal?)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:128` |
| `getTask` | `ctx.agentTeams.getTask(caller, id)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:138` |
| `listTasks` | `ctx.agentTeams.listTasks(caller)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:147` |
| `updateTask` | `ctx.agentTeams.updateTask(caller, { taskId, expectedRevision, action, ... }, signal?)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:159` |
| Projection `agentTeam` (session-projection wire) | `ctx.sessionProjections` / client reads `agentTeam` off the Lead Session projection | `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:210` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Team off by default | `isEnabled` false for a fresh root; `createTask`/`getTask`/`listTasks`/`updateTask` throw `TEAM_DISABLED`; Team tools and guidance stay hidden | `config.defaultEnabled ?? false` + config `defaultEnabled=false` (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:51`) | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:71` | resume a Session that never selected Team, then call `listTasks` | default; a historical board that already holds tasks reports enabled without a saved selection (`vendor/dsh-harness/packages/team/agent-team/src/projection.ts:152`) |
| `B02` | mode selection saved | one `team/mode { enabled }` event appended to the root log, then flushed; an identical repeat appends nothing and still resolves | `this.isEnabled(root) !== enabled` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:116` | `setEnabled(lead, true)` twice → exactly one `team/mode` record | takes effect before the flush is awaited; a failed flush leaves the appended selection active and retrying it adds no duplicate |
| `B03` | non-root mode change rejected | `TeamError` code `TEAM_LEAD_REQUIRED`, nothing appended | `root !== agent` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:114` | a continuable child calls `setEnabled(child, true)` | owner is `ctx.subagents.rootOf(agent)` (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:113`) |
| `B04` | startup auto-enable | a new root Session receives `team/mode { enabled: true }` during `agent/created`; a failed save rejects Agent creation | `source !== 'startup' \|\| agent.session.header.origin === 'subagent'` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:82` | mount with `defaultEnabled: true` and open a new root Session | saved selection wins first: `agent.session…enabled !== undefined` returns (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:83`), so resuming never applies the default; only registered `if (this.defaultEnabled)` (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:79`) |
| `B05` | removed config key rejects load | service construction throws `TEAM_INVALID_CONFIG` naming the key; the plugin does not activate | `Object.hasOwn(config, key)` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:63` | `- name: '@deepseek-ai/dsh-agent-team'` with `maxMembers: 4` | keys `maxMembers`, `maxMessageBytes`, `disposalTimeoutMs` (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:35`); `maxTasks` not a positive safe integer also rejects (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:39`) |
| `B06` | task board disabled | every task call throws `TEAM_DISABLED`; nothing is appended | `state.enabled !== true` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:43` | `createTask` on a root where Team was never enabled | checked when the queued operation starts, not when the call is made; an admitted operation finishes (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:58`) |
| `B07` | task limit reached | `TEAM_TASK_LIMIT`; no event appended, board unchanged | `active >= this.maxTasks` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:60` | `maxTasks: 2` then a third `createTask` | counts non-deleted tasks only (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:59`); default 256 (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:32`) |
| `B08` | action dispatch | one transition is committed at `revision+1`: `claim` → `in_progress` + caller owner, `release`/`reopen` → `pending` and owner cleared, `edit` replaces only supplied fields, `set_dependencies` replaces `blockedBy`, `complete` → `completed`, `reassign` sets or clears the owner, `delete` → `deleted`; the returned view carries the new revision | `switch (request.action)` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:141` | `{ action: 'complete' }` on an in-progress task owned by the caller | `reassign` is lead-only (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:189` → `TEAM_LEAD_REQUIRED`); the candidate is revalidated as a DAG (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:267`); reassign resolves a continuable descendant or throws `TEAM_MEMBER_NOT_FOUND` (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:235`) |
| `B09` | stale revision | `TEAM_TASK_STALE_REVISION` naming the expected and current revision; nothing appended | `current.revision !== request.expectedRevision` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:128` | two updates both sent with `expectedRevision: 1`; the second fails | per-Lead queue serializes them (`vendor/dsh-harness/packages/team/agent-team/src/journal.ts:46`) |
| `B10` | unauthorized mutation | `TEAM_TASK_UNAUTHORIZED` for a caller who is neither the Lead nor the owner | `!lead && !owner` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:138` | a sibling subagent releases a task another member owns | guards `release`, `edit`, `set_dependencies`, `complete`, `reopen`, `delete`; `claim` uses its own owner check (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:143` → `TEAM_TASK_ALREADY_CLAIMED`) |
| `B11` | claim blocked | `TEAM_TASK_BLOCKED` when the task is not pending or any blocker is not `completed`; no owner assigned | `current.status !== 'pending' \|\| !taskReady(state, current)` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:146` | claim task-2 whose only blocker task-1 is still `pending` | `taskReady` = every blocker `completed` (`vendor/dsh-harness/packages/team/agent-team/src/task-view.ts:23`) |
| `B12` | delete with dependents | `TEAM_TASK_HAS_DEPENDENTS` naming the still-blocked task; no tombstone written | `dependent !== undefined` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:208` | delete task-1 while task-2 lists it in `blockedBy` | only a non-deleted other task counts (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:206`) |
| `B13` | tombstone hidden from list | `listTasks` omits deleted tasks, `getTask` still returns the tombstone, the `agentTeam` wire view omits it; mutating a tombstone throws `TEAM_TASK_DELETED` | `task.status !== 'deleted'` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:105` | create, claim and delete task-1: `getTask('task-1')` returns status `deleted`, `listTasks()` returns `[]` | `get` has no filter (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:92`); tombstone mutation rejected at `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:134`; wire filter `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:182` |
| `B14` | persistence unconfirmed | `TEAM_TASK_PERSISTENCE_UNCONFIRMED` after the revision is already visible; the message says to read the task before retrying | `!participated` | `vendor/dsh-harness/packages/team/agent-team/src/journal.ts:66` | mount with no session-persistence listener and call `createTask` | append happens before the `try` (`vendor/dsh-harness/packages/team/agent-team/src/journal.ts:63`), so visibility is not rolled back |
| `B15` | projection failure latched | the latched message is thrown as a plain `Error` by every later read and mutation; tasks stay at the last valid state and the client view carries `failure` | `projection.failure !== undefined` | `vendor/dsh-harness/packages/team/agent-team/src/journal.ts:34` | replay a log whose second revision is `3` instead of `2` (`vendor/dsh-harness/packages/team/agent-team/src/projection.ts:139`) | failure text set at `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:122`; once set, later `team/task` events are ignored (`vendor/dsh-harness/packages/team/agent-team/src/projection.ts:113`) |

## Selection paths

```mermaid
flowchart TD
  LOAD(["mount '@deepseek-ai/dsh-agent-team'"])
  MODE(["setEnabled(agent, enabled, signal?)"])
  CREATE(["createTask(caller, { subject, description })"])
  READ(["getTask(caller, id) / listTasks(caller)"])
  UPDATE(["updateTask(caller, { taskId, expectedRevision, action })"])

  CFG1{"Object.hasOwn(config, key)<br/>vendor/dsh-harness/packages/team/agent-team/src/index.ts:63"}
  CFG2{"config.defaultEnabled ?? false<br/>vendor/dsh-harness/packages/team/agent-team/src/index.ts:71"}
  CFG3{"source !== 'startup' || agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/team/agent-team/src/index.ts:82"}
  EN1{"root !== agent<br/>vendor/dsh-harness/packages/team/agent-team/src/index.ts:114"}
  EN2{"this.isEnabled(root) !== enabled<br/>vendor/dsh-harness/packages/team/agent-team/src/index.ts:116"}
  ST{"projection.failure !== undefined<br/>vendor/dsh-harness/packages/team/agent-team/src/journal.ts:34"}
  ENABLED{"state.enabled !== true<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:43"}
  FILTER{"task.status !== 'deleted'<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:105"}
  LIMIT{"active >= this.maxTasks<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:60"}
  CAS{"current.revision !== request.expectedRevision<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:128"}
  AUTH{"!lead && !owner<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:138"}
  DISPATCH{"switch (request.action)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:141"}
  CLAIM{"current.status !== 'pending' || !taskReady(state, current)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:146"}
  DEPENDENT{"dependent !== undefined<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:208"}
  FLUSH{"!participated<br/>vendor/dsh-harness/packages/team/agent-team/src/journal.ts:66"}

  B01["B01 Team off by default"]
  B02["B02 mode selection saved"]
  B03["B03 non-root mode change rejected"]
  B04["B04 startup auto-enable"]
  B05["B05 removed config key rejects load"]
  B06["B06 task board disabled"]
  B07["B07 task limit reached"]
  B08["B08 dispatched arm committed"]
  B09["B09 stale revision"]
  B10["B10 unauthorized mutation"]
  B11["B11 claim blocked"]
  B12["B12 delete with dependents"]
  B13["B13 tombstone hidden from list"]
  B14["B14 persistence unconfirmed"]
  B15["B15 projection failure latched"]

  OKG(["task view, tombstone included"])
  OKL(["non-deleted task views"])
  ADMITTED(["candidate task at revision+1"])

  LOAD --> CFG1
  CFG1 -- "yes" --> B05
  CFG1 -- "no" --> CFG2
  CFG2 -- "false (default)" --> B01
  CFG2 -- "true" --> CFG3
  CFG3 -- "no" --> B04
  CFG3 -- "yes (descendant or non-startup)" --> B01

  MODE --> EN1
  EN1 -- "yes" --> B03
  EN1 -- "no" --> EN2
  EN2 -- "yes" --> B02
  EN2 -- "no (already selected)" --> B01

  CREATE --> ST
  READ --> ST
  UPDATE --> ST
  ST -- "yes" --> B15
  ST -- "no" --> ENABLED
  ENABLED -- "yes" --> B06
  ENABLED -- "no, getTask" --> OKG
  ENABLED -- "no, listTasks" --> FILTER
  FILTER -- "yes (deleted)" --> B13
  FILTER -- "no" --> OKL
  ENABLED -- "no, createTask" --> LIMIT
  LIMIT -- "yes" --> B07
  LIMIT -- "no" --> ADMITTED
  ENABLED -- "no, updateTask" --> CAS
  CAS -- "yes" --> B09
  CAS -- "no" --> AUTH
  AUTH -- "yes" --> B10
  AUTH -- "no" --> DISPATCH
  DISPATCH -- "claim" --> CLAIM
  DISPATCH -- "delete" --> DEPENDENT
  DISPATCH -- "release / edit / set_dependencies / complete / reopen / reassign" --> ADMITTED
  CLAIM -- "yes" --> B11
  CLAIM -- "no" --> ADMITTED
  DEPENDENT -- "yes" --> B12
  DEPENDENT -- "no" --> ADMITTED
  ADMITTED --> FLUSH
  FLUSH -- "yes" --> B14
  FLUSH -- "no" --> B08
```

## Invariants and traps

- One event stream, no side store: every mutation appends `root.session.append('team/task', { version: 2, teamId, task })` to the **root** Session and then flushes; `get`/`list` read that same projection, so a failed flush leaves a visible but unconfirmed revision — enforced at `vendor/dsh-harness/packages/team/agent-team/src/journal.ts:63` and `vendor/dsh-harness/packages/team/agent-team/src/journal.ts:65`.
- Revisions must start at 1 and increment by exactly one; a gap latches `failure` instead of being repaired — `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:136` and `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:139`.
- Mutations serialize per Lead Session: the next operation chains on the previous promise even after a rejection, and the tail is deleted only when it is still the current tail — `vendor/dsh-harness/packages/team/agent-team/src/journal.ts:46` and `vendor/dsh-harness/packages/team/agent-team/src/journal.ts:52`.
- `ready` is derived on every read, never stored: `task.status === 'pending' && taskReady(state, task)` — `vendor/dsh-harness/packages/team/agent-team/src/task-view.ts:53`; readiness compares blocker status, not blocker readiness.
- Write scopes are advisory path prefixes, not locks: overlaps only produce `writeScopeWarnings` on other `in_progress` tasks and never reject a mutation — `vendor/dsh-harness/packages/team/agent-team/src/task-view.ts:39`, normalized by `vendor/dsh-harness/packages/team/agent-team/src/validation.ts:27`.
- Mode is evaluated when the queued operation starts, inside the transaction, so enqueued work sees a mode flip made after the call — `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:58`.
- A board that already holds tasks reads as enabled without a saved selection — `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:152`; a `team/mode` event before `inheritedEventCount` is ignored, so a fork inherits tasks but not mode — `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:110`.
- `ownerName` without `ownerId` is rejected by the persisted-task schema, so old records with a bare name fail the projection — `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:39`.
- Team wire view identity is cached on the task array and rebuilt when the mode differs, so a mode flip must rebuild the view — `vendor/dsh-harness/packages/team/agent-team/src/projection.ts:197`.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/team/agent-team/tests/team.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/team/agent-team/tests/projection-events.spec.ts packages/team/agent-team/tests/persistence.spec.ts
cd vendor/dsh-harness && pnpm vitest run --config vitest.e2e.config.ts packages/team/agent-team/tests/built-lib.e2e.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds message catalogs and `tests/` holds the specs above. The sibling `vendor/dsh-harness/packages/team/tool-agent-team/` is the model-facing consumer of this service and owns its own tool schemas.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/team/agent-team`
<!-- study:end -->
