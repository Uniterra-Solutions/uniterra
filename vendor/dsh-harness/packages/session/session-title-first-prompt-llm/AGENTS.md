# session-title-first-prompt-llm

<!-- study:begin -->
## Scope

One optional `ctx.sessionTitle` provider that names a session from its **first eligible human message** through `ctx.llm`. It owns the system instruction, the JSON framing of that one message, output parsing (first non-empty line, whole-line asterisk unwrapping), and the reasoning-effort selector. Everything else about the auxiliary call — route resolution, input/token/deadline bounds, the `session/title-llm-request` log event, stream assembly — belongs to the sibling executor package `vendor/dsh-harness/packages/session/session-title-llm`, and the scheduling, acceptance and persistence of the title belong to `vendor/dsh-harness/packages/session/session-title`. A caller observes: one extra `session/title` event (or none), a warning on the automatic path, a rejection from `refresh()`, and two log-only request events.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Function plugin `apply` (`name`, `inject`, `Config`, `apply`; no default export) | Loader entry `@deepseek-ai/dsh-session-title-first-prompt-llm` with a `config:` block | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:145` |
| Title provider `generate` (registered id `SessionTitleProviderId(name)`, `automatic: 'first-prompt'`) | `work.registration.provider.generate(...)` from the automatic first-prompt schedule, or `ctx.sessionTitle.refresh(session)` | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:151` |
| Loader `Config` schema | `config.targetWords`, `config.targetCjkCharacters`, `config.maxInputBytes`, `config.maxOutputTokens`, `config.timeoutMs`, optional paired `config.provider` / `config.model` | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:36` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | title committed | one `session/title` event with `source.kind: 'provider'`, this provider id and the route as `model`; the `title` projection updates; the fallback title is replaced | `case 'stop':` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:118`) with text blocks, no tool-call block, and a non-empty first line | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:118` | model streams `First-message model title` then `{ kind: 'stop' }` | default; the append itself is `vendor/dsh-harness/packages/session/session-title/src/index.ts:627`, acceptance/normalization `.../session-title/src/index.ts:653` |
| `B02` | config refused at load | `apply` throws (`... ${name} must be a positive integer`), nothing is registered, sessions keep the fallback title | `!Number.isInteger(value) \|\| value <= 0` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:54`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:54` | `targetWords: 0` with otherwise valid controls | also refuses unknown keys (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:129`) and a lone `provider`/`model` (`.../session-title-llm/src/index.ts:139`); local call `src/index.ts:68` |
| `B03` | first-prompt cadence | at most one automatic title request per session, started only after the first eligible human message; later prompts, user renames, seeded forks and subagent sessions schedule none | `!session.header.isSeeded && session.header.origin !== 'subagent' && count === 1 && this.get(session) === undefined` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:524`) | `vendor/dsh-harness/packages/session/session-title/src/index.ts:524` | fresh session, first human message, then a logged `request/header` | reached only because this plugin registers `automatic: 'first-prompt'` (`.../session-title-first-prompt-llm/src/index.ts:150`), making `registration.provider.automatic === 'all-prompts'` false at `.../session-title/src/index.ts:523`; `cross: session-title` |
| `B04` | empty request rejected | `generate` rejects with `first-prompt title provider requires one human message`; the automatic path warns and keeps the current title, `refresh()` rejects | `first === undefined` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:153`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:153` | `provider.generate({ messages: [], ... })` called directly on the captured registration | `unreachable` through the service — it only calls with an eligible message count of 1; the test captures the registration to reach it (`.../tests/provider.spec.ts:257`) |
| `B05` | configured route | the title request goes to this provider/model; `session/title` records it as `model` and `session/title-llm-request` as `route` | `config.provider !== undefined && config.model !== undefined` (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188`) | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188` | `provider: 'title-route', model: 'title-model'` | `cross:` executor; local call `.../session-title-first-prompt-llm/src/index.ts:154`, route echoed at `:163` |
| `B06` | missing logged route | generation fails with `no logged request route is available; configure provider and model together`; the current title is unchanged | `request.route === undefined` (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191`) | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191` | `provider`/`model` omitted and no `request/header` logged yet | route is lifted from `event.data.header.config` at `vendor/dsh-harness/packages/session/session-title/src/index.ts:548`; `cross: session-title` |
| `B07` | input over cap | throws `input is N bytes, exceeding maxInputBytes M` before any model call | `inputBytes > config.maxInputBytes` (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248`) | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248` | `maxInputBytes: 1000` and a first message of ~1.2 kB | bytes are counted on the framed JSON (`frameMessages([first])`, `.../session-title-first-prompt-llm/src/index.ts:156`), so the system prompt is excluded |
| `B08` | least reasoning effort | the request carries the route's first supported effort (e.g. `low`); when absent, `reasoningEffort` is omitted and the route default applies | `model.reasoning?.efforts[0]?.id` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:76`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:76` | route advertises `['low','high']` → `reasoningEffort: 'low'` | the effort is logged only when defined (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:280`) |
| `B09` | tool-calls finish | rejects `session-title-llm: title output must contain text only`, even when the blocks contain text | `case 'tool-calls':` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:120`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:120` | stream yields `Title from text` then `{ kind: 'tool-calls' }` | |
| `B10` | max-tokens finish | rejects `session-title-llm: title output reached maxOutputTokens` | `case 'max-tokens':` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:122`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:122` | stream yields `Partial title` then `{ kind: 'max-tokens' }` | |
| `B11` | tool-call block | rejects `... must contain text only` even with a `stop` finish | `block.type === 'tool-call'` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:127`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:127` | response blocks are a single `tool-call` block | |
| `B12` | empty title | rejects `session-title-llm: title model produced no text` | `title.length === 0` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:135`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:135` | response streams one `reasoning` block then `stop` | empty includes a line that normalizes to `''` |
| `B13` | emphasis stripped | a whole-line `*...*` wrapper is removed before commit; otherwise the line is kept with its asterisks | `EMPHASIS_WRAPPER = /^(?<marker>\*{1,3})(?<inner>\S(?:.*\S)?)\k<marker>$/u` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:97`) | `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:97` | `*Greeting*` → `Greeting`; `**Continuing Previous` + ` Session**\n\nonly...` → `Continuing Previous Session` | guard `inner.includes(marker)` (`.../src/index.ts:112`) keeps a line verbatim when emphasis sits inside it: `**a** and **b**` and `****` stay as written |

Excluded: the `assertNever` default arm (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:125`) is a closed-union guard no response can reach; the `jscpd:ignore` markers (`:3`, `:79`) only affect clone detection.

