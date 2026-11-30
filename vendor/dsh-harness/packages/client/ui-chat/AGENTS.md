# @deepseek-ai/dsh-client-ui-chat

<!-- study:begin -->
## Scope

The Chat Conversation target for the browser GUI: it turns the recorded `Session` event stream into the
rendered transcript a user scrolls (user, assistant, tool, command, compaction, retry, error, system-prompt
rows), owns the work-details presentation policy that decides how much of a completed Turn's process stays
visible, and contributes the Chat preference rows, composer statistics pills, link-opening behaviour, file
opening into the right Sidebar, and the frame-wide quota notice overlay. Callers are the host UI composition
(it registers into `conversation.view` / `conversation.chat.node` / `settings.general.item` /
`conversation.composer.dock` / `shell.overlay`) and the end user, who sees these decisions as folded Turns,
hidden rows, disabled controls, or an opened tab. The package never assembles or mutates model requests; it
only projects Session state plus Host preferences.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` (package `.` export) | loads the `ui-chat` Settings form into the Host document | `vendor/dsh-harness/packages/client/ui-chat/src/index.ts:43` |
| Browser plugin `apply` (`./client`) | client bundle boot, `inject` = `slots, sessions, uiWorkspace, uiSession, uiConversation, locale, configForms, connection, remote, remote.session, sidebarRight, fileDrag` | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:89` |
| `conversation.view` id `chat` | the Chat tab in the conversation surface, order `0` | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:237` |
| `conversation.chat.flow` + `conversation.chat.node` keyed seat | keyed renderer per Chat Node `kind` (`user`, `assistant-step`, `command`, …) | `vendor/dsh-harness/packages/client/ui-chat/src/client/chat/register-node-renderers.ts:41` |
| `unknown-surface` fallback Definition | any append-surface Session event no other Definition claimed | `vendor/dsh-harness/packages/client/ui-chat/src/client/conversation-nodes/fallback.ts:16` |
| `settings.general.item` rows | ids `transcript-view` (order 12), `link-opening` (17), `performance-usage` (30) | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:194` |
| `conversation.composer.dock` pills | ids `activity` (order 0) and `usage` (order 1), one dock entry each | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:343` |
| `shell.overlay` id `chat.quota-notice` | frame-wide quota banner with a `shell.quota-notice` chain child | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:325` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host settings section absent | No `ui-chat` section in the Host user-settings document; the browser still runs on the constants in `chat-settings.ts` and every preference row still renders | `ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })` — default arm: the `settings` service is not provided, so the callback never runs | `vendor/dsh-harness/packages/client/ui-chat/src/index.ts:44` | host booted without the `settings` plugin | this is the default path of the `.` entry; `auto: false` also keeps the section from being auto-selected |
| `B02` | first-run work-details mode | A Desktop client opens with work details on **Standard** (reasoning previews on, live process detail on, grouping collapsed); the Web client opens on **Detailed** (`stepGrouping: 'history'`) | `'dshDesktop' in globalThis ? 'standard' : DEFAULT_TRANSCRIPT_VIEW_MODE` — arm `'standard'`; the other arm resolves to `DEFAULT_TRANSCRIPT_VIEW_MODE = 'detailed'` (`chat-settings.ts:56`) | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:172` | fresh profile, no `transcriptView` saved, desktop shell | default path of the browser plugin; `defaultMode` also survives an unrecognized saved value via `saved ?? this.defaultMode` |
| `B03` | legacy saved mode read as Detailed | A profile saved by the old two-mode generation renders Detailed and the row shows Detailed; the legacy string is never offered in the control and never written back | `saved === LEGACY_TRANSCRIPT_VIEW_MODE \|\| saved === LEGACY_EXPANDED_TRANSCRIPT_VIEW_MODE ? 'detailed' : saved ?? this.defaultMode` — arm `'detailed'` | `vendor/dsh-harness/packages/client/ui-chat/src/client/transcript-view.ts:73` | settings document contains `"transcriptView": "expanded"` | `LEGACY_TRANSCRIPT_VIEW_MODE = 'normal'`, `LEGACY_EXPANDED_TRANSCRIPT_VIEW_MODE = 'expanded'` (`chat-settings.ts:45,48`); the durable schema accepts them via `.loose()` (`chat-settings.ts:94`) |
| `B04` | folded replies stay outside the fold | Every settled Assistant reply renders as its own row outside whole-Turn folding; only reasoning remains process content | `policy.foldedReplies === 'all'` | `vendor/dsh-harness/packages/client/ui-chat/src/client/chat/ChatNodeSeat.tsx:73` | `foldedReplies: 'all'` with a Turn that has two assistant steps and a tool call | default (`DEFAULT_FOLDED_REPLIES = 'all'`, `chat-settings.ts:33`); the `'final'` arm drops all but the closing answer |
| `B05` | next-input collapse timing | A completed Turn keeps its process rows open until the next input is submitted instead of folding at completion | `policy.collapseTiming === 'next-input'` | `vendor/dsh-harness/packages/client/ui-chat/src/client/chat/ChatView.tsx:86` | `collapseTiming: 'next-input'`, user reads a finished answer without it collapsing | default is `'completion'` (`DEFAULT_COLLAPSE_TIMING`, `chat-settings.ts:21`); also drives the `MOTION_TAIL_MS = 800` motion tail while running |
| `B06` | link destination | An ordinary click on a Chat HTTP(S) link opens the right-Sidebar `browser` tab; without a browser tab type the URL goes to a new window | `linkOpening.getSnapshot() === 'sidebar' && ctx.get('sidebarRightTabs')?.get('browser') !== undefined` | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:284` | `linkOpening: 'sidebar'` plus a profile that ships the browser sidebar tab | default `DEFAULT_LINK_OPENING = 'sidebar'` (`chat-settings.ts:71`); the `else` arm is `window.open(url, '_blank', 'noopener,noreferrer')` |
| `B07` | scroll-to-bottom affordance | The chevron button in the bottom-right slot is rendered only while the viewport is off the tail; following the tail hides it | `!scroll.followingTail` | `vendor/dsh-harness/packages/client/ui-chat/src/client/chat/ChatView.tsx:301` | user scrolls up into history during streaming | `data-chat-following-tail` on the root (`ChatView.tsx:242`) exposes the same fact to CSS |
| `B08` | compact statistics pill | Compact keeps a single reading — speed for the activity pill, cache-hit for the usage pill — and removes the dialog and turn/step counts; with no reading the pill renders nothing | `mode === 'compact'` | `vendor/dsh-harness/packages/client/ui-chat/src/client/chat/StatsPills.tsx:256` | `performanceUsage: 'compact'` on a window with no timed figure → no activity pill at all | default `DEFAULT_PERFORMANCE_USAGE = 'detailed'` (`chat-settings.ts:65`); the usage pill has its own `mode === 'compact'` arm at `StatsPills.tsx:306` and is suppressed entirely when nothing was billed (`StatsPills.tsx:302`) |
| `B09` | unknown surface card | An append-surface Session event no Chat Definition claimed renders as a generic `unknown` card instead of vanishing, so the transcript never silently drops content | `event.type !== 'assistant/live-chunk' && isAppendSurfaceEvent(event)` | `vendor/dsh-harness/packages/client/ui-chat/src/client/conversation-nodes/fallback.ts:19` | a future `session/…` append event before this package learns it | registered via `ctx.uiConversation.events.registerFallback` (`fallback.ts:40`); live `assistant/live-chunk` deltas are excluded so a packed run cannot split into extra rows |
| `B10` | quota notice suppressed | No frame-wide banner appears for a failed Turn; the failure only shows in the Turn row itself | `quotaNoticeHolds.size > 0 \|\| (code !== 'QUOTA' && code !== 'ACCOUNT_QUOTA')` — `continue` arm | `vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:114` | `turn/end` with `reason.kind === 'error'` and code `RATE_LIMIT` | `cross:` billing surface owns the hold tokens (`keepNoticeOpen`, `apply.ts:331`); a second guard `change.kind !== 'append'` (`apply.ts:110`) means history replace/paging never publishes a notice |

