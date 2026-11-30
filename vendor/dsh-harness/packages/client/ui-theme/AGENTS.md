# ui-theme (`@deepseek-ai/dsh-client-ui-theme`)

<!-- study:begin -->
## Scope

This package owns what the GUI looks like before and after plugins load: it supplies the Host index injections that paint the canvas and set the palette selector and font variables before first paint, the global `--dsw-*` / `--dsh-*` token stylesheets, the icon sprite, and the `ctx.theme` service that holds the persisted preference (`light` / `dark` / `system`), three font-size roles, three font-family roles, registered third-party themes with alias-token overrides, and stacked per-source override layers. A caller gets: a `theme/change` event with an immutable snapshot on every accepted change, a durable write through the `ui-theme` settings section for built-in preferences and font values, a pre-plugin palette that already matches the stored preference, and the Appearance plus Font settings rows inside `settings.general.item`. It never touches the palette itself: ui-layout's presenter consumes `getTheme().active`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis Host plugin | profile row `@deepseek-ai/dsh-client-ui-theme` (`main: lib/index.js`) → `apply(ctx, config)` | `vendor/dsh-harness/packages/client/ui-theme/src/index.ts:52` |
| index-inject listener | `ctx.on('webserver/index-inject', table => …)` fires on every Host index render | `vendor/dsh-harness/packages/client/ui-theme/src/index.ts:54` |
| boot rows (exported fn) | `bootThemeInjections(preference?, fontSizes?, fontFamilies?)` → `IndexInjection[]` (style, then body script) | `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:55` |
| Client plugin | package `./client` export, `dsh.client.immediately: true` → `apply(ctx)` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:604` |
| `ctx.theme` service | `getTheme()`, `setTheme(id)`, `setFontSize(role, px)`, `setFontFamily(role, value)`, `register(def)`, `overrideTokens(source, tokens)`, `exportInspectTokens()` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:181` |
| `theme/change` event | `ctx.on('theme/change', snapshot => …)`, payload `ThemeSnapshot` with `revision` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:144` |
| Settings slot row | `ctx.slots.register({ name: 'settings.general.item', id: 'appearance', order: 10 }, AppearanceRow)` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:630` |
| Settings slot row | `ctx.slots.register({ name: 'settings.general.item', id: 'font-size', order: 11 }, FontSettingsGroup)` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:639` |
| Host config | `Config.preference` / `fontSize` / `codeFontSize` / `terminalFontSize` / `textFontFamily` / `codeFontFamily` / `terminalFontFamily`, all `.volatile()` | `vendor/dsh-harness/packages/client/ui-theme/src/index.ts:38` |
| Exported settings helpers | `isThemePreference`, `isFontSize`, `normalizeFontFamily`, `fontSizeSchema`, `sectionFontSizes`, `ThemeSettingsSchema`, `DEFAULT_PREFERENCE`, `FONT_SIZE_SPECS` | `vendor/dsh-harness/packages/client/ui-theme/src/theme-settings.ts:176` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | boot light palette | head style fixes `color-scheme:light` and a `#fff` canvas before any script runs | `preference === 'light'` + `Config.preference` default `DEFAULT_PREFERENCE` = `'system'` (`vendor/dsh-harness/packages/client/ui-theme/src/theme-settings.ts:21`) | `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:22` | settings document holds `preference: "light"` | |
| `B02` | boot dark palette | head style fixes `color-scheme:dark` and a `#151517` canvas | `preference === 'dark'` | `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:23` | `preference: "dark"` | |
| `B03` | boot system palette | head style emits the light sheet plus an `@media(prefers-color-scheme:dark)` dark sheet, so first paint follows the OS | fallthrough `return` at `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:24`; boot default `DEFAULT_PREFERENCE` = `'system'` (`vendor/dsh-harness/packages/client/ui-theme/src/theme-settings.ts:21`) | `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:24` | user-settings document with no `ui-theme` section | default of the Host entry |
| `B04` | boot dark attribute | `body[data-ds-dark-theme]` present when resolved dark, absent otherwise; `html[data-ds-theme-source]` is always the preference | `preference === 'dark' \|\| systemDark`, where `systemDark` is `preference === 'system'` and `matchMedia('(prefers-color-scheme: dark)').matches` (`vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:37-39`) | `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:40` | `preference: "system"` on a dark OS | the selector ui-layout's presenter switches on |
| `B05` | empty font list keeps built-in stack | body script writes `--dsh-font-family-<role>` only for a non-empty normalized list; unset roles fall back to the stylesheet stack | `list === ''` | `vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:33` | `textFontFamily: ""` (the default) | |
| `B06` | bootstrap preference from first paint | `ThemeRuntime` starts from the boot attribute so the Appearance cube matches first paint; missing or invalid attribute starts at `system` | `isThemePreference(preference) ? preference : DEFAULT_PREFERENCE` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:447` | index rendered without the boot script | default of the Client entry; `cross: boot-theme` |
| `B07` | unknown theme id rejected | `setTheme` throws `theme "<id>" is not registered`; snapshot unchanged, no `theme/change` | `id !== 'system' && !this.themes.some(t => t.id === id)` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:259` | `ctx.theme.setTheme('solarized')` with nothing registered | |
| `B08` | persistence follows the id family | built-in ids (`light`/`dark`/`system`) are written to the `ui-theme` settings document; a registered custom theme id is applied and emitted but never persisted, so it is lost on reload | `isThemePreference(id)` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:264` | `setTheme('dark')` survives reload; `setTheme('acme')` reverts to the stored built-in after reload | `cross: settings` |
| `B09` | `system` is not a theme id | `register({ id: 'system' })` throws before any registry or snapshot change | `definition.id === 'system'` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:355` | third-party plugin registering `'system'` | |
| `B10` | duplicate id rejected | a second `register` with an occupied id throws; built-in `light`/`dark` count as occupants | `this.themes.some(t => t.id === definition.id)` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:356` | plugin re-registering `'dark'` on HMR reload | |
| `B11` | disposer resets an active custom theme | disposing the theme backing the current preference sets preference back to `system` and emits `theme/change` with `active` = resolved built-in | `this.preference === definition.id` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:365` | theme plugin unloaded while its theme is selected | palette flips back at teardown; made for HMR |
| `B12` | bare-string override rejected | `overrideTokens` throws a `TypeError` naming token and source; no layer is stacked | `typeof value === 'string'` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:496` | `overrideTokens('acme', { '--dsw-alias-brand-primary': '#f00' })` | |
| `B13` | incomplete mode pair rejected | throws `TypeError` unless `light` and `dark` are both strings; no layer is stacked | `typeof value !== 'object' \|\| value === null` (plus the `light`/`dark` string checks at `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:503-504`) | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:502` | `overrideTokens('acme', { '--dsw-alias-brand-primary': { light: '#f00' } })` | |
| `B14` | `system` resolves through the OS scheme | `snapshot.active.id` is `dark` or `light` per `prefers-color-scheme`, and the snapshot re-publishes when the OS flips while the preference is `system` | `this.media?.matches === true ? 'dark' : 'light'` | `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:401` | `preference: "system"` on a dark OS → `active.id === 'dark'` | environment; no `matchMedia` (node) → `light` |
| `B15` | font settings region collapsed | code/terminal size rows and all three font-family rows stay out of the DOM until the disclosure button is pressed; every mount starts closed | `open` (initial `useState(false)` at `vendor/dsh-harness/packages/client/ui-theme/src/client/FontSettingsGroup.tsx:35`) | `vendor/dsh-harness/packages/client/ui-theme/src/client/FontSettingsGroup.tsx:46` | open Settings → General: only the text font-size row renders | default of the slot entry; the region is also where `maxLength={200}` font fields live |

