# @deepseek-ai/dsh-client-ui-permission-presets

<!-- study:begin -->
## Scope

The two Web-GUI places where a user changes permission policy, plus the process-wide read that feeds them. The composer chip and the bare `/permission` slash picker switch the *current* Session by submitting a `/permission <preset>` command line; the General-settings row writes the `defaultPreset` knob for *sessions created later* through the host Settings API. Both pickers read one identity-stable catalog directory and join it with the Session's `permissions` projection, which carries only `currentValue`. The node half is empty: this package contributes only a browser plugin, discovered from `exports["./client"]` plus the `dsh.client` manifest.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Slash decoration `/permission` | bare `/permission` in the composer (menu pick or enter); the decoration replaces only the bare form, the host command keeps its catalog row and argued form | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:186` |
| Composer chip, slot `conversation.input.permission` | rendered permission control beside the composer; a pick submits `/permission <preset>` | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:177` |
| General-settings row, slot `settings.general.item` | General settings → Permission row → preset menu | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:169` |
| Process catalog directory | `catalog.load()` / `catalog.store` / `catalog.invalidations`, consumed by both pickers | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:83` |
| Host catalog-changed event | Remote notification `permission-presets/catalog-changed` | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:46` |
| Node half `apply` | package import as a Host Loader entry — no host-side behaviour | `vendor/dsh-harness/packages/client/ui-permission-presets/src/index.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | picker offered | bare `/permission` opens the popupSelect preset list | `available: session => selectionOf(sessionFor(session)) !== undefined,` (true arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:191` | a Session whose `permissions` projection is present | availability reads the projection only, never the catalog |
| `B02` | picker skipped — **default** | bare `/permission` falls through to the host command's own bare path; no picker is drawn | same predicate, `available: session => selectionOf(sessionFor(session)) !== undefined,` (false arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:191` | a permission-less composition (no `permissions` projection) | the capability is the projection's presence, not a client flag; the decoration stays registered either way |
| `B03` | options read rejects | the open picker keeps its own failure and retry entry instead of a list | `if (selection === undefined) throw new Error('permission presets are not available on this host')` | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:196` | projection withdrawn between open and options fetch | a missing catalog does **not** throw here; `catalog.load()` reject does |
| `B04` | popup risk gate | picking Full access or Auto review opens a risk acknowledgement; the switch is submitted only after the checkbox | `option.value === FULL_ACCESS_PRESET \|\| option.value === AUTO_REVIEW_PRESET` (true arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:94` | a pick on the `danger-full-access` row | cross: the popup shell owns the mechanics (`vendor/dsh-harness/packages/client/ui-commands/src/client/popup.ts:259`) |
| `B05` | switch rejected | the preset does not change; the slash shell keeps the error and re-arms the pick, the chip falls back to the Session value | `if (!result.ok) {` | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:137` | `POST /permission` answered with a policy refusal | other throws on this path: `if (live === undefined)` (`…/index.ts:135`), `if (!result.value.matched)` (`…/index.ts:140`) |
| `B06` | invalidation tick | an open picker or its confirmation is dismissed without consuming the draft | `if (this.initialized) this.invalidate()` (fall-through on a real generation change) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:120` | a reconnect replaces the Host connection generation | the consumer is `catalog.invalidations.subscribe(() => { command.dismiss('permission') })` (`…/index.ts:150`); the catalog-changed listener invalidates too (`…/catalog.ts:47`) |
| `B07` | no active connection | `catalog.load()` rejects, so the picker shows "no active Host connection" instead of stale options | `if (generationId === undefined) {` (true arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:87` | first open before any Host connection exists | distinct from the disposal rejection at `…/catalog.ts:100` |
| `B08` | generation change clears | composer chip disappears and a pending confirmation closes; a later read repopulates | `if (this.initialized && generationId === this.generationId) return` (false arm, i.e. an actual change) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:117` | Host restart yields a new generation id | first sync (`initialized` false) clears the initial `null` without an invalidation tick |
| `B09` | chip rendered — **default** | the chip trigger shows the Session's current preset, with glyph and chevron | `if (selection === undefined \|\| catalog === null) return null` (false arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionSelect.tsx:95` | a ready Session with a loaded catalog | the label is the Session value, not the host name, so a withdrawn preset still renders |
| `B10` | chip hidden | the slot renders nothing; no permission control beside the composer | same predicate, `if (selection === undefined \|\| catalog === null) return null` (true arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionSelect.tsx:95` | a Host that does not expose the catalog | disabled is a different state: `locked \|\| busy` (`…/PermissionSelect.tsx:180`) |
| `B11` | chip risk gate | picking Full access or Auto review opens `RiskConfirmation`; confirm resubmits, cancel restores the picker | `id === FULL_ACCESS \|\| id === AUTO_REVIEW` (true arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionSelect.tsx:133` | a pick on the `auto` row | picking the current value returns early at `…/PermissionSelect.tsx:132` |
| `B12` | settings row rendered — **default** | the row draws its menu with the effective default selected, or `Loading…`/`Unavailable` copy | `if (state.status === 'unavailable') return null` (false arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionRow.tsx:58` | host exposes the `permission` settings namespace and is writable | the row is a new-session default only; it never switches the current Session |
| `B13` | settings row hidden | no Permission row in General settings | same predicate, `if (state.status === 'unavailable') return null` (true arm) | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionRow.tsx:58` | descriptor without a `permission` namespace (`…/settings-store.ts:161`) | derived status, not a client flag |
| `B14` | settings selector disabled | the dropdown cannot open while loading, saving, read-only, or with no options | `busy \|\| !state.writable \|\| state.options.length === 0` | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionRow.tsx:96` | a read-only settings document | `busy` is `loading \|\| saving \|\| confirmingFullAccess` (`…/PermissionRow.tsx:60`) |
| `B15` | settings write rejected | the row switches to error copy (`role="alert"` when `state.error !== null`) and the value stays | `if (!response.ok) {` | `vendor/dsh-harness/packages/client/ui-permission-presets/src/client/settings-store.ts:133` | a `settings/conflict` because the descriptor revision moved | the same `fail()` path serves a missing-option derivation (`…/settings-store.ts:184`) |

Excluded, because they change no observable: the `apply` body's registration plumbing (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:113`), the `dispose()` guards (`…/catalog.ts:105`, `…/settings-store.ts:143`), and `displayPresetName`'s kebab-case regex (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/presentation.ts:33`), which only restyles unknown host labels.

## Selection paths

```mermaid
flowchart TD
  E1(["bare `/permission`<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:186"]) --> P1{"selectionOf(sessionFor(session)) !== undefined<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:191"}
  P1 -- "yes" --> B01["B01 picker offered"]
  P1 -- "no" --> B02["B02 picker skipped (default)"]

  E2(["picker opened, options() called"]) --> P2{"if (selection === undefined) throw new Error('permission presets are not available on this host')<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:196"}
  P2 -- "throws" --> B03["B03 options read rejects"]
  P2 -- "returns options" --> P3{"option.value === FULL_ACCESS_PRESET || option.value === AUTO_REVIEW_PRESET<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:94"}
  P3 -- "true" --> B04["B04 popup risk gate"]
  P3 -- "false" --> P4{"if (!result.ok) {<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:137"}
  P4 -- "true" --> B05["B05 switch rejected"]
  P4 -- "false" --> OK1(["projection frame confirms the switch"])

  E3(["catalog notification or connection generation change"]) --> P5{"if (this.initialized) this.invalidate()<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:120"}
  P5 -- "actual change" --> B06["B06 open picker dismissed"]

  E4(["catalog read / generation sync"]) --> P6{"if (generationId === undefined) {<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:87"}
  P6 -- "true" --> B07["B07 no active connection"]
  P6 -- "false" --> OK2(["catalog published"])
  E4 --> P7{"if (this.initialized && generationId === this.generationId) return<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:117"}
  P7 -- "false (fall-through)" --> B08["B08 generation change clears"]
  P7 -- "true" --> OK3(["displayed options kept"])
```

```mermaid
flowchart TD
  F1(["composer chip render<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:177"]) --> Q1{"selection === undefined || catalog === null<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionSelect.tsx:95"}
  Q1 -- "false" --> B09["B09 chip rendered (default)"]
  Q1 -- "true" --> B10["B10 chip hidden"]
  Q1 -- "false" --> Q2{"id === FULL_ACCESS || id === AUTO_REVIEW<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionSelect.tsx:133"}
  Q2 -- "true" --> B11["B11 chip risk gate"]
  Q2 -- "false" --> OK4(["submit(id) through /permission"])

  F2(["settings row render<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:169"]) --> Q3{"if (state.status === 'unavailable') return null<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionRow.tsx:58"}
  Q3 -- "false" --> B12["B12 settings row rendered (default)"]
  Q3 -- "true" --> B13["B13 settings row hidden"]
  Q3 -- "false" --> Q4{"busy || !state.writable || state.options.length === 0<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionRow.tsx:96"}
  Q4 -- "true" --> B14["B14 settings selector disabled"]
  Q4 -- "false" --> Q5{"if (!response.ok) {<br/>vendor/dsh-harness/packages/client/ui-permission-presets/src/client/settings-store.ts:133"}
  Q5 -- "true" --> B15["B15 settings write rejected"]
  Q5 -- "false" --> OK5(["acceptView republishes the row"])
```

## Invariants and traps

- **One catalog per process.** `new PermissionCatalogDirectory(ctx)` is created once in `apply` and both surfaces share it; a second instance doubles the Remote reads and splits the invalidation ticks (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/index.ts:144`).
- **`invalidations` is not `store`.** Consumers that must drop *displayed* options subscribe `catalog.invalidations`; publishing the result of a read a picker is waiting for must leave that picker open (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:27`, consumer at `…/index.ts:150`). Subscribing `store` to close the picker turns every successful retry into a dismissal.
- **Every late settlement is fenced three ways** — disposal, refresh epoch, and the live connection generation (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/catalog.ts:152`); dropping any term lets the previous Host's catalog overwrite the current one.
- **`epoch` is bumped by both `syncGeneration` and `startRead`**, so a read started before a generation change can never publish (`…/catalog.ts:123`, `…/catalog.ts:132`).
- **The Session projection is the authority for the current value.** `pick` is only an optimistic echo and is discarded once the catalog stops advertising it (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/PermissionSelect.tsx:97`); a successful switch is confirmed by the pushed projection frame, not by the command's return value.
- **`locked` disables, it never hides.** The trigger stays rendered with `disabled={locked || busy}` while an effect at `…/PermissionSelect.tsx:88` closes the open menu and clears the confirmation when the chip locks or either source disappears.
- **`saving` is cleared before the fold** (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/settings-store.ts:127`): `derive()` returns early while `saving` is true, so clearing it after `acceptView` would silently drop the accepted value.
- **The settings write carries the descriptor revision** (`…/settings-store.ts:122`–`:126`) and only the `['defaultPreset']` path; a write without the revision is rejected as `settings/conflict`.
- **An unadvertised current default is an error, not a blank row**: `permissionDefaultOf` throws (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/settings-store.ts:52`) and the row renders that message with `role="alert"` (`…/PermissionRow.tsx:71`).
- **`auto` presence is decided host-side.** The row maps `catalog.defaultOptions` and never filters (`…/settings-store.ts:49`), so the Auto review option's absence from Settings is a host catalog decision (`dsh-permission-presets`), not client logic.
- **All copy is locale-owned** through the `permission.access` and `settings.permission` namespaces, registered at `…/index.ts:127` and `…/index.ts:154`; `verify-client-ui-i18n` rejects hardcoded product text.
- **Localized built-in labels are conditional on the host name**: the dictionary label replaces the host name only when the host used the raw value or the English default (`vendor/dsh-harness/packages/client/ui-permission-presets/src/client/presentation.ts:50`); a customized host label always wins.

## Verify

```
pnpm run test:gui                       # client suites, seconds, no browser
pnpm vitest run packages/client/ui-permission-presets   # this package only
pnpm --filter @deepseek-ai/dsh-client-ui-permission-presets bundle   # rebuild lib/client.js before probing a live dsh web
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/`, `tests/`, and the CSS Modules beside the components carry data and assertions for the same surfaces, not separate ones.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-permission-presets`
<!-- study:end -->
