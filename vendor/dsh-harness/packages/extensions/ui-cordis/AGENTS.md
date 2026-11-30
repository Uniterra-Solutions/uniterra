# ui-cordis

<!-- study:begin -->
## Scope

The browser half of the Cordis dynamic-plugin surface: a frame-wide inventory panel seated at `sidebar.footer.action`, the four keyed tool-call cards (`cordis_define`, `cordis_run`, `cordis_stop`, `cordis_undefine`) derived from frozen call/result slices, and the `tool.view.cordis` seat where a running package's own client code renders. Callers get an approval/run/stop/remove control surface for process-local definitions that outlives any one session, plus replay-stable cards for calls whose definitions no longer exist. The host half is an empty `apply()` that exists only so the plugin appears in the Loader. No model tools, no prompt sections, no session events.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | `apply()` via `cordis.yml` / Loader; deliberately empty | `vendor/dsh-harness/packages/extensions/ui-cordis/src/index.ts:9` |
| Client plugin `apply(ctx)` | browser half through `exports["./client"]`, `inject = ['slots', 'locale', 'remote', 'remote.dynamicCordisRunner', 'dynamicCordisRunner']` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:42` |
| `sidebar.footer.action` seat | badge + panel, registered as `id: 'cordis-panel'`, `locale: NS` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:86` |
| `tool.call.toolview` key `cordis_define` | read-only definition card | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:117` |
| `tool.call.toolview` key `cordis_run` | run card; also declares child slot `tool.view.cordis` (`kind: 'keyed'`, `scope: 'session'`) | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:124` |
| `tool.call.toolview` keys `cordis_stop`, `cordis_undefine` | one shared action card, generator registration | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:138` |
| `createCordisInventory(port, onError)` | importer constructs its own store over a `CordisDynamicPort` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:54` |
| `cordisDefineCard` / `cordisRunCard` / `cordisActionCard` | importer derives a card from one `Block` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/card-model.ts:95`, `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/card-model.ts:122`, `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/card-model.ts:149` |
| `cordisVisibleStatus(row, packageId, loaded)` | importer derives `idle \| client-pending \| running` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:31` |
| `CordisRunCardRegistry` / `cordisToolViewKey(pluginId, packageId)` | page-lifetime per-session store; shared business-view key | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/run-card-index.ts:47`, `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/run-card-index.ts:71` |
| `tool.view.cordis` slot declaration | a dynamic package's client code registers with `key: 'self'`; owner props carry plugin/package/run ids | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/slots.ts:31` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | single-flight read | a `refresh()` while a read is unanswered issues no second host call and publishes nothing | `if (inFlight !== undefined) return` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:76` | `cordis/dynamic-package` and `cordis/request-run` settle in the same frame | dropped, not queued: the announcement needs a later trigger (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:75`) |
| `B02` | stale read discarded | an answer issued before `reset()` never reaches the panel | `if (issued !== generation) return` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:80` | a reconnect resolves the pre-reset read after `connection/reset` bumped `generation` | the same guard sits on the failure arm (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:89`) |
| `B03` | idle reading | panel/define/run cards read `idle` for a package that is not the one running | `if (run === undefined \|\| run.packageId !== packageId) return 'idle'` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:37` | row `activeRun = v2`, card asks about `v1` | default of `cordisVisibleStatus`; panel `idle` text + `StateDot` idle (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:73`) |
| `B04` | host-only package | a package without a client half reads `running` as soon as the host runs it | `if (pkg?.hasClientHalf !== true) return 'running'` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:39` | host-only definition started from the panel | never shows `client-pending`; stop control still offered (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:377`) |
| `B05` | client pending | with a client half but no matching live entry, the reading is `client-pending` | `return loaded.some(live => live.pluginId === row.pluginId` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:40` | host ran the package, this page reloaded and has not loaded it | false arm of the `.some`; a match returns `running` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:43`). Panel then offers "run" to load it back (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:360`) |
| `B06` | no rows, no badge | the footer action renders nothing at all | `if (all.length === 0) return null` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:192` | fresh page, no definitions and no active run | default is any row: badge with `data-cordis-badge` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:489`) |
| `B07` | panel opens itself | the panel pops open when a new approval appears | `if (discovered) setOpen(true)` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:162` | model requests a run; its request id was not in `visibleRequests` | only newly seen ids; ids already shown do not reopen a closed panel (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:134`) |
| `B08` | awaiting approval | row turns `awaiting-approval` and the three approval buttons replace run/stop/remove | `if (activity?.phase === 'awaiting-approval' \|\| latest?.status === 'awaiting-approval') {` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:69` | first run of a newly defined plugin | tested before `failed`, so it wins; run/stop/remove are gated on `awaiting === undefined` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:326`, `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:387`); buttons at `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:289` |
| `B09` | failed reading | row turns `failed`, dot `error`, and the host's failure text is shown in a `role="alert"` line | `if (latest?.status === 'failed' && latest.packageId === selectedPackageId) return 'failed'` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:72` | activation of the selected package throws in the host | text is `${hostFailure.message} (${hostFailure.phase})` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:435`) |
| `B10` | panel idle | with no awaiting, no failure and no active run the row reads `idle` | `if (listed?.activeRun === undefined) return 'idle'` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:73` | a defined-but-never-run plugin | default for the panel entry point; otherwise the reading delegates to `cordisVisibleStatus` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:74`) |
| `B11` | update vs run | the run gesture sends `mode: 'update'` when a different package is selected than the one running | `selectedPackageId !== listed.currentPackageId ? 'update' as const : 'run' as const` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:249` | plugin runs `v1`, user picks `v2` and presses run | default `'run'` when nothing is current; `mode` also swaps the card title (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:104`) |
| `B12` | removed reading | the card reads `removed`, gets `data-terminal`, and stops offering a business view | `card.pluginId !== null && inventory.removed.has(card.pluginId)` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisDefineRow.tsx:59` | plugin removed through the panel, session still holds its define call | `removed` grows from panel `retire` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:108`) and from rows that vanished between reads (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:84`); run-card twin `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:77` |
| `B13` | preparing prefix | one non-expandable row with `data-state="preparing"`, no ids, no inventory read | `if (props.phase === 'preparing') return <CordisPreparingRow {...props}` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisDefineRow.tsx:40` | a call that is still streaming its arguments | same guard in the run card (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:37`) and action card (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisActionRow.tsx:17`); the row is `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPreparingRow.tsx:26` |
| `B14` | superseded | an older `cordis_run` card for the same plugin+package reads `superseded` and drops its business view | `pointer !== undefined && pointer.callId !== callId && pointer.seq >= (card.seq ?? -1)` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:68` | two activations of one package in one transcript | the store only accepts a strictly greater `seq` (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/run-card-index.ts:38`), so replay order cannot invert it |
| `B15` | business view mounted | the package's `tool.view.cordis` UI renders inside the card, else the result text does | `reading === 'running' && key !== null` | `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:91` | latest successful run of a package that registered `key: 'self'` | key requires state `ok` and non-null plugin/package/run/seq (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:52`); fallback `<pre>` at `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:127` |

## Selection paths

```mermaid
flowchart TD
  E2(["createCordisInventory(port, onError)<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:54"])
  E5(["cordisVisibleStatus(row, packageId, loaded)<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:31"])
  E4(["CordisDefineRow / CordisRunRow / CordisActionRow<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisDefineRow.tsx:39"])

  E4 -- "useInventory + useLoaded hooks" --> E5

  E2 --> Q1{"if (inFlight !== undefined) return<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:76"}
  Q1 -- "yes" --> B01["B01 single-flight read"]
  Q1 -- "no" --> Q2{"if (issued !== generation) return<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:80"}
  Q2 -- "yes" --> B02["B02 stale read discarded"]
  Q2 -- "no" --> N1["default: publish rows, read = true<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:86"]

  E5 --> Q3{"if (run === undefined || run.packageId !== packageId) return 'idle'<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:37"}
  Q3 -- "yes" --> B03["B03 idle reading"]
  Q3 -- "no" --> Q4{"if (pkg?.hasClientHalf !== true) return 'running'<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:39"}
  Q4 -- "yes" --> B04["B04 host-only reads running"]
  Q4 -- "no" --> Q5{"return loaded.some(live => live.pluginId === row.pluginId<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:40"}
  Q5 -- "no match" --> B05["B05 client pending"]
  Q5 -- "match" --> N2["running<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/status.ts:43"]

  E4 --> Q6{"if (props.phase === 'preparing') return <CordisPreparingRow {...props}<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisDefineRow.tsx:40"}
  Q6 -- "yes" --> B13["B13 preparing prefix"]
  Q6 -- "no" --> Q7{"card.pluginId !== null && inventory.removed.has(card.pluginId)<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisDefineRow.tsx:59"}
  Q7 -- "yes" --> B12["B12 removed reading"]
  Q7 -- "no" --> Q8{"pointer !== undefined && pointer.callId !== callId && pointer.seq >= (card.seq ?? -1)<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:68"}
  Q8 -- "yes" --> B14["B14 superseded"]
  Q8 -- "no" --> Q9{"reading === 'running' && key !== null<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:91"}
  Q9 -- "yes" --> B15["B15 business view mounted"]
  Q9 -- "no" --> N3["default: plain result output<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:132"]
```

```mermaid
flowchart TD
  E1(["client apply(ctx)<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/index.ts:42"])
  E3(["CordisPanel · sidebar.footer.action<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:118"])
  E1 -- "ctx.slots.register (index.ts:86)" --> E3

  E3 --> Q10{"if (all.length === 0) return null<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:192"}
  Q10 -- "yes" --> B06["B06 no badge rendered"]
  Q10 -- "no" --> Q11{"if (discovered) setOpen(true)<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:162"}
  Q11 -- "yes" --> B07["B07 panel opens itself"]
  Q11 -- "no" --> Q12{"activity?.phase === 'awaiting-approval' || latest?.status === 'awaiting-approval'<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:69"}
  Q12 -- "yes" --> B08["B08 awaiting approval"]
  Q12 -- "no" --> Q13{"latest?.status === 'failed' && latest.packageId === selectedPackageId<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:72"}
  Q13 -- "yes" --> B09["B09 failed reading"]
  Q13 -- "no" --> Q14{"listed?.activeRun === undefined<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:73"}
  Q14 -- "yes" --> B10["B10 panel idle"]
  Q14 -- "no" --> N4["cordisVisibleStatus reading<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:74"]

  E3 -- "per-row run switch" --> Q15{"selectedPackageId !== listed.currentPackageId ? 'update' : 'run'<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:249"}
  Q15 -- "different package" --> B11["B11 update vs run"]
  Q15 -- "same or none" --> N5["default: mode 'run'<br/>vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:249"]
```

## Invariants and traps

- A reconnect must bump `generation` **and** clear `inFlight` together — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:108-110`. Either half alone either publishes the previous host's rows or loses the re-read.
- `removed` outlives `reset()` while `rows` do not — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:110`. A historical define card must keep reading `removed` after a reconnect, and a reconnect must not claim "nothing defined" before the fresh read lands.
- A failed read keeps the last rows and only adds `error` — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/inventory.ts:93-98`. The panel renders `panel.readFailed` above them (`vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:465`) rather than empty.
- The panel never filters by session; it only groups into "current" and "others" — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPanel.tsx:183-184`. Any consumer of `sidebar.footer.action` sees every definition in the frame.
- Every reading is derived from an observable or the frozen block, never from component state — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisDefineRow.tsx:49-53`, `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:47-51`. Settling a call moves its card in the flow and remounts it.
- The supersession index accepts only a strictly greater `seq` — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/run-card-index.ts:38`. An older card can never displace the newest, including under replay.
- `tool.view.cordis` mounts only on a card reading `running` with a non-null key — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisRunRow.tsx:91`. A registering package gets no seat on a pending, failed or superseded card.
- A preparing row does no inventory read and exposes no ids — `vendor/dsh-harness/packages/extensions/ui-cordis/src/client/CordisPreparingRow.tsx:26-29`. It must not be treated as a source of `pluginId`/`packageId`.
- The host half is an empty `apply()` on purpose — `vendor/dsh-harness/packages/extensions/ui-cordis/src/index.ts:9`. Adding host behavior here instead of in `cordis-host-runner` splits one lifecycle across two packages.

## Verify

```
pnpm run test -- packages/extensions/ui-cordis/tests
pnpm run typecheck
pnpm run build:artifacts   # tsdown bundles lib/index.js and lib/client.js (tsdown.config.ts)
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` and `locale/` carry no package manifest.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only <base> HEAD -- vendor/dsh-harness/packages/extensions/ui-cordis`
<!-- study:end -->
