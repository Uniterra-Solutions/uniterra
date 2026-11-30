# harness-dev-context

<!-- study:begin -->
## Scope

Behind the Web GUI, this plugin gives the model two value-free prompt paragraphs (where the harness checkout is, and what "this page" means) plus the current checkout root and GUI URL as runtime-context lines, so a process started from another checkout, port, or installation leaves a Session's logged system prompt byte-identical. A Session admitted under an earlier release that embedded the values in its prompt keeps those paragraphs verbatim: a host-only projection folds every committed system prompt into the earlier-format paragraphs it recognizes, and the section text providers prefer that admitted text over today's guidance. Callers get prompt text and runtime context; nothing here defines a tool, a command, or a route.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin | `ctx.plugin(HarnessDevContext)` — mounted by the Web bundle row `harness-dev-context` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:215`) | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:122` |
| Plugin protocol exports | Loader reads `name` and `inject` before `apply` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:22`, `:25` |
| Prompt section `harness:source` | every `ctx.systemPrompt.assemble()` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:134` |
| Prompt section `app:web-surface` | every `ctx.systemPrompt.assemble()` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:146` |
| Runtime context `harness:source` | each request admission (`refreshContext`) | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:140` |
| Runtime context `app:web-surface` | each request admission (`refreshContext`) | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:152` |
| Session projection `harnessDevLegacyPrompt` | every committed Session event, by the projection drive | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:123` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | plugin inert | no `harness:source`/`app:web-surface` section and no runtime-context line reaches the model | `['systemPrompt', 'sessionProjections', 'webApp']` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:25` | a headless profile that never provides `webApp` mounts the plugin and gets no harness context | `cross: cordis` loader gating; non-Web compositions never activate it |
| `B02` | admitted source paragraph | the section text is the Session's earlier value-bearing paragraph, old checkout path included | `admitted(context).source ?? HARNESS_SOURCE_PROMPT` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:138` | resumed Session whose log holds `The DeepSeek Harness implementation checkout is at /old/checkout/. …` keeps `/old/checkout/` | `cross: dsh-system-prompt` places the section at order 10000 |
| `B03` | current source guidance | the section text is the value-free paragraph that names no path | `HARNESS_SOURCE_PROMPT` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:138` | a fresh Session, or one whose log has no earlier-format source paragraph | default |
| `B04` | admitted Web-surface paragraph | the section text is the Session's earlier paragraph carrying the old GUI URL verbatim | `admitted(context).web ?? WEB_SURFACE_PROMPT` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:150` | resumed Session whose log holds `… Web GUI at http://127.0.0.1:3100. …` keeps `:3100` after a restart on `:4568` | `cross: dsh-system-prompt` places the section at order 10100 |
| `B05` | current Web guidance | the section text is the paragraph that says the URL is named by the runtime context, with no URL | `WEB_SURFACE_PROMPT` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:150` | a fresh Session on any port | default |
| `B06` | agentless assembly | the section text is the current guidance even for a Session whose log holds an earlier paragraph | `session === undefined ? ADMITS_NOTHING : legacyPromptProjectionHandle.stateOf(session)` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:132` | `ctx.systemPrompt.assemble()` with no `agent` in `AssembleContext` | default of the section-text read; a preview therefore shows today's wording |
| `B07` | fold ignores other events | the folded state is unchanged, so no later section text changes | `if (event.type !== 'system/message') return state` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:105` | any committed `user/message` or `tool/result` | default of the projection entry point |
| `B08` | only one text block is a version | the previous admitted paragraphs are kept when a later prompt version is emptied or not a lone text block | `if (content.length !== 1 \|\| block?.type !== 'text' \|\| block.text === '') return state` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:108` | a series consolidation logs only `''`; the resumed request still renders the earlier paragraph | `cross: dsh-session` event shape; mirrors the agent loop's prompt-version reading |
| `B09` | no earlier prefix | that value's paragraph resolves to `null`, so its section falls back to today's guidance | `if (start < 0) return null` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:91` | a prompt with no `The DeepSeek Harness implementation checkout is at ` (or no Web equivalent) | feeds `B03`/`B05`; the usual case for a fresh Session |
| `B10` | fixed ending absent | the paragraph is rejected and today's guidance replaces it | `if (end < 0) return null` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:93` | `The DeepSeek Harness implementation checkout is at /old/checkout/.` with the fixed ending cut off | feeds `B03`; "text that only resembles" a paragraph |
| `B11` | paragraph spans lines | the paragraph is rejected and today's guidance replaces it | `paragraph.includes('\n') ? null : paragraph` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:95` | the earlier source paragraph saved with `\n` inside the path | feeds `B03`; only a single-line paragraph matches |
| `B12` | GUI URL re-read per request | a URL that changed after startup appears as a new runtime-context snapshot while the system prompt stays untouched | `JSON.stringify(ctx.webApp.getAdvertisedUrl())` | `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:156` | process restarts on another port and the resumed Session reports `Current DeepSeek Harness Web GUI URL: "http://127.0.0.1:4568".` | `cross: dsh-system-prompt` snapshot rules and `webApp`; `SOURCE_ROOT` on the same line pair is frozen at module load instead |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(HarnessDevContext)<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:122"])
  G{"['systemPrompt', 'sessionProjections', 'webApp']<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:25"}
  F(["committed session event<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:104"])
  A(["system-prompt assembly<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:134"])
  C(["request admission context<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:140"])
  P7{"event.type !== 'system/message'<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:105"}
  P8{"content.length !== 1<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:108"}
  P9{"if (start < 0) return null<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:91"}
  P10{"if (end < 0) return null<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:93"}
  P11{"paragraph.includes('\n') ? null : paragraph<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:95"}
  P6{"session === undefined ? ADMITS_NOTHING : legacyPromptProjectionHandle.stateOf(session)<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:132"}
  P2{"admitted(context).source ?? HARNESS_SOURCE_PROMPT<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:138"}
  P5{"admitted(context).web ?? WEB_SURFACE_PROMPT<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:150"}
  P12{"JSON.stringify(ctx.webApp.getAdvertisedUrl())<br/>vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:156"}
  E1 --> G
  G -- "any absent" --> B01["B01 plugin inert"]
  G -- "all present" --> F
  G -- "all present" --> A
  G -- "all present" --> C
  F --> P7
  P7 -- "other event" --> B07["B07 fold ignores other events"]
  P7 -- "system/message" --> P8
  P8 -- "emptied or multi-block" --> B08["B08 only one text block is a version"]
  P8 -- "single nonempty text block" --> P9
  P9 -- "prefix absent" --> B09["B09 no earlier prefix"]
  P9 -- "prefix found" --> P10
  P10 -- "suffix absent" --> B10["B10 fixed ending absent"]
  P10 -- "suffix found" --> P11
  P11 -- "contains newline" --> B11["B11 paragraph spans lines"]
  A --> P6
  P6 -- "no agent" --> B06["B06 agentless assembly"]
  P6 -- "agent present" --> P2
  P2 -- "admitted paragraph" --> B02["B02 admitted source paragraph"]
  P2 -- "fallback" --> B03["B03 current source guidance"]
  P6 -- "agent present" --> P5
  P5 -- "admitted paragraph" --> B04["B04 admitted Web-surface paragraph"]
  P5 -- "fallback" --> B05["B05 current Web guidance"]
  C --> P12
  P12 -- "every admission" --> B12["B12 GUI URL re-read per request"]
