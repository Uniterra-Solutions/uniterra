# ui-model-selection

<!-- study:begin -->
## Scope

One per-session model directory, rendered as two entries that must never disagree: the `/model` command-palette popup and the composer's `conversation.input.model` seat. Both resolve the same `ModelDirectory` through `ctx.modelDirectories`, so a switch made in one is what the other shows next, and both submit through `session.selectModel`. Callers get: a provider-grouped list of selectable models (with localized failures for groups that did not load), a trigger caption carrying model + effort, an effort submenu driven by the Host's adapter metadata rather than a client vocabulary, and two extension slots a plugin can contribute into. Nothing here is model-visible: the durable effect is the existing `modelSelection` projection plus the `selectModel` RPC; the only emitted side channels are optional desktop product-analytics events.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` (browser half) | package `./client` export, `inject = ['commandUi', 'locale', 'sessions', 'slots', 'remote', 'remote.session']` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:115` |
| Command `/model` (popupSelect) | `/model` in the command palette | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:129` |
| Composer seat `conversation.input.model` | composer trigger `aria-haspopup="menu"` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:172` |
| Slot `conversation.input.model.label` | `renderSlot('conversation.input.model.label', …)` from a contribution | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:413` |
| Slot `conversation.input.model.options` | `renderSlot('conversation.input.model.options', …)` in the root pane | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:505` |
| Service `ctx.modelDirectories.directoryFor(sessionId)` | another plugin's `scope.modelDirectories.directoryFor(id)` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/service.ts:67` |
| Host half `apply()` | Loader entry in `cordis.yml`; intentionally empty | `vendor/dsh-harness/packages/client/ui-model-selection/src/index.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | addressed subagent hides `/model` | the command is absent from the palette for that session; invoking the contribution anyway throws | `available: session => sessions.subagentAddress(session.sessionId) === undefined` (arm: false) | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:134` | open the palette inside a session returned by `subagentAddress` | `cross: dsh-api-session-controller` owns `subagentAddress`; the second guard is `index.ts:144` |
| `B02` | addressed subagent hides the seat | the composer renders no model trigger at all — no disabled control, no DOM | `if (!available) return null` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:217` | render the seat for an addressed subagent id | default arm of the seat entry is B03; `available` is computed once at inject time (`index.ts:181`) |
| `B03` | seat opening pane | opening the menu on a session with no routable selection drills straight into the model list; a resolved selection opens the two-row root | `setPane(currentChoice === undefined ? 'model' : 'root')` (arm `'model'`) | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:225` | click the trigger in a fresh session with no saved selection | default path of the seat entry; the `'root'` arm is the other half |
| `B04` | account/official providers first | DeepSeek Account rows precede DeepSeek rows; every third-party group keeps catalog order | `(left.id === 'deepseek-account' ? 0 : left.id === 'deepseek-official' ? 1 : 2)` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/provider-order.ts:10` | a catalog enumerating a third-party group before `deepseek-account` | both entries order identically (`index.ts:54`, `ModelSelect.tsx:96`); the account heading is renamed to `t('provider.account')` |
| `B05` | search only above four models | a search box (and its clear button) appears in the model pane; at four or fewer there is no input and arrows move real row focus | `const showSearch = choices.length > 4` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:115` | a catalog with exactly 5 models shows `role="searchbox"`; with 4 it does not | the `/model` popup always keeps its own search field |
| `B06` | no Effort row without reasoning metadata | the root menu shows only the model cell; the trigger shows no effort caption, and a saved effort is shown only as `retainedEffort` | `{reasoning !== undefined && (` (arm: false) | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:498` | a third-party provider whose model advertises no `reasoning` | an adapter with no `defaultEffort` adds a `provider-default` choice instead (`ModelSelect.tsx:141`) |
| `B07` | selection pending | the trigger swaps its chevron for `StateDot`, rows/search/clear become `disabled`, and the row carrying the pending value shows `StateDot` in place of its check | `const busy = pending !== null` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:151` | pick a model while `selectModel` is still in flight | `pending` is written by `directory.select` (`directory.ts:98`) and cleared on settle |
| `B08` | catalog load failure strip | an in-menu strip with a Retry button and the localized `error.action` text; a failed *selection* never uses it | `state.error !== null && lastActionRef.current === 'load' && (` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:550` | `remote.session.modelCatalog()` rejects, reopen the menu | `lastActionRef` is set to `'select'` at `ModelSelect.tsx:366`; retry re-runs `load()` |
| `B09` | selection rejected | a transient `Toast` anchored to the composer card announces the failure and auto-clears; the menu stays open | `text: error.code === 'session/writer-held'` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:359` | a second DSH instance holds the session writer | `'session/writer-held'` renders `t('error.sessionInUse')`, any other code `t('error.action', { message })`; mirrored for the popup at `index.ts:160` |
| `B10` | duplicate pick | picking the already-current model (or the already-current effort) closes the menu and sends no `selectModel` call | `if (state.current?.provider === selection.provider && state.current.model === selection.model) {` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:374` | click the checked row | effort twin: `effectiveEffort === effort` at `ModelSelect.tsx:383`; the observable is the absence of an RPC and of a spinner |
| `B11` | label fallback and badge side | with no contribution, the catalog name renders with the badge *before* it in the trigger and *after* it in menus; a contribution replaces both | `fallback: model.badge === undefined ? model.name : (` (arm: else) | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:416` | a model with `badge: { text, tone }` in the trigger | the slot still receives `placement`/`selected`; the trigger and root cell use it only when the model is in the catalog |
| `B12` | unresolved projection | `routable` becomes `null`, `status` becomes `'loading'` (or `'error'`), and the last good groups/current are retained; the popup marks no row active while the seat keeps its caption | `if (catalog.status !== 'ready' \|\| catalog.value === null \|\| projected === undefined) {` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/directory.ts:167` | first render of a fresh session before `modelSelection` projects | default is the resolved arm at `directory.ts:180`, which computes `routable` from group/model membership |
| `B13` | stale settlement dropped | a late `selectModel` result from a previous Host generation neither writes the store nor emits analytics; the caller still gets the raw `RemoteResult` | `if (this.disposed \|\| generation !== this.generation) {` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/directory.ts:107` | `connection/reset` while a selection is in flight | `resetConnected` bumps `generation` (`directory.ts:136`); disposing the scope makes every later settlement a no-op |
| `B14` | unselectable failure row | the popup lists a row labelled with the provider name and the localized load error, and selecting it throws instead of switching | `if (selection === undefined) {` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:155` | click a row produced by the `directory.failures` loop (`index.ts:68`) | default arm is a loaded group row, which submits through `directory.select` and closes the popup |
| `B15` | popup writer contention | the thrown error is the localized `t('error.sessionInUse')` text instead of the raw coded error the popup shell would print | `if (result.error.code === 'session/writer-held') throw new Error(t('error.sessionInUse'))` | `vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:160` | select a model in a session another DSH instance holds | enclosing guard is `if (!result.ok)` at `index.ts:159`; other codes are rethrown verbatim |

## Selection paths

```mermaid
flowchart TD
  E1(["'/model' popupSelect<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:129"])
  E2(["composer seat conversation.input.model<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:172"])
  E3(["conversation.input.model.label slot<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:413"])

  P1{"sessions.subagentAddress(session.sessionId) === undefined<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:134"}
  E1 --> P1
  P1 -- "false" --> B01["B01 addressed subagent: command absent"]
  P1 -- "true" --> P12{"selection === undefined<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:155"}
  P12 -- "true: failure row / stale id" --> B14["B14 popup pick throws"]
  P12 -- "false" --> P15{"result.error.code === 'session/writer-held'<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/index.ts:160"}
  P15 -- "true" --> B15["B15 localized in-use copy"]
  P15 -- "false" --> D1(["other Remote failure rethrown verbatim"])

  P2{"!available<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:217"}
  E2 --> P2
  P2 -- "true" --> B02["B02 seat renders nothing"]
  P2 -- "false" --> H(["seat menu open"])
  H --> P3{"currentChoice === undefined<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:225"}
  P3 -- "arm 'model'" --> B03["B03 opens on model list"]
  P3 -- "arm 'root'" --> H2(["two-row root pane"])
  H --> P4{"left.id === 'deepseek-account' ? 0 : left.id === 'deepseek-official' ? 1 : 2<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/provider-order.ts:10"}
  P4 -- "either arm" --> B04["B04 account and official first"]
  H --> P5{"choices.length > 4<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:115"}
  P5 -- "true" --> B05["B05 search field shown"]
  P5 -- "false" --> D2(["no search; arrows move row focus"])
  H --> P6{"reasoning !== undefined<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:498"}
  P6 -- "false" --> B06["B06 no Effort row"]
  P6 -- "true" --> D3(["Effort cell drilled into the level list"])
  H --> P7{"pending !== null<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:151"}
  P7 -- "true" --> B07["B07 spinner and disabled rows"]
  P7 -- "false" --> D4(["chevron shown, rows enabled"])
  H --> P8{"state.error !== null && lastActionRef.current === 'load'<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:550"}
  P8 -- "true" --> B08["B08 in-menu strip with Retry"]
  P8 -- "false" --> D5(["selection failure routes to the toast"])
  H --> P9{"error.code === 'session/writer-held'<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:359"}
  P9 -- "either arm" --> B09["B09 Transient toast"]
  H --> P10{"state.current?.provider === selection.provider && state.current.model === selection.model<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:374"}
  P10 -- "true" --> B10["B10 close with no RPC"]
  P10 -- "false" --> D6(["submit through the shared directory"])
  E3 --> P11{"model.badge === undefined<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/ModelSelect.tsx:416"}
  P11 -- "false" --> B11["B11 badge before name in trigger, after in menus"]
  P11 -- "true" --> D7(["plain catalog name"])

  SY({"per-session ModelDirectory syncInputs"})
  H -.-> SY
  E1 -.-> SY
  SY --> P13{"catalog.status !== 'ready' || catalog.value === null || projected === undefined<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/directory.ts:167"}
  P13 -- "true" --> B12["B12 routable null, loading or error"]
  P13 -- "false" --> D8(["routable computed from group membership"])
  SY --> P14{"this.disposed || generation !== this.generation<br/>vendor/dsh-harness/packages/client/ui-model-selection/src/client/directory.ts:107"}
  P14 -- "true" --> B13["B13 late settlement discarded"]
  P14 -- "false" --> D9(["store updated, analytics emitted"])
```

## Invariants and traps

- One directory per session binding, and both entries must read that same instance — it is keyed by `SessionBinding` in a `WeakMapWithValues`, not by session id string, and disposed by the scope disposer (`service.ts:74`, `service.ts:86`). Constructing a second `ModelDirectory` for the same session silently forks the two entries.
- `directoryFor` fails loud rather than returning a stub when the session has no scope or binding (`service.ts:71`, `service.ts:73`). Do not convert these to `undefined`; callers rely on the throw.
- `generation` is the only defence against an out-of-order `selectModel`: it is incremented on every `select` and by `resetConnected`, and checked before any store write (`directory.ts:97`, `directory.ts:107`, `directory.ts:136`). Any new async path that writes the store must check it.
- `syncInputs` treats `catalog.value === null` specially: it nulls `current` but otherwise retains the previous current when only the projection is missing (`directory.ts:169`). Inverting that expression drops the saved selection on every reconnect.
- The analytics calls are gated on `previous !== null` and on `!this.isBlank()` supplying `session_id` (`directory.ts:118`–`directory.ts:124`). `model_switch` fires only when the provider/model pair changed; `thinking_level_switch` only when the pair is unchanged and the effort moved. `track` is optional and resolved through `ctx.get('productAnalytics')` (`service.ts:83`), so absence is silent by design.
- `catalog.load()` shares one in-flight promise per Host generation and only publishes when `generation === this.generation` (`catalog.ts:50`, `catalog.ts:60`); `refresh()` keeps the last good value while `resetGeneration()` clears it (`catalog.ts:91`, `catalog.ts:104`). Never publish a resolved catalog without the generation check.
- The menu card is portaled to `document.body` but key/blur handling stays on the React subtree, and outside clicks must test both `rootRef` and `menuRef` (`ModelSelect.tsx:162`–`ModelSelect.tsx:163`). Testing only the trigger subtree closes the menu on its own rows.
- Slot `conversation.input.model.options` receives `locked: locked || busy` and a `dismiss` that restores trigger focus synchronously (`ModelSelect.tsx:506`); a contribution that opens an overlay must call it before doing so, or focus is lost.
- Item ref indices come from a monotonically incremented closure (`ModelSelect.tsx:428`); pane switches re-run the registration order, so any conditional insertion of a row breaks the `itemRefs` index used for focus restore.
- Hardcoded copy is forbidden: every string in the seat comes from the `model` namespace (`src/client/locales.ts`), and `trigger.selectAria` is deliberately a separate key from `trigger.fallback` even though they read alike.

## Verify

```
pnpm run test:gui
pnpm vitest run packages/client/ui-model-selection/tests
pnpm run typecheck
```

`tests/browser-plugin.client.spec.ts` drives the real composition (both entries over one resolver, connection reset, catalog notifications, subagent withholding); `tests/model-select.client.spec.tsx` covers the seat's panes, focus walk, search threshold and pending spinner; `tests/catalog.client.spec.ts` covers the shared load and generation invalidation.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-model-selection`
<!-- study:end -->
