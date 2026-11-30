# @deepseek-ai/dsh-client-ui-settings-plugin-inventory

<!-- study:begin -->
## Scope

The **Plugin list** tab in the Web Plugins settings: a read-only projection of the Host's Cordis Loader inventory into a localized, searchable card list. It contributes one tab (`id: 'all'`, `order: 10`) to `settings.plugins.tab`, fetches the snapshot lazily through the generated Remote face `ctx.remote.pluginInventory.list()` on first selection, and renders it as two groups — session plugins composed by the selected agent preset (open by default) and the global plane (folded) — with enablement tags, root-fiber phase dots, per-card disclosure, and its own loading, empty, no-match, failure and retry states. It writes nothing: no setting, no composition file, no Remote mutation. The package's host half (`src/index.ts`) is an empty `apply()`; all behaviour is the browser half under `src/client/`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin body `apply` | Loader activates `@deepseek-ai/dsh-client-ui-settings-plugin-inventory/client`; `inject = ['slots', 'locale', 'remote', 'remote.pluginInventory', 'modules']` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:33` |
| Settings tab contribution | Settings → Plugins → **Plugin list** (id `all`, `order: 10`, label from `settings.pluginInventory`) | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:56` |
| Injected `list` (Remote read) | called on first tab mount and on every **Retry** | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:37` |
| Rendered `PluginInventorySettingsTab` | React render inside the `settings.plugins.tab` slot | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:252` |
| Host plugin body `apply` | Loader activates the package root `.` export — no host-side behaviour | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/index.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | tab contributed | the tab appears in Plugins settings with localized label `t('tab')` (en: "Plugin list"); absent until the parent declares `settings.plugins.tab`, gone when the declaration collapses or the fiber disposes | `ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:56` | open Settings → Plugins: tab `all` renders beside the section's own tabs at `order: 10` | default of the slot entry point; `ctx.slots.inject` is what makes a bare `slots.register` unnecessary |
| `B02` | Remote read rejected | the injected `list()` throws, so the view flips to `{ status: 'error' }`; the composed message (`pluginInventory.list failed: {code}: {message}`) is discarded and never reaches the DOM | `if (!result.ok) {` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:39` | Host answers `{ ok: false, error: { code: 'unavailable', message: '…' } }` | code/message are a debugging aid only; the user sees `t('error')` |
| `B03` | loading skeleton | grid of 4 skeleton cards (`SKELETON_CARDS`), wrapper `aria-busy="true"`, visually-hidden `t('loading')` announced via `role="status"` | `state.status === 'loading'` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:443` | first mount, before the `list()` promise settles | default initial state (`useState<ViewState>({ status: 'loading' })`, `…:264`); also the state Retry resets to |
| `B04` | error + retry | error marker with `StateDot state="error"` and `role="alert"` plus a Retry button; no transport detail shown | `state.status === 'error'` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:454` | `list()` rejects once (see `B02`); the tab shows "Plugins are temporarily unavailable." and **Retry** | Retry sets `loading` and bumps `request` together (`…:321-324`), re-running the fetch effect |
| `B05` | ready catalog | search field, preset group and global group render once a snapshot exists; the whole page is `<div aria-busy="false">` | `snapshot !== undefined` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:462` | Remote returns a snapshot with 12 global entries and 2 presets | the success default; every `B06`–`B14` decision lives under this arm |
| `B06` | empty inventory | a single `t('empty')` line where the catalog would be; no search field, no groups | `entries.length === 0 && presets.length === 0` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:475` | snapshot `{ entries: [], agentPresets: [] }` | mutually exclusive with `B08` because `B08` requires `searching` |
| `B07` | search filter | empty query keeps every row in both groups; any non-empty query hides all rows whose `moduleName`, `entryId`, localized title or description do not contain it (both sides `toLocaleLowerCase`) | `if (normalizedQuery.length === 0) return true` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:104` | typing `cordis` narrows both groups to modules whose specifier contains "cordis" | default is "match everything"; the query is trimmed once at `…:275` |
| `B08` | no-match message | `t('emptySearch')` replaces the lists; the preset and global section headers stay | `searching && globalCount === 0 && selectedRows.length === 0 && otherPresetMatches.length === 0` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:318` | search `zzz` against a loaded snapshot | requires `searching` (`…:276`); never fires on an unfiltered tab |
| `B09` | group fold state | session plugin group starts expanded and the global group starts collapsed; while a search is active both stay expanded and their toggles write only the post-search state | `searching \|\| (presetOpen ?? true)` and `searching \|\| (globalOpen ?? false)` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:316` | fresh mount: preset rows visible, global rows hidden behind one click on "Global plugins" | precedence: `searching` wins over both stored toggles; toggles are `…:486` and `…:558` |
| `B10` | preset selection | the switcher shows the chosen preset roster, or the roster marked `isDefault` (else the first preset) when nothing was picked; a chosen id that left the roster falls back the same way | `presets.find(preset => preset.id === chosenPreset) ?? fallbackPreset(presets)` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:279` | open the tab: the `isDefault` preset's rows render and its label is suffixed `t('presetOptionDefault')` | `fallbackPreset` = `presets.find(preset => preset.isDefault) ?? presets[0]` (`…:111-113`); selecting a preset writes no setting |
| `B11` | failed entry | failed entries render before regular ones in the global list and carry the danger tag `t('failedTag')`; their dot is suppressed | `entry.fiberPhase === 'failed'` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:299` | one plugin whose fiber failed: it is the first global card, tagged "Failed" | partition happens before filtering (`…:296-301` and `…:305-307`), so it survives a search that matches it |
| `B12` | preset-provided marking | a globally disabled entry whose module is enabled by at least one preset shows the info tag `t('presetEnabledTag')` and details naming the presets, instead of the plain disabled tag | `providers !== undefined` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:386` | entry `enabled: false` for a module some preset row has `enabled: true` | derived client-side at `…:570` (`entry.enabled ? undefined : enabledIn.get(entry.moduleName)`); `enabledIn` counts only `row.enabled !== true → continue` (`…:286`), so conditional rows do not claim provision |
| `B13` | enablement tag gate | a plainly enabled row carries no tag at all; disabled / conditional / preset / failed rows carry a tone-coded `Tag` (neutral / warning / info / danger) | `kind === 'enabled' ? null : <Tag tone={TAG_TONES[kind]}>{label}</Tag>` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:248` | enabled plugin row: title, trailing phase dot only, no tag; disabled row: same card plus a neutral "Disabled" tag | `failed` outranks `preset`, which outranks enablement (`…:386`); tones at `…:239-244` |
| `B14` | client-sync failures | a `role="alert"` block lists `failure.id: failure.message` per current-page sync failure with a **Retry this page** button; that button is disabled while a sync is already running and calls `modules.entries.retry()` | `clientSync.failures.length === 0 ? null : (` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:434` | a module chunk 404s on this page: banner lists it above whichever view state is showing | independent of `B03`/`B04` — it renders alongside them and does not change Host enablement (`index.ts:53`); button disabled at `…:440`, retry rejection is only logged (`index.ts:53`) |
| `B15` | global group hidden | when the snapshot carries presets but zero global entries the whole global section (header and subtitle included) is not rendered; a matching-but-empty global plane keeps the header and shows no list | `entries.length > 0` | `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:550` | snapshot with 3 presets and `entries: []` → only the session-plugin group | the header stays but the list does not when `globalCount === 0` (`…:565`) |

Excluded on purpose, because they are display transforms rather than decisions a caller can branch on: `moduleShortName` prefix stripping (`…:70-76`), the collapsed entry-id chip `idAddsToTitle` (`…:84-86`), the card accessible-name composition `cardLabel` (`…:89-91`), the metadata-error note (`…:174`), the other-preset match hint and jump buttons (`…:530-544`), and the broken-preset reason alert (`…:522-524`). The phase dot is an invariant, recorded below.

## Selection paths

Lifecycle: contribution, fetch and view state.

```mermaid
flowchart TD
  E1(["Settings -> Plugins tab rendered"])
  P0{"ctx.slots.inject('settings.plugins.tab'<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:56"}
  B01["B01 tab contributed (id all, order 10)"]
  P0b{"if (!result.ok) {<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:39"}
  B02["B02 Remote read rejected, message dropped"]
  P3{"snapshot !== undefined<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:462"}
  B03["B03 loading skeleton"]
  B04["B04 error + retry"]
  B05["B05 ready catalog"]
  P13{"entries.length > 0<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:550"}
  B15["B15 global group hidden"]
  E2(["tab body rendered / Retry pressed"])
  E3(["ready view: search and groups"])
  E1 --> P0
  P0 -- "declaration present" --> B01
  P0 -- "not yet declared: contribution stays pending" --> P0
  B01 --> E2
  E2 --> P0b
  P0b -- "list rejects" --> B02
  B02 --> B04
  P0b -- "list resolves" --> P3
  P3 -- "no: promise not settled" --> B03
  P3 -- "yes" --> B05
  B03 -. "promise settles" .-> P3
  B04 -. "Retry: setState loading + setRequest + 1" .-> E2
  B05 --> P13
  P13 -- "no" --> B15
  P13 -- "yes" --> E3
