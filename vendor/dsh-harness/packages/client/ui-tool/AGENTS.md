# ui-tool

<!-- study:begin -->
## Scope

This package turns one recorded Tool call into one transcript row. It registers a single `conversation.chat.node` entry (`key: 'tool-call'`) that renders the root call plus its nested sub-calls, and a keyed `tool.call.toolview` slot whose per-tool entries decide the row's shape; a wire name with no entry gets the generic row built from `toolRowModel`. What a caller gets is presentation only: the row's title, one-line summary, expandable body, result text, error tone, and the controls the row hides or offers (open-file link, panel-reopen button, per-file patch links, image gallery slot). Nothing here executes a tool or writes state; the package is browser-only, its Host entry is a no-op, and it renders whatever the frozen call slice already says.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host loader (no-op) | `import { apply } from '@deepseek-ai/dsh-client-ui-tool'` — `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-tool/src/index.ts:4` |
| Browser plugin | `import { apply, inject } from '@deepseek-ai/dsh-client-ui-tool/client'` | `vendor/dsh-harness/packages/client/ui-tool/src/client/index.ts:2` |
| Required services | `inject = ['slots', 'remote', 'sessions']` | `vendor/dsh-harness/packages/client/ui-tool/src/client/apply.ts:24` |
| Chat node `tool-call` | `ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'tool-call', children: { 'tool.call.toolview': { kind: 'keyed', scope: 'session' } } }, ToolCallTree))` | `vendor/dsh-harness/packages/client/ui-tool/src/client/apply.ts:37` |
| Keyed `tool.call.toolview` entries | `ctx.plugin(<toolview>)` for bash, read, read_image, office, file-mutation, search, web, todo, details, ask-question | `vendor/dsh-harness/packages/client/ui-tool/src/client/apply.ts:47` |
| One keyed registration | `ctx.slots.register({ name: 'tool.call.toolview', key: 'bash', locale: NS }, BashRow)` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/bash-sample.tsx:176` |
| Child slot `tool.call.images` | declared by a toolview and filled by an attachment plugin | `vendor/dsh-harness/packages/client/ui-tool/src/client/contract/slots.ts:41` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | keyed toolview hit | the view registered under that wire name renders *instead of* the generic row (its own icon, title, body) | `entryKey: toolName` plus the registry key set at registration, e.g. `key: 'bash'` (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/bash-sample.tsx:176`) | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:54` | a `bash` call renders `BashRow`, not `GenericToolCard` | cross: `@deepseek-ai/dsh-client-ui-slots` owns the keyed lookup; overrides are silent, "Occupied keys replace the view" (`vendor/dsh-harness/packages/client/ui-tool/src/client/contract/slots.ts:20`) |
| `B02` | generic row (default) | unknown/unclaimed name renders the generic card: sparkle icon, `tool.title.generic` title, and the wire name prefixed to the summary | `TOOL_VARIANTS[toolName] ?? 'others'` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:136` | `foo_bar({"x":1})` → row titled generic, summary `foo_bar · 1` | default; the name prefix is added only when the title is generic (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:402`) |
| `B03` | Auto-review denial bypass | a denied call renders the generic card even when a view is registered, and the body/output are replaced by the localized denial text | `call.phase === 'result' && toolRowModel(toolName, call.block).autoReviewDenial !== null` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:42` | a `bash` call whose result error is `AutoReviewDeniedError` / `AUTO_REVIEW_DENIED` | the denial needs both `name` and `code` (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:197`); a non-string `reason` degrades to the no-reason copy (`:200`) |
| `B04` | preparing stage | row shows the description streamed so far and cannot be expanded (no disclosure body until dispatched) | `block.phase === 'preparing'` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:11` | a `write` call whose argument JSON is still arriving | `expandable` excludes preparing (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/components/ToolRow.tsx:217`) |
| `B05` | start stage | arguments are available (`argsRaw`), so the summary and the expandable IN body are present before any result | `{ phase: 'start', block }` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:11` | a dispatched `grep` call with no result yet | state `running`; `bodyRaw` is the raw args (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:408`) |
| `B06` | stopped state | an interrupted call renders the amber "stopped" tone, not error red and not ok | `block.error?.code === 'interrupted'` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:395` | a `bash` call cut short by a turn cancel | checked before `block.isError`, so an interrupted error is `stopped` (`:396`); `settledWithCue` then hides the path link and diff totals (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/components/ToolRow.tsx:232`) |
| `B07` | nested sub-calls | child calls render indented under the parent, each re-entering the same phase + keyed dispatch | `call.phase !== 'preparing' && call.block.subCalls.length > 0` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:84` | a `subagent`-style parent whose result carries one child call | marker `data-subcalls`; children are `ToolCallBranch` recursion so every row above applies per child |
| `B08` | exit failure becomes an error row | a shell call that settled `isError:false` with a non-zero exit or a signal renders as an error row | `model.state === 'ok' && terminal !== null && terminalFailed(terminal)` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/GenericToolCard.tsx:50` | `bash {"command":"exit 3"}` → error tone, exit badge, no other changes | same rule in `BashRow` (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/bash-sample.tsx:55`); failure test is `running !== true && ((exitCode !== undefined && exitCode !== 0) \|\| signal !== undefined)` (`vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts:98`) |
| `B09` | terminal card declines | the row falls back to the generic IN/OUT body instead of a terminal block | `block.isError \|\| (call.kind === 'shell' && call.persistent) \|\| isSpilledShellCall(block)` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts:343` | a persistent-shell `terminal_open` result, or a preview ending in the spill notice | also declines for a background `terminal_send` (`:319`) and for unparsable shell args (`:317`); a persistent result stays expandable through `isSettledPersistentShellCall` (`:244`) |
| `B10` | composer verdict | the row reads "cancelled" in ok tone, or "interrupted" in stopped tone, with the question list — not a generic failure | `code === 'ASK_CANCELLED'` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/ask-question-row.tsx:258` | user dismisses the answer panel; the call settles with error code `ASK_CANCELLED` | the abort twin is `ASK_ABORTED` → `ask.interrupted` + state `stopped` (`:265`); both keep the questions only if `questionEntries` validates them (`:261`) |
| `B11` | crash-repaired question | with no pending result text, the durable projection alone decides: pending + reopen, or closed, or answered + review | `code === 'TOOL_OUTCOME_UNKNOWN' && (answerable \|\| settled !== undefined)` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/ask-question-row.tsx:275` | a browser reconnect after a crash left the call `TOOL_OUTCOME_UNKNOWN` while `userQuestions` still lists it active | the projection, not the recorded result, decides answerability (`:224`); a legacy blocking call is never listed and reads as before |
| `B12` | timed question: pending / closed / answered | row shows "pending" plus a reopen button, or "closed", or the answered count plus a read-only review button | `pending && answerable` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/ask-question-row.tsx:305` | result `{"pending":true,"callId":"…"}` while the projection still lists that call active | sibling arms: `pending && (settled === undefined \|\| settled.answers.length === 0)` → closed (`:311`); otherwise answers pair by stable id and an ambiguous batch degrades to the count-only summary (`:324`) |
| `B13` | image card declines | an image read whose durable references are missing or malformed renders the generic card, so no gallery slot is filled | `call?.name !== 'read_image'` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/image-card-model.ts:199` | a root `read_image` result with no `meta.path` (`:207`) | also declines on a non-text/image content block (`:211`) or a missing envelope text (`:217`); with no attachment plugin the `tool.call.images` child renders nothing (`vendor/dsh-harness/packages/client/ui-tool/src/client/contract/slots.ts:28`) |
| `B14` | multi-file patch targets | each file a patch names becomes its own openable link (`source → destination` for a move) instead of one whole-summary link | `patch !== undefined && (patch.targets.length > 1 \|\| patch.targets.some(target => target.from !== undefined))` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:388` | `apply_patch` whose input adds two files | a deletion's target has no `filePath`; a move's destination does (`:325`); a malformed patch yields an empty summary instead of the raw text (`:317`) |
| `B15` | open-path link hidden | error and stopped rows render the path as plain text; only ok/other states offer the open-file control | `filePath !== undefined && onOpenFile !== undefined && !settledWithCue` | `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/components/ToolRow.tsx:235` | a `read {"path":"a.txt"}` whose result is an error | the same guard drops `href` (`:242`) and the summary suffix / diff totals (`:233`); per-file links additionally require `state === 'ok'` (`:245`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.slots.register({ name: 'conversation.chat.node', key: 'tool-call' … })<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/apply.ts:37"])
  E2(["ctx.slots.register({ name: 'tool.call.toolview', key: 'bash' … })<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/bash-sample.tsx:176"])
  PS{"call.phase !== 'preparing' && call.block.subCalls.length > 0<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:84"}
  PK{"'kind' in block<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:10"}
  PP{"block.phase === 'preparing'<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:11"}
  PA{"call.phase === 'result' && toolRowModel(toolName, call.block).autoReviewDenial !== null<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:42"}
  PKEY{"entryKey: toolName<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:54"}
  PSTOP{"block.error?.code === 'interrupted'<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:395"}
  PEXIT{"model.state === 'ok' && terminal !== null && terminalFailed(terminal)<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/GenericToolCard.tsx:50"}
  PTERM{"block.isError || (call.kind === 'shell' && call.persistent) || isSpilledShellCall(block)<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts:343"}
  PCANCEL{"code === 'ASK_CANCELLED'<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/ask-question-row.tsx:258"}
  PUNK{"code === 'TOOL_OUTCOME_UNKNOWN' && (answerable || settled !== undefined)<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/ask-question-row.tsx:275"}
  PPEND{"pending && answerable<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/ask-question-row.tsx:305"}
  PIMG{"call?.name !== 'read_image'<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/image-card-model.ts:199"}
  PPATCH{"patch !== undefined && (patch.targets.length > 1 || patch.targets.some(target => target.from !== undefined))<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:388"}
  PLINK{"filePath !== undefined && onOpenFile !== undefined && !settledWithCue<br/>vendor/dsh-harness/packages/client/ui-tool/src/client/tool/components/ToolRow.tsx:235"}
  B01["B01 keyed toolview hit"]
  B02["B02 generic row (default)"]
  B03["B03 Auto-review denial bypass"]
  B04["B04 preparing stage"]
  B05["B05 start stage"]
  B06["B06 stopped state"]
  B07["B07 nested sub-calls"]
  B08["B08 exit failure becomes error row"]
  B09["B09 terminal card declines"]
  B10["B10 composer verdict"]
  B11["B11 crash-repaired question"]
  B12["B12 timed question pending/closed/answered"]
  B13["B13 image card declines"]
  B14["B14 multi-file patch targets"]
  B15["B15 open-path link hidden"]
  E1 --> PS
  PS -- "yes" --> B07
  PS -- "no" --> PK
  PK -- "no" --> PP
  PP -- "yes" --> B04
  PP -- "no" --> B05
  PK -- "yes" --> PA
  PA -- "yes" --> B03
  PA -- "no" --> PKEY
  PKEY -- "hit" --> B01
  PKEY -- "miss" --> B02
  E2 --> PSTOP
  PSTOP -- "yes" --> B06
  E2 --> PEXIT
  PEXIT -- "yes" --> B08
  PEXIT -- "no" --> PTERM
  PTERM -- "yes" --> B09
  E2 --> PCANCEL
  PCANCEL -- "yes" --> B10
  E2 --> PUNK
  PUNK -- "yes" --> B11
  E2 --> PPEND
  PPEND -- "yes" --> B12
  E2 --> PIMG
  PIMG -- "yes" --> B13
  E2 --> PPATCH
  PPATCH -- "yes" --> B14
  E2 --> PLINK
  PLINK -- "no" --> B15
```

## Invariants and traps

- A keyed `tool.call.toolview` entry **replaces** the generic row; a name listed in both is dead code. `cordis_define` is deliberately absent from `TOOL_VARIANTS` because its card owns it — enforced by the registry, explained at `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:37`.
- The key is the **wire tool name**; a typo never renders and silently falls to `B02` — enforced at `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:53`, stated at `vendor/dsh-harness/packages/client/ui-tool/src/client/contract/slots.ts:20`.
- `tool.call.images` may be declared by **exactly one** entry; a second declaring toolview throws at load — enforced by the slot registry, stated at `vendor/dsh-harness/packages/client/ui-tool/src/client/contract/slots.ts:36`.
- The child-slot name and the toolview key must stay in sync with the Host tool names; nothing here validates them — not enforced.
- Host facts (`home`) must arrive through `hooks: { hostInfo }`, never as an injected value: the renderer memoizes an entry's inject result for the registration's lifetime, so a value would freeze at the first render — enforced by the `HostObservable` in `vendor/dsh-harness/packages/client/ui-tool/src/client/apply.ts:31`, documented at `vendor/dsh-harness/packages/client/ui-tool/src/client/contract/slots.ts:138`.
- The row model is derived **before** dispatch, for the denial check, and again inside `GenericToolCard` for the fallback; a registered toolview receives the raw `block`, never the model — `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx:42` and `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/toolviews/GenericToolCard.tsx:39`.
- Labels and summaries come from the call **arguments** at every stage; output and errors come only from the settled result — `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/tool-call-model.ts:1`; a path link is suppressed until the result proves it openable (`:384`).
- `apply.ts` registers in a fixed order (node, then ten plugin calls); the `inject` tuple is positional for Cordis — `vendor/dsh-harness/packages/client/ui-tool/src/client/apply.ts:24`.
- Per-file coverage is exempt for this unit (`packages/client/ui-tool/src/*` sits in the coverage-exempt list at `vendor/dsh-harness/vitest.config.ts:315`), so green tests do not prove a row above.

## Verify

```
pnpm vitest run packages/client/ui-tool/tests/tool-row.client.spec.tsx
pnpm vitest run packages/client/ui-tool/tests
pnpm --filter @deepseek-ai/dsh-client-ui-tool bundle
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (no `package.json` below `src/`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-tool`
<!-- study:end -->
