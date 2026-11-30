# tool-todo (`@deepseek-ai/dsh-tool-todo`)

<!-- study:begin -->
## Scope

This package owns the model-facing `todo_write` tool and the `todos` session projection. A caller (the model through the tool executor, or a UI/aggregator reading the projection) gets one whole-list replacement per call: the submitted list is validated, appended to the calling agent's session log as a `todo/write` event, echoed back as `{ todos, counts }` plus a one-line rendered summary, and folded last-write-wins into a standing plan that is cleared when the next turn starts. Nothing else in the tree defines what a todo is; `TodoItem` and the projection key merge live here only.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Tool `todo_write` (model-facing) | tool call `todo_write { todos: [{ content, status }] }` through `ctx.tools` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:136` |
| Plugin factory `apply` (config load) | `ctx.plugin(tool, { allowParallelInProgress })` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:118` |
| Config schema | `Config` / Schemastery `z.object` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:41` |
| Session projection `todos` (reads) | `ctx.sessionProjections.snapshot(session)` / `session/projection` push frame | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:124` |
| Type/event declarations | `import type { TodoItem } from '@deepseek-ai/dsh-tool-todo'`; `todo/write` event; `todos` projection key | `vendor/dsh-harness/packages/todo/tool-todo/src/types.ts:23` |
| Client face | `import ... from '@deepseek-ai/dsh-tool-todo/client'` | `vendor/dsh-harness/packages/todo/tool-todo/src/client.ts:10` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | required config | plugin load rejects: `$.allowParallelInProgress missing required value` (or `expected boolean`), tool and projection never register | `allowParallelInProgress: z.boolean().required()` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:42` | cordis.yml entry `tool-todo:` with no config block | no default; README states the load failure |
| `B02` | active-status description clause | model-visible description carries either "several only when work runs in parallel" or "keep exactly one todo `in_progress`" | `allowParallel ? DESCRIPTION_PARALLEL : DESCRIPTION_SINGLE` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:65` | `allowParallelInProgress: false` → `DESCRIPTION_SINGLE` | only varying clause; head/tail fixed at `:45`–`:55` |
| `B03` | missing required field rejected | `ToolArgsError` / `INVALID_ARGS`: `invalid arguments: missing required property "todos"` (or `.status`/`.content`); `execute` body never runs, no event appended | `!Object.hasOwn(frame.value, key) \|\| frame.value[key] === undefined` | `vendor/dsh-harness/packages/core/tools/src/json-schema.ts:563` | `{ "todos": [{ "content": "x" }] }` | delegated: local `required: true` at `src/index.ts:142`; thrown at `vendor/dsh-harness/packages/core/tools/src/schema.ts:600` |
| `B04` | unknown status rejected | `INVALID_ARGS`: `"todos[0].status" must be one of ["pending","in_progress","completed"]`; nothing appended | `allowed !== undefined && !allowed.includes(value as JsonSchemaScalar)` | `vendor/dsh-harness/packages/core/tools/src/json-schema.ts:477` | `status: "blocked"` | local `enum: [...STATUSES]` at `src/index.ts:152` |
| `B05` | extra item key rejected | `INVALID_ARGS`: `"todos[0].activeForm" is not a declared property (additionalProperties: false)`; nothing appended | `frame.node.additionalProperties === false` | `vendor/dsh-harness/packages/core/tools/src/json-schema.ts:573` | item `{ content, status, activeForm: "..." }` | local at `src/index.ts:146`; B03–B05 accumulate into one `ToolArgsError` |
| `B06` | empty content rejected | error result ``invalid todo: `content` must be a non-empty string``; nothing appended | `content.length === 0` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:86` | `{ "content": "   ", "status": "pending" }` | trim happens first at `:85`, so whitespace-only is empty |
| `B07` | duplicate content rejected | error result `invalid todos: duplicate content "dup"`; nothing appended | `seen.has(content)` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:89` | two items both `"dup"` | compares trimmed content, case-sensitive |
| `B08` | single-active rejected | error result `invalid todos: at most one task may be in_progress (got 2)`; nothing appended | `!allowParallel && active > 1` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:96` | `allowParallelInProgress: false` with two `in_progress` items | `active` counted at `:93`; only reachable after B02 chose single |
| `B09` | no owning session | error result `todo_write requires an owning agent session`; nothing appended | `!exec.agent` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:195` | tool executed with no `agent` in the run context | last guard before the append at `:200` |
| `B10` | successful write (default) | `todo/write` event appended to the calling session, result `{ todos, counts }`, model text `Updated todo list: 1 pending, 1 in progress, 0 completed.` | `exec.agent.session.append('todo/write', { todos })` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:200` | one valid `in_progress` item | default: every predicate above is a rejection, so an accepted call lands here; text built at `:190` |
| `B11` | fold: latest write wins | projection `todos` becomes the new full list (previous list discarded) | `event.type === 'todo/write'` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:129` | second `todo_write` with one item after a two-item list | whole-value rule; payload type at `src/types.ts:33` |
| `B12` | fold: cleared on turn start | projection `todos` is `null` although a list existed before; `turn/end` keeps it visible | `event.type === 'turn/start'` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:130` | `session.append('turn/start', { turn: 2 })` after a write | cross: `dsh-session` owns event ordering |
| `B13` | fold: passthrough (default) | projection value unchanged, same state reference | `return state` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:131` | `tool/result` event between two writes | default |
| `B14` | pre-first-write null | projection serves `null` (typed, not absent) at the tail `asOfSeq` | `init: () => null` | `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:127` | fresh session, no `todo_write` yet | `null` kept outside the summary exclusion at `src/types.ts:46` |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(tool, { allowParallelInProgress })"])
  E2(["model calls todo_write { todos }"])
  E3(["a session event is folded into todos"])
  E4(["projection read before any todo/write"])

  E1 --> Pc{"allowParallelInProgress: z.boolean().required()<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:42"}
  Pc -- "missing / not boolean" --> B01["B01 required config"]
  Pc -- "boolean accepted" --> Pd{"allowParallel ? DESCRIPTION_PARALLEL : DESCRIPTION_SINGLE<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:65"}
  Pd -- "false" --> B02["B02 single-active description"]
  Pd -- "true" --> B02

  E2 --> Pr{"!Object.hasOwn(frame.value, key) || frame.value[key] === undefined<br/>vendor/dsh-harness/packages/core/tools/src/json-schema.ts:563"}
  Pr -- "violation" --> B03["B03 missing required field"]
  Pr -- "valid" --> Pe{"allowed !== undefined && !allowed.includes(value as JsonSchemaScalar)<br/>vendor/dsh-harness/packages/core/tools/src/json-schema.ts:477"}
  Pe -- "violation" --> B04["B04 unknown status"]
  Pe -- "valid" --> Pa{"frame.node.additionalProperties === false<br/>vendor/dsh-harness/packages/core/tools/src/json-schema.ts:573"}
  Pa -- "violation" --> B05["B05 extra item key"]
  Pa -- "valid" --> Pn{"content.length === 0<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:86"}
  Pn -- "yes" --> B06["B06 empty content"]
  Pn -- "non-empty" --> Pu{"seen.has(content)<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:89"}
  Pu -- "yes" --> B07["B07 duplicate content"]
  Pu -- "unique" --> Pp{"!allowParallel && active > 1<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:96"}
  Pp -- "yes" --> B08["B08 single-active rejected"]
  Pp -- "no" --> Pg{"!exec.agent<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:195"}
  Pg -- "no agent" --> B09["B09 no owning session"]
  Pg -- "agent present" --> B10["B10 successful write"]

  E3 --> Pt{"event.type === 'todo/write'<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:129"}
  Pt -- "yes" --> B11["B11 fold latest write"]
  Pt -- "no" --> Ps{"event.type === 'turn/start'<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:130"}
  Ps -- "yes" --> B12["B12 fold cleared on turn start"]
  Ps -- "no" --> Pk{"return state<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:131"}
  Pk -- "unchanged" --> B13["B13 fold passthrough"]

  E4 --> Pi{"init: () => null<br/>vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:127"}
  Pi -- "no event yet" --> B14["B14 pre-first-write null"]
```

