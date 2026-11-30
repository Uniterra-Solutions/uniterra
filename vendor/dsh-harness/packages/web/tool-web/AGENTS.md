# @deepseek-ai/dsh-tool-web (packages/web/tool-web)

<!-- study:begin -->
## Scope

The model-facing `web_search` and `web_fetch` tools over the `ctx.web` capability seam. This package owns the
two tool schemas, argument validation, system-prompt guidance, result-count and output-character bounds,
text rendering, and the UI card projection — and delegates all retrieval, provider selection, and per-route
readiness to `@deepseek-ai/dsh-web`. A caller gets up to two registrable tools whose visibility follows config
(`search`/`fetch`) and each model step's `ctx.web.searchReady()`/`fetchReady()`, and whose results are bounded,
untrusted-content-labelled text plus a replayable `presentationMeta` projection.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply(ctx, config)` | `cordis.yml` plugin entry `@deepseek-ai/dsh-tool-web` | `vendor/dsh-harness/packages/web/tool-web/src/index.ts:88` |
| Tool `web_search` (schema + `execute`) | model tool call `{"queries":["deepseek harness"]}` | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:406` |
| Tool `web_fetch` (schema + `execute`) | model tool call `{"url":"https://example.com"}` | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:501` |
| Exported `formatSearchOutput` / `formatFetchOutput` | importer renders a seam result to model text | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:85`, `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:346` |
| Exported `presentSearchResult` / `presentFetchResult` | UI presenter for a completed `tool/result` | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:237`, `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:423` |
| Exported `parseSearchArgs` / `parseFetchArgs` | importer validates model arguments | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:51`, `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:106` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default registration | both tools register and both `tool:web_search` / `tool:web_fetch` prompt sections render non-empty | `search: z.boolean().default(true)` (`vendor/dsh-harness/packages/web/tool-web/src/index.ts:59`) and `fetch: z.boolean().default(true)` (`vendor/dsh-harness/packages/web/tool-web/src/index.ts:60`) | `vendor/dsh-harness/packages/web/tool-web/src/index.ts:88` | plugin entry with no `config` key | default |
| `B02` | search disabled | `web_search` disappears entirely: no tool in the model step, no `tool:web_search` prompt text | `if (resolved.search) {` (`vendor/dsh-harness/packages/web/tool-web/src/index.ts:97`) | `vendor/dsh-harness/packages/web/tool-web/src/index.ts:97` | `config: { search: false }` | tool set for that step has only `web_fetch` |
| `B03` | fetch disabled | `web_fetch` disappears entirely: no tool, no `tool:web_fetch` prompt text | `if (resolved.fetch)` (`vendor/dsh-harness/packages/web/tool-web/src/index.ts:102`) | `vendor/dsh-harness/packages/web/tool-web/src/index.ts:102` | `config: { fetch: false }` | also drops the "follow up with web_fetch" sentence from the `web_search` prompt (`src/search.ts:360`) |
| `B04` | invalid numeric config | plugin load throws `tool-web: <name> must be a positive integer`; neither tool registers | `!Number.isInteger(value) \|\| value < 1` (`vendor/dsh-harness/packages/web/tool-web/src/index.ts:74`) | `vendor/dsh-harness/packages/web/tool-web/src/index.ts:74` | `searchMaxResults: 0` | six call sites `src/index.ts:91`–`src/index.ts:96` |
| `B05` | search provider not ready | `web_search` is not declared, dispatched, or described for that model step | `ctx.web.searchReady(modelSelection.provider)` (`vendor/dsh-harness/packages/web/tool-web/src/search.ts:419`) | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:419` | step whose chat route has no search credential | cross: `@deepseek-ai/dsh-web` owns `searchReady`; local call site is the `when` argument at `src/search.ts:419` |
| `B06` | fetch provider not ready | `web_fetch` is not declared, dispatched, or described for that model step | `ctx.web.fetchReady(modelSelection.provider)` (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:516`) | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:516` | step whose chat route has no fetch provider | cross: `@deepseek-ai/dsh-web` owns `fetchReady` |
| `B07` | empty queries | tool fails with `queries must contain at least one query` | `queries.length === 0` (`vendor/dsh-harness/packages/web/tool-web/src/search.ts:56`) | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:56` | `{"queries":[]}` | sibling rejections on the same channel: `queries.length > maxQueries` at `src/search.ts:57` (message noun is singular only when `maxQueries === 1`, `src/search.ts:58`), blank string at `src/search.ts:61` |
| `B08` | single query passthrough | provider result returned unchanged — its `content`, `sources`, and provider-only `truncated` | `queries.length === 1` (`vendor/dsh-harness/packages/web/tool-web/src/search.ts:273`) | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:273` | `{"queries":["dsh-tool-web"]}` | default of `web_search.execute`; `maxResults` still forwarded (`src/search.ts:274`) |
| `B09` | batch failure | the whole call rejects with the first error after every sibling search settles; no partial result | `if (firstFailure === undefined) firstFailure = { error }` (`vendor/dsh-harness/packages/web/tool-web/src/search.ts:284`) | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:284` | three queries, the second provider call throws | siblings aborted at `src/search.ts:285`, rethrow at `src/search.ts:290` |
| `B10` | merged list hits the cap | `truncated: true`, output ends `(Showing the first N sources. Refine the query for more.)` | `if (sources.length === maxResults)` (`vendor/dsh-harness/packages/web/tool-web/src/search.ts:312`) | `vendor/dsh-harness/packages/web/tool-web/src/search.ts:312` | two queries with 8 unique sources each, `searchMaxResults: 10` | round-robin interleave and URL dedupe at `src/search.ts:307`–`src/search.ts:318`; `truncated` also true when any underlying result was truncated (`src/search.ts:327`) |
| `B11` | blank url rejected | tool fails with `url must be a non-empty string` | `args.url.trim().length === 0` (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:107`) | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:107` | `{"url":"   "}` | |
| `B12` | body kind dispatch | `html` becomes GFM markdown (tables, strikethrough, non-visible nodes dropped); `text` passes through verbatim | `switch (body.kind)` (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:245`) | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:245` | provider returns `{"kind":"html","content":"<h1>Hi</h1>"}` | arms at `src/fetch.ts:246` and `src/fetch.ts:256`; union closed by the output schema at `src/fetch.ts:473`–`src/fetch.ts:490` |
| `B13` | unsafe HTML omitted | body replaced by `[HTML content omitted: unable to convert safely.]`; no raw markup reaches the model | `openElements.length > MAX_CONVERSION_DEPTH` (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:211`) | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:211` | 600 unclosed `<div>` tags | ceiling `512` at `src/fetch.ts:120`; the turndown `RangeError` catch at `src/fetch.ts:250` emits the same marker |
| `B14` | output cap cut | footer `(Content truncated. Fetch a more specific URL or section for the full text.)` appended and text cut to `fetchMaxOutputChars`; `presentationMeta.truncated` true | `prefix.length > maxOutputChars` (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:332`) | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:332` | 250 KB page with `fetchMaxOutputChars: 200000` | second cut keeps the footer at `src/fetch.ts:336`; the same flag is what `fetchMetaFromValue` reports (`src/fetch.ts:393`) |
| `B15` | renders under the cap | text is `Fetched <url> (HTTP <status>)` + untrusted-content notice + body, no footer, `truncated: false` | `if (full.length <= maxOutputChars)` (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:334`) | `vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:334` | 3 KB text body with default `fetchMaxOutputChars` | default of `web_fetch.execute` |

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml plugin @deepseek-ai/dsh-tool-web"])
  P1{"!Number.isInteger(value) || value < 1<br/>vendor/dsh-harness/packages/web/tool-web/src/index.ts:74"}
  P2{"if (resolved.search)<br/>vendor/dsh-harness/packages/web/tool-web/src/index.ts:97"}
  P3{"if (resolved.fetch)<br/>vendor/dsh-harness/packages/web/tool-web/src/index.ts:102"}
  B01["B01 default: both tools registered"]
  B02["B02 search disabled"]
  B03["B03 fetch disabled"]
  B04["B04 invalid numeric config throws"]

  E1 --> P1
  P1 -- "yes, any bound" --> B04
  P1 -- "no, all valid" --> P2
  P2 -- "false" --> B02
  P2 -- "true" --> P3
  P3 -- "false" --> B03
  P3 -- "true" --> B01

  E2(["model step calls web_search"])
  P4{"ctx.web.searchReady(modelSelection.provider)<br/>vendor/dsh-harness/packages/web/tool-web/src/search.ts:419"}
  P5{"queries.length === 0<br/>vendor/dsh-harness/packages/web/tool-web/src/search.ts:56"}
  P6{"queries.length === 1<br/>vendor/dsh-harness/packages/web/tool-web/src/search.ts:273"}
  P7{"if (firstFailure === undefined)<br/>vendor/dsh-harness/packages/web/tool-web/src/search.ts:284"}
  P8{"if (sources.length === maxResults)<br/>vendor/dsh-harness/packages/web/tool-web/src/search.ts:312"}
  B05["B05 web_search hidden for this step"]
  B07["B07 empty queries error"]
  B08["B08 single query passthrough"]
  B09["B09 batch failure rejects call"]
  B10["B10 merged list hits cap"]
  M1["merged result, no source dropped"]

  E2 --> P4
  P4 -- "false" --> B05
  P4 -- "true" --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P7
  P7 -- "yes, one search threw" --> B09
  P7 -- "no, all settled" --> P8
  P8 -- "yes, at the cap" --> B10
  P8 -- "no, under the cap" --> M1

  E3(["model step calls web_fetch"])
  P9{"ctx.web.fetchReady(modelSelection.provider)<br/>vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:516"}
  P10{"args.url.trim().length === 0<br/>vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:107"}
  P11{"switch (body.kind)<br/>vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:245"}
  P12{"openElements.length > MAX_CONVERSION_DEPTH<br/>vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:211"}
  P13{"prefix.length > maxOutputChars<br/>vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:332"}
  P14{"if (full.length <= maxOutputChars)<br/>vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:334"}
  B06["B06 web_fetch hidden for this step"]
  B11["B11 blank url error"]
  B12["B12 html to markdown, text verbatim"]
  B13["B13 unsafe HTML omitted"]
  B14["B14 output cap cut with footer"]
  B15["B15 renders under the cap"]

  E3 --> P9
  P9 -- "false" --> B06
  P9 -- "true" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "case html" --> P12
  P11 -- "case text" --> P13
  P12 -- "yes, depth over 512" --> B13
  P12 -- "no, within 512" --> P13
  P13 -- "yes" --> B14
  P13 -- "no" --> P14
  P14 -- "yes, fits" --> B15
  P14 -- "no, footer pushes past" --> B14
```

## Invariants and traps

- Every configured count, timeout, and character cap must be a positive integer, and validation runs before
  either registration — a bad value fails the plugin load instead of half-registering tools
  (`vendor/dsh-harness/packages/web/tool-web/src/index.ts:74`, calls at `src/index.ts:91`–`src/index.ts:96`).
- `EXTERNAL_WEB_CONTENT_NOTICE` must open every model-facing result: it is the first part of the search text
  (`vendor/dsh-harness/packages/web/tool-web/src/search.ts:86`) and sits in the fetch header
  (`src/fetch.ts:329`). Dropping it makes provider text read as agent instructions.
- The timeout is deployment policy, never a model argument: `fetchTimeoutMs`/`searchTimeoutMs` become
  `ToolDefinition.timeoutMs` (`src/search.ts:403`, `src/fetch.ts:498`) for
  `@deepseek-ai/dsh-tool-call-timeout-policy` to enforce; the tools only forward `exec.signal`.
- `WebFetchMeta.truncated` is the *effective* truncation computed by the same `renderFetchOutput` that produced
  the text, not the provider flag (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:393`); a client cannot
  recompute it because it does not know `fetchMaxOutputChars`.
- `renderFetchOutput` memoizes per frozen result value plus cap in a `WeakMap`
  (`src/fetch.ts:303`–`src/fetch.ts:309`, cache at `src/fetch.ts:318`). It is correct only while the registry
  deep-freezes the result before both `render` and `output.presentationMeta`; a caller that mutates a result
  between the two calls gets stale text — not enforced locally.
- The 512-element conversion-depth ceiling is a robustness invariant, not a tunable: conversion is synchronous
  and the cooperative timeout cannot fire during it (`vendor/dsh-harness/packages/web/tool-web/src/fetch.ts:120`).
- Presentation must never throw on replay: malformed `meta` narrows to `undefined` and falls back to the
  generic card (`src/search.ts:213`–`src/search.ts:217`, `src/fetch.ts:405`–`src/fetch.ts:407`).
- Prompt sections return `''` when their tool is absent from that step's `toolSet`
  (`src/search.ts:358`, `src/fetch.ts:453`), so a config-disabled or route-unready tool leaves no dangling
  guidance. The search prompt text also branches on whether `web_fetch` is visible
  (`src/search.ts:360`) — flipping the `fetch` default silently changes model guidance.
- `parseSearchArgs` dedupes exact duplicates *after* the bound check (`src/search.ts:62`), so 11 identical
  queries still fail under `searchMaxQueries: 10`; the cap counts raw list length, not unique queries.
- Both tools set `isConcurrencySafe: () => true` (`src/search.ts:405`, `src/fetch.ts:500`) because provider
  reads do not mutate parent-agent state; adding local state to `execute` would invalidate that claim.

Excluded, because the caller routes on nothing: `summary.length <= summaryMaxChars` (`src/search.ts:173` — a
character bound on one field, ellipsis marker only); `No results found.` (`src/search.ts:100` — text variant of
the same successful result, no field differs); `if (result.isError) return undefined` in both presenters
(`src/search.ts:238`, `src/fetch.ts:424` — UI card variant only, model-visible text unchanged); `sourceLabel`'s
hostname/raw-URL fallback (`src/search.ts:67`–`src/search.ts:73` — label text only); `isWebSource` field checks
(`src/search.ts:195` — replay parsing, no success-path decision); the `renderCache` hit branch
(`src/fetch.ts:305` — internal memo, output identical).

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/web/tool-web/tests/tool-web.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/web/tool-web
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `@deepseek-ai/dsh-web`,
`@deepseek-ai/dsh-tools`, and `@deepseek-ai/dsh-output-retention` are sibling/parent workspaces wired as peers,
not nested units.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/web/tool-web`
<!-- study:end -->