## Selection paths

```mermaid
flowchart TD
  E1(["Host apply — @deepseek-ai/dsh-client-ui-theme<br/>vendor/dsh-harness/packages/client/ui-theme/src/index.ts:52"])
  E2(["webserver/index-inject, prepended<br/>vendor/dsh-harness/packages/client/ui-theme/src/index.ts:54"])
  E3(["bootThemeInjections()<br/>vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:55"])
  P1{"`preference === 'light'`<br/>vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:22"}
  B01["B01 boot light palette"]
  P2{"`preference === 'dark'`<br/>vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:23"}
  B02["B02 boot dark palette"]
  B03["B03 boot system palette (default)"]
  P3{"`preference === 'dark' || systemDark`<br/>vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:40"}
  B04["B04 boot dark attribute"]
  P4{"`list === ''`<br/>vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:33"}
  B05["B05 empty font list keeps built-in stack"]
  E4(["Client apply — ./client export<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:604"])
  P6{"`isThemePreference(preference) ? preference : DEFAULT_PREFERENCE`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:447"}
  B06["B06 bootstrap preference from first paint (default)"]
  E5(["ctx.theme ThemeRuntime<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:181"])
  P7{"`id !== 'system' && !this.themes.some(t => t.id === id)`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:259"}
  B07["B07 unknown theme id rejected"]
  P8{"`isThemePreference(id)`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:264"}
  B08["B08 persistence follows the id family"]
  P9{"`definition.id === 'system'`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:355"}
  B09["B09 system is not a theme id"]
  P10{"`this.themes.some(t => t.id === definition.id)`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:356"}
  B10["B10 duplicate id rejected"]
  ACC(["accepted — theme appended, theme/change<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:360"])
  P11{"`this.preference === definition.id`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:365"}
  B11["B11 disposer resets an active custom theme"]
  P12{"`typeof value === 'string'`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:496"}
  B12["B12 bare-string override rejected"]
  P13{"`typeof value !== 'object' || value === null`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:502"}
  B13["B13 incomplete mode pair rejected"]
  P14{"`this.media?.matches === true ? 'dark' : 'light'`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:401"}
  B14["B14 system resolves through the OS scheme"]
  E6(["settings.general.item rows (order 10, 11)<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:630"])
  P15{"`open`<br/>vendor/dsh-harness/packages/client/ui-theme/src/client/FontSettingsGroup.tsx:46"}
  B15["B15 font settings region collapsed"]
  E1 --> E2
  E2 --> E3
  E3 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no (fallthrough)" --> B03
  E3 --> P3
  P3 -- "true → attribute set; false → absent" --> B04
  E3 --> P4
  P4 -- "true → variable skipped; false → set" --> B05
  E4 --> P6
  P6 -- "true → boot value; false → system" --> B06
  E4 --> E5
  E4 --> E6
  E5 --> P7
  P7 -- "true → throw" --> B07
  P7 -- "false" --> P8
  P8 -- "true → durable write; false → memory only" --> B08
  E5 --> P9
  P9 -- "true → throw" --> B09
  P9 -- "false" --> P10
  P10 -- "true → throw" --> B10
  P10 -- "false" --> ACC
  E5 --> P11
  P11 -- "true at dispose → preference reset" --> B11
  E5 --> P12
  P12 -- "true → TypeError" --> B12
  P12 -- "false" --> P13
  P13 -- "true → TypeError" --> B13
  E5 --> P14
  P14 -- "matches → dark; else light" --> B14
  E6 --> P15
  P15 -- "false on mount" --> B15
```