## Invariants and traps

- **A rejected call writes nothing.** The only `append` is the statement after every validation throw, so B03–B09 leave the log untouched — enforced by ordering at `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:194`–`:200`.
- **Trim precedes uniqueness.** `content.trim()` runs at `:85` before both the empty check (`:86`) and `seen.has(content)` (`:89`), so `" do "` and `"do"` are the same entry and whitespace-only fails as empty — enforced at `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:85`.
- **Schema runs before `execute`.** `defineTool` wraps the body with `validate(args)` and throws `ToolArgsError` before user code, so validation errors surface as `INVALID_ARGS` rather than thrown strings — enforced at `vendor/dsh-harness/packages/core/tools/src/schema.ts:599`.
- **Open parameter root, closed item.** `parameterSchemaSpecToJsonSchema` emits only `type`/`properties`/`required`, so an undeclared *top-level* argument is ignored, while an undeclared item key is rejected by `additionalProperties: false` at `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:146` — asymmetry enforced at `vendor/dsh-harness/packages/core/tools/src/schema.ts:452`.
- **Response field `inProgress` vs status literal `in_progress`.** The renderer reads `value.counts.inProgress` (`src/index.ts:190`) while the status set is `'in_progress'` (`src/index.ts:26`); renaming either side silently breaks the model-visible text, and the output schema pins the camelCase name at `src/index.ts:183`.
- **`todos` is excluded from Session summaries but still served.** `summary: false` drops it from `summaryKeys()` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:580`) while the value still rides the history tail page and `session/projection` push frame — declared at `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:133`.
- **`stateVersion: 2` is load-bearing.** A persisted projection-cache row is reused only when `row.ver === stateVersion` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:642`); changing the fold without bumping `stateVersion` at `src/index.ts:134` serves stale cached lists.
- **The projection key has one home.** `todos` is declared only in `src/types.ts:46` and re-exported through `./client` (`src/client.ts:10`); a second declaration merges into `SessionProjectionMap` twice and drifts.
- **`allowParallelInProgress` has no default**, so an omitted composition fails at load instead of silently picking single-active — enforced at `vendor/dsh-harness/packages/todo/tool-todo/src/index.ts:42`.

## Verify

```
pnpm vitest run packages/todo/tool-todo/tests
pnpm run typecheck
pnpm run build:check
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The `locale/*.json` files are copy data re-exported by `exports["./locale/*.json"]`, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: naming `vendor/dsh-harness/packages/todo/tool-todo`, then `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/todo/tool-todo`
<!-- study:end -->
