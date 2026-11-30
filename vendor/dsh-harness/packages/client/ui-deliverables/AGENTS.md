# @deepseek-ai/dsh-client-ui-deliverables

<!-- study:begin -->
## Scope

This package is the only place the Web GUI turns a finished Turn into *files you can look at and open*: the changed-files card folded under the closing message, the delivery cards for `present` declarations, the `changes-review` right-Sidebar tab that shows one file's turn-start/turn-end comparison at a time, the `present` tool row, clickable inline-code mentions of produced files in the closing prose, and the five authenticated Host routes that serve desktop metadata, change summaries, comparisons, and native open/reveal. Its callers are the chat view's turn-tail slot, the sidebar tab registry, and the browser itself over `/api/…`; composing the plugin out of `cordis.yml` removes every surface and leaves the owning views rendering an empty list and inert prose (`src/client/index.ts:1-11`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host `apply` → authenticated fetch routes | `ctx.connection.fetch.register({ path: '/api/present.host' \| '/api/changes.summary' \| '/api/present.open' \| '/api/changes.open' \| '/api/changes.diff' })` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:21` |
| `conversation.chat.turnTail` slot entry | `ctx.slots.register({ name: 'conversation.chat.turnTail', id: '@deepseek-ai/dsh-client-ui-deliverables' }, DeliverablesTail)` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/index.ts:64` |
| `tool.call.toolview` row, key `present` | `ctx.slots.register({ name: 'tool.call.toolview', key: 'present' }, PresentRow)` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/index.ts:85` |
| `changes-review` tab type + its pane body | `ctx.sidebarRightTabs.register(changesReviewDefinition(t))`, then `sidebar.right.pane.tab` key `CHANGES_REVIEW_ID` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/index.ts:89` |
| `chatFileMentions` service | `ctx.provide('chatFileMentions', mentions)` — the chat view reaches it via `ctx.get`, so its absence is the off state | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/index.ts:117` |
| Contributed file-action slots | `renderSlot('deliverables.file.actions', …)` / `renderSlot('deliverables.review.file.actions', …)` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/Deliverables.tsx:114` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | open route dispatches on method | `GET` answers the Host's registered applications as JSON; `POST` performs the open/reveal and answers `204` with no body | `if (request.method === 'GET')` — `GET` arm is the list, `POST` arm is the default open | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:94` | `POST /api/present.open?sessionId=…&seq=12&index=0` | both routes share the handler (`:37`); `cache-control: no-store` on the list (`:96`) |
| `B02` | Host desktop unavailable | `409 "Host desktop unavailable."`, no open attempt | `!ctx.sessionController.workspaceDesktop().available` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:78` | review tab on a headless Host → every open returns 409 | `changes.open` repeats the check inline (`:175`); `present.host` still answers with `available: false` |
| `B03` | invalid file action | `400 "Invalid file action."` | `action !== 'open' && action !== 'reveal'` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:107` | `?action=print` | same check in `handleChangesOpen` (`:169`); `action` defaults to `'open'` (`:106`) |
| `B04` | invalid coordinates | `400` (`Invalid Presented file coordinates.` / `Invalid changed file coordinates.`) | `!id \|\| seq === undefined \|\| index === undefined` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:111` | `?sessionId=s1&seq=abc&index=0` | `coordinate()` rejects non-`^\d+$` and unsafe integers (`:56-59`); routes for changes repeat it (`:148`, `:135`) |
| `B05` | file not listed by the recorded event | `404`; the card keeps its gesture state, nothing opens | `!isPresentedFile(file)` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:117` | `index=3` on a two-file `deliverables/presented` event | changed files answer a separate 404 (`:180`); the index arm is `target.type === 'deliverables/presented'` (`:116`) |
| `B06` | path has no verified Host path | `422 "Path has no verified Host path."` → the card publishes `nativeUnavailable`, not a generic error | `mapped === undefined \|\| fs.processPath(await fs.resolve(mapped, { signal: request.signal })) !== path` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:90` | file deleted between the `write` call and the click | cross: `dsh-fs`/`dsh-api-workspace-files` own the mapping; client maps `422` at `src/client/present-open.ts:138` |
| `B07` | failure class of a lookup | recognised missing codes answer `404`; anything else answers `500` | `missing ? 404 : 500` — this row is the `500` (default) arm, `missing` is the `remote?.code`/`error.code` list at `:65-68` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:69` | `readEvent` throws `ENOTDIR` → 500, `session/not-found` → 404 | the 404 arm shares B05/B08's code; client turns 500 into a retryable `error` state |
| `B08` | summary or comparison no longer served | `404`; the client publishes `missing` and never reads that URL again | `summary === undefined` | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:137` | Host restarted, summary dropped → card disappears, review tab shows `diff.missing` | comparison route repeats it (`:159`); the summary store is non-retryable, the comparison store retries `error` only (`src/client/changes-summary.ts:15`, `src/client/changes-diff.ts:18`) |
| `B09` | summary/comparison served (default) | `200` JSON `{turn,files,total,added,deleted}` / the comparison, `cache-control: no-store` | `if (summary === undefined)` — else arm | `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:138` | any Turn whose `workspace/changes` event the Host still holds | the working directory and snapshot ids never leave the Host (`src/changes.ts:30`); every served value is re-validated client-side (`isChangesSummary`, `isChangesDiff`) |
| `B10` | turn-tail declines the turn | nothing at all renders in the turn tail for that Turn | `changes === null && presented.length === 0 ? null : { changes, presented }` — `null` arm | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/Deliverables.tsx:48` | a turn that only read files | default path; `selectProducedFiles` declines the same way for the prose side (`src/client/turn-deliverables.ts:169`) |
| `B11` | developer-tools gate on the changed-files card | card absent, delivery cards still render; the review surface is unreachable from the tail | `showCodeDiff ? matched.changes : null` — `null` arm | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/Deliverables.tsx:80` | default profile with `configForms.developerTools.enabled` false | cross: `dsh-client-ui-settings` owns the switch, read at `src/client/index.ts:73` and injected as the `showCodeDiff` hook |
| `B12` | announced summary lists no files | no changed-files card even though the Turn announced a change; delivery cards unaffected | `announced !== null && typeof summary === 'object' && summary.files.length > 0` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/Deliverables.tsx:85` | a Turn that only committed, so the summary is empty | a card still appears for a summary listing one file, folding decisions are in B-notes below |
| `B13` | review tab's summary state | `role="status"` loading line, or `diff.missing` line, or the file selector plus comparison | `summary === undefined \|\| summary === 'loading' ? 'loading' : summary === 'missing' ? 'missing' : 'ready'` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/ReviewTab.tsx:110` | open a review tab, then let the Host restart: loading → missing | `ready` is the default arm; a navigated index the summary does not list falls back to file 0 (`:99`), and `data-review-state` carries the state (`:112`) |
| `B14` | `present` tool row phase | `preparing` → a fixed, non-expandable running row; settled → `data-state` `ok`/`error`/`stopped`, disclosure expandable only when there is detail | `props.phase === 'preparing' ? <PreparingPresentRow {...props} /> : <StartedPresentRow {...props} />` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/PresentRow.tsx:32` | call streaming (preparing) vs a finished call with an interrupted result (`stopped`) | the settled state is the ternary chain at `:44`; `expandable={details !== ''}` (`:52`) means a silent success row cannot expand |
| `B15` | closing-prose mention resolution | one exact-or-basename match becomes a button whose `title` is the full path; ambiguous or unknown inline code stays plain text | `const path = matches.size === 1 ? matches.values().next().value : undefined` | `vendor/dsh-harness/packages/client/ui-deliverables/src/client/turn-deliverables.ts:294` | Turn wrote `a/config.ts` and `b/config.ts`, closing prose says `config.ts` → inert | `resolve` is the whole public face the chat view consumes via `chatFileMentions`; literal mutation arguments are added to the match set (`:292`) |

Excluded on purpose: the 5000-line comparison cap (`src/client/FileDiff.tsx:14`, `:116-125`), one-sided comparisons dropping the split layout (`:156`), and the two folds — those are recorded under Invariants because they are constants, not dispatch.

## Selection paths

```mermaid
flowchart TD
  E1(["HTTP request · present.open / changes.open / changes.summary / changes.diff"])
  P1{"!ctx.sessionController.workspaceDesktop().available<br/>src/present-open.ts:78"}
  P2{"action !== 'open' && action !== 'reveal'<br/>src/present-open.ts:107"}
  P3{"!id || seq === undefined || index === undefined<br/>src/present-open.ts:111"}
  P4{"!isPresentedFile(file)<br/>src/present-open.ts:117"}
  P5{"mapped === undefined || fs.processPath(await fs.resolve(mapped, { signal: request.signal })) !== path<br/>src/present-open.ts:90"}
  P6{"request.method === 'GET'<br/>src/present-open.ts:94"}
  P7{"summary === undefined<br/>src/present-open.ts:137"}
  P8{"missing ? 404 : 500<br/>src/present-open.ts:69"}
  B01["B01 GET application list / POST 204 open"]
  B02["B02 409 Host desktop unavailable"]
  B03["B03 400 invalid file action"]
  B04["B04 400 invalid coordinates"]
  B05["B05 404 file not listed by event"]
  B06["B06 422 unverified path"]
  B07["B07 500 unrecognised failure"]
  B08["B08 404 summary/comparison gone"]
  B09["B09 200 served summary / comparison"]
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "GET: applications · POST: open (default)" --> B01
  E1 -- "summary / comparison routes" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> B09
  E1 -- "handler throws" --> P8
  P8 -- "no arm" --> B07
```

```mermaid
flowchart TD
  E2(["conversation.chat.turnTail"])
  P9{"changes === null && presented.length === 0<br/>src/client/Deliverables.tsx:48"}
  P10{"showCodeDiff ? matched.changes : null<br/>src/client/Deliverables.tsx:80"}
  P11{"announced !== null && typeof summary === 'object' && summary.files.length > 0<br/>src/client/Deliverables.tsx:85"}
  E3(["tool.call.toolview key=present"])
  P12{"props.phase === 'preparing'<br/>src/client/PresentRow.tsx:32"}
  E4(["sidebar.right.pane.tab key=changes-review"])
  P13{"summary === undefined || summary === 'loading' ? 'loading' : summary === 'missing' ? 'missing' : 'ready'<br/>src/client/ReviewTab.tsx:110"}
  E5(["ctx.provide chatFileMentions · forClosing"])
  P14{"const path = matches.size === 1 ? matches.values().next().value : undefined<br/>src/client/turn-deliverables.ts:294"}
  R1(["changed-files card + delivery cards render"])
  B10["B10 turn-tail declines"]
  B11["B11 developer-tools gate hides card"]
  B12["B12 summary lists no files"]
  B13["B13 loading / missing / ready"]
  B14["B14 preparing vs settled row"]
  B15["B15 mention inert unless unique"]
  E2 --> P9
  P9 -- "null arm" --> B10
  P9 -- "matched" --> P10
  P10 -- "null arm" --> B11
  P10 -- "matched.changes" --> P11
  P11 -- "yes" --> R1
  P11 -- "no" --> B12
  E3 --> P12
  P12 -- "preparing arm · settled arm" --> B14
  E4 --> P13
  P13 -- "loading · missing · ready" --> B13
  E5 --> P14
  P14 -- "size !== 1" --> B15
  P14 -- "size === 1" --> R1
```

## Invariants and traps

- **Every route is registered inside Connection's authentication fence.** `ctx.connection.fetch.register` is the only way in; a bare `app.get` would be unauthenticated — enforced at `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:21-53`. The fence itself is owned by `dsh-client-connection`.
- **A response cannot outlive the plugin.** Handlers are tracked in `pending` and the shared lifetime controller aborts on disposal, so a late `readEvent`/`stat` cannot answer after teardown — `vendor/dsh-harness/packages/client/ui-deliverables/src/present-open.ts:30-35`, `:46-50`.
- **Browser routes are document-relative, never absolute.** `PRESENT_OPEN_ROUTE = PRESENT_OPEN_PATH.slice(1)` and its three siblings — enforced at `vendor/dsh-harness/packages/client/ui-deliverables/src/presented.ts:16`, `src/changes.ts:18-24`. An absolute path loses the app's base path.
- **The 422/409 distinction is load-bearing.** The client renders `422` as `nativeUnavailable` (a permanent, distinct state) and everything else as retryable — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/present-open.ts:138`. Collapsing them into one status silently changes what the card tells the user.
- **One state key per authenticated URL.** Both the turn-tail card and the review tab key `presentedOpen`/`changesDiff`/`changesSummary` by the route URL built by `presentedFileUrl`/`changesDiffUrl`/`changesSummaryUrl`, so one gesture's status shows on both surfaces — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/host-read-store.ts:32` and `src/client/present-open.ts:29`. Changing a URL builder changes every key.
- **Reset is mandatory on connection replacement.** `connection/reset` must call `opener.resetHost()` and both stores' `reset()`, otherwise a new Host inherits the old generation's cached `missing`/`error` — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/index.ts:57-61`. The summary store never retries (`src/client/changes-summary.ts:15`); only the comparison store re-reads `error` (`src/client/changes-diff.ts:18`).
- **A second gesture on an in-flight URL is dropped, not queued.** It returns `{ kind: 'skipped' }` and must not be announced as success — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/present-open.ts:72`.
- **Produced paths are derived, never read from prose or presentation data.** They come from `tool/call` arguments plus recorded results, only for append-surface results, and an error result contributes nothing — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/turn-deliverables.ts:180`, `:211`. The tool switch's `default` returns `null` (`:75`), so an unsupported tool silently produces no row: adding a mutating first-party tool means editing that switch.
- **Recorded metadata wins over argument spelling.** `meta.path` is used when it is an absolute workspace path, otherwise the call's argument path, otherwise nothing — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/turn-deliverables.ts:120-124`.
- **Two folds, two constants.** Delivery cards fold at 4 (`COLLAPSED_PRESENTED_COUNT`, `src/client/Deliverables.tsx:20`, used at `:88`) and changed-file rows fold at 4 (`COLLAPSED_ROWS`, `src/client/ChangedFiles.tsx:18`, used at `:48`). Changing one constant changes the closing-message height.
- **The changed-files card is off unless developer tools are enabled**; the delivery cards are not — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/Deliverables.tsx:80` with the flag injected at `src/client/index.ts:73`. Under the packaged default profile, a Turn's changed files are invisible from the tail by design.
- **One comparison, two layouts.** `MAX_RENDERED_LINES = 5000` truncates with a `diff.truncated` note (`src/client/FileDiff.tsx:14`, `:230`), and a comparison that only adds or only deletes forces the unified layout even when split was requested (`:156-157`).
- **The tab address format is a shared contract with itself.** `changesReviewAddress` mints `dsh-resource://changes-review/session/{sessionId}/{seq}/{turn}` (`src/changes.ts:143`) and `parseChangesReviewAddress` is the only reader (`:153`); the tab type's `canOpen` and `title` both parse it (`src/client/review-definition.ts:44-47`). A format change must move all three at once.
- **`deliverables.file.actions` and `deliverables.review.file.actions` are the only extension points for native controls**; the owner props are `actionUrl`/`available`/`pending`/`onAction`, and `available` is the Host-availability AND — `vendor/dsh-harness/packages/client/ui-deliverables/src/client/file-actions.ts:8-25`, `src/client/Deliverables.tsx:116`.

## Verify

```
pnpm exec vitest run packages/client/ui-deliverables/tests
pnpm run test:gui
pnpm --filter @deepseek-ai/dsh-client-ui-deliverables bundle
```

The first runs the unit ladder (`deliverables.client.spec.tsx`, `review-tab.client.spec.tsx`, `present-open.host.spec.ts`, `changes-open.host.spec.ts`, `present-open.client.spec.ts`, `changed-files-hover.client.spec.tsx`, `present-row.client.spec.tsx`). The second is the GUI aggregate. The bundle step is required before probing a live `dsh web` server, which serves `lib/client.js`, not sources.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/changes.ts` and `src/presented.ts` are shared validators/URL builders for the two halves, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-deliverables`
<!-- study:end -->
