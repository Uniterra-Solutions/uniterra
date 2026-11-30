# client-ui-stats

<!-- study:begin -->
## Scope

A browser-only client plugin that contributes one extra conversation View — the Statistics tab — to a Session's conversation: per-turn and per-step rows of prompt context, output tokens, cache hit rate, TTFT, model time, throughput, and tool time, folded from the Session event stream plus two whole-log projections. Callers get a registered slot entry (`conversation.view`, id `stats`, order 40), a `stats` conversation View target, six event Definitions that publish step/prompt/end/compaction/event/Code-Mode nodes into that target, and an injected loader that pages older history from inside the table. The host face is deliberately empty: the package's `.` export is a no-op `apply`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | host Loader imports the package root (`@deepseek-ai/dsh-experimental-client-ui-stats`); registers nothing, starts nothing | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/index.ts:4` |
| Client plugin `apply(ctx)` | Web client Loader loads the `./client` export; `inject = ['slots', 'sessions', 'uiConversation', 'locale']` (`.../src/client/index.ts:29`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:63` |
| Conversation view tab `stats` | user opens the Statistics tab of a Session; `ctx.slots.inject('conversation.view', …)` with `id: 'stats'`, `order: 40`, `locale: NS` (`.../src/client/locales.ts:4`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:75` |
| Injected `loadOlder()` | called by `StatsView` on first layout, on scroll to the top, and from the footer button | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:100` |
| Injected `loadImage(attachment)` | called by prompt image thumbnails; delegates to `ctx.uiConversation.imageUrl` | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:123` |
| `registerStatsDefinitions(ctx)` | registers the six `uiConversation.events` Definitions: `stats-step`, `stats-prompt`, `stats-turn-end`, `stats-code-mode`, `stats-compaction`, `stats-event` | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-definition.ts:307` |
| `registerStatsConversationView(ctx)` | registers the `stats` builder into `uiConversation.views` | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-snapshot-builder.ts:55` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | tab unavailable | the tab's injected props throw `client-ui-stats: session "<id>" is unavailable`; nothing renders for that Session | `binding === undefined \|\| session === undefined` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:84`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:84` | open the Statistics tab for a Session whose binding was released | thrown, not rendered; the message names the Session id |
| `B02` | empty table | the scroll region shows `t('empty')`; no `<table>`, no `<tfoot>`, no load-older row | `target.getSnapshot() ?? EMPTY_STATS_SNAPSHOT` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:92`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:92` | open the tab before any `stats` node was published | default path: `EMPTY_STATS_SNAPSHOT` is `{ turns: [], stepCount: 0 }` (`.../src/client/stats-snapshot-builder.ts:14`); rendered at `.../src/client/StatsView.tsx:225` |
| `B03` | shared in-flight page | a second `loadOlder()` while one page is in flight returns the same promise, so `session.loadOlder()` runs once | `pending !== undefined` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:102`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:102` | scroll to the top twice inside one page's round trip | cross: `dsh-client-ui-conversation` may own the Session's page; the promise is deleted on settle (`...:117`) |
| `B04` | retry | `loadOlder()` resolves `'retry'`: no scroll restore, the footer keeps a clickable trigger, nothing claims exhaustion | `lifecycle.signal.aborted` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:108`) or `session.getSnapshot().loadingOlder` (`...:109`) or `after.hasMore` (`...:115`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:108` | switch tabs while a page is in flight | one value, three causes; only the `hasMore` cause keeps the trigger without a cancellation |
| `B05` | page grew | `'grew'` → the view records the pre-page `scrollHeight`/`scrollTop` and restores the reading position after the prepended turns commit | `source.getSnapshot() !== before` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:111`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:111` | page older history that contains at least one stats node | applied at `.../src/client/StatsView.tsx:136` and `.../src/client/StatsView.tsx:169` |
| `B06` | exhausted | the footer replaces the trigger with `t('loadOlder.done')` and the trigger never returns for that Session | `after.hasMore ? 'retry' : 'exhausted'` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:115`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:115` | page back past the first turn of the Session log | view sets `exhausted` at `.../src/client/StatsView.tsx:140`; a page that grows the window but adds no stats node must stay retryable |
| `B07` | failed page | the footer renders a retry button labelled `t('loadOlder.failed')` instead of looking like a silent no-op | `catch {` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsView.tsx:129`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsView.tsx:129` | the Session closes between the scroll and the loader call | sets `loadFailed` (`...:133`); rendered at `.../src/client/StatsView.tsx:213` |
| `B08` | turn row omitted | the turn never becomes a table row: its steps, tools, and results are invisible although their events were folded | `const boundary = prompts.has(turn) \|\| closedAt.has(turn)` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-aggregate.ts:307`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-aggregate.ts:307` | a pruned tool result re-delivered after its turn's `step/start` left the window | continuation `\|\| steps.some(step => step.startTime !== null \|\| step.mark === 'end')` at `...:308`; the whole turn vanishes, not just the stray step |
| `B09` | prompt text | the Prompt column shows the highest-ranked trigger's text; a later automation message cannot overwrite a typed question | `rank > triggerRank(previous.source)` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-aggregate.ts:255`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-aggregate.ts:255` | a `goal` wake message followed by the user's real question in the same turn | ranks at `...:33-46`: `user` 4, `team-message` 3, `agent-message`/`subagent-settled` 2, `goal`/`schedule`/`webhook`/`tool-jobs`/`cordis-host-runner` 1, everything else 0 |
| `B10` | interrupted tail | the last step gets `endTime` = the `turn/end` time, a `wall`, `running: false`, `aborted: true`, so the row shows a measured unsettled duration instead of running forever | `last.endTime === null` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-aggregate.ts:323`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-aggregate.ts:323` | user interrupts the turn between two steps | the empty break step is dropped first at `...:319`; a step followed by another is force-`running: false` at `...:312-315` |
| `B11` | runner call hidden | the `run_code`/`RunCode` root call is filtered out and its inner dispatches are shown in its place | `/^run_?code$/i.test(name)` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-fold.ts:226`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/stats-fold.ts:226` | one Code-Mode call dispatching `read` and `grep` in the same step | applied in the fold's Definition (`.../src/client/stats-definition.ts:226`) and the turn merge (`.../src/client/stats-aggregate.ts:101`) |
| `B12` | totals row | a `<tfoot>` appears with whole-Session totals; `full` marks projection-backed cells, and the loaded window is the fallback | `view.showTotals ? totalsFromProjections(projectionStats, projectionUsage) : null` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsView.tsx:67`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsView.tsx:67` | switch Show totals on after the Session has loaded | fallback `fullTotals ?? … aggregateTotals(turns)` (`...:68`), taken when a projection is absent (`stats === undefined \|\| usage === undefined`, `.../src/client/stats-totals.ts:17`) |
| `B13` | event rows hidden | no compaction or synthetic event rows appear between the step rows | `showEvents ? turn.compactions : []` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsTable.tsx:1712`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsTable.tsx:1712` | first open of the tab, before any switch is touched | default `showEvents: false` (`.../src/client/StatsTable.tsx:371`); same gate for `turn.events` at `...:1713` |
| `B14` | newest turn open | only the newest turn's step rows render; older turns render just their header row | `turnNumber === latestTurn` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsTable.tsx:366`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsTable.tsx:366` | open the tab on a conversation with three turns | default mode `'newest'` (`...:371`); the footer Expand all sets mode `'all'` (`.../src/client/StatsView.tsx:91`) |
| `B15` | totals footer absent | the table ends at the last turn row: no totals row at all | `showTotals: false` (`vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsTable.tsx:371`) | `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/StatsTable.tsx:371` | open the tab and scroll to the bottom | default; the same literal sets `showContextDelta: false` and `contextMode: 'latest'`, so the Context column is the last measured prompt (`mode === 'latest'`, `.../src/client/stats-aggregate.ts:384`) rather than the summed step contexts |

Excluded, because the caller cannot tell the branch apart: the tool-tone hash for unknown names (`.../src/client/StatsTable.tsx:334-342`, cosmetic class only), `formatMs`/`formatTokens` unit switches (`.../src/client/stats-format.ts:18-19`, pure formatting of the same value), the `ownValue`/`Object.hasOwn` guards (`.../src/client/stats-fold.ts:94`, no public input takes the inherited-member path), and the `v8 ignore` throw guards in the Definitions (`.../src/client/stats-definition.ts:100`, unreachable by the engine's start-before-update order). Observable but not rowed, because the table is capped at 15: the step-list window (`.../src/client/StatsTable.tsx:783`, newest `STEP_LIMIT = 24` steps per turn unless `state.mode === 'all'`) and the tool filter chips that narrow a turn's step pool (`.../src/client/StatsTable.tsx:780`).

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx) — conversation.view tab inject"])
  P1{"binding === undefined || session === undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:84"}
  B01["B01 tab throws"]
  E2(["loadOlder()"])
  P2{"pending !== undefined<br/>.../src/client/index.ts:102"}
  B03["B03 shared in-flight page"]
  P34{"lifecycle.signal.aborted<br/>.../src/client/index.ts:108"}
  B04["B04 retry"]
  P5{"source.getSnapshot() !== before<br/>.../src/client/index.ts:111"}
  B05["B05 page grew"]
  P6{"after.hasMore ? 'retry' : 'exhausted'<br/>.../src/client/index.ts:115"}
  B06["B06 exhausted"]
  E3(["StatsView render"])
  P7{"target.getSnapshot() ?? EMPTY_STATS_SNAPSHOT<br/>.../src/client/index.ts:92"}
  B02["B02 empty table"]
  P8{"catch {<br/>.../src/client/StatsView.tsx:129"}
  B07["B07 failed page button"]
  P9{"turnNumber === latestTurn<br/>.../src/client/StatsTable.tsx:366"}
  B14["B14 newest turn open"]
  P10{"showEvents ? turn.compactions : []<br/>.../src/client/StatsTable.tsx:1712"}
  B13["B13 event rows hidden"]
  P11{"showTotals: false<br/>.../src/client/StatsTable.tsx:371"}
  B15["B15 totals footer absent"]
  P12{"view.showTotals ? totalsFromProjections(...) : null<br/>.../src/client/StatsView.tsx:67"}
  B12["B12 totals row"]
  E4(["buildTurns(nodes)"])
  P13{"const boundary = prompts.has(turn) || closedAt.has(turn)<br/>.../src/client/stats-aggregate.ts:307"}
  B08["B08 turn row omitted"]
  P14{"last.endTime === null<br/>.../src/client/stats-aggregate.ts:323"}
  B10["B10 interrupted tail settled"]
  P15{"rank > triggerRank(previous.source)<br/>.../src/client/stats-aggregate.ts:255"}
  B09["B09 prompt text swapped"]
  P16{"/^run_?code$/i.test(name)<br/>.../src/client/stats-fold.ts:226"}
  B11["B11 runner replaced by inner tools"]
  Z(["call stays in the row as named"])
  E1 --> P1
  P1 -- yes --> B01
  P1 -- no --> E2
  E2 --> P2
  P2 -- yes --> B03
  P2 -- no --> P34
  P34 -- yes --> B04
  P34 -- no --> P5
  P5 -- yes --> B05
  P5 -- no --> P6
  P6 -- hasMore --> B04
  P6 -- exhausted --> B06
  E2 --> P8
  P8 -- rejected --> B07
  E3 --> P7
  P7 -- empty --> B02
  P7 -- nodes --> P9
  P9 -- no --> P10
  P9 -- yes --> B14
  P10 -- off --> B13
  P10 -- on --> P12
  P12 -- projections --> B12
  P12 -- window fallback --> P11
  P11 -- on --> P12
  P11 -- off --> B15
  E4 --> P13
  P13 -- absent --> B08
  P13 -- present --> P14
  P14 -- interrupted --> B10
  P14 -- ended --> P15
  P15 -- outranks --> B09
  P15 -- keeps --> P16
  P16 -- runner --> B11
  P16 -- real tool --> Z
```

## Invariants and traps

- Every registration rides the caller's fiber effect, so unloading the plugin removes the tab and its nodes with it — `ctx.effect(() => ctx.locale.register(...))` at `vendor/dsh-harness/packages/experimental/client-ui-stats/src/client/index.ts:69` and the six `uiConversation.events.register` calls at `.../src/client/stats-definition.ts:308-313`.
- `sources` and `pages` are per-plugin-instance `WeakMap`s keyed by `SessionBinding` (`.../src/client/index.ts:65`, `...:68`), so a re-bound Session never inherits another binding's snapshot; the page entry is deleted in `finally` (`...:117`) — memoizing a settled page would serve a stale one.
- Definition callbacks take turn and step from the engine's match `Location`, never from module state (`.../src/client/stats-definition.ts:6-9`), which is what keeps history paging (`replaceWindow`/`prepend`) from misattributing events.
- The tab label is a thunk over the bound translate (`label: () => t('view.stats')`, `.../src/client/index.ts:80`), so a locale switch relabels without re-registering the slot entry.
- `toolWall` is the union over *every* paired call, not the `CALL_LIMIT` prefix the row displays (`.../src/client/stats-fold.ts:654-655`); slicing before the union would understate the column.
- Text budgets are enforced per call and per step — `TEXT_LIMIT = 16_000`, `STEP_TEXT_BUDGET = 48_000`, `CALL_LIMIT = 12` (`.../src/client/stats-fold.ts:18`, `:21`, `:30`); an over-budget call keeps its `chars`/`lines` and loses `text`, with `truncated: true` (`.../src/client/stats-fold.ts:581-589`).
- `EMPTY_STATS_SNAPSHOT` is one shared object reused as both the fallback and the builder's `empty` (`.../src/client/stats-snapshot-builder.ts:14`, `:20`); mutating it would leak into every empty view.
- Only an exhausted Session may hide the load-older trigger (`.../src/client/index.ts:113-115`) — not enforced by the registry, so a caller that returns `'retry'` for a real end of history silently loops the button.
- Turn rows are dropped, not trimmed, when no boundary survives (`.../src/client/stats-aggregate.ts:307-309`) — a window trimmed below a turn's `step/start` and prompt loses the whole turn's numbers.

## Verify

```
# from vendor/dsh-harness
pnpm exec vitest run packages/experimental/client-ui-stats/tests
pnpm exec vitest run packages/experimental/client-ui-stats/tests/stats-fold.client.spec.ts
pnpm run typecheck
```

`tests/stats-plugin.client.spec.ts` covers the slot registration and disposal, `stats-view.client.spec.tsx` the table's controls and paging footer, `stats-fold.client.spec.ts` the event fold, and `stats-metrics.client.spec.ts` / `stats-totals.client.spec.ts` the column arithmetic.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the browser face of the same `package.json` (`exports["./client"]`, `vendor/dsh-harness/packages/experimental/client-ui-stats/package.json:21`) and shares the single client-face `tsconfig.json`; it is not a separate package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-stats`
<!-- study:end -->
