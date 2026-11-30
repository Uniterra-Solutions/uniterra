# plan-mode

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-plan-mode` gives a caller an advisory, log-backed planning state rather than an enforcement layer: while the state is active it adds a deployment-supplied guidance section to every model request, it exposes a `/plan` command and a progressively disclosed `exit_plan_mode` tool that presents the finished plan for user approval, and it publishes a `plan` projection holding `{ active, pending }` for host and client readers. Every tool stays callable and sandbox/approval policy is untouched, so what a caller gets is guidance text, one durable `plan/mode` event per transition, a command/tool result, and a readable pending badge — not a restricted capability set.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `/plan` slash command | `/plan`, `/plan off`, `/plan <message>` (optional attachments) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:238` |
| `exit_plan_mode` tool | model tool call `{ plan }`, declared per step by a `when` gate | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:301` |
| `ctx.planMode.set(agent, active)` | `'committed' \| 'queued' \| 'cancelled' \| 'noop'` | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:431` |
| `ctx.planMode.get(agent)` | `{ active, pending? }` | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:409` |
| `plan:policy` prompt section | every request assembly with an agent | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:197` |
| `agent/pre-step` listener | each in-turn step | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:211` |
| `plan` projection unit | `key: 'plan'`, `stateVersion: 4` | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:135` |
| `resolveConfig(config)` | plugin load; exported | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:102` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config rejected at load | plugin load throws; no service, prompt section, command, or tool is registered | `typeof section !== 'string'` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:104`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:104` | `{ section: 42 }`, or a plugin composed with no `config` at all | `section.trim() === ''` (:107) and `unknown.length > 0` (:111) are separate load errors; the constructor default `{ section: '' }` (:190) always trips :107, so there is no default guidance; success is `return { section }` (:114) |
| `B02` | `/plan off` with attachments | command result `{ kind: 'error', text: 'Attachments cannot accompany /plan off.' }`; mode and draft unchanged | `message === 'off' && attachments.length > 0` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:240`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:240` | `/plan off` with one image block | rejected before `this.set` runs, so no event, no steer, and the cards survive |
| `B03` | `/plan <message>` steers | the trimmed text plus any attachment blocks become one user message for the next turn, after the mode selection | `message !== '' \|\| attachments.length > 0` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:261`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:261` | `/plan start with the parser` | attachment blocks keep selection order, text last (:264-265); the command's own result text never enters model history |
| `B04` | bare `/plan` (default of the command) | selection is made, nothing is steered; result `'Plan mode on. Use /plan off to leave.'` when committed, `'Entering plan mode (applies from the next step). Use /plan off to leave.'` otherwise | fall-through: neither `message === 'off'` (`:243`) nor `message !== '' \|\| attachments.length > 0` (`:261`) holds | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:260` | `/plan` | text chosen by `outcome === 'committed'` (:272); the command exists only when a `commands` service is composed (`ctx.inject(['commands'], …)` :232) |
| `B05` | selection needs no log write | `set` returns `'noop'`, or `'cancelled'` for an idle reversal; no `plan/mode`, no narration, `get()` unchanged | `active === target` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:435`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:435` | `/plan` while already active with nothing pending | an idle reversal takes `active === this.loggedActive(session)` (:442) and also returns `'cancelled'`; `/plan off` noop wording splits at `this.loggedActive(agent.session)` (:255) — "Leaving plan mode (applies from the next step)." while an exit is queued, "Plan mode is already inactive." otherwise (:256-257) |
| `B06` | deferred during an open turn | `set` returns `'queued'` (or `'cancelled'`), no event yet; `get()` reports `pending` until the next accepted pre-step | `this.hasOpenTurn(session)` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:436`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:436` | `/plan` while a turn is running | return splits at `this.loggedActive(session) === active ? 'cancelled' : 'queued'` (:438); `cross: dsh-agent` owns the open-turn fold (`turnBoundaryOf` :388); `get()` surfaces the intent at :412 |
| `B07` | immediate commit (default of `set`) | `plan/mode` is appended now, `set` returns `'committed'`, and a switch notice may be injected | fall-through of `this.hasOpenTurn(session)` (`:436`) and `active === this.loggedActive(session)` (`:442`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:446` | `/plan off` between turns | intent deleted only after the append (:447); notice injected when `narration !== undefined` (:449) |
| `B08` | step left untouched | the step proceeds with the decision `next()` returned; no `plan/mode`, no extra message | `decision.kind === 'reject' \|\| signal.aborted \|\| pending === undefined` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:217`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:217` | any step with no selection pending | a throwing append also returns the untouched decision (:221-223), leaving the intent pending for a later accepted step |
| `B09` | settled at the step boundary | a `plan/mode` event lands before the request is assembled, or the intent is dropped when the log already matches; the intent is deleted only after the append | `target === this.loggedActive(session)` drops it (`:458`); the append is the fall-through `session.append('plan/mode', { active: target })` (`:462`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:458` | `/plan` during a running turn, then the next accepted in-turn step | the append sits outside `Session.append` publication, so it cannot re-enter the session (:207-210); a failed write is retried, not dropped (:463-465) |
| `B10` | user-switch notice | one sentence is injected outside a turn or added to the next step's messages: "The user switched this session to plan mode." / "The user switched this session back to the default mode."; no notice when the last header already described the target | `told === undefined \|\| told === target` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:471`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:471` | `/plan` between turns where the last request header still said inactive | second gate `!pending.narrate \|\| narration === undefined` (:225) suppresses narration; the exit tool records `{ active: false, narrate: false }` (:361) so an approved exit adds none |
| `B11` | guidance section | the `plan:policy` prompt section carries the deployment `section` text for every request while the selected state is active, and is empty otherwise | `this.selectedActive(context.agent.session)` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:202`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:202` | `/plan` then any model request | no agent context returns `''` first (`context.agent === undefined` :201); a pending selection counts as active (:384), so guidance appears a step before the log does |
| `B12` | exit-tool admission | the tool is in the step's declarations from the first active step and stays for the rest of the Session; before that it is undiscoverable and a call fails as an unknown tool | `this.selectedActive(agent.session) \|\| this.planState(agent.session).entered` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:375`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:375` | a Session that entered plan mode once and then left it | `entered` accumulates and never resets (`state.entered \|\| event.data.active` :153); `cross: dsh-tools` applies the `when` gate to native and PTC declarations alike |
| `B13` | call refused outside plan mode | the tool call fails with `exit_plan_mode is only available in plan mode`; the mode is unchanged | `agent === undefined \|\| !this.loggedActive(agent.session)` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:304`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:304` | approve an exit that is queued but not yet committed, then call the tool again | other refusal arms, all fail-closed: malformed plan `!/^#\s+\S/.test(args.plan.trim())` (:307), no review channel `interaction === undefined` (:311), service reloaded `disposed` (:347) |
| `B14` | review outcome | `Keep planning` (optionally with typed feedback) makes the call fail with `The user chose to keep planning; their feedback: …`; `Approve` returns `{ approved: true }` and queues a silent exit; a dismissed review returns `{ approved: false }` and ends the turn | `item?.selected.length !== 1 \|\| item.selected[0] !== APPROVE_LABEL \|\| item.custom !== undefined` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:352`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:352` | `Approve` selected (fall-through) | approve falls through to `this.pendingIntents.set(agent.session, { active: false, narrate: false })` (:361); dismissal is caught at `cause.code === 'ASK_CANCELLED'` (:339) with `exec.concludeTurn()` (:340); feedback empty vs non-empty picks the message (:354-356) |
| `B15` | projection view | `{ active, pending }` per Session, where `pending` is true only while an unsettled or successful selection differs from the logged state | `wanted !== null && wanted !== state.active` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:164`) | `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:164` | `/plan` typed in a session whose log is still inactive → `{ active: false, pending: true }` | `apply` arms: `command/run` candidate (:141), `command/done` settle (:146), `plan/mode` commit (:152), `request/header` snapshot (:155), default `return state` (:158); this `pending` is folded from the log, unlike the in-process `get()` value (:412) |

## Selection paths

```mermaid
flowchart TD
  CMD(["/plan, /plan off, /plan message<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:238"])
  A1{"message === 'off' && attachments.length > 0<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:240"}
  CMD --> A1
  A1 -- "true" --> B02["B02 command error, mode unchanged<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:240"]
  A1 -- "false" --> A2{"message === 'off'<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:243"}
  A2 -- "false" --> A3{"message !== '' || attachments.length > 0<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:261"}
  A3 -- "true" --> B03["B03 one steered user message<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:261"]
  A3 -- "false" --> B04["B04 bare /plan default<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:260"]
  A2 -- "true" --> SET
  B03 --> SET
  B04 --> SET
  SET{"set(agent, active)<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:431"}
  A4{"active === target<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:435"}
  SET --> A4
  A4 -- "true" --> B05["B05 noop or idle cancel, no event<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:435"]
  A4 -- "false" --> A5{"this.hasOpenTurn(session)<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:436"}
  A5 -- "true" --> B06["B06 queued or cancelled, no event yet<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:436"]
  A5 -- "false" --> B07["B07 plan/mode appended now, committed<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:446"]
  PRE(["agent/pre-step<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:211"])
  A6{"decision.kind === 'reject' || signal.aborted || pending === undefined<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:217"}
  PRE --> A6
  A6 -- "true" --> B08["B08 step unchanged<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:217"]
  A6 -- "false" --> A7{"target === this.loggedActive(session)<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:458"}
  A7 -- "true" --> Q09["intent dropped, no append"]
  A7 -- "false" --> B09["B09 plan/mode appended at the boundary<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:462"]
  B09 --> A8{"told === undefined || told === target<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:471"}
  A8 -- "true" --> Q10(["no notice"])
  A8 -- "false" --> B10["B10 switch notice injected or appended<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:471"]
```

```mermaid
flowchart TD
  LOAD(["plugin load / new PlanModeController<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:190"])
  A0{"typeof section !== 'string'<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:104"}
  LOAD --> A0
  A0 -- "true" --> B01["B01 load error, nothing registered<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:104"]
  A0 -- "false" --> A0b{"section.trim() === ''<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:107"}
  A0b -- "true" --> Q01a(["load error: section must be non-empty"])
  A0b -- "false" --> A0c{"unknown.length > 0<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:111"}
  A0c -- "true" --> Q01b(["load error: unknown config key"])
  A0c -- "false" --> OK01(["service constructed with the section"])
  REQ(["request assembly<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:197"])
  A12{"context.agent === undefined<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:201"}
  REQ --> A12
  A12 -- "true" --> Q11a(["no section text"])
  A12 -- "false" --> A13{"this.selectedActive(context.agent.session)<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:202"}
  A13 -- "true" --> B11["B11 plan guidance included<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:202"]
  A13 -- "false" --> Q11b(["empty section, inactive"])
  TOOL(["exit_plan_mode declaration / call<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:301"])
  A14{"this.selectedActive(agent.session) || this.planState(agent.session).entered<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:375"}
  TOOL --> A14
  A14 -- "true" --> B12["B12 declared for the rest of the Session<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:375"]
  A14 -- "false" --> Q12(["tool withheld, call unknown"])
  B12 --> A15{"agent === undefined || !this.loggedActive(agent.session)<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:304"}
  A15 -- "true" --> B13["B13 call fails, only available in plan mode<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:304"]
  A15 -- "false" --> A16{"item?.selected.length !== 1 || item.selected[0] !== APPROVE_LABEL || item.custom !== undefined<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:352"}
  A16 -- "true" --> B14["B14 failed call carrying the feedback<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:352"]
  A16 -- "false" --> Q14(["approved: true, silent pending exit"])
  LOG(["plan projection fold<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:135"])
  A17{"wanted !== null && wanted !== state.active<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:164"}
  LOG --> A17
  A17 -- "true" --> B15["B15 view sends pending: true<br/>vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:164"]
  A17 -- "false" --> Q15(["view sends active only, pending false"])
```

## Invariants and traps

- Plan state is one log-only whole-value-replace event, never a live mirror: `plan/mode` is declared non-surface and the fold takes the last value, so resume and fork restore by folding the log — enforced at `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:53` and `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:152`.
- Admission outlives the mode: `entered` accumulates (`state.entered || event.data.active`, `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:153`) and the tool's `when` reads it (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:375`), so leaving plan mode changes only the guidance section, never the declaration list.
- Append before delete: the pending intent is dropped only after `session.append` returns (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:446`, `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:462`), so a failed durable write is retried at a later accepted pre-step instead of being lost.
- Plan mode cannot block a step: the pre-step listener awaits `next()` first and returns its decision, adding at most one message (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:215`, `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:221`).
- The in-turn `plan/mode` append must stay in the pre-step listener: it runs outside `Session.append` publication, so appending it from tool execution would re-enter the session (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:207`).
- Not ready is a hard failure, not a fallback: `planState` throws while the projection handle is undefined (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:396`), so `get`, `set`, the tool's `when`, and prompt assembly all fail if an agent runs before plugin activation is awaited.
- Model-visible implies logged: the switch notice is a `createUserMessage` whose source is `{ kind: 'plan-mode', form: 'notice', summary: text }` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:478`), so it is reconstructable from the log.
- Two different `pending` values, deliberately: `get()` reports the in-process `WeakMap` intent (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:188`, `vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:412`), while the projection's `pending` is folded from the log (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:164`). A queued selection that never reaches an accepted pre-step is lost on process exit — process-local, not enforced.
- An approved exit is silent on purpose: `{ active: false, narrate: false }` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:361`) keeps guidance for the rest of the tool batch and appends no notice, so the next request still sees plan guidance until the boundary.
- Config has exactly one key and no default: unknown keys fail at load (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:110`) and the default parameter `{ section: '' }` (`vendor/dsh-harness/packages/plan/plan-mode/src/index.ts:190`) trips the blank check — a plugin composed without `config` cannot load.

## Verify

```
pnpm vitest run packages/plan/plan-mode/tests/plan-mode.spec.ts
pnpm vitest run packages/plan/plan-mode/tests
```

Not run for this study (read-only unit); the first command is the cheapest, and `tests/projection.spec.ts`, `tests/initialization.spec.ts`, and `tests/integration.spec.ts` cover the fold, activation ordering, and real-composition paths.

## Nested package roots

None — this directory is a leaf. `src/` holds `index.ts`, `types.ts`, and the `client.ts` re-export; `locale/*.json` carries README translations only (a `meta.title`, no runtime strings), and no deeper directory owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/plan/plan-mode`
<!-- study:end -->
