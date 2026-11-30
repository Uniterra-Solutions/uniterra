# session-title-all-prompts-llm

<!-- study:begin -->
## Scope

Registers one optional `ctx.sessionTitle` provider with cadence `automatic: 'all-prompts'` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:159`): on every new eligible human prompt (including seeded and child-session prompts) it turns the whole eligible message history, plus an already-accepted provider title, into one auxiliary `ctx.llm` request and returns a normalized one-line title that the service logs as `session/title`. This unit owns the prompt wording, the title-length targets, whole-line emphasis stripping, and rejection of tool-call, max-token, and textless output; the route, byte/token/time bounds, cancellation, the `session/title-llm-request` record, and the final `maxTitleBytes` truncation belong to `dsh-session-title-llm` and `dsh-session-title`. Locale JSONs supply the plugin catalog's display title and description.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Loader function plugin | mount `@deepseek-ai/dsh-session-title-all-prompts-llm` with a `cordis.yml` config object; exports `name` / `inject` / `Config` / `apply` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:154` |
| Registered title provider `generate(request)` | `ctx.sessionTitle.refresh(session)` or the automatic `all-prompts` cadence followed by the session's `request/header` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:160` |
| Provider registration | `ctx.sessionTitle.register({ id, automatic, generate })` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:157` |
| Config schema | Loader validation of `Config` before `apply` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:36` |
| Plugin catalog copy | `exports["./locale/*.json"]` read by the plugin list (title + description) | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/locale/en.json:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | anchored revision | system prompt gains four stability instructions ("return it exactly unchanged", no rewording for follow-ups/thanks/continue) and the input is a JSON object `{currentTitle, messages}`; the model is asked to preserve an adequate title | `request.currentTitle?.source.kind === 'provider'` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:162` | second prompt `花盆要多大？` on a session whose title `阳台种番茄与罗勒` was accepted from this provider (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:315-335`) | only provider-sourced titles anchor; a `fallback` or `user` title does not (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:141-147`) |
| `B02` | initial generation (default) | system prompt is the five-line base prompt and the input is `Generate the session title from this JSON array of human messages:` plus a JSON array of `{seq,text}`; no `currentTitle` is sent | `if (currentTitle !== undefined) {` — false arm | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:99` | first prompt `阳台种番茄和罗勒` with no title yet (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:132-139`) | default; the framing literal is the `return` at `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:102`, and `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:162` sends `fallback` and `user` titles down this path too |
| `B03` | stop finish accepted | parsing continues into text-block assembly; a non-empty title is committed instead of rejected | `case 'stop':` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:127` | stream ends `{ type: 'finish', reason: { kind: 'stop' } }` with text `All messages model title` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:43-46`) | default of the finish dispatch at `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:126`; the only finish kind that proceeds |
| `B04` | tool-calls finish rejected | `refresh()`/the automatic run rejects with `session-title-llm: title output must contain text only`; the prior title stays | `case 'tool-calls':` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:129` | text block `Title from text` then `{ kind: 'tool-calls' }` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:264-272`) | the text blocks are ignored because the finish is wrong |
| `B05` | max-tokens finish rejected | rejects with `session-title-llm: title output reached maxOutputTokens` even when the text looks complete | `case 'max-tokens':` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:131` | `Partial title` then `{ kind: 'max-tokens' }` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:274-281`) | `maxOutputTokens` is this unit's config field (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:40`) |
| `B06` | tool-call block rejected | rejects with the same text-only error although the finish reason is `stop` | `response.blocks.some(block => block.type === 'tool-call')` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:136` | stop finish carrying one `tool-call` block named `unexpected` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:284-292`) | the block-type check is independent of the finish check |
| `B07` | no text rejected | rejects with `session-title-llm: title model produced no text`; nothing is committed | `title.length === 0` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:144` | stop finish whose only block is `reasoning` text `no final title` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:294-301`) | reached after normalization, so an all-control-character title also lands here (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:143`) |
| `B08` | emphasis unwrapped | the returned title loses a `*`/`**`/`***` pair that wraps the whole line, otherwise the first non-empty line is kept verbatim (trimmed); later lines are dropped | `marker === undefined \|\| inner === undefined \|\| inner.includes(marker)` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:121` | `**Continuing Previous Session**\n\nthe only message is "continue".` → `Continuing Previous Session` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:245`); `**a** and **b**` is kept including markers (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:247`) | the `\|\|` true arm returns the whole line, so the stripped title is the false arm; `*args` alone is kept (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:249`) |
| `B09` | invalid length target fails load | `apply` throws `session-title-all-prompts-llm: targetWords must be a positive integer` (same for `targetCjkCharacters`) and the provider is never registered, so automatic titling never happens | `!Number.isInteger(value) \|\| value <= 0` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:54` | `apply(ctx, { ...LLM_CONFIG, targetWords: 0 })` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:307-308`); `targetCjkCharacters: 1.5` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:309-310`) | called from `resolveConfig` at `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:69-70` |
| `B10` | execution controls validated elsewhere (cross) | an unknown key throws `session-title-llm: unknown config key "extra"`; a lone `provider` or `model` throws `provider and model must be supplied together`; a valid set is deep-frozen | `if (!CONFIG_KEYS.has(key))` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:129` | `apply(ctx, { ...LLM_CONFIG, extra: true })` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:311-312`) | `cross: dsh-session-title-llm`; this unit forwards `...execution` untouched (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:68`) and declares the keys itself (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:39-43`) |
| `B11` | least reasoning effort | the auxiliary request carries the route's first supported effort (e.g. `reasoningEffort: 'low'`) instead of the model default; with no `reasoning` metadata the field is omitted | `model.reasoning?.efforts[0]?.id` | `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:76` | adapter exposing `['low', 'high']` → recorded `reasoningEffort` `low` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:234-242`) | the selector is passed to the executor (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:167`), which only merges the effort (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:262-263`) |
| `B12` | explicit route beats inherited (cross) | the auxiliary call goes to the configured `provider`/`model` pair; with the pair omitted it reuses the route captured from the session's latest `request/header` | `if (config.provider !== undefined && config.model !== undefined) {` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188` | config carrying `provider: 'title-route'`, `model: 'title-model'` routes even when the session header names another model; the inherited case is `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:171-210` | `cross: dsh-session-title-llm`; keys declared here at `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:42-43`; the returned `model` is copied into the title's `source` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:172`) |
| `B13` | no route → reject (cross) | the run rejects with `session-title-llm: no logged request route is available; configure provider and model together` and no title is committed | `if (request.route === undefined) {` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191` | `ctx.sessionTitle.refresh(session)` with `provider`/`model` omitted before any main request header is logged | `cross: dsh-session-title-llm`; the throw is at `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:192` |
| `B14` | input over byte cap fails (cross) | rejects with `input is N bytes, exceeding maxInputBytes M`; history is never truncated and the prior title is kept (the automatic path only warns) | `if (inputBytes > config.maxInputBytes) {` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248` | long seeded history plus the latest prompt with `maxInputBytes: 1_000` | `cross: dsh-session-title-llm`; the warn-and-keep path is `vendor/dsh-harness/packages/session/session-title/src/index.ts:587`; `refresh()` is the only retry |

Excluded, because no caller can tell them apart: the `assertNever` defaults in the finish dispatch (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:134`) and its `v8 ignore` guards are unreachable exhaustiveness checks; the `.find(item => item.length > 0) ?? ''` empty-line walk (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:117`) always ends in B07 when nothing remains, so it has no separate outcome; `deepFreeze` and the `jscpd:ignore` markers are not behaviour; `ctx.logger.warn`/service warnings are logging only.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.sessionTitle.refresh(session) / all-prompts cadence"])
  P1{"request.currentTitle?.source.kind === 'provider'<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:162"}
  B01["B01 anchored revision"]
  B02["B02 initial generation (default)"]
  P2{"response.finish.kind<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:126"}
  B03["B03 stop finish accepted"]
  B04["B04 tool-calls finish rejected"]
  B05["B05 max-tokens finish rejected"]
  P3{"response.blocks.some(block => block.type === 'tool-call')<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:136"}
  B06["B06 tool-call block rejected"]
  P4{"title.length === 0<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:144"}
  B07["B07 no text rejected"]
  P5{"marker === undefined || inner === undefined || inner.includes(marker)<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:121"}
  B08["B08 emphasis unwrapped"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "undefined: no provider title" --> B02
  B01 --> P2
  B02 --> P2
  P2 -- "case 'stop'" --> P3
  P2 -- "case 'tool-calls'" --> B04
  P2 -- "case 'max-tokens'" --> B05
  P3 -- "yes" --> B06
  P3 -- "no" --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> P5
  P5 -- "either arm: line kept or wrapper stripped" --> B08
```

```mermaid
flowchart TD
  E2(["Loader mounts plugin with a cordis.yml Config"])
  P6{"value <= 0<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:54"}
  B09["B09 invalid length target fails load"]
  P7{"if (!CONFIG_KEYS.has(key))<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:129"}
  B10["B10 execution controls validated elsewhere"]
  P10{"if (inputBytes > config.maxInputBytes) {<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248"}
  B14["B14 input over byte cap fails"]
  P8{"if (config.provider !== undefined && config.model !== undefined) {<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188"}
  B12["B12 explicit route beats inherited"]
  P9{"if (request.route === undefined) {<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191"}
  B13["B13 no route rejected"]
  P11{"model.reasoning?.efforts[0]?.id<br/>vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:76"}
  B11["B11 least reasoning effort"]
  E2 --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> P10
  P10 -- "yes" --> B14
  P10 -- "no" --> P8
  P8 -- "yes: configured pair" --> B12
  P8 -- "no" --> P9
  P9 -- "yes: neither" --> B13
  P9 -- "no: inherit logged route" --> B12
  B12 --> P11
  P11 -- "either arm: effort or omitted" --> B11
```

## Invariants and traps

- **One title provider per context.** `register` throws `session-title provider "…" is already registered`, so this plugin cannot be mounted beside `session-title-first-prompt-llm` — enforced at `vendor/dsh-harness/packages/session/session-title/src/index.ts:485`.
- **The byte cap is applied downstream, not here.** This unit normalizes with `Number.MAX_SAFE_INTEGER` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:143`); the service re-normalizes to `maxTitleBytes` and rejects an empty result at `vendor/dsh-harness/packages/session/session-title/src/index.ts:653-654`. A provider that shortens its own title here is not honouring the service's limit.
- **`messageSeqs` claims every source message.** It is the whole request snapshot (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:161`), and the service requires unique, ascending seqs drawn from that request (`vendor/dsh-harness/packages/session/session-title/src/index.ts:663`). A subset is legal for other providers but never happens here, so an accepted revision covers the full prompt list.
- **Supersession cancels, and stale output cannot commit.** Each new eligible prompt aborts the previous revision's signal; the executor checks it on entry and per chunk (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:243`), and the service re-checks currency before appending (`vendor/dsh-harness/packages/session/session-title/src/index.ts:694`). A provider that swallows the abort still cannot overwrite a newer title.
- **A user rename pins the title.** Automatic scheduling returns early for `source.kind === 'user'` (`vendor/dsh-harness/packages/session/session-title/src/index.ts:519`), so `generate` is not called after a manual rename until an explicit `refresh()`.
- **`sessions` is injected but never read.** It appears only in `inject` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:24`); its sole effect is to delay registration until the session service exists. Removing it changes load ordering, not behaviour.
- **No config defaults.** Every field is `.required()` (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:37-43`); a missing key fails Loader validation before `apply`, while an unknown key is rejected by the shared resolver at `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:129`. `targetWords`/`targetCjkCharacters` are prompt text only — they are never enforced on the output.
- **Everything after the first non-empty line is discarded.** `titleFromOutput` takes one line (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:117`), so model commentary after the title is dropped rather than rejected; only an empty result errors (B07).
- **Both prompts are pinned by tests.** The exact system text and input framing appear in `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:66-78` and `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts:120-126`; changing a sentence or the JSON framing is a test change, not a refactor.
- **Only a unit spec exists.** `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts` is the whole suite; the `packages/AGENTS.md` rule that a product-visible plugin needs a non-unit REAL-composition test is not enforced here — not enforced.

## Verify

```
pnpm run test -- packages/experimental/session-title-all-prompts-llm/tests/provider.spec.ts
pnpm run typecheck
```

Run from the repository root; `test` is the unit runner and the path filter scopes it to this package. This read-only study executed neither command.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds data only.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm`
<!-- study:end -->