## Selection paths

Each row is drawn once, as its outcome; the success-side leaves `B05`, `B08` and `B13` continue at the commit (`B01`), and `B03` continues at `E1`.

```mermaid
flowchart TD
  E0(["Loader mounts session-title-first-prompt-llm with config"]) --> C1{"!Number.isInteger(value) || value <= 0<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:54"}
  C1 -- "true" --> B02["B02 plugin load fails, no provider registered"]
  C1 -- "false" --> C2{"!session.header.isSeeded && session.header.origin !== 'subagent' && count === 1 && this.get(session) === undefined<br/>vendor/dsh-harness/packages/session/session-title/src/index.ts:524"}
  C2 -- "true" --> B03["B03 one automatic request at the first prompt"]
  C2 -- "false" --> N0[/"no automatic request: fallback title only"/]
  E0 -- "automatic schedule or ctx.sessionTitle.refresh()" --> E1(["ctx.sessionTitle generate(request)"])
  E1 --> C3{"first === undefined<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:153"}
  C3 -- "true" --> B04["B04 title request rejected"]
  C3 -- "false" --> C4{"config.provider !== undefined && config.model !== undefined<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188"}
  C4 -- "true" --> B05["B05 request on the configured provider/model"]
  C4 -- "false" --> C5{"request.route === undefined<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191"}
  C5 -- "true" --> B06["B06 no route: generation fails"]
  C5 -- "false" --> C6{"model.reasoning?.efforts[0]?.id<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:76"}
  C6 -- "defined" --> B08["B08 reasoningEffort = first supported effort"]
  C6 -- "undefined" --> N1[/"request omits reasoningEffort"/]
  N1 --> C7{"inputBytes > config.maxInputBytes<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248"}
  C7 -- "true" --> B07["B07 input rejected before the model call"]
  C7 -- "false" --> C8{"switch (response.finish.kind)<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:117"}
  C8 -- "case 'tool-calls':" --> B09["B09 tool-calls finish rejected"]
  C8 -- "case 'max-tokens':" --> B10["B10 max-tokens finish rejected"]
  C8 -- "case 'stop':" --> C9{"block.type === 'tool-call'<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:127"}
  C9 -- "true" --> B11["B11 tool-call block rejected"]
  C9 -- "false" --> C12{"title.length === 0<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:135"}
  C12 -- "true" --> B12["B12 empty title rejected"]
  C12 -- "false" --> C13{"inner.includes(marker)<br/>vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:112"}
  C13 -- "true" --> B01["B01 title committed verbatim (default)"]
  C13 -- "false" --> B13["B13 asterisks stripped, then title committed"]
```

