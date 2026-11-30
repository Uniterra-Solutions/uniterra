# message-quotes

<!-- study:begin -->
## Scope

This package turns a user's text selection into a quoted composer insertion, and turns `>`-prefixed lines in an existing user message into an atomic, literal quote block in the transcript. Callers get two things: a `quote` interaction that either opens an action button or stays closed (and a `quote` UserText node plus inline-converted paragraph separators, or no node at all). Nothing is persisted: the package adds no session event, no quote metadata, and no content index — the composer encodes the excerpt as ordinary Markdown blockquote text, so quoted history reaches the model as plain user content. The Host face is deliberately inert (`vendor/dsh-harness/packages/session/message-quotes/src/index.ts:4`); all behaviour is the browser plugin selected by `dsh.client.platform`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin entry | `ctx.plugin(messageQuotes)` resolving the package `.` export in a Host profile | `vendor/dsh-harness/packages/session/message-quotes/src/index.ts:4` |
| Client plugin entry | `ctx.plugin(messageQuotes)` resolving `./client` in the web bundle | `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:32` |
| Selection interaction | `ctx.uiConversation.interactions.dispatch(sessionId, gesture)` reaches `onInteraction` | `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:37` |
| Slot `conversation.chat.text-interaction` | chat renders the keyed entry with `entryKey: 'quote'` | `vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:11` |
| Slot `conversation.user.text.node` | user-text renderer renders the keyed entry `quote` | `vendor/dsh-harness/packages/session/message-quotes/src/client/QuotedUserText.tsx:10` |
| UserText rule `quote` | `ctx.uiConversation.userText.register(quoteRule)`, driven by `evaluate({ text, facts })` or `quoteRule.match(text, from)` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:15` |
| Quote helpers (exported) | `import { messageQuoteRanges, quoteTextOf } from '@deepseek-ai/dsh-message-quotes/src/client/quote-text.ts'` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:8` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host entry inert | loading the package's Host face registers nothing: no service, hook, slot, dictionary or event; a Host-only profile observes no effect | `export function apply(): void {}` | `vendor/dsh-harness/packages/session/message-quotes/src/index.ts:4` | a Host `cordis.yml` entry listing the package with no client platform | default and only path of the Host face; the visible half is selected by `"platform": "web"` (`vendor/dsh-harness/packages/session/message-quotes/package.json:64`), so a Node-only consumer must not expect quote behaviour |
| `B02` | Client activation gate | no dictionary, UserText rule, interaction and no slot entry exists until every injected service is provided; the fiber stays pending, so blockquote text renders as ordinary text and no quote action can appear | `export const inject = ['slots', 'locale', 'sessions', 'uiConversation']` | `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:26` | mount the plugin before `ctx.provide('sessions', …)`; `ctx.slots.entries('conversation.chat.text-interaction')` stays `[]` | cross: the pending wait is the Cordis plugin protocol; all four names must exist as services, and a rename here silently disables the whole package |
| `B03` | Gesture not admissible | `interactions.dispatch` returns `null`, no surface opens, and the browser's native context menu survives because `preventDefault` is never called | `request.trigger !== 'selection' \|\| request.readText() === null` | `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:38` | `dispatch(sessionId, { ...gesture, trigger: 'contextmenu' })`, or the same gesture with `readText: () => null` | cross: `dispatch` and the gesture are owned by `@deepseek-ai/dsh-client-ui-conversation`; a session id with no live binding also returns here (`binding === undefined`, `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:40`) |
| `B04` | One-shot child session refuses quoting | dispatch returns `null` and no action opens for a `one-shot` child session; a `continuable` child session opens like a root session | `session.subagent.address.mode !== 'continuable'` | `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:43` | a child session whose `subagent.address.mode` is `one-shot` | the guard's first arm is `session.removed` (`vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:42`), so a removed session also refuses; cross: the snapshot is `@deepseek-ai/dsh-api-session-controller`'s |
| `B05` | Slot declaration gate | the action or the quote renderer appears only once the target slot is declared; a redeclaration reinstalls exactly one entry, and no declaration leaves nothing registered | `if (spec === undefined) return` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:238` | `conversation.chat.text-interaction` declared after this plugin mounted; then disposing and re-declaring it leaves one entry and no duplicate | delegates to `@deepseek-ai/dsh-client-ui-renderer`; local call sites are `ctx.slots.inject('conversation.chat.text-interaction', …)` at `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:47` and `ctx.slots.inject('conversation.user.text.node', …)` at `:50`; a bare `slots.register` into an undeclared slot would throw instead |
| `B06` | Action hidden once the source session is unwritable | the button unmounts and `dismiss()` runs once, so an open surface closes; restoring writability does not reopen it | `!s.removed && (s.subagent === null` | `vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:13` | a session snapshot flipping `removed: true` while the action is on screen; the surface stays closed after `removed` returns to `false` | the selector continues `\|\| s.subagent.address.mode === 'continuable'` (`vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:14`); unmount is `if (!enabled) return null` (`:18`), dismissal is the effect at `:16`; this duplicates the interaction guard of `B04`, so both lines must change together |
| `B07` | Selection went stale before the click | the surface dismisses without inserting anything; the composer draft is untouched | `text === null` | `vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:23` | the DOM selection collapses after the action opened, then the user clicks "Quote text" | `dismiss()` plus `return` (`:23`); no `clearSelection()` runs on this arm |
| `B08` | Insert refused vs accepted | refusal leaves the composer unchanged and keeps the surface open with the browser selection intact; acceptance clears the selection and dismisses the surface, and the composer appends the encoded blockquote | `!inputActions.insertQuote(text)` | `vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:24` | `insertQuote` returns `false` (composer not writable) then `true` on the next click | the success side effects are `clearSelection()` and `dismiss()` (`vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:25-26`); cross: `insertQuote` and its refusal reasons are owned by `@deepseek-ai/dsh-client-ui-chat` |
| `B09` | Cursor resume | an evaluator resuming at an offset emits only the next node; nodes strictly before `from` are never re-emitted | `start < from` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:18` | `quoteRule.match('before\n\n> first\n> line\n\n> second\n\nafter', 10)` returns `{ id: 'text', start: 22, end: 24 }` | the candidate triple is `[range.start - 2, range.start, range.end]` (`vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:17`) |
| `B10` | Blockquote node | the evaluator yields `{ id: 'quote', start, end, data: { text } }` with original offsets; `QuotedUserText` renders it through `QuotePreview` as literal text, so reference syntax and secret-looking strings inside the excerpt get no chip and no masking | `start === range.start` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:19` | `'before\n\n> @file.ts /review\n\nafter'` renders one quote block reading `@file.ts /review` | `data.text` is decoded by `quoteTextOf(text.slice(start, range.end))` (`:20`); the literal rendering is `QuotedUserText` (`vendor/dsh-harness/packages/session/message-quotes/src/client/QuotedUserText.tsx:11`) |
| `B11` | Paragraph separator becomes an inline space | a `\n\n` immediately before a quote block or between two blocks yields `{ id: 'text', data: { text: '\n\n', display: ' ' } }`, so consecutive quotes read inline instead of breaking the paragraph | `text.slice(start, start + 2) === '\n\n'` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:22` | `'before\n\n> first\n> line\n\n> second'` shows `before first line second` while offsets still concatenate to the original text | only the exact two-character `\n\n` boundary is converted; a single `\n` between a sentence and a quote is left alone |
| `B12` | No blockquote in the text | the rule returns `undefined`, so the registry keeps ordinary text nodes: inline `a > b` and indented code stay untouched and no quote preview appears | `return undefined` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:27` | `'a > b\n    > code\n> \n>'` evaluates to plain text | default path of the rule (no range, or no candidate matched); `order: -10` (`:14`) means this rule is consulted before reference/skill decoration, and declining hands the text to the next rule |
| `B13` | Blank excerpt dropped | a whitespace-only blockquote yields no range at all, so `'> \n>'` renders as ordinary text rather than an empty preview | `quoteTextOf(match[0]).trim() !== ''` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:26` | `messageQuoteRanges('> \n>')` returns `[]` | the recognition itself is the anchored regex at `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:25`: up to three leading spaces, consecutive marked lines, no lazy continuation and no fenced-code awareness |
| `B14` | One blockquote level decoded | the excerpt keeps nested `>` markers and loses exactly one per line, and CRLF/CR is normalized to `\n`; the range offsets stay in the original text | `text.replace(/\r\n?/gu, '\n').replace(/^ {0,3}>[ \t]?/gmu, '')` | `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:9` | `quoteTextOf('> first\r\n  > > nested\n>third')` returns `'first\n> nested\nthird'` | decode is used both for display (`vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:20`) and for the blank test of `B13`, so a marker-only line decodes to `''` |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(messageQuotes) — Host face<br/>vendor/dsh-harness/packages/session/message-quotes/src/index.ts:4"])
  B01["B01 host entry inert"]
  E1 --> B01

  E2(["ctx.plugin(messageQuotes) — web Client face<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:32"])
  P1{"export const inject = ['slots', 'locale', 'sessions', 'uiConversation']<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:26"}
  B02["B02 client activation gate"]
  E2 --> P1
  P1 -- "a service is missing" --> B02
  P1 -- "all four provided" --> P2

  P2{"if (spec === undefined) return<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:238"}
  B05["B05 slot declaration gate"]
  P2 -- "slot not declared" --> B05
  P2 -- "declared or redeclared" --> P3

  P3{"request.trigger !== 'selection' || request.readText() === null<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:38"}
  B03["B03 gesture not admissible"]
  P3 -- "true" --> B03
  P3 -- "false" --> P4
  P4{"session.subagent.address.mode !== 'continuable'<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:43"}
  B04["B04 one-shot child session refuses quoting"]
  P4 -- "true" --> B04
  P4 -- "false" --> P5
  P5{"!s.removed && (s.subagent === null<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:13"}
  B06["B06 action hidden once unwritable"]
  P5 -- "false" --> B06
  P5 -- "true" --> P6
  P6{"text === null<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:23"}
  B07["B07 selection went stale before the click"]
  P6 -- "true" --> B07
  P6 -- "false" --> P7
  P7{"!inputActions.insertQuote(text)<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:24"}
  B08["B08 insert refused vs accepted"]
  P7 -- "true" --> B08
  P7 -- "false" --> B08

  E3(["evaluate({ text, facts }) through the userText registry<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:15"])
  E3 --> P8
  P8{"start < from<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:18"}
  B09["B09 cursor resume"]
  P8 -- "true" --> B09
  P8 -- "false" --> P9
  P9{"start === range.start<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:19"}
  B10["B10 blockquote node"]
  P9 -- "true" --> B10
  P9 -- "false" --> P10
  P10{"text.slice(start, start + 2) === '\n\n'<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:22"}
  B11["B11 separator becomes an inline space"]
  P10 -- "true" --> B11
  P10 -- "false" --> B12
  B12["B12 no blockquote in the text"]

  E4(["quoteTextOf / messageQuoteRanges<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:23"])
  E4 --> P11
  P11{"quoteTextOf(match[0]).trim() !== ''<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:26"}
  B13["B13 blank excerpt dropped"]
  P11 -- "false" --> B13
  P11 -- "true" --> P12
  P12{"text.replace(/\r\n?/gu, '\n').replace(/^ {0,3}>[ \t]?/gmu, '')<br/>vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:9"}
  B14["B14 one blockquote level decoded"]
  P12 -- "one marker per line" --> B14
```

## Invariants and traps

- **Original offsets, not excerpt offsets.** Every node the rule emits indexes the original message text, so concatenating the returned ranges reproduces the input exactly; decode happens only into `data.text` — enforced at `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:20` with `start`/`end` taken from the match, and asserted by `vendor/dsh-harness/packages/session/message-quotes/tests/quote-user-text.client.spec.tsx:114`. Slicing the decoded excerpt would break the renderer's text reconstruction.
- **Rule precedence is `order: -10`.** The quote rule wins over reference and skill decoration, which is why `@file.ts /review` inside a blockquote stays literal — `vendor/dsh-harness/packages/session/message-quotes/src/client/quote-rule.ts:14`. Raising the order silently restores chip decoration inside quotes.
- **Quote text is rendered literally.** `QuotedUserText` forwards `node.data.text` to `QuotePreview` with no reference or secret processing (`vendor/dsh-harness/packages/session/message-quotes/src/client/QuotedUserText.tsx:11`); the specs assert no `[data-ref-chip]` and no `[data-secret]` inside a preview, and that request-time masking does not apply there. That masking asymmetry is deliberate, not a bug.
- **Recognition is line-based and explicit.** Up to three leading spaces, `>` marker, consecutive marked lines; there is no lazy continuation and no fenced-code parsing (`vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:25`, stated as a limitation in the package README). A `> ` line inside a fenced block in a user message is therefore read as a quote.
- **The writability rule lives twice.** `vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:42-43` (interaction) and `vendor/dsh-harness/packages/session/message-quotes/src/client/QuoteSelection.tsx:13-14` (component) must stay identical; a one-sided edit gives a button that opens where the service refuses, or a dead surface where it admits. Not enforced by a shared helper.
- **Registrations are effects with their own lifetimes.** Dictionaries, the UserText rule and the interaction go through `ctx.effect` (`vendor/dsh-harness/packages/session/message-quotes/src/client/index.ts:33-46`), the two slots through `ctx.slots.inject`. Unloading the fiber must remove all four; the HMR-safe test disposes the plugin and expects the interaction to return `null`, the rule to fall back to `text` nodes, and both slot registries to be empty.
- **Empty-excerpt filtering happens before range publication** (`vendor/dsh-harness/packages/session/message-quotes/src/client/quote-text.ts:26`): dropping it makes marker-only lines produce zero-width previews, and `QuotePreview` then renders an empty block.
- **The plugin persists nothing.** No session event, no quote id, no metadata: the composer owns QuoteNode editing and serialization (`vendor/dsh-harness/packages/session/message-quotes/README.md`, "Understand the implementation"). Anything that must survive reload has to be encoded into the message text itself — not enforced.

## Verify

```
pnpm vitest run packages/session/message-quotes        # from the vendored harness root: 5 suites, keyless
pnpm run typecheck                                      # aggregate typecheck, after build:artifacts
pnpm --filter @deepseek-ai/dsh-message-quotes bundle    # rebuild lib/client.js before probing a live dsh web server
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/message-quotes`
<!-- study:end -->