## Selection paths

```mermaid
flowchart TD
  HostApply["`ctx.inject(['settings'], (child) =>`<br/>vendor/dsh-harness/packages/client/ui-chat/src/index.ts:44"] --> B01["`ctx.inject(['settings'], ...)` : settings section absent<br/>src/index.ts:44"]
  ClientApply["client apply, inject [... services]<br/>vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:89"]
  ClientApply --> B02["`'dshDesktop' in globalThis ? 'standard' : DEFAULT_TRANSCRIPT_VIEW_MODE`<br/>src/client/apply.ts:172"]
  ClientApply --> B06["`linkOpening.getSnapshot() === 'sidebar' && ctx.get('sidebarRightTabs')?.get('browser') !== undefined`<br/>src/client/apply.ts:284"]
  ClientApply --> B10["`quotaNoticeHolds.size > 0 || (code !== 'QUOTA' && code !== 'ACCOUNT_QUOTA')`<br/>src/client/apply.ts:114"]
  SettingsRow["settings.general.item id transcript-view<br/>vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:194"] --> B03["`saved === LEGACY_TRANSCRIPT_VIEW_MODE || saved === LEGACY_EXPANDED_TRANSCRIPT_VIEW_MODE ? 'detailed' : saved ?? this.defaultMode`<br/>src/client/transcript-view.ts:73"]
  DockPill["conversation.composer.dock ids activity, usage<br/>vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:343"] --> B08["`mode === 'compact'`<br/>src/client/chat/StatsPills.tsx:256"]
  ChatViewSlot["conversation.view id chat<br/>vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:237"]
  ChatViewSlot --> B05["`policy.collapseTiming === 'next-input'`<br/>src/client/chat/ChatView.tsx:86"]
  ChatViewSlot --> B07["`!scroll.followingTail`<br/>src/client/chat/ChatView.tsx:301"]
  NodeSeat["conversation.chat.node keyed seat<br/>vendor/dsh-harness/packages/client/ui-chat/src/client/chat/register-node-renderers.ts:41"] --> B04["`policy.foldedReplies === 'all'`<br/>src/client/chat/ChatNodeSeat.tsx:73"]
  Fallback["unknown-surface fallback Definition<br/>vendor/dsh-harness/packages/client/ui-chat/src/client/conversation-nodes/fallback.ts:16"] --> B09["`event.type !== 'assistant/live-chunk' && isAppendSurfaceEvent(event)`<br/>src/client/conversation-nodes/fallback.ts:19"]
```

## Invariants and traps

- **Absence is not a value for `transcriptView`.** Its schema entry is `.loose()` with no `.default()` (`vendor/dsh-harness/packages/client/ui-chat/src/chat-settings.ts:94`), unlike `collapseTiming` / `foldedReplies` / `linkOpening` / `performanceUsage` which carry schema defaults (`chat-settings.ts:89-92`). A missing or unknown saved mode must fall back in the browser through `saved ?? this.defaultMode` (`vendor/dsh-harness/packages/client/ui-chat/src/client/transcript-view.ts:74`); adding a `.default()` here would change the first-run mode and skip the Desktop branch.
- **Legacy values are read-only.** `normal` and `expanded` are accepted by the durable schema (`chat-settings.ts:51-53`) but `adopt()` only maps them to `detailed` and never writes back (`transcript-view.ts:68-74`); the settings row only offers `TRANSCRIPT_VIEW_MODES`.
- **Hidden rows stay findable.** `visibility: 'hidden'` is applied as `hidden="until-found"` (`vendor/dsh-harness/packages/client/ui-chat/src/client/chat/searchable-hidden.ts:32`) and the subtree is not unmounted; a conditional unmount or `display: none` would break browser find and the `beforematch` reveal.
- **A reply row escapes the fold only for the assistant kind.** The `replyRow` guard requires `kind === 'assistant-step'` and `groupPart !== 'reasoning'` on top of `keepReplies` (`vendor/dsh-harness/packages/client/ui-chat/src/client/chat/ChatNodeSeat.tsx:81-84`); reasoning of the same step stays process content.
- **Every branch id is a policy-table lookup, not an `if`.** `POLICIES[mode]` is typed as `Record<TranscriptViewMode, …>` (`vendor/dsh-harness/packages/client/ui-chat/src/client/presentation-policy.ts:25`), so adding a mode to `TRANSCRIPT_VIEW_MODES` without a row here fails typecheck instead of rendering an undefined policy.
- **Preferences publish before they persist.** `setMode`/`setCollapseTiming`/`setFoldedReplies`/`setMode` set the local store first and fire `host.set` unawaited (`transcript-view.ts:42-66`, `performance-usage.ts:29-33`), so a rejected Host write leaves the session-visible choice in place; the link-opening row does the same with an empty `.catch` (`vendor/dsh-harness/packages/client/ui-chat/src/client/apply.ts:165`).
- **Slot injects throw on an unbound session.** Both `conversation.view` and `conversation.chat.flow` throw `ui-chat: unknown session "<id>"` rather than rendering an empty transcript (`apply.ts:232`, `apply.ts:252`).
- **Quota holds are per-token.** `keepNoticeOpen` returns a no-op disposer when no notice is live and otherwise adds a fresh `Symbol` (`apply.ts:331-336`), so a release from a dismissed or superseded notice cannot drop a newer hold; `dismissNotice` clears all holds (`apply.ts:330`).
- **Copy is locale-owned.** Dictionaries are registered as one effect and bound once (`apply.ts:140-141`); every runtime string in this package comes from `src/client/locale.ts` — adding a hardcoded label is rejected by `verify-client-ui-i18n`.

## Verify

Cheapest first, from the project root:

```sh
pnpm run typecheck                                   # policy-table totality and slot prop aliases
pnpm --filter @deepseek-ai/dsh-client-ui-chat bundle  # rebuilds lib/client.js before probing a live dsh web
pnpm run test:gui                                    # client suites incl. packages/client/ui-chat/tests
DSH_SNAPSHOT=replay pnpm run test:web                # assembled browser + replayed conversation output
```

The preference and row decisions are unit-testable directly: specs live in
`vendor/dsh-harness/packages/client/ui-chat/tests/` and feed props/stores without render machinery.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its subdirectories (`contract/`,
`conversation-nodes/`, `chat/`, `fence/`, `settings/`, `model/`) hold no manifest and are assembled only by
`src/client/apply.ts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-chat`
<!-- study:end -->