```

## Invariants and traps

- All six registrations are Cordis effects on the plugin fiber: the awaited projection (`:123`), two sections (`:134`, `:146`) and two contexts (`:140`, `:152`); disposing the fiber removes both sections and both contexts from the next assembly — `vendor/dsh-harness/packages/context/harness-dev-context/src/index.ts:123`.
- `LEGACY_SOURCE` and `LEGACY_WEB_SURFACE` are frozen copies of an earlier release's paragraphs, including the space between prefix and value. The comment at `:53`-`:58` and the `jscpd:ignore-start`/`end` pair (`:66`, `:78`) exist so the duplicates are not "simplified" back into one; editing either constant, or today's guidance text, makes every older Session stop matching and rewrite its first logged system prompt. The copy is intentionally left to diverge from `HARNESS_SOURCE_PROMPT` — "this path" (`:62`) versus "the checkout path" (`:37`).
- The fold must return the same state reference when nothing changed: `return source === state.source && web === state.web ? state : { source, web }` (`:111`). The projection framework does zero downstream work only for an identical reference — `vendor/dsh-harness/packages/session/session-projection/src/index.ts:98`.
- The projection key `harnessDevLegacyPrompt` is host-only (`stateVersion: 1`, no `wire` view, `:81`-`:83`, `:125`), so it contributes nothing to client snapshots and cannot be read by the Web UI; a consumer needs the Session log or a host read.
- `SOURCE_ROOT` is four directories above `import.meta.url` (`:28`), which is the repository root only while this entry stays at `packages/<group>/<package>/src|lib/index.js`. Moving the package or nesting the build output silently points the model at a wrong checkout, with no test to catch it. <br/>not enforced
- Both sections and both contexts register `interpolate: false` (`:137`, `:143`, `:147`, `:155`): the guidance text is emitted literally, so a `{{name}}` that a future edit introduces cannot throw at render — `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:299`.
- The section name and the runtime-context name are deliberately identical per value (`:31`, `:34`, used at `:135`/`:141` and `:147`/`:153`). Renaming only one side leaves a section saying "the runtime context names …" with no matching line.
- Plugin form is named exports `name` / `inject` / `apply` with no default export (`:22`, `:25`, `:122`); a default export makes the Loader discard the namespace — `vendor/dsh-harness/packages/AGENTS.md`.
- Not enforced: the two runtime-context lines are optional contributions. A persona that suppresses optional runtime context while keeping these sections keeps text pointing at values its requests never carry — `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:474`, with the shipped Web row setting `surfaceContext: true` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:208`).

## Verify

```sh
pnpm exec vitest run packages/context/harness-dev-context/tests/harness-dev-context.spec.ts
pnpm run duplication   # the frozen LEGACY_* copies are excluded by jscpd:ignore, not by accident
```

The spec is keyless and needs no build: it mounts the real agent loop over a recording adapter and asserts the logged system prompt across ports, the consolidation case, and the two "resembles" rejections.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/context/harness-dev-context`
<!-- study:end -->