## Invariants and traps

- **One publish per accepted mutation.** `register`, `setTheme`, `setFontSize`, `adjustFontSizes`, `setFontFamily`, and `overrideTokens` all end in `publish()`, which increments `revision`, freezes a new snapshot, and emits `theme/change` — `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:435`. A change that skips it leaves consumers on the old snapshot with a matching revision.
- **A Host echo cannot revert a newer local write.** `write()` counts outstanding writes and `adopt()` returns while any is pending — `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:322` and `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:331`. Removing the counter makes fast preference clicks snap back.
- **Selection shows the persisted preference, never the resolved theme.** The row store mirrors `snapshot.preference`, and the revision guard drops stale duplicates — `vendor/dsh-harness/packages/client/ui-theme/src/client/settings-store.ts:31`, `vendor/dsh-harness/packages/client/ui-theme/src/client/AppearanceRow.tsx:43`. Reading `snapshot.active.id` instead would move the cube whenever the OS flips while `system` is selected.
- **Overrides stack per source and restack whole.** `set(source, layer)` replaces the source's layer and gives it a new `seq`; the older disposer is a no-op (`this.overrides.get(source) !== layer`) — `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:389` and `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:393`. An override from a plugin that re-registered must not be torn down by its old disposer.
- **Registered definitions are frozen copies.** `Object.freeze({ ...definition, icons })` — `vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:360`. Mutating the object after `register` changes nothing; re-register is required.
- **Font lists are normalized at every boundary** — boot embed (`vendor/dsh-harness/packages/client/ui-theme/src/boot-theme.ts:32`), wire adoption (`vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:480`), and `setFontFamily` (`vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:313`). `GENERIC_FAMILIES` stay unquoted, every other name is double-quoted and stripped of quotes, backslashes, angle brackets, and control characters (`vendor/dsh-harness/packages/client/ui-theme/src/theme-settings.ts:150`), which is what makes the value safe for inline CSS and the boot script.
- **The boot rows must stay first.** The inject listener is registered with `{ prepend: true }` (`vendor/dsh-harness/packages/client/ui-theme/src/index.ts:64`), so the palette sheet precedes every other plugin's head rows; dropping it reorders first paint against plugin CSS.
- **Icon symbols are rewritten in place, not re-served.** `replacements[id] ?? fallback` (`vendor/dsh-harness/packages/client/ui-theme/src/client/icon-sprite.ts:41`) swaps only symbols whose markup changed, and `DROPPED_ATTRIBUTES` (`vendor/dsh-harness/packages/client/ui-theme/src/client/icon-sprite.ts:14`) discards `width`, `height`, `xmlns`, `class`, and `aria-hidden`, so the use site keeps sizing and `currentColor`.
- **`Config.preference` can name a theme it cannot persist.** The Host config union is only `['light', 'dark', 'system']` (`vendor/dsh-harness/packages/client/ui-theme/src/index.ts:39`), while `setTheme` accepts any registered id; that is `B08`, not a bug to "fix" by widening the union without a durable section field.
- **Token values of a registered theme are not validated** — `register` validates only `icons` (`vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:359`); the `{ light, dark }` pair rule is enforced for `overrideTokens` alone (`vendor/dsh-harness/packages/client/ui-theme/src/client/index.ts:493`). A theme with a scheme-specific bare value is accepted and can go illegible on a palette switch. Not enforced.
- **Stylesheets and the sprite are per-fiber effects.** Each of the eight sheets is appended with `data-plugin-css` and removed on dispose (`vendor/dsh-harness/packages/client/ui-theme/src/client/styles.ts:54-63`); a second copy of the plugin doubles every sheet. The DPR hairline width is computed as `Math.max(1, Math.floor(0.5 * dpr)) / dpr` (`vendor/dsh-harness/packages/client/ui-theme/src/client/styles.ts:41`) and restored to its prior value on dispose (`vendor/dsh-harness/packages/client/ui-theme/src/client/styles.ts:48-52`).

## Verify

Run from the vendored workspace root `vendor/dsh-harness` (commands are the repo's; this study only read files):

```sh
pnpm run test:gui        # client + host GUI suites, including packages/client/ui-theme/tests
pnpm run test:coverage   # per-file 100% gate over packages/*/*/src
pnpm --filter @deepseek-ai/dsh-client-ui-theme bundle
DSH_SNAPSHOT=replay pnpm run test:web   # assembled first paint, Appearance row, icon sprite
```

The directed suites for the rows above: `vendor/dsh-harness/packages/client/ui-theme/tests/boot-theme.client.spec.ts` (B01–B05), `vendor/dsh-harness/packages/client/ui-theme/tests/theme.client.spec.ts` (B06–B14), `vendor/dsh-harness/packages/client/ui-theme/tests/font-settings-group.client.spec.tsx` (B15), `vendor/dsh-harness/packages/client/ui-theme/tests/config.host.spec.ts` (Host `Config` defaults).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the browser half of the same package (two compiler faces, `tsconfig.host.json` and `tsconfig.client.json`), and `src/styles/` holds CSS and font assets, not an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-theme`
<!-- study:end -->