```

Ready view: search, groups and row tags.

```mermaid
flowchart TD
  E3(["ready catalog"])
  P12{"clientSync.failures.length === 0 ? null<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:434"}
  B14["B14 client-sync failures banner"]
  P4{"entries.length === 0 && presets.length === 0<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:475"}
  B06["B06 empty inventory"]
  P5{"if (normalizedQuery.length === 0) return true<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:104"}
  B07["B07 search filter"]
  P6{"searching && globalCount === 0 && selectedRows.length === 0 && otherPresetMatches.length === 0<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:318"}
  B08["B08 no-match message"]
  P7{"searching || (presetOpen ?? true)<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:316"}
  B09["B09 group fold state"]
  P8{"presets.find(preset => preset.id === chosenPreset) ?? fallbackPreset(presets)<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:279"}
  B10["B10 preset fallback selection"]
  P9{"entry.fiberPhase === 'failed'<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:299"}
  B11["B11 failed entry first + danger tag"]
  P10{"providers !== undefined<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:386"}
  B12["B12 preset-provided marking"]
  P11{"kind === 'enabled' ? null<br/>vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:248"}
  B13["B13 no tag when enabled, tone-coded otherwise"]
  E3 --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> P12
  P12 -- "failures present" --> B14
  P12 -- "no failures" --> P5
  P5 -- "empty query: all rows kept" --> P6
  P5 -- "non-empty: filter both groups" --> B07
  B07 --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P7
  P7 -- "searching: both groups expanded" --> B09
  P7 -- "no search: preset open, global folded" --> B09
  B09 --> P8
  P8 -- "found or fallback" --> B10
  B10 --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "yes" --> B12
  P10 -- "no" --> P11
  P11 -- "yes" --> B13
  P11 -- "no: disabled / conditional" --> B13
