# @deepseek-ai/dsh-session-title

<!-- study:begin -->
## Scope

This package gives every session a durable, client-visible **title** without ever putting that title into model input. A caller gets three sources, newest logged event wins: a deterministic fallback derived from the first eligible human prompt, an optional asynchronous provider installed by another plugin, or an explicit user rename that pins the title. Accepted titles are ordinary session-log events (`session/title`), so they survive replay, resume, paging and forks; automatic provider generation is deferred, never delays the main request, and a newer revision aborts older work. The package also owns the host-only `titleInput` aggregate (first/latest eligible message, count) that makes scheduling and fallback reads O(1).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| default export `SessionTitleService` → `ctx.sessionTitle` | mount the plugin with `{fallbackMaxWords, fallbackMaxBytes, maxTitleBytes}` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:301` |
| `rename(session, title)` | `ctx.sessionTitle.rename(session, 'Sort my photos')` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:411` |
| `refresh(session, signal?)` | `await ctx.sessionTitle.refresh(session)` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:440` |
| `register(provider)` | `ctx.sessionTitle.register({ id, automatic: 'first-prompt', generate })` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:482` |
| `get(session)` / `foldSessionTitle(events)` | `ctx.sessionTitle.get(session)?.title` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:395`, `vendor/dsh-harness/packages/session/session-title/src/index.ts:288` |
| `titleProjectionDefinition` (`title` projection, client wire) | client folds `title` through `ctx.sessionProjections` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:269` |
| `session/event` and `llm/stream` listeners (automatic pipeline) | `session.append('user/message', …)`, `session.append('request/header', …)` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:349`, `vendor/dsh-harness/packages/session/session-title/src/index.ts:360` |
| log-only `session/title` event | `session.append('session/title', { title, messageSeqs, source })` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:77` |
| exported helpers `normalizeSessionTitle` / `fallbackSessionTitle` / `truncateTitleUtf8` | `normalizeSessionTitle(raw, maxTitleBytes)` | `vendor/dsh-harness/packages/session/session-title/src/normalize.ts:59`, `vendor/dsh-harness/packages/session/session-title/src/normalize.ts:70`, `vendor/dsh-harness/packages/session/session-title/src/normalize.ts:39` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | user rename accepted | appends `session/title` with `source.kind: 'user'` and `messageSeqs: []`; the `title` projection becomes the normalized text and later prompts schedule no automatic revision | `session.append('session/title', {` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:422` | `rename(session, '  Sort my photos  ')` → title `Sort my photos` | default of `rename`; pins (B13); consumer maps the snapshot to `{ title, seq }` |
| `B02` | rename title normalizes to empty | throws `SessionTitleInvalidError: session title must contain visible characters`; no event is appended | `normalized.length === 0` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:417` | `rename(session, '\u001B[31m \t ')` | cross: `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:212` narrows on this class and answers `session/title-invalid` |
| `B03` | session is not live in this store | throws `session "<id>" is not live in this store`; nothing appended, no provider call | `this.ctx.sessions.get(session.id) !== session` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:413` | rename/refresh a session resumed by another store | same guard in `refresh` at `vendor/dsh-harness/packages/session/session-title/src/index.ts:443`; that consumer answers `gateway/internal` |
| `B04` | refresh runs the provider | the returned promise settles with the accepted provider snapshot, or rejects with the provider's/validation error | `return this.startProvider(session, work, route)` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:472` | `await ctx.sessionTitle.refresh(session)` with a registered provider and one eligible message | default of `refresh`; work activated then returned (`:465-472`); route read from `session.requestHeader()?.config` (`:470`) |
| `B05` | refresh without a usable provider | no `generate()` call; the fallback (or the standing title) is materialized and returned, so `refresh` still resolves | `registration === undefined \|\| registration.closing \|\| input.lastSeq === null` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:448` | refresh before any provider plugin mounts, or before any eligible message | covers three cases: no provider, closing provider, no eligible text |
| `B06` | refresh unpins a user title | appends a `fallback`-source `session/title` that overwrites the pinned user title; the returned snapshot is the new fallback | `current?.source.kind === 'user' && first !== null` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:454` | `rename(session, 'Mine')` then `refresh(session)` with no provider | the deliberate unpin; derivation and append are one synchronous step (`:807-815`) |
| `B07` | provider result rejected | nothing is appended, the previous title stands; `refresh` rejects, automatic work only warns | `title.length === 0` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:654` | provider returns `{ title: '   ', messageSeqs: [3] }` | sibling checks: non-string title `:652`, empty/absent `messageSeqs` `:655`, unordered or foreign seqs `:667`, bad model envelope `:680`; automatic warning at `:587` |
| `B08` | second live provider registration | `register()` throws `session-title provider "<id>" is already registered`; the existing provider keeps working | `this.registration !== undefined && !this.registration.closing` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:484` | mounting a second title-provider plugin while the first is live | allowed once disposal starts (`:497`); the closing provider's late results never commit (`:578`); publishing line `:493` |
| `B09` | latest folded title read | returns the newest `session/title` snapshot (`title`, `messageSeqs`, `source`, `eventSeq`, `updatedAt`, deep-frozen) or `undefined` when the log has none | `const event = events.findLast(item => item.type === 'session/title')` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:289` | `foldSessionTitle` over a replayed log after resume | default of `get`/`foldSessionTitle`; `undefined` arm at `:290`; `get()` delegates via `snapshotEvents()` (`:397`) |
| `B10` | client `title` projection | the folded `title` is the latest event's text, `null` before the first title; a `session/title` event replaces it, every other event leaves it untouched | `event.type === 'session/title'` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:274` | GUI session-list row after two accepted titles shows the second | `init: () => null` (`:273`); wire schema `zod.string().min(1).nullable()` (`:266`) so an empty title cannot reach the client |
| `B11` | message not eligible for a title | no fallback append, no scheduled provider revision; the session keeps whatever title it had (or none) | `event.data.source.kind !== 'user' \|\| sessionTitleUserMessageOf(event) === undefined` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:511` | an assistant-only turn, a tool result, or a prompt containing only an image block | helper gate `event.type !== 'user/message' \|\| event.data.source.kind !== 'user'` (`:138`); text that normalizes to empty is also dropped (`:144`) |
| `B12` | fallback title appended | one `session/title` event with `source.kind: 'fallback'` and `messageSeqs: [first.seq]`, built from the first eligible message's leading words | `await this.ensureFallback(session)` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:533` | first prompt `help me sort my photos` with `fallbackMaxWords: 8`, `fallbackMaxBytes: 96` → title `help me sort my photos` | default of the automatic pipeline; deferred (`:531`, `:746-752`) so the main request is never delayed; first accepted title wins (`:821`); an underivable fallback appends nothing (`:809`, `:829`) |
| `B13` | pinned user title suppresses automatic generation | later eligible prompts append no provider revision; the user's title stands until an explicit `refresh` | `this.get(session)?.source.kind === 'user'` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:519` | `rename(session, 'Mine')` then send a second prompt | fallback is still attempted but returns the standing title at `:821`; `refresh` is the only unpin (B06) |
| `B14` | automatic cadence gate | the first eligible prompt queues provider work only for a non-seeded, non-subagent session with no title yet; otherwise no provider revision is scheduled | `(!session.header.isSeeded && session.header.origin !== 'subagent' && count === 1 && this.get(session) === undefined)` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:524` | a forked/subagent session's first prompt produces no provider title | `registration.provider.automatic === 'all-prompts'` (`:523`) bypasses the whole gate; cross: `vendor/dsh-harness/packages/core/session/src/types.ts:117` owns `isSeeded` |
| `B15` | automatic start gated on a newer logged header | queued work is released and generation starts with the header's `{ provider, model }` route only once a later `request/header` is logged; while the predicate holds nothing is called | `state === undefined \|\| pending === undefined \|\| pending.throughSeq >= event.seq` | `vendor/dsh-harness/packages/session/session-title/src/index.ts:546` | prompt at seq 10, header at seq 12 → provider starts with that route; header at seq 10 → stays queued | unchanged-route path: a marked loop request starts the same work when `boundary?.kind !== 'start' \|\| route?.provider !== options.provider \|\| route.model !== options.model` is false (`:563-566`, gate `:555`); cross: `dsh-agent` owns `turnBoundaryOf` (`vendor/dsh-harness/packages/core/agent/src/index.ts:300`), `dsh-llm` owns `isAgentLoopRequest` (`:556`) |

Excluded, with the reason (checked, not skipped):

- caller cancellation `signal?.throwIfAborted()` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:441`, `:456`, `:460`) — the rejection is the caller's own abort propagating; the branch that matters is the trap below (it does not roll back an appended event).
- `normalizeSessionTitle` / `fallbackSessionTitle` / `truncateTitleUtf8` caps (`vendor/dsh-harness/packages/session/session-title/src/normalize.ts:39-51`, `:70-74`) — behaviour is the invariant "byte caps never split a code point"; `assertPositiveInteger` (`:15`) rejects a non-positive limit for importers.
- message logged while the owning fiber is still loading (`this.ownerFiber.state === FiberState.LOADING`, `vendor/dsh-harness/packages/session/session-title/src/index.ts:512`) — same title observable as B12, only the provider scheduling differs; recorded in Invariants.
- `assertCurrent` staleness guard (`vendor/dsh-harness/packages/session/session-title/src/index.ts:700`) — cannot fire: every supersession aborts the signal before mutating state (the code's own `v8 ignore`).
- in-flight fallback dedup (`state.fallback`, `vendor/dsh-harness/packages/session/session-title/src/index.ts:831`) — internal caching of one promise; recorded in Invariants.

## Selection paths

Explicit calls and reads:

```mermaid
flowchart TD
  E1(["rename(session, title)"])
  E2(["refresh(session, signal?)"])
  E3(["register(provider)"])
  E4(["get(session) / foldSessionTitle(events)"])
  E5(["provider.generate() resolves"])
  E6(["client reads the title projection"])

  L1{"this.ctx.sessions.get(session.id) !== session<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:413"}
  L2{"this.ctx.sessions.get(session.id) !== session<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:443"}
  M1{"normalized.length === 0<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:417"}
  R1{"registration === undefined || registration.closing || input.lastSeq === null<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:448"}
  R2{"current?.source.kind === 'user' && first !== null<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:454"}
  G1{"this.registration !== undefined && !this.registration.closing<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:484"}
  F1{"const event = events.findLast(item => item.type === 'session/title')<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:289"}
  V1{"title.length === 0<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:654"}
  P1{"event.type === 'session/title'<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:274"}

  B01["B01 user rename accepted"]
  B02["B02 rename normalized to empty"]
  B03["B03 session not live in this store"]
  B04["B04 refresh runs the provider"]
  B05["B05 refresh without a usable provider"]
  B06["B06 refresh unpins a user title"]
  B07["B07 provider result rejected"]
  B08["B08 second live registration"]
  B09["B09 latest folded title read"]
  B10["B10 client title projection"]

  REG["this.registration = registration<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:493"]
  APP["title appended with source.kind 'provider'<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:627"]
  UND["undefined: no session/title event<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:290"]
  KEEP["state unchanged"]

  E1 --> L1
  L1 -- "yes" --> B03
  L1 -- "no" --> M1
  M1 -- "yes" --> B02
  M1 -- "no" --> B01

  E2 --> L2
  L2 -- "yes" --> B03
  L2 -- "no" --> R1
  R1 -- "no" --> B04
  R1 -- "yes" --> R2
  R2 -- "yes" --> B06
  R2 -- "no" --> B05

  E3 --> G1
  G1 -- "yes" --> B08
  G1 -- "no" --> REG
  REG --> PUB["provider published; disposer drains active calls<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:502"]

  E4 --> F1
  F1 -- "found" --> B09
  F1 -- "none" --> UND

  E5 --> V1
  V1 -- "yes" --> B07
  V1 -- "no" --> APP

  E6 --> P1
  P1 -- "yes" --> B10
  P1 -- "no" --> KEEP
```

Automatic pipeline (session log in, provider work out):

```mermaid
flowchart TD
  E7(["session.append('user/message', ...)"])
  E8(["session.append('request/header', ...) or a marked llm/stream request"])

  U1{"event.data.source.kind !== 'user' || sessionTitleUserMessageOf(event) === undefined<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:511"}
  U2{"this.get(session)?.source.kind === 'user'<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:519"}
  U3{"(!session.header.isSeeded && session.header.origin !== 'subagent' && count === 1 && this.get(session) === undefined)<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:524"}
  H1{"state === undefined || pending === undefined || pending.throughSeq >= event.seq<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:546"}
  FB(["await this.ensureFallback(session)<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:533"])

  B11["B11 message not eligible for a title"]
  B12["B12 fallback title appended"]
  B13["B13 pinned user title suppresses automatic generation"]
  B14["B14 automatic cadence gate"]
  B15["B15 automatic start gated on a newer logged header"]

  NOSCHED["no provider revision queued: if (shouldSchedule) is false<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:525"]
  WAIT["pending work stays queued"]

  E7 --> U1
  U1 -- "yes" --> B11
  U1 -- "no" --> U2
  U2 -- "yes" --> B13
  U2 -- "no" --> FB
  FB --> B12
  U2 -- "no" --> U3
  U3 -- "yes" --> B14
  U3 -- "no" --> NOSCHED

  E8 --> H1
  H1 -- "yes" --> WAIT
  H1 -- "no" --> B15
```

## Invariants and traps

- Every accepted title is one `session/title` log event; `get`, the `title` projection and `foldSessionTitle` all read the log and never mutable metadata — `vendor/dsh-harness/packages/session/session-title/src/index.ts:269-281`, `:288-298`.
- An accepted title is never replaced by the fallback: `if (current !== undefined) return current` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:821`). The only overwrite paths are `rename` (B01) and the refresh unpin (B06); the provider path deliberately appends a newer event instead of rewriting.
- Config is fail-loud at mount: all three limits must be positive integers (`vendor/dsh-harness/packages/session/session-title/src/index.ts:199`, `:325-327`) and `fallbackMaxBytes` must not exceed `maxTitleBytes` (`:328`), otherwise the plugin throws during load.
- Byte caps never split a Unicode code point: fast path `Buffer.byteLength(input, 'utf8') <= maxBytes`, then a per-code-point loop that breaks before exceeding the budget (`vendor/dsh-harness/packages/session/session-title/src/normalize.ts:41`, `:46`).
- An empty title cannot reach the client: `titleViewSchema = zod.string().min(1).nullable()` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:266`) and every provider result is normalized before acceptance (`:653`).
- A stale provider completion cannot append: supersession aborts first (`vendor/dsh-harness/packages/session/session-title/src/index.ts:724-729`), then `assertCurrent` re-checks provider identity, revision, active work and session liveness (`:700-703`).
- Provider registration is exclusive: a live duplicate throws (`:484`), a replacement may register once disposal started (`:497`), and the closing provider's queued start is dropped by the identity re-check at `vendor/dsh-harness/packages/session/session-title/src/index.ts:578`.
- Disposal aborts pending and active work, then drains calls that ignore cancellation before unloading completes (`vendor/dsh-harness/packages/session/session-title/src/index.ts:336-346`, `:502`, `:767-769`); after disposal every entry point throws or no-ops through `serviceActive()` (`:772-781`).
- Concurrent fallback requests share one per-session promise (`state.fallback`, `vendor/dsh-harness/packages/session/session-title/src/index.ts:831`, `:846-851`), so overlapping refreshes append exactly one event.
- Messages logged while the owning fiber is `LOADING` await readiness and request only the fallback, never provider work (`vendor/dsh-harness/packages/session/session-title/src/index.ts:512-515`).
- Automatic provider work is always deferred (`:577`, `:746-752`), so it cannot delay the main request; its title lands as a standalone log-only event.
- Trap — cancellation does not roll back: `signal?.throwIfAborted()` follows `appendFallback` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:455-456`), so a caller abort after that point still leaves the fallback event in the log.
- Trap — `get()` and `runProvider` read the deprecated `session.snapshotEvents()` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:397`, `:615`); migration is explicitly deferred in-code.
- Trap — the `titleInput` unit is `stateVersion: 3` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:375`) while `title` is `stateVersion: 1` (`:271`); changing the `titleInput` fold invalidates previously persisted folds, and the schema rejects a count that does not pair with `first`/`lastSeq` (`:230-242`).

## Verify

```sh
# from the project root: spot-check one cited predicate
sed -n '417p' vendor/dsh-harness/packages/session/session-title/src/index.ts

# from vendor/dsh-harness (the vendored repo root): the package suite and types
pnpm vitest run packages/session/session-title/tests
pnpm run typecheck                 # aggregate includes this package's host tsconfig
```

`pnpm run test:coverage` is the CI gate and requires per-file 100% on `packages/*/*/src`; the `/* v8 ignore */` comments at `vendor/dsh-harness/packages/session/session-title/src/index.ts:428` and `:698` are load-bearing for it.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds i18n JSON only and `tests/` is the package-level suite, neither has its own `package.json`. The model-backed providers are siblings, not children: `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/` and `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/`, each registering through `ctx.sessionTitle.register` (B08).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573 HEAD -- vendor/dsh-harness/packages/session/session-title`
<!-- study:end -->
