# ui-plugin-manager

<!-- study:begin -->
## Scope

The browser side of plugin management: the sidebar **Plugins** entry, the main page it opens, the install dialog, the per-bundle and per-row switches, version checks and updates, the uninstall confirmation, and the `pluginChanges` / `pluginNavigation` services other plugins use to observe and open that page. Callers get a rendered list of the profile's bundles joined with the Host's live plugin entries, controls whose effects are the Host's `setBundleEnabled` / `setPluginEnabled` / `removeBundle` / `installBundle` answers, a toast naming what the answer left to do (restart, overridden, failed), and nine declared slots (`plugins.tab`, `plugins.item`, `plugins.bundle.config`, …) through which a configurable plugin renders its own form on this page. The same package also ships a small Host half, `PluginRegistryProbe`, whose one Remote method tells the dialog and the detail page which public registry replied fastest.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Sidebar **Plugins** entry and its panel | user clicks Plugins; or a plugin calls `ctx.pluginNavigation.openBundle('@scope/name')` / `openList()` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/index.ts:94` |
| Plugins page render (main panel) | `ctx.slots.register({ name: 'main', key: PANEL_ID, … }, PluginManagerPage)` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/index.ts:132` |
| Install dialog submit | type an npm spec into the Add-plugin field and press Install → `face.runInstall` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:795` |
| Bundle / row switch | click a card switch (`face.setEnabled`) or a row switch (`face.setRowEnabled`) | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:826` |
| Host Remote `pluginRegistryProbe.fastest()` | `ctx.remote.pluginRegistryProbe.fastest()` from the dialog and the bundle detail page | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/index.ts:51` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | entry registered | the Plugins entry, the page, the refresh toast and `pluginNavigation` all exist; with access withdrawn none of them is ever registered and the panel is absent from the sidebar | `ctx.remoteAccess.whenAccess('pluginManager/listBundles', function* () {` — the body (access-granted) arm | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/index.ts:106` | a browser whose Peer may list bundles loads the Plugins panel | default; the gated body is also what yields the Host event subscriptions (`index.ts:117`-`121`), so a withdrawal tears them down |
| `B02` | installed list renders | cards appear for installed, offered and errored bundles, minus the bundles the product hides; scope-tab counts and the More list are filtered from the same set | `!HIDDEN_BUNDLES.has(pkg.name)` and `pkg.listedByDefault !== false \|\| pkg.enabled \|\| pkg.installed \|\| rowsRunning(pkg)` and `pkg.installed \|\| pkg.official \|\| pkg.error !== undefined` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:1598` | an official bundle installed a minute ago shows under Installed | default of the page; while `state.status === 'loading'` the same region draws a skeleton (`PluginManagerPage.tsx:1767`) |
| `B03` | no managed profile | the page body reads "unavailable" instead of cards and `packages` is emptied, so every control disappears with it | `inventory.value.managementAvailable !== true` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1125` | the Host is launched without a managed profile | renders at `PluginManagerPage.tsx:1768`; `hasCachedInventory` is cleared, so a later failure starts from no cards |
| `B04` | inventory read failed | with no cached cards: a red alert with a Retry button in place of the list; with cached cards: the old cards stay and a `refresh-failed` toast appears | `!inventory.ok` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1121` | the websocket drops before the first `pluginInventory.list()` answers | the bundle/plugin read is a second gate, `!bundles.ok \|\| !plugins.ok` (`manager-store.ts:1135`); the cached variant is chosen at `manager-store.ts:1106` |
| `B05` | install accepted → wizard | dialog leaves the spec form for the wizard, streams `plugin-manager/install-log` chunks into the run, then settles on done / failed / restart; closing mid-run asks the Host to cancel | `inspected.value.status === 'refused'` — the other (default) arm | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1275` | typing `@deepseek-ai/dsh-plugin-manager@0.2.2-rc.5`, which the Host accepts | default of the install entry point; refused arm shows `inputError` with the Host's reason (`manager-store.ts:1278`), a lost answer becomes `unconfirmed` (`manager-store.ts:1307`) |
| `B06` | shipped hidden bundle | the wizard jumps straight to the installed state with no pnpm output at all, and the row is enabled in place | `listed?.availability === 'installation' && listed.optional && listed.listedByDefault === false` and `&& !listed.enabled && listed.error === undefined && listed.readOnlyReason === undefined` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1222` | installing a default-hidden shipped optional bundle by its exact name | the subject carries `bundled: true`, so closing the dialog resets it (`manager-store.ts:783`); enabling afterwards is `enableInstalled` (`manager-store.ts:1478`) |
| `B07` | already installed / shipped | an inline error under the field, no run and no Host call | `listed !== undefined && listed.availability !== 'missing' && catalogSubject === undefined` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1234` | typing the name of an already-installed bundle without a version | reason word is `shipped` for `availability === 'installation'`, `already-installed` otherwise, so a missing-files bundle with a catalog target takes the install path instead |
| `B08` | switch on a missing bundle | clicking the switch opens the install dialog preselected with `selection: true` instead of toggling anything | `enabled && pkg?.availability === 'missing' && pkg.installTarget !== undefined` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:828` | turning on an official bundle whose files were never installed | goes through `openCatalogInstall` (`manager-store.ts:1175`); while a change is pending the switch is disabled by `bundleBusy` (`manager-store.ts:53`, `PluginManagerPage.tsx:413`) |
| `B09` | change applied | the switch flips and the list re-reads with no toast; the control is no longer disabled | `case 'applied':` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1542` | disabling an installed bundle that needs no restart — the card greys out on the next `load()` | default of the switch entry point, inside `switch (result.application)` (`manager-store.ts:1530`); `case 'restart-required':` (`:1536`) leaves a persistent "restart" toast, `case 'overridden':` (`:1539`) an "overridden" toast, `case 'failed':` (`:1531`) throws into `run` and becomes a `failed` notice (`manager-store.ts:1514`). Uninstall goes through the same mapping after its confirm (`manager-store.ts:859`) |
| `B10` | registry recommendation | an eligible mirror is preselected in the dialog's registry picker only when the Host's probe says it answered fastest, and a bundle detail read sends `npmFileSources: ['npmmirror']` to the Host | `registryProbeEnabled: z.boolean().default(true)` and `fastest.value !== mirror` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/index.ts:27` | on a machine where npmmirror answers and npmjs does not, opening Add-plugin shows the mirror already chosen | default (the key's default is on); probe disabled or both requests failing makes `fastest()` return `null` (`index.ts:53`, `:74`), which then also clears the npmmirror file sources (`src/client/detail-store.ts:115`); the choice is only overridden while nothing was remembered or chosen (`manager-store.ts:1025`) |

Excluded, because each is field validation or transient chrome rather than a branch a caller can persist in: an unparseable custom registry URL (`typed !== undefined && !REGISTRY_URL.test(typed)`, `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1241` — reopens the picker with `registryError`), the `status: 'idle'` → `'loading'` skeleton (`manager-store.ts:1116`), the update dialog's `confirm`/`running`/`done` phases (`manager-store.ts:921`, `:953`), and the cancel result arms `cancelled` / `too-late` (`manager-store.ts:1434`, `:1438`).

## Selection paths

```mermaid
flowchart TD
  E1(["user opens Plugins / pluginNavigation.openBundle('pkg')"])
  P1{"ctx.remoteAccess.whenAccess('pluginManager/listBundles', function* () {<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/index.ts:106"}
  X1["no entry, no page, no pluginNavigation"]
  B01["B01 entry registered"]
  E2(["Plugins page renders"])
  P2{"!inventory.ok<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1121"}
  B04["B04 read error: alert + Retry"]
  P3{"inventory.value.managementAvailable !== true<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1125"}
  B03["B03 unavailable screen"]
  B02["B02 installed list renders"]
  E3(["install dialog submit"])
  P4{"listed?.availability === 'installation' && listed.optional && listed.listedByDefault === false<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1222"}
  B06["B06 shipped hidden bundle"]
  P5{"listed !== undefined && listed.availability !== 'missing' && catalogSubject === undefined<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1234"}
  B07["B07 already installed refusal"]
  P6{"inspected.value.status === 'refused'<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1275"}
  Y1["inline inputError (excluded)"]
  B05["B05 install accepted: pnpm wizard"]
  E4(["bundle / row switch"])
  P7{"enabled && pkg?.availability === 'missing' && pkg.installTarget !== undefined<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:828"}
  B08["B08 switch opens install dialog"]
  P8{"case 'applied':<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/manager-store.ts:1542"}
  B09["B09 change applied, no toast"]
  E5(["pluginRegistryProbe.fastest()"])
  P9{"registryProbeEnabled: z.boolean().default(true)<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/index.ts:27"}
  N1["probe disabled / no winner: null"]
  B10["B10 registry recommendation"]
  E1 --> P1
  P1 -- "body runs (default)" --> B01
  P1 -- "withdrawn" --> X1
  B01 --> E2
  E2 --> P2
  P2 -- "ok (default)" --> P3
  P2 -- "failed" --> B04
  P3 -- "true" --> B03
  P3 -- "false (default)" --> B02
  E3 --> P4
  P4 -- "true" --> B06
  P4 -- "false (default)" --> P5
  P5 -- "true" --> B07
  P5 -- "false (default)" --> P6
  P6 -- "true" --> Y1
  P6 -- "other arm (default)" --> B05
  E4 --> P7
  P7 -- "true" --> B08
  P7 -- "false (default)" --> P8
  P8 -- "applied arm" --> B09
  E5 --> P9
  P9 -- "true (default)" --> B10
  P9 -- "false" --> N1
```

## Invariants and traps

- **The whole feature is one access-gated effect.** `ctx.remoteAccess.whenAccess('pluginManager/listBundles', function* () { … })` (`vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/index.ts:106`) wraps every registration; the Host event subscriptions are `yield`ed inside it (`index.ts:117`-`121`) so withdrawal disposes them. Adding a registration outside that generator makes it survive a withdrawn access.
- **`patch` republishes the whole snapshot and drops writes after disposal** (`manager-store.ts:1570`, guard at `:1569`); `load()` returns a resolved promise once `this.disposed` (`manager-store.ts:1066`). A late Host answer that calls `patch` is silently dropped — never a thrown error — so a test that asserts a post-disposal notice asserts the wrong behaviour.
- **Answers are generation-checked.** `const generation = ++this.generation` then `if (generation !== this.generation) return` (`manager-store.ts:1115`, `:1120`, `:1134`): a second `load()` while one is in flight sets `rerun` (`:1069`) and the older answer is discarded, not merged.
- **One action per bus key.** `run()` refuses to start when the key is already busy (`manager-store.ts:1508`) and always re-reads afterwards (`:1518`); the switches stay disabled through `bundleBusy` (`manager-store.ts:53`, `PluginManagerPage.tsx:413`). Removing that guard lets a double click send two Host mutations.
- **A row switch is locked without a live entry or by the Host's refusal** — `const locked = row.readOnlyReason !== undefined \|\| row.entryId === undefined` (`PluginManagerPage.tsx:237`); the switch renders `disabled={busy || locked}` (`:242`) and the reason is the tooltip. Same shape for the bundle switch at `PluginManagerPage.tsx:413`, whose exception is the `availability === 'missing'` + `installTarget` case that opens the dialog instead.
- **The manual refresh spinner has a 400 ms floor** so a fast read does not flash it: `REFRESH_SPINNER_MIN_MS` (`manager-store.ts:157`) is awaited in `refresh()` (`:1096`) and only then settled (`:1103`); a failed refresh with cached cards becomes `ready` + a toast rather than `failed`.
- **The install answer and the install log travel on separate transports**, so a settled dialog keeps a late run chunk with the outcome's exit code (`manager-store.ts:1034`-`1038`); dropping that would erase the pnpm output shown in the details fold.
- **The page names no configurable plugin.** Configuration arrives only through the ledgers it declares — `plugins.item`, `plugins.bundle.config`, `plugins.row.config` (`src/client/config-ledger.ts:40`, `:47`-`77`) — and the page offers a row's config page only for a key the ledger holds (`PluginManagerPage.tsx:1641`-`1643`). A new configurable plugin must register under one of those slot names, never be special-cased in the page.
- **Slot children are declared, not assumed.** The `main` registration declares exactly the nine names the page renders (`src/client/index.ts:138`-`148`); rendering an undeclared slot fails at load. The contract types live in `src/client/slot-contract.ts:135`-`185`.
- **Every string is locale-owned.** Dictionaries are registered under `NS = 'pluginManager'` (`src/client/index.ts:80`, `:95`) and resolved at render time through the `t` seat (`index.ts:96`, `:105`); `sanitizeInstallInput` exists so analytics never ships a raw URL, git address or local path (`src/client/sanitize-install-input.ts:8`-`12`).

## Verify

```
pnpm run test:gui      # vitest run packages/client packages/host (root package.json:87)
pnpm run typecheck     # tsx scripts/build.ts --scope typecheck (root package.json:54)
```

The unit's suites: `tests/manager-store.client.spec.ts` (controller, install/update/version paths), `tests/components.client.spec.tsx` (rendered page, slots, copy), `tests/browser-plugin.client.spec.tsx` (registrations through a driven runtime), `tests/detail-store.client.spec.ts`, `tests/config-ledger.client.spec.ts`, `tests/header-scroll.client.spec.ts`, `tests/sanitize-install-input.client.spec.ts`, `tests/touch-styles.client.spec.ts`, `tests/registry-probe.host.spec.ts`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/index.ts` (Host face, the registry probe) and `src/client/` (browser face) are two compiler faces of the same package, not separate units; `tests/` and `locale/` own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-plugin-manager`
<!-- study:end -->