```

## Invariants and traps

- **Registration is a declaration-gated effect.** The tab goes through `ctx.slots.inject('settings.plugins.tab', …)` rather than `slots.register`; rendering an undeclared slot fails at load, and swapping the factory for a direct register breaks late declaration, redeclaration and teardown — enforced at `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:56`.
- **Dictionaries are an effect, not a module side effect.** `ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt })` runs inside `ctx.effect`, so teardown/HMR removes the namespace; the tab declares `locale: NS` and `label: () => t('tab')`, so a language switch re-renders the chrome — enforced at `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:34`.
- **Every product string is dictionary-owned.** Components only call `t(...)` or `resolveText(...)`; the key union is derived from the `zh` dictionary (`PluginInventoryLocaleKey = keyof typeof zh`) — enforced at `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/locales.ts:4` and `…:43-44`.
- **Retry must reset the view in the same gesture.** The fetch effect depends on `[list, request]`; `retry` sets `{ status: 'loading' }` *and* increments `request`. Dropping either half leaves the error/skeleton on screen — enforced at `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:266-273` and `…:321-324`.
- **`list` is created once in `apply`.** The effect's other dependency is the inject-face function, so recreating `list` per render would refetch on every render; keep it closed over `ctx` — `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/index.ts:37-43`.
- **One snapshot per mount or retry.** There is no Loader subscription, no polling and no refetch-on-reconnect: `state` is written only by that effect, so a Loader change made while the tab is open is invisible until the tab remounts — not enforced, by design (README "Known Limitations").
- **Disclosure keys are scope- and index-qualified.** Preset rows key on `preset:${preset.id}:${String(index)}` (`…:331`) and global rows on `global:${entry.entryId}` (`…:380`); because the preset key embeds the row *index*, switching presets can expand a different module that happens to sit at the same index. `expanded` stores exactly one key, so at most one card is open tab-wide (`…:259`, `…:325-327`).
- **Phase dot only marks live phases.** `showsPhaseDot` admits `pending`, `loading`, `unloading` (idle / ongoing / ongoing); `active` and `failed` must never gain a dot, and the dot is also gated on enablement at the call sites (`row.enabled === true && showsPhaseDot(row.fiberPhase)` `…:353`, `entry.enabled && showsPhaseDot(entry.fiberPhase)` `…:402`) — `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:221-223`.
- **The failed partition precedes filtering.** Failed entries are collected into their own array before the query is applied, then rendered first; filtering them inline would reorder the list under a search — `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:296-307` and `…:567-571`.
- **Preset-provided is derived, never Host-asserted.** It requires `entry.enabled === false` **and** a preset row with `row.enabled === true`; a conditional (`true`-absent) preset row must not claim provision — `vendor/dsh-harness/packages/client/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx:286-292`.
- **The client-sync banner is orthogonal to the Host view state.** It renders above the loading skeleton and the error alert alike, and its Retry reapplies only the latest client graph (`modules.entries.retry()`), never the Host composition; failures are listed by `id` and `message` verbatim (`…:439`).

## Verify

Not executed during this study (read-only snapshot). Cheapest first:

```
pnpm vitest run packages/client/ui-settings-plugin-inventory/tests/components.client.spec.tsx
pnpm vitest run packages/client/ui-settings-plugin-inventory/tests
pnpm --filter @deepseek-ai/dsh-client-ui-settings-plugin-inventory bundle
pnpm run test:gui
```

The component specs render with a driven fixture runtime and assert user-visible behaviour (`tests/components.client.spec.tsx`, `tests/browser-plugin.client.spec.tsx`, `tests/touch-styles.client.spec.ts`); `bundle` is `tsdown` from `package.json:42`. A live probe needs `lib/client.js` rebuilt — the registry serves the bundle, not sources.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The Host-side projection it renders lives outside the unit in `packages/host/plugin-inventory`, and the Remote face in `packages/api/remotes`; both are separate units, reached only through `ctx.remote.pluginInventory.list()`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-plugin-inventory`
<!-- study:end -->
