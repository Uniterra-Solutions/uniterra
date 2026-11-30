# @deepseek-ai/dsh-command-goal

<!-- study:begin -->
## Scope

The human-facing `/goal` slash command: one plugin that registers a single global command in the command registry and, per invocation, parses a closed grammar (`<objective>`, `edit <objective>`, `pause`, `resume`, `clear`, or nothing), calls the goal domain service for the invoking agent, and renders a direct `CommandResult` back to the dispatching UI. Callers get goal lifecycle control without spending a model turn; the only thing this package ever writes into model-visible history is one ordinary user message carrying the composer attachments of a successful create or edit. Persistence, phase legality, and compare-and-set identity belong to `@deepseek-ai/dsh-goal`; this package owns grammar, the attachment precondition, and the presentation text.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Slash command `/goal` (global registration) | `/goal`, `/goal <objective>`, `/goal edit <objective>`, `/goal pause`, `/goal resume`, `/goal clear` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:191` |
| Attachment-bearing invocation (descriptor declares `attachments: true`) | `/goal <objective>` / `/goal edit <objective>` submitted from a composer that attaches images or files | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:195` |

The handler is `invocation => executeGoalCommand(ctx, invocation)` (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:196`); every row below is reachable from that one call.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bare invocation | with no goal, `{"kind":"success","text":"No goal is currently set.\nUsage: …"}` and no `goal/change`; with a goal, the full status block (`Status`, `Objective`, `Rounds`, `Activation`, `Commands`) | `input.length === 0` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:37` | `/goal` on a fresh session | the empty-input default of the grammar; `rawInput.trim()` at `:36` means whitespace-only input also lands here |
| `B02` | `clear` | `Goal cleared.` after a durable clear; `No goal to clear.` when none | `control === 'clear'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:39` | `/goal clear` with an active goal | mutation at `:173`, absence arm at `:172`; a thrown domain error lands in `B12` |
| `B03` | `pause` | `Goal paused` status block, phase `paused` and activation `disarmed`; with no goal, an `error` naming `/goal pause` | `control === 'pause'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:40` | `/goal PAUSE` (case-insensitive via `:38`) | mutation at `:167`, missing-goal arm at `:166` |
| `B04` | `resume` | `Goal resumed` status block, phase `active` and activation `armed`; with no goal, an `error` naming `/goal resume`; resuming an already-armed active goal is rejected by the domain | `control === 'resume'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:41` | `/goal RESUME` twice in a row | mutation at `:170`, missing-goal arm at `:169`; the redundant-resume rejection arrives as `B12` |
| `B05` | bare `edit` | `{"kind":"error"}` with `Goal editing requires a replacement objective.` plus `USAGE` | `control === 'edit'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:42` | `/goal edit` | grammar-only rejection: nothing reaches `ctx.goals` |
| `B06` | inline edit | the invocation parses as an edit whose objective is the text after `edit`, trimmed | `/^edit(?=\s)/iu.test(input)` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:43` | `/goal EDIT\n  second  ` → objective `second` | case-insensitive lookahead; `input.slice(4).trim()` drops the verb, not the user's original casing |
| `B07` | objective (default) | the whole trimmed input becomes a new goal objective: create, or replace a completed one | `return { kind: 'create', objective: input }` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:44` | `/goal finish the release` | default path: every non-empty input that is not an exact control word and does not match the edit regex is a literal objective |
| `B08` | attachments on a sub-command | `{"kind":"error"}`: `Attachments only accompany a goal objective: …`; no domain call and no followup message | `invocation.attachments.length > 0 && command.kind !== 'create' && command.kind !== 'edit'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:128` | `/goal pause` submitted with a PNG attached | precedes `ctx.goals.get` at `:135`, so a rejected invocation cannot mutate state or consume the draft |
| `B09` | create refused | `{"kind":"error"}`: `A goal is already <phase>. Use /goal edit <objective> …`; no `goal/change` record and no followup | `current !== undefined && current.phase !== 'complete'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:144` | `/goal replacement` while a goal is `active` | the accepted side of this predicate runs `ctx.goals.create` at `:150` and renders `Goal created` |
| `B10` | edit without a goal | `{"kind":"error"}`: `No goal is currently set; /goal edit requires one. Usage: …` | `current === undefined` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:155` | `/goal edit ship it` on a fresh session | shares `missingGoal` (`:104`) with the `pause`/`resume` arms at `:166` and `:169` |
| `B11` | edit decides identity | phase `complete`: a brand-new goal (`Goal created`, fresh id, revision 1); otherwise a compare-and-set edit (`Goal updated`, same id, revision +1) | `current.phase === 'complete'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:156` | `/goal edit third` after `ctx.goals.complete(...)` | the non-complete side calls `ctx.goals.edit` with `goalRef(current)` at `:161`; a stale/illegal transition surfaces as `B12` |
| `B12` | domain rejection | `{"kind":"error"}`: `The goal command is not valid for the current state. Run /goal to view available commands.` | `error instanceof GoalError` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:179` | `/goal resume` on an active armed goal (`GOAL_INVALID_TRANSITION`) | `cross: dsh-goal` owns the codes (`GOAL_STALE_REVISION`, `GOAL_INVALID_TRANSITION`, …); the message is fixed, so the code and ids never reach the UI. The false side rethrows at `:185`, so unexpected failures fail dispatch instead of returning a result |
| `B13` | attachment followup | one model-visible user message: admitted image/file blocks in selection order, then the text `Reference attachments for the goal objective.`; an empty attachment list appends nothing | `invocation.attachments.length === 0` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:118` | `/goal rebuild the cathedral` with a PNG and a file receipt | called only after a successful create or edit (`:151`, `:158`, `:162`), so a refused mutation never emits it; `source: { kind: 'user' }` at `:121` |
| `B14` | blocked goal display | one extra `Blocker: <code>: <message>` line in the status block | `goal.phase === 'blocked' ? goal.blockedReason : undefined` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:79` | catch `ctx.goals.block(..., { code: 'upstream-unavailable', message: 'Provider unavailable' })` then `/goal` | the missing-reason guard at `:81` is `unreachable` on the public surface (durable replay guarantees the reason, `v8 ignore`-marked) |
| `B15` | state-dependent command hints | the trailing `Commands:` line differs: active+armed offers `/goal edit …, /goal pause, /goal clear`; active+disarmed and paused/blocked offer `/goal resume`; complete offers `/goal <objective>, /goal clear` | `goal.phase === 'active'` | `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:61` | `/goal` on a disarmed active goal | switch for the non-active phases at `:66`; activation is process-local and is the only field here not read from the durable snapshot |

## Selection paths

Grammar dispatch — one entry point, one terminal per parse arm (`B01`–`B07`):

```mermaid
flowchart TD
  E1(["/goal, /goal objective, /goal edit objective, /goal pause, /goal resume, /goal clear"])
  P1{"input.length === 0<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:37"}
  P2{"control === 'clear'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:39"}
  P3{"control === 'pause'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:40"}
  P4{"control === 'resume'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:41"}
  P5{"control === 'edit'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:42"}
  P6{"/^edit(?=\s)/iu.test(input)<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:43"}
  P7["fall-through: kind: 'create', objective: input<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:44"]
  E1 --> P1
  P1 -- "yes" --> B01["B01 bare invocation"]
  P1 -- "no" --> P2
  P2 -- "yes" --> B02["B02 clear"]
  P2 -- "no" --> P3
  P3 -- "yes" --> B03["B03 pause"]
  P3 -- "no" --> P4
  P4 -- "yes" --> B04["B04 resume"]
  P4 -- "no" --> P5
  P5 -- "yes" --> B05["B05 bare edit"]
  P5 -- "no" --> P6
  P6 -- "yes" --> B06["B06 inline edit"]
  P6 -- "no" --> P7
  P7 -- "fall-through" --> B07["B07 objective (default)"]
```

Execution — attachment gate, verb dispatch, and the terminal outcomes (`B08`–`B15`):

```mermaid
flowchart TD
  E2(["parsed GoalCommand"])
  G1{"invocation.attachments.length > 0 && command.kind !== 'create' && command.kind !== 'edit'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:128"}
  V["switch command.kind<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:136"]
  G2{"current !== undefined && current.phase !== 'complete'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:144"}
  G3{"invocation.attachments.length === 0<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:118"}
  G4{"current === undefined<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:155"}
  G5{"current.phase === 'complete'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:156"}
  G6{"goal.phase === 'active'<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:61"}
  G7{"goal.phase === 'blocked' ? goal.blockedReason : undefined<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:79"}
  G8{"error instanceof GoalError<br/>vendor/dsh-harness/packages/goal/command-goal/src/index.ts:179"}
  N1(["early return: no user message"])
  N2(["paused / blocked / complete hint line"])
  E2 --> G1
  G1 -- "yes" --> B08["B08 attachments on a sub-command"]
  G1 -- "no" --> V
  V -- "create" --> G2
  G2 -- "yes" --> B09["B09 create refused"]
  G2 -- "no" --> G3
  G3 -- "yes" --> N1
  G3 -- "no" --> B13["B13 attachment followup"]
  V -- "edit" --> G4
  G4 -- "yes" --> B10["B10 edit without a goal"]
  G4 -- "no" --> G5
  G5 -- "yes" --> G3
  G5 -- "no" --> B11["B11 edit decides identity"]
  V -- "show" --> G6
  G6 -- "yes" --> B15["B15 state-dependent command hints"]
  G6 -- "no" --> G7
  G7 -- "blocked" --> B14["B14 blocked goal display"]
  G7 -- "not blocked" --> N2
  V -- "any verb reaching the domain" --> G8
  G8 -- "yes" --> B12["B12 domain rejection"]
```

## Invariants and traps

- Grammar order is the grammar. `clear`/`pause`/`resume`/`edit` are compared before the `edit` regex and before the objective fall-through (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:39`–`:44`), so reordering the arms changes whether a literal objective such as `pause everything only after verification` is creatable.
- Control words are matched case-insensitively on a lowercased copy (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:38`) but the objective is taken from the original-cased input (`:36`, `:43`) — lowercasing `input` itself would silently rewrite user objectives.
- The attachment precondition runs before `ctx.goals.get` (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:128` ahead of `:135`), which is what keeps a rejected sub-command from mutating the domain or consuming the composer draft.
- The followup is submitted only after the domain call returns (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:150`–`:151`, `:157`–`:158`, `:161`–`:162`); emitting before the mutation would make a refused create leave a stray model-visible message.
- `GoalError` is the only caught failure class (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:179`); everything else rethrows at `:185` so adapters report a command failure rather than a direct result.
- Rendered output never contains `id` or `revision`: the compare-and-set ref is built at `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:99` and only handed to the domain.
- Registration is an effect. `ctx.commands.register` at `vendor/dsh-harness/packages/goal/command-goal/src/index.ts:191` returns the disposer; disposing the plugin removes `/goal` from `ctx.commands.list`.
- Function-plugin form is load-bearing: `name` and `inject` are named exports and there is deliberately no default export (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:13`–`:14`), or the Loader discards the plugin namespace.
- `attachments: true` in the descriptor (`vendor/dsh-harness/packages/goal/command-goal/src/index.ts:195`) is what makes the executor admit attachments at all; without it `dsh-commands` rejects the submission before the handler runs — not enforced locally.
- The fixed `USAGE` string and the direct-result texts are the contract adapters render verbatim; wording changes are user-visible.

## Verify

```
pnpm exec vitest run packages/goal/command-goal/tests/command-goal.spec.ts
pnpm run typecheck
```

The spec exercises the real `commands` registry plus the real goal service, so one run covers registration/disposal, every grammar arm, the phase matrix, and the attachment followup.

## Nested package roots

None — this directory is a leaf; `src/index.ts` is its only source file and it owns every entry point above. The sibling `../goal` and `../tool-goal` packages are separate units, not nested ones.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/goal/command-goal`
<!-- study:end -->
