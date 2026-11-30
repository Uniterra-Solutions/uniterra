# ui-settings-plugins

<!-- study:begin -->
## Scope

This package owns the **Built-in plugins** page in the dsh web client's Settings: one navigation entry, the tab chrome above it, and nothing inside the tabs. Every page shown here is a contribution another plugin registers into `settings.plugins.tab`; the package ships no tab of its own, so on its own it renders its empty line. The Host half is an empty `apply` whose only job is to keep a Loader row so the client module system serves the browser half.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported `apply` (Host half) | `import { apply } from '@deepseek-ai/dsh-client-ui-settings-plugins'`; row in the host `cordis.yml` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/index.ts:11` |
| exported `apply` + `inject` (browser half) | `import { apply, inject } from '@deepseek-ai/dsh-client-ui-settings-plugins/client'`; module-graph row via `dsh.client` (`vendor/dsh-harness/packages/client/ui-settings-plugins/package.json:29`), waits on services `['slots', 'locale']` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:35` |
| slot contribution `settings.plugins.tab` | feature plugin calls `ctx.slots.register({ name: 'settings.plugins.tab', id, order, label }, Component)` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:83` |
| rendered section `settings.section` / `id: 'plugins'` | user opens Settings → Built-in plugins; a host-side `renderSlot('settings.section', ...)` reaches `PluginsSettingsSection` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:76` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host half inert | loading the package on the Host changes nothing; the Loader row exists only so the browser half is served | whole body: `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/index.ts:11` | any `cordis.yml` row naming `@deepseek-ai/dsh-client-ui-settings-plugins` | default, and the only path of this entry point |
| `B02` | Settings nav entry | a Settings row labelled by the locale appears with `id: 'plugins'`, `order: 15`, and declares the `settings.plugins.tab` child slot; it appears immediately or when the parent declaration arrives later, and disappears with the fiber | `ctx.slots.inject('settings.section', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:76` | open Settings: Built-in plugins sits after the earlier `order` rows | default path; deferred registration and teardown covered by `tests/apply.client.spec.ts:78` and `tests/apply.client.spec.ts:87` |
| `B03` | tab rows cached | `getSnapshot` returns the same array reference until the tab ledger version or the locale revision moves, so the section re-renders only on a real tab or language change | `version !== tabsVersion \|\| revision !== tabsRevision` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:48` | register a tab → new rows; switch language → same rows rebuilt with new labels | cross: `ctx.slots` ledger version, `ctx.locale.getSnapshot().revision`; cache-hit arm returns `tabs` (`:60`); `tests/apply.client.spec.ts:65` |
| `B04` | default order 0 | a contribution with no `order` sorts as 0, after negative orders and before positive ones | `entry.options.order ?? 0` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:55` | `{ name: 'settings.plugins.tab', id: 'plain' }` lands after `{ id: 'first', order: -1 }` | sort at `:58`; label fallback `resolveSlotLabel(entry.options.label) ?? ''` (`:56`) |
| `B05` | empty section | heading and intro render, then the `empty` line; no `role="tablist"` and no panel | `rows.length === 0` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:57` | a composition contributing no tab (`tests/section.client.spec.tsx:26`) | arm 1 of the ternary at `:57` |
| `B06` | lone tab as the page | no tab strip; the single contribution renders directly in the panel | `single !== undefined` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:57` | shipped default: only `ui-settings-plugin-inventory` registered | arm 2; `single` is `rows.length === 1 ? rows[0] : undefined` (`:40`) |
| `B07` | multi-tab chrome | a `role="tablist"` strip with one `role="tab"` button per row, each controlling its own `role="tabpanel"` | `single !== undefined` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:57` | two contributions, `configurable` and `all` (`tests/section.client.spec.tsx:33`) | arm 3, taken when the arm-2 test is false, i.e. the branch after `) : (` (`:59`) |
| `B08` | first tab selected by default | with no click yet, the lowest-`order` tab is `aria-selected="true"` and its panel is the visible one | `rows.find(row => row.id === activeId)?.id ?? rows[0]?.id` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:39` | rows `configurable`(0), `all`(10): first paint selects `configurable` (`tests/section.client.spec.tsx:42`) | default path of the rendered section; a withdrawn active tab also falls back to `rows[0]` |
| `B09` | mount on first selection, then keep | a tab's slot is not rendered until first selected; after that it stays mounted and hidden so drafts, disclosure and search survive switching | `row.id === active \|\| visitedIds.has(row.id)` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:99` | click `all`, then `configurable`: the `all` panel stays in the DOM with `hidden={!selected}` (`:109`) | `visitedIds` only grows (`:47`); unvisited panels are absent from the DOM, not merely hidden |
| `B10` | roving tabindex | only the selected tab is reachable with Tab; the rest are `tabindex="-1"` | `tabIndex={selected ? 0 : -1}` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:75` | the second tab's button reports `tabindex="-1"` (`tests/section.client.spec.tsx:73`) | pairs with the key handlers below; `aria-selected`/`data-active` use the same `selected` predicate (`:72`, `:74`) |
| `B11` | arrow keys wrap | ArrowRight/ArrowLeft move selection and focus, wrapping at both ends | `case 'ArrowRight': nextIndex = (index + 1) % rows.length; break` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:80` | ArrowRight on the last tab selects the first (`tests/section.client.spec.tsx:82`) | ArrowLeft at `:81`; `event.preventDefault()` then `nextTab.focus()` (`:86`, `:90`) |
| `B12` | Home / End jump | Home selects and focuses the first tab, End the last | `case 'Home': nextIndex = 0; break` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:82` | End from the first tab focuses `diagnostics` (`tests/section.client.spec.tsx:80`) | `case 'End': nextIndex = rows.length - 1; break` (`:83`) |
| `B13` | other keys ignored | the keydown returns without `preventDefault`; selection and focus do not move | `default: return` | `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:84` | Escape on the selected tab leaves it selected and focused (`tests/section.client.spec.tsx:89`) | no typeahead and no Up/Down handling; every unrecognised key lands here |

Excluded, because nothing observable differs: `entry.options.id ?? ''` (a list-slot registration always carries `id`; the fallback is `/* v8 ignore */`-marked at `src/client/index.ts:54`), `const selected = row.id === active` (feeds `aria-selected`/`data-active`/`tabIndex`, rows above), `if (active === undefined) return` (`src/client/PluginsSettingsSection.tsx:46`, only skips a `visitedIds` write), and the `useEffect` that records the active tab (`:45`–`:51`, its effect is B09).

## Selection paths

```mermaid
flowchart TD
  E1(["host apply()<br/>vendor/dsh-harness/packages/client/ui-settings-plugins/src/index.ts:11"]) --> B01["B01 host half inert"]
  E2(["./client apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:35"]) --> P1{"ctx.slots.inject('settings.section'<br/>src/client/index.ts:76"}
  P1 -- "declared now, or later" --> B02["B02 Settings nav entry 'plugins' order 15"]
  B02 --> P2{"version !== tabsVersion || revision !== tabsRevision<br/>src/client/index.ts:48"}
  P2 -- "changed" --> B03["B03 tab rows rebuilt, else cached reference"]
  B03 --> P3{"entry.options.order ?? 0<br/>src/client/index.ts:55"}
  P3 -- "order set or defaulted" --> B04["B04 tabs sorted by order; missing = 0"]
  B04 --> E3(["PluginsSettingsSection render<br/>src/client/PluginsSettingsSection.tsx:33"])
  E3 --> P4{"rows.length === 0<br/>src/client/PluginsSettingsSection.tsx:57"}
  P4 -- "arm 1" --> B05["B05 empty line, no tablist"]
  P4 -- "not 0" --> P5{"single !== undefined<br/>src/client/PluginsSettingsSection.tsx:57"}
  P5 -- "arm 2, true" --> B06["B06 lone tab renders as the page"]
  P5 -- "arm 3, false" --> B07["B07 tablist plus tab buttons"]
  P5 -- "arm 3, false" --> P6{"rows.find(row => row.id === activeId)?.id ?? rows[0]?.id<br/>src/client/PluginsSettingsSection.tsx:39"}
  P6 --> B08["B08 first row selected by default"]
  B07 --> P7{"selected ? 0 : -1<br/>src/client/PluginsSettingsSection.tsx:75"}
  P7 --> B10["B10 roving tabindex"]
  B10 --> P8{"case 'ArrowRight'<br/>src/client/PluginsSettingsSection.tsx:80"}
  P8 --> B11["B11 arrows move and wrap"]
  B11 --> P9{"case 'Home'<br/>src/client/PluginsSettingsSection.tsx:82"}
  P9 --> B12["B12 Home and End jump"]
  B12 --> P10{"default: return<br/>src/client/PluginsSettingsSection.tsx:84"}
  P10 --> B13["B13 unrecognised key ignored"]
  B08 --> P11{"row.id === active || visitedIds.has(row.id)<br/>src/client/PluginsSettingsSection.tsx:99"}
  B13 --> P11
  P11 --> B09["B09 mount on first selection, then kept mounted"]
```

## Invariants and traps

- **Registration is an effect.** The section is installed through `ctx.slots.inject('settings.section', ...)`, so disposing the plugin fiber removes the nav row and any redeclaration re-runs it — enforced at `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:76`; proved by `tests/apply.client.spec.ts:87`.
- **No tab of its own.** The section declares the child slot but registers nothing into it, so the page is empty until a feature plugin contributes — `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:83`, asserted at `tests/apply.client.spec.ts:53`.
- **`getSnapshot` must return a stable reference.** The version/revision memo at `vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/index.ts:48` is what keeps `useTabs` from looping and what keeps the array identity across renders (`tests/apply.client.spec.ts:65`). Removing the memo is not a performance change; it is a re-render and subscription bug.
- **Labels are locale thunks, never resolved strings.** `label: () => t('nav')` (`src/client/index.ts:80`) is resolved by `resolveSlotLabel` at read time (`:56`), and the projection re-runs on the locale revision (`:47`). Storing a resolved string freezes the nav label in the language it was first read in.
- **One ordered source for the row set.** Sort happens inside the memo (`src/client/index.ts:58`); sorting at render instead would reorder on every pass and break the snapshot identity of B03.
- **A mounted tab is never unmounted.** `visitedIds` only grows (`src/client/PluginsSettingsSection.tsx:47`); clearing it discards the tab's drafts and search, which is the stated reason the panel list filters rather than slices (`:99`).
- **`activeId` may name a withdrawn tab.** The `rows.find(...) ?? rows[0]?.id` fallback (`:39`) silently re-selects the first tab rather than showing a blank panel; anything relying on "the user is on tab X" must read the resolved `active`, not `activeId`.
- **Focus depends on ref order.** `tabRefs.current[nextIndex]` (`vendor/dsh-harness/packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx:88`) is filled in map order by the `ref` callback (`:67`) and cast to `HTMLButtonElement`; inserting a non-button child into the tab row would throw at `nextTab.focus()` (`:90`); not enforced.
- **`visitedIds` growth is bounded by the tab ledger size (number of contributions), not by any limit** — not enforced, and harmless today because the count is deployment-bounded.

## Verify

```
pnpm --filter @deepseek-ai/dsh-client-ui-settings-plugins bundle
pnpm vitest run packages/client/ui-settings-plugins
pnpm run test:gui
```

The vendored tree this file was written against is read-only; the commands above run in the upstream checkout, not here.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The two sources `src/index.ts` (Host face) and `src/client/` (browser face) are compiler faces of the same package, not separate units.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-plugins`
<!-- study:end -->
