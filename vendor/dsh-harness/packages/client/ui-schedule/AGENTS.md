# @deepseek-ai/dsh-client-ui-schedule

<!-- study:begin -->
## Scope

The browser half that turns one Host `schedule/catalog` read into every user-facing reminder surface: the Automation tasks page (main panel `schedules`), the right-Sidebar task tab, the Session-header clock entry and its popover, the Session row clock mark and hover list, the Turn-level `schedule_create` card, and the app-wide deletion toast. Callers are the Web shell (which loads `./client`) and the user clicking those controls; each contribution is a slot registration gated on the Peer's `schedule/catalog` access. The package owns no task storage and no model tools — creation, editing, running, and delivery belong to `@deepseek-ai/dsh-schedule`, reached through `ctx.remote.schedule`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis browser plugin `apply` | `./client` export, `dsh.client.platform: web`, `inject: slots, locale, remote, remote.schedule, conversation, uiConversation, uiWorkspace, sessions, workspaces, sidebarRightTabs, sidebarRight, remoteAccess` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:106` |
| Cordis host plugin `apply` | package `.` export; body is empty so the browser feature stays addressable | `vendor/dsh-harness/packages/client/ui-schedule/src/index.ts:7` |
| Session-header reminder catalog | slot `conversation.session.header.utilities`, id `schedule-catalog`, `order: -5` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:261` |
| Automation tasks page | main panel `schedules` (`main` slot, `key: PANEL_ID`) | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:218` |
| Sidebar panel icon for the page | slot `sidebar.panellist`, id `schedules`, `order: 10` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:240` |
| Right-Sidebar task tab (body + chip) | slots `sidebar.right.pane.tab` and `sidebar.right.pane.tab.title`, `key: SCHEDULE_TASK_ID`, kind `scheduleTask` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:205` |
| Turn-tail created-task card | slot `conversation.chat.turnTail`, id `schedule-created`, `order: 20` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:247` |
| Session row mark / hover list | slots `sidebar.session.row.leading` and `sidebar.session.row.hover`, `order: 10` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:279` |
| App-wide deletion notice | slot `shell.overlay`, id `schedule.delete-toast` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:146` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | access gate | None of the page, tab, header, card, mark, or toast entries register; no Schedule control exists anywhere in the UI | `ctx.remoteAccess.whenAccess('schedule/catalog', function* () {` — the watcher arm (body runs only after access is granted) | `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:125` | A Peer without `schedule/catalog` access loads the Web shell | default is the opposite arm: access granted registers all seven slot entries; cross: `remoteAccess` owns the grant |
| `B02` | header entry needs `schedule/list` | The header clock action renders `null`; the Session header shows no reminder entry even when the catalog holds rows | `return props.useAccess('schedule/list') ? <SessionScheduleCatalog {...props} /> : null` — the `null` arm | `vendor/dsh-harness/packages/client/ui-schedule/src/client/ScheduleCatalogAction.tsx:41` | Peer can read `schedule/catalog` but not `schedule/list` | default: the `true` arm renders `SessionScheduleCatalog`; cross: access grant owned by the remote-access service |
| `B03` | header popover | Clicking the clock toggles a portaled list of every active task of the Session, with a delete button per row | `const expandable = soleTask === undefined \|\| open` — the `true` arm routes the click to `toggleCatalog()` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/ScheduleCatalogAction.tsx:95` | Session has two active reminders, read `status === 'ready'` | default of the header entry; a refresh publishes `loading` over retained rows, so the popover keeps listing them |
| `B04` | sole task opens detail | Clicking the clock opens that task's right-Sidebar tab directly; no popover ever mounts, and `aria-expanded` is omitted | `const expandable = soleTask === undefined \|\| open` — the `false` arm calls `openTask(soleTask.id)` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/ScheduleCatalogAction.tsx:95` | Session has exactly one active reminder and `status === 'ready'` | `soleTask` is `status === 'ready' && records.length === 1 ? records[0] : undefined` (`:94`); a second reminder re-enables B03 |
| `B05` | one read for many consumers | Several created-task cards mounting in one commit send a single `schedule/catalog()` call; all subscribe to the one result | `if (!supersede && batching && inFlight !== undefined && inFlightRequest > since) return inFlight` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/catalog-source.ts:129` | Two `schedule_create` cards settle in the same Turn | default is a new `list()` (`epoch` bump at `:134` retires the older read, `:110`); `schedule/changed`, `connection/reset`, and a post-deletion readback pass `supersede = true` and never join (`:146`, `:165`) |
| `B06` | duplicate delete ignored | The row's delete button is `disabled` and the click resolves `'pending'`; no second Remote call and no toast | `if (snapshot.deleting.includes(id)) return 'pending'` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/catalog-source.ts:148` | User double-clicks the trash button on one row | pairs with `DeleteToast.tsx:67` (`if (outcome === 'pending') return`), so an in-flight deletion raises no banner |
| `B07` | restored tab states the task is gone | The tab body centers the "task missing" heading (`t('detail.missing')`) instead of a spinner | `const answered = catalog.settled && catalog.readSettled > baseline.request` — the `true` arm at `:120` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/ScheduleTaskTab.tsx:87` | Reload restores a `scheduleTask` tab whose bound task was deleted while the app was closed | default: `false` renders `CatalogFeedback` (`:125`), and a ready catalog from a read this tab may not use is forced to `loading` (`:118`); the baseline is per navigation revision (`:84`) |
| `B08` | failed creation renders no card | The Turn tail lists nothing for a failed or malformed `schedule_create`; the Tool-group cell stays ui-tool's | `if (message.isError === true) return undefined` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/schedule-turn.ts:110` | `schedule_create` returns `isError: true` because the Host refused the rule | a non-error result whose JSON lacks a complete task is dropped by `:124` (`... === undefined ? undefined : settled`); both make the Turn render no tail card |
| `B09` | Turn with no created task | The `conversation.chat.turnTail` entry contributes no element, so nothing separates the closing prose from the Tool group | `return created.length === 0 ? null : { created }` — the `null` arm | `vendor/dsh-harness/packages/client/ui-schedule/src/client/schedule-turn.ts:94` | A Turn that only reads or deletes tasks | default of the turn-tail entry point; settlements after `owner.turn.end?.seq ?? owner.seq` are excluded (`:92`, `:75`) |
| `B10` | deletion notice silent by default | The `shell.overlay` entry renders `null`; no banner occupies the overlay | `if (toast === null) return null` | `vendor/dsh-harness/packages/client/ui-schedule/src/client/DeleteToast.tsx:93` | Page load before any deletion settles | default of the overlay entry; non-null publishes `deleted`/`deleteFailed` from `report` (`:68`) and `cleared`/`clearFailed` from `reportClear` (`:70`), and `cleared` with `count === 0` uses the un-toned `toast.clearedNone` (`:104`) |

## Selection paths

```mermaid
flowchart TD
  E1(["browser apply()"]) --> P1{"ctx.remoteAccess.whenAccess('schedule/catalog', function* () {<br/>src/client/index.ts:125"}
  P1 -- "not granted" --> B01["B01 no catalog surface"]
  P1 -- "granted" --> R1(["seven entries registered"])

  R1 --> E2(["conversation.session.header.utilities"])
  E2 --> P2{"props.useAccess('schedule/list')<br/>ScheduleCatalogAction.tsx:41"}
  P2 -- "false arm" --> B02["B02 header entry absent"]
  P2 -- "true arm" --> P3{"const expandable = soleTask === undefined #124;#124; open<br/>ScheduleCatalogAction.tsx:95"}
  P3 -- "true arm" --> B03["B03 popover toggles"]
  P3 -- "false arm" --> B04["B04 sole task detail"]

  R1 --> E3(["sidebar.right.pane.tab"])
  E3 --> P4{"const answered = catalog.settled && catalog.readSettled > baseline.request<br/>ScheduleTaskTab.tsx:87"}
  P4 -- "true arm" --> B07["B07 missing-task state"]
  P4 -- "false arm" --> N4(["CatalogFeedback loading / error"])

  R1 --> E4(["conversation.chat.turnTail"])
  E4 --> P5{"return created.length === 0 ? null : { created }<br/>schedule-turn.ts:94"}
  P5 -- "null arm" --> B09["B09 no tail entry"]
  P5 -- "created arm" --> P6{"if (message.isError === true) return undefined<br/>schedule-turn.ts:110"}
  P6 -- "undefined" --> B08["B08 no card"]
  P6 -- "settled node" --> N6(["card renders under closing prose"])

  R1 --> E5(["shell.overlay"])
  E5 --> P7{"if (toast === null) return null<br/>DeleteToast.tsx:93"}
  P7 -- "true" --> B10["B10 no banner"]
  P7 -- "false" --> N7(["deleted / deleteFailed / cleared banner"])

  R1 --> C(["createCatalogSource"])
  C --> P8{"if (!supersede && batching && inFlight !== undefined && inFlightRequest > since) return inFlight<br/>catalog-source.ts:129"}
  P8 -- "true" --> B05["B05 one list() shared"]
  P8 -- "false" --> N8(["own list() issued, older read retired"])
  C --> P9{"if (snapshot.deleting.includes(id)) return 'pending'<br/>catalog-source.ts:148"}
  P9 -- "true" --> B06["B06 delete ignored, button disabled"]
  P9 -- "false" --> N9(["Remote delete sent"])
```

## Invariants and traps

- **A consumer may treat `records` as the answer only when `settled` holds.** `status` alone cannot separate the first read from a refresh, because a refresh republishes `loading` over the retained rows and a failed read leaves `settled` alone — `vendor/dsh-harness/packages/client/ui-schedule/src/client/catalog-source.ts:92` and the field docs at `:23`, `:42`.
- **`readSettled` is an ordinal into `readRequest`, never a clock.** "Is this row gone?" is answered by `catalog.readSettled > baseline.request`, not by timestamps, so browser/Host clock skew cannot fabricate a deletion — `vendor/dsh-harness/packages/client/ui-schedule/src/client/ScheduleTaskTab.tsx:87`, `:93`.
- **`retainCreated` bumps `epoch` before merging**, so a `list()` already in flight cannot replace an acknowledged creation with a snapshot that predates it — `vendor/dsh-harness/packages/client/ui-schedule/src/client/catalog-source.ts:195` with the guard at `:110`.
- **Remote subscriptions follow framework subscribers.** The first listener installs `schedule/changed` and `connection/reset` and issues a read; the last disposer removes them, bumps `epoch`, and clears `deleting` — `vendor/dsh-harness/packages/client/ui-schedule/src/client/catalog-source.ts:174`–`:187`.
- **Reading the tab binding must not write.** `TaskTabBindings.read` reports a kind/contentId mismatch without touching the document; the drop happens from a render effect (`dropMismatched`), because a render React discards must not rewrite what it read — `vendor/dsh-harness/packages/client/ui-schedule/src/client/task-tab-bindings.ts:128`–`:148`, `vendor/dsh-harness/packages/client/ui-schedule/src/client/task-tab-target.ts:56`.
- **An empty or undefined `liveTabIds` list prunes nothing.** A Session whose layout is not adopted returns the same empty list as one with no tabs, so pruning against it would drop entries a restored tab still resolves through — `vendor/dsh-harness/packages/client/ui-schedule/src/client/task-tab-bindings.ts:210`.
- **Tab body and chip share one identity.** Both register under `SCHEDULE_TASK_ID`; renaming one leaves the chip titled by the definition's constant `t('detail.label')` — `vendor/dsh-harness/packages/client/ui-schedule/src/client/definition.ts:14`, `:39`, `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:207`, `:214`.
- **The Turn card consumes only append-surface `tool/result` events**, so a packed/chunk-row result never reaches it — `vendor/dsh-harness/packages/client/ui-schedule/src/client/schedule-turn.ts:133`.
- **This package registers no `tool.call.toolview` entry for `schedule_create`.** The Tool-group cell belongs to ui-tool's generic keyed view; adding one here would render the call twice — `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:20`.
- **All copy lives in the two locale namespaces** (`schedule.catalog`, `schedule.manager`), registered through `ctx.effect`; hardcoded product text fails `verify-client-ui-i18n` — `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:107`, `:118`, `:69`.
- **A rejected Remote call is not a failed write.** `settle` maps a thrown call to `undefined` so the caller shows the retry copy, and `onDelete`/`clearEnded` report `failed` rather than guessing the durable state — `vendor/dsh-harness/packages/client/ui-schedule/src/client/index.ts:84`, `vendor/dsh-harness/packages/client/ui-schedule/src/client/clear-ended.ts:37`.

## Verify

From the repository root, cheapest first:

```
pnpm run test:gui                                    # client suites incl. this package's specs under tests/
pnpm exec vitest run packages/client/ui-schedule/tests/task-manager-page.client.spec.tsx
pnpm run verify-client-ui-i18n                        # locale ownership gate for client copy
pnpm --filter @deepseek-ai/dsh-client-ui-schedule bundle   # rebuild lib/client.js before probing a live dsh web server
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` holds translation payloads only, and `src/client/*.module.css` holds styles only.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-schedule`
<!-- study:end -->