## Invariants and traps

- **Only message index 0 exists for this provider.** `const first = request.messages[0]` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:152`), `input: frameMessages([first])` (`:156`), and `messageSeqs: [first.seq]` (`:157`, `:162`). A second eligible message and the service's `currentTitle` never reach the model; `ctx.sessionTitle.refresh()` re-sends the same first message (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/tests/provider.spec.ts:105`).
- **Only the first non-empty output line survives.** `text.split(/\r?\n/u).map(item => item.trim()).find(item => item.length > 0) ?? ''` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:108`) drops trailing commentary instead of rejecting the title; `**Title**\n\nexplanation` still commits `Title`.
- **No byte cap here, deliberately.** `normalizeSessionTitle(titleFromOutput(text), Number.MAX_SAFE_INTEGER)` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:134`) disables truncation; `maxTitleBytes` is applied by the service at `vendor/dsh-harness/packages/session/session-title/src/index.ts:653`. Adding a limit here changes nothing a caller sees.
- **A timeout is an abort reason, not an `Error`.** `deadline(request.signal, config.timeoutMs, SESSION_TITLE_TIMEOUT_CODE)` (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:256`) aborts the signal with `TimeoutReason(SESSION_TITLE_TIMEOUT_CODE)` (`.../session-title-llm/src/index.ts:68`), surfaced by `callDeadline.signal.throwIfAborted()` (`:282`, `:285`, `:288`). Code that matches on `error.message` for a timeout will miss it.
- **Failures never retry themselves.** The automatic path catches and warns (`vendor/dsh-harness/packages/session/session-title/src/index.ts:587`), leaving the fallback title; only `ctx.sessionTitle.refresh()` retries (`.../session-title/src/index.ts:440`). A provider that throws on every call therefore still yields one title.
- **The Loader reads the `const Config`, not the `interface`.** Both are named `Config` (`vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:28`, `:36`); the schema is what validates `cordis.yml`, and every field is `.required()` with no library default (`:37`-`:43`), so a missing key fails at load rather than defaulting. Direct construction additionally rejects unknown keys through the shared resolver (`.../session-title-llm/src/index.ts:129`).
- **The system instruction is pinned verbatim by tests.** `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/tests/provider.spec.ts:56` restates the exact text built at `.../src/index.ts:81`; editing the prompt without the test fails the suite.
- **The `jscpd:ignore` markers are load-bearing.** `vendor/dsh-harness/packages/session/session-title-first-prompt-llm/src/index.ts:3`, `:26`, `:79`, `:138` keep the shared imports and the parallel prompt/parse code out of the cross-file clone gate against the all-prompts sibling; removing them fails `pnpm run duplication`.

## Verify

```
pnpm vitest run packages/session/session-title-first-prompt-llm/tests/provider.spec.ts
pnpm vitest run packages/session/session-title-first-prompt-llm/tests/loader-composition.spec.ts
pnpm run typecheck
```

`tests/provider.e2e.ts:18` self-skips without `DEEPSEEK_API_KEY`; `pnpm run test:coverage` is the per-file 100% gate for `src/`.

## Nested package roots

None — this directory is a leaf; `src/index.ts` is the whole surface. The branch predicates it depends on live in the siblings `vendor/dsh-harness/packages/session/session-title-llm` and `vendor/dsh-harness/packages/session/session-title`, which own rows `B05`-`B07` and `B03` respectively.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-title-first-prompt-llm`
<!-- study:end -->
