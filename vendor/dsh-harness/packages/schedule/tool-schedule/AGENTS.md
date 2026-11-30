# tool-schedule

<!-- study:begin -->
## Scope

Registers the four model-facing scheduled-task tools (`schedule_create`, `schedule_list`, `schedule_view`, `schedule_edit`) plus a shared authorization paragraph into the scope that mounts the plugin. Each call acts on the Host-wide task store through `ctx.schedule` by task id — only a delivery target names a Session — and every call is refused unless it comes from a root Agent that dispatched a tool call. The package owns the tool schemas, the model-visible task projection, the caller/subagent guard, and the error-code envelope; recurrence validation, storage, conflict detection, and delivery stay in `dsh-schedule`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin mount | `ctx.plugin(@deepseek-ai/dsh-tool-schedule)` in a scope | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:350` |
| exported tool `schedule_create` | model call `schedule_create({title, prompt, rrule, target})` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:372` |
| exported tool `schedule_list` | model call `schedule_list({active?, limit?, offset?})` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:394` |
| exported tool `schedule_view` | model call `schedule_view({id})` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:419` |
| exported tool `schedule_edit` | model call `schedule_edit({id, action, title?, prompt?, rrule?, target?, active?, expectedUpdatedAt?})` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:435` |
| system-prompt section `tool:schedule` | prompt assembly for a scope | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:359` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Schedule service unavailable | none of the four tools exists and `tool:schedule` guidance is absent from the prompt | `ctx.inject(['schedule'], registerScheduleTools)` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:351` | composition without the Host `schedule` service | mode; guidance text is re-gated per scope at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:362` |
| `B02` | call without a caller Agent | `internal_error`, operation never runs | `if (agent === undefined) return internalError()` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:305` | direct `tools.execute` outside an agent dispatch | default guard, not reachable through model dispatch |
| `B03` | delegated subagent | `subagent_session`, every tool refuses | `if (delegationDepthOf(agent) > 0) {` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:306` | subagent at delegation depth 1 calls `schedule_list` | cross: depth from `vendor/dsh-harness/packages/subagent/subagent/src/depth.ts:28` |
| `B04` | declared input failure | `{code, message}` with the service's code returned to the model | `if (code !== undefined) return { code, message: error.message }` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:314` | `schedule_create` with an empty prompt → `invalid_prompt` | undeclared codes and non-input failures become `internal_error` (`vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:316`) |
| `B05` | target this_session | stored target is `{kind: 'session', sessionId: caller}` | `if (target === 'this_session') return { kind: 'session', sessionId: agent.session.id }` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:330` | `schedule_create` with `target: 'this_session'` | |
| `B06` | target new / new_once | stored target kind is `new_once` or `new`; `create` carries only a known cwd and composed preset | default when `target` is `new_once` or `new` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:336` | `target: 'new_once'` from a Session with a cwd | default arm of `targetFor`; preset omitted when the roster has none (`vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:337`) |
| `B07` | created rrule task | result matches `TASK_SCHEMA` with `id`, `scheduledAt`, `scheduledAtLocal`; Host bookkeeping already stripped | `timing: { kind: 'rrule', rrule: args.rrule }` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:387` | valid `DTSTART`+`RRULE` create | default path of `schedule_create`; projection at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:269` |
| `B08` | list filter and page | `active` omitted → all tasks active-first; `true`/`false` filters status; page defaults `limit=100`, `offset=0` | `request.active === undefined \|\| (entry.status === 'active') === request.active` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:417` | `schedule_list({})` | cross; local forwarding at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:410` |
| `B09` | invalid page bounds | `invalid_rule` error, no page returned | `if (!Number.isSafeInteger(limit) \|\| limit < 1 \|\| limit > MAX_LIST_LIMIT \|\| !Number.isSafeInteger(offset) \|\| offset < 0) {` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:140` | `schedule_list({limit: 999})` | cross; local call at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:409` |
| `B10` | view found | projected task, no bookkeeping fields | `'kind' in result ? modelTask(result) : result` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:429` | `schedule_view({id})` for a live id | default path; strips `involvedSessionIds`, `createdAt`, `executionActive`, `deliveryFloorEndsAt` |
| `B11` | view miss | `{id, code: 'schedule_not_found'}` | `return task === undefined ? { id: request.id, code: 'schedule_not_found' } : this.entry(task)` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:453` | `schedule_view({id: 'unknown'})` | cross; local call at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:428`; same miss in edit at `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:570` |
| `B12` | update without fields | `invalid_selector`, service not called | `if (Object.keys(patch).length === 0) {` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:478` | `{id, action: 'update'}` only | local rejection |
| `B13` | delete with patch fields | `invalid_selector`, delete not sent | `if (PATCH_FIELDS.some(field => args[field] !== undefined)) {` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:466` | `{id, action: 'delete', title: 'x'}` | `PATCH_FIELDS` at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:252` |
| `B14` | delete applied | `{id, deleted: true}`; queued messages are not retracted | `if (args.action === 'delete') {` | `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:465` | `{id, action: 'delete', expectedUpdatedAt: <latest>}` | outcome write at `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:574` |
| `B15` | stale edit | `schedule_conflict`, nothing written | `if (request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== (current.updatedAt ?? null)) {` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:571` | edit with `expectedUpdatedAt` from an older read | cross; local request built at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:463` |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(@deepseek-ai/dsh-tool-schedule)"]) --> P1{"ctx.inject(['schedule'], registerScheduleTools)<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:351"}
  P1 -- "resolved" --> E2(["schedule_create / schedule_list / schedule_view / schedule_edit"])
  P1 -- "unresolved" --> B01["B01 no tools, no guidance"]
  E2 --> P2{"agent === undefined<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:305"}
  P2 -- "yes" --> B02["B02 internal_error"]
  P2 -- "no" --> P3{"delegationDepthOf(agent) > 0<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:306"}
  P3 -- "yes" --> B03["B03 subagent_session"]
  P3 -- "no" --> OP["operation runs for the calling Agent"]
  OP -- "returns" --> OK["tool result (tool paths below)"]
  OP -- "throws" --> P4{"error instanceof ScheduleInputError<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:312"}
  P4 -- "declared code" --> B04["B04 declared error code"]
  P4 -- "undeclared or other failure" --> X1["internal_error at vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:316"]
```

```mermaid
flowchart TD
  C1(["schedule_create({title, prompt, rrule, target})"]) --> PC{"target === 'this_session'<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:330"}
  C1 --> B07["B07 stored rrule task returned"]
  PC -- "yes" --> B05["B05 this_session target"]
  PC -- "no" --> B06["B06 new / new_once target"]
  L1(["schedule_list({active?, limit?, offset?})"]) --> PL{"request.active === undefined<br/>vendor/dsh-harness/packages/schedule/schedule/src/index.ts:417"}
  PL -- "undefined" --> B08["B08 all tasks, paged 100/0"]
  L1 --> PP{"limit > MAX_LIST_LIMIT<br/>vendor/dsh-harness/packages/schedule/schedule/src/index.ts:140"}
  PP -- "invalid" --> B09["B09 invalid_rule, no page"]
  V1(["schedule_view({id})"]) --> PV{"'kind' in result<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:429"}
  PV -- "task" --> B10["B10 projected task"]
  PV -- "miss" --> B11["B11 schedule_not_found"]
  D1(["schedule_edit({id, action, ...})"]) --> PA{"args.action === 'delete'<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:465"}
  PA -- "delete" --> PD{"PATCH_FIELDS.some(field => args[field] !== undefined)<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:466"}
  PD -- "present" --> B13["B13 invalid_selector"]
  PD -- "absent" --> PN{"current === undefined<br/>vendor/dsh-harness/packages/schedule/schedule/src/index.ts:570"}
  PA -- "update" --> PU{"Object.keys(patch).length === 0<br/>vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:478"}
  PU -- "empty" --> B12["B12 invalid_selector"]
  PU -- "non-empty" --> PN
  PN -- "miss" --> X3["schedule_not_found"]
  PN -- "found" --> PE{"request.expectedUpdatedAt !== (current.updatedAt ?? null)<br/>vendor/dsh-harness/packages/schedule/schedule/src/index.ts:571"}
  PE -- "stale" --> B15["B15 schedule_conflict"]
  PE -- "match, delete" --> B14["B14 deleted true"]
  PE -- "match, update" --> X2["updated task"]
```

## Invariants and traps

- Registration happens only after the `schedule` service resolves, and registration is an effect of the mounting scope: disposing the scope removes all four tools and the guidance section — enforced at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:351` (behaviour pinned by the disposal test at `vendor/dsh-harness/packages/schedule/tool-schedule/tests/tool-schedule.spec.ts:603`).
- The guidance text is evaluated at prompt-assembly time and checks only `schedule_create` and `schedule_edit`; a future scope that exposes only `schedule_list`/`schedule_view` gets no authorization paragraph — predicate at `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:362`.
- The model never sees an undeclared error: each tool declares its codes in an output-schema enum (`vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:179`) and the catch maps unmatched codes to `internal_error` (`vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:314`). Adding a code means adding it to `CREATE_ERRORS`/`LIST_ERRORS`/`EDIT_ERRORS` (`vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:154`), or it is silently masked.
- Task projection withholds `involvedSessionIds`, `createdAt`, `executionActive`, and `deliveryFloorEndsAt`, and adds `lastDelivery` only when one exists — `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:269` and `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:273`. Do not widen the result without deciding the model-visible contract.
- `schedule_list` and `schedule_view` declare `isConcurrencySafe: () => true` and activate no target Session — `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:406` and `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:426`.
- A `new_once`/`new` target captures the caller's cwd and composed preset at create time; a later edit that supplies `target` replaces both — `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:331`.
- `expectedUpdatedAt` is compared against `current.updatedAt ?? null` before the write, so a conflict changes nothing — `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:571`. Deletion does not retract already-queued messages (`vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:207`).
- The four tools are registered into the mounting scope, so a preset decides which agents receive them; a mount without an Agent scope registers them but every dispatch is refused as `internal_error` — `vendor/dsh-harness/packages/schedule/tool-schedule/src/index.ts:305` (not enforced elsewhere: tool visibility is scope-keyed, the guard is the only enforcement).

## Verify

```
pnpm vitest run packages/schedule/tool-schedule/tests/tool-schedule.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/schedule/tool-schedule`
<!-- study:end -->
