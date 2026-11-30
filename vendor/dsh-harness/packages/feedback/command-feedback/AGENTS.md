# command-feedback

<!-- study:begin -->
## Scope

This package owns the one authoritative write of human feedback about a session: the `feedback/record` session event, the command-independent producer that appends it, the `/feedback` slash command, and the `sessionFeedback.record` Host Remote the Web feedback dialog calls. Every caller either gets a `CommandResult` with a two-line acknowledgement (session id + anonymous user id), a `{ ok, value | error }` Remote result, or an appended log event — never model work: the event is log-only, does not enter model context, and is what authorizes downstream log delivery. The package also holds the fixed category taxonomy that every feedback surface files under.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `recordFeedback` | `recordFeedback(session, { text?, category? })`, then read `session.snapshotEvents()` for `feedback/record` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:58` |
| slash command | `/feedback <text>` through `ctx.commands.execute(agent, '/feedback …', [], signal)` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:119` |
| Host Remote | `ctx.sessionFeedback.record({ sessionId, text?, category? })`, namespace `sessionFeedback`, method `record`, direct invocation | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:101` |
| plugin `apply` | mount `@deepseek-ai/dsh-command-feedback` after `commands` and `session` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:117` |
| session event | `session.append('feedback/record', {…})` consumed by log/telemetry readers | `vendor/dsh-harness/packages/feedback/command-feedback/src/types.ts:40` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | command success | `{ kind: 'success' }` whose text is `Feedback recorded for session {id}` newline `Anonymous user: {userId}.`; one `feedback/record` event appended | `kind: 'success',` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:79` | `/feedback the diff view is unreadable` | default of `/feedback`; also mints the anonymous user id, at `src/index.ts:80` |
| `B02` | empty input rejected | `{ kind: 'error', text: 'Feedback text is required. Usage: /feedback <text>' }`, no event, no anonymous id minted | `invocation.rawInput.trim().length === 0` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:74` | `/feedback   ` (spaces, newline, tab) | the only way to get a failed `/feedback`; whitespace-only counts |
| `B10` | command bookkeeping is payload-free | `command/run` carries no `args` key, so the remark text exists exactly once in the log; order is `command/run`, `feedback/record`, `command/done` | `recordInput: false,` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:124` | `/feedback first` then `/feedback second` → `['first','second']`, one text occurrence each | enforced by `vendor/dsh-harness/packages/interaction/commands/src/index.ts:376`; `input: { hint: '<text>' }` at `src/index.ts:123` only feeds the composer |
| `B03` | non-blank text recorded, trimmed | event payload carries `text` with surrounding whitespace removed and nothing else changed (no truncation, no command parsing, inner newlines kept) | `text.length === 0 ? {} : { text }` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:61` | `recordFeedback(s, { text: '  /plan felt SLOW\n\ttwice today ' })` → `text: '/plan felt SLOW\n\ttwice today'` | default of the producer's text cell; trimming at `src/index.ts:59` |
| `B04` | blank text treated as absent | payload has no `text` key at all | `text.length === 0 ? {} : { text }` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:61` | `recordFeedback(s, { text: ' \n\t ', category: 'service-stability' })` → `{ category: 'service-stability' }` | `''` and whitespace-only are the same case; the `/feedback` command never reaches it because B02 rejects first |
| `B05` | category absent | payload has no `category` key | `entry.category === undefined ? {} : { category: entry.category }` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:62` | `sessionFeedback.record({ sessionId })` → one event with `{}` | the dialog's category box is optional; every `/feedback` submission takes this arm |
| `B06` | category recorded | payload carries `category` verbatim as one of the seven durable ids | `entry.category === undefined ? {} : { category: entry.category }` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:62` | `record({ sessionId, text: '  x ', category: 'product-interaction' })` → `{ text: 'x', category: 'product-interaction' }` | default of the category cell; taxonomy order is `FEEDBACK_CATEGORIES` at `src/index.ts:30` |
| `B07` | empty entry still records | a `feedback/record` event is appended even with neither member, and the Remote answers `ok: true` | `session.append('feedback/record', {` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:60` | `recordFeedback(s, {})` → event count +1, payload `{}` | deliberate: the bare submission is what authorizes log delivery (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:46`); no validation rejects it here |
| `B09` | Remote success | `{ ok: true, value: { recorded: true } }`; no command events, no anonymous user id, no acknowledgement row | `recordFeedback(session, request)` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:107` | `record({ sessionId: live.id, text: 'the diff view is unreadable', category: 'product-interaction' })` | default of `sessionFeedback.record`; `recorded: true` means logged, not flushed (`src/index.ts:5`) |
| `B08` | Remote unknown session | `{ ok: false, error: { code: 'session-not-found', sessionId } }`, nothing appended | `session === undefined` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:104` | `record({ sessionId: SessionId('no-such-session'), text: 'lost' })` | `cross:` the live-Session lookup is `this.ctx.sessions.get(...)` at `src/index.ts:103`; the id lookup is taken before any write |
| `B11` | plugin dependency gate | while `commands` or `sessions` is absent the plugin is not applied: `commands.find(agent, 'feedback')` and `ctx.get('sessionFeedback')` are both undefined | `static inject = ['sessions']` | `vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:86` | compose `commands` + `command-feedback` without `@deepseek-ai/dsh-session`: no command, no Remote; dispose the plugin and both disappear | default is both present → applied; the command half is `export const inject = ['commands']` at `src/index.ts:41`, the Remote half mounts at `src/index.ts:118` |

Excluded, because the caller-visible decision is made outside this unit: dispatch cancellation (`/feedback` on an already-aborted signal rejects before the handler, so no event — owned by the command runtime, not by a predicate here), OpenTelemetry `FEEDBACK_ONLY` versus `DISABLED` upload gating (owned by `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts`), the Web interception that turns a bare `/feedback` into the dialog instead of B02 (owned by `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts`), and `locale/*.json` (carries only `meta.title`; no labels are read from it).

## Selection paths

```mermaid
flowchart TD
  E1["/feedback rawInput via commands.execute"]
  E2["sessionFeedback.record(request)"]
  E3["exported recordFeedback(session, entry)"]
  P0["invocation.rawInput.trim().length === 0<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:74"]
  P1["entry.text?.trim() ?? ''<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:59"]
  P2["text.length === 0 ? {} : { text }<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:61"]
  P3["entry.category === undefined ? {} : { category: entry.category }<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:62"]
  P4["session.append('feedback/record', {<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:60"]
  P5["session === undefined<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:104"]
  P6["recordFeedback(session, request)<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:107"]
  P7["recordInput: false<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:124"]
  P8["static inject = ['sessions']<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:86"]
  R["apply(ctx)<br/>vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:117"]
  B01["B01 command success ack"]
  B02["B02 empty input usage error"]
  B03["B03 text recorded trimmed"]
  B04["B04 blank text omitted"]
  B05["B05 category omitted"]
  B06["B06 category recorded"]
  B07["B07 event appended even when empty"]
  B08["B08 session-not-found"]
  B09["B09 recorded true"]
  B10["B10 command/run without args"]
  B11["B11 plugin not applied"]
  R --> E1
  R --> P7
  R --> P8
  P8 --> B11
  P7 --> B10
  E1 --> P0
  P0 -- "true" --> B02
  P0 -- "false" --> B01
  E1 -- "valid text" --> P1
  E3 --> P1
  P1 --> P2
  P2 -- "true" --> B04
  P2 -- "false" --> B03
  P2 --> P3
  P3 -- "true" --> B05
  P3 -- "false" --> B06
  P3 --> P4
  P4 --> B07
  E2 --> P5
  P5 -- "true" --> B08
  P5 -- "false" --> P6
  P6 --> B09
  P6 -- "same producer" --> P1
```

Reading it: the three write paths converge on one producer (`P1` → `P2` → `P3` → `P4`), so B03–B07 are shared by the command, the exported function and the Remote; only the return value differs (B01/B02 for the command, B08/B09 for the Remote).

## Invariants and traps

- **Both payload members are optional and the producer never rejects.** `FeedbackRecord` types `text?` and `category?` (`src/types.ts:27`), so removing the "neither member" case needs a type change as well as a runtime one; the empty entry is intentional, not a leftover.
- **The event must stay log-only.** `feedback/record` is declared on `SessionEventMap` with no surface operation (`src/types.ts:40`) and the package appends no `surfaceOp`; anything that gives it a model-visible projection changes what the model sees. Not enforced here — the projection is owned by `@deepseek-ai/dsh-session`.
- **Acknowledgement is not durability.** Appending is eager and unflushed (`src/index.ts:5`), and `SessionFeedbackRecordValue.recorded` documents that (`src/types.ts:56`); treating `recorded: true` as "on disk" is the trap.
- **`recordInput: false` is what keeps one copy of the text.** Flipping it to `true` (or dropping it) makes `command/run` carry `args` and duplicates the remark in the log — the enforcer is `vendor/dsh-harness/packages/interaction/commands/src/index.ts:376`, not a local check.
- **The command mints the anonymous user id, the Remote must not.** The id is produced only inside the success acknowledgement (`src/index.ts:80`); B02 and B09 both return before it, so a UI that reads the id from the Remote gets nothing.
- **`sessionFeedback` is the wire name.** The service key, namespace and Remote method come from `super(ctx, 'sessionFeedback')` (`src/index.ts:92`) and `@Remote('record')` (`src/index.ts:101`); the browser client binds them by name at `vendor/dsh-harness/packages/api/remotes/src/client/index.ts:26`, so renaming is a breaking change, not a refactor.
- **Category ids and their order are durable vocabulary.** `FEEDBACK_CATEGORIES` is presentation-ordered (`src/index.ts:30`) and `satisfies readonly FeedbackCategory[]` (`src/index.ts:38`) makes the tuple exhaustive at typecheck; a new id without both edits fails the build, but nothing checks that a stored id is still in the tuple.
- **Append order is dispatch order.** Each entry is appended as it arrives and never merged or replaced (`src/index.ts:60`); concurrent `/feedback` submissions land in call order, which the parallel test pins.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/feedback/command-feedback/tests/command-feedback.spec.ts
pnpm vitest run packages/feedback/command-feedback/tests/loader-composition.spec.ts
pnpm run build:check
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds one module and one types module, and `locale/` is data with no reader.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/feedback/command-feedback`
<!-- study:end -->
