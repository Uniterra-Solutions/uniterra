# @deepseek-ai/dsh-client-ui-shortcuts

<!-- study:begin -->
## Scope

The browser half of the keyboard-shortcut surface: one searchable reference dialog listing every registered command and every fixed input action, opened either from `Mod+/` or from a General Settings row, plus inline physical-key recording that writes, clears, or restores the caller's own bindings. Everything the dialog shows comes from the `shortcuts` client service (catalog, fixed catalog, config snapshot); this package owns only presentation, the recording state machine, and the round-trip through `edit`/`recording`. The host half (`src/index.ts`) registers no Host behaviour, so a caller of `@deepseek-ai/dsh-client-ui-shortcuts` gets these two client slot registrations and nothing else.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Browser command `shortcuts.open` | `Mod+/` while the shell is focused; declared per `web`/`desktop` × OS in the `defaults` map | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:47` |
| Settings row `settings.general.item` id `shortcuts` | click "Edit shortcuts" in Settings → General (order 16) | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:54` |
| Shell overlay `shell.overlay` id `shortcuts` | rendered whenever the shared store's `open` is true | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:73` |
| Inline recorder inside an editable row | pointer-down on a row surface, then key presses | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:25` |
| Host `apply()` | Host loader loads the package (browser half does the work) | `vendor/dsh-harness/packages/client/ui-shortcuts/src/index.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | command blocked by modal | `resolve` returns `{ status: 'blocked', reason: 'modal' }`; `Mod+/` does nothing | `modal !== null && modal !== 'settings' && modal !== 'shortcuts'` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:59` | open the approval modal, press `Mod+/` | cross: `dsh-client-shortcuts` supplies `modal` from its modal stack |
| `B02` | command closes the reference | the reference is dismissed via `closeTopModal(document)` instead of reopening | `modal === 'shortcuts'` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:61` | reference open, press `Mod+/` again | `Mod+/` is a toggle only because this arm reuses the top-layer close |
| `B03` | command opens the reference | the shared store's `open` becomes true and `focusRequest` increments | `else instance.actions.open()` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:62` | no modal open, press `Mod+/` | default; reached when no modal or only Settings is in front |
| `B04` | settings row without a binding | tooltip is disabled and `aria-keyshortcuts` is absent; only the button remains | `!shortcut?.keys.length` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:61` | clear the `shortcuts.open` binding, open Settings → General | the row still opens the dialog; only the advertised hint disappears |
| `B05` | settings row with a binding | tooltip shows the effective combination and the button carries `aria-keyshortcuts={shortcut?.aria}`; clicking opens the same dialog state as `Mod+/` | `shortcut?.keys.length` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:61` | fresh profile: row reads "Open from anywhere" + the platform combo | default for this entry point; `aria` is set at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:62` |
| `B06` | unreadable preferences | a system toast names the damaged document and the recovery step; every editing control is disabled and Restore All cannot overwrite it | `open && config.status === 'unreadable'` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:96` | corrupt the `dsh.keybindings.v1` localStorage entry, then press `Mod+/` | cross: the read/error code and `usingDefaults` belong to `dsh-client-shortcuts`; second sentence chosen at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/feedback.ts:16` |
| `B07` | row enters inline editing | the row's key badges are replaced by `ShortcutEditor` and that row's own edit button disappears | `target?.id === row.id` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:193` | click the "Edit {command}" surface of a customizable row | edit button hidden at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:187`; closed by `closeReference` (`:108`) or a blank-space pointer-down (`:158`) |
| `B08` | unbound command | the row renders the localized `unbound` copy ("No shortcut") in place of a key badge | `row.keys.length === 0` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:197` | a desktop-only command shown in a Web window with no Web default | applies only to editable rows (`'modified' in row`); fixed actions never show it |
| `B09` | empty search result | the list shows one `role="status"` "no results" line and every group section is omitted | `matches.length === 0` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:204` | type `zzz` in the search field | individual non-matching groups drop at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:183`; rows dedupe per command at `:147` |
| `B10` | restore-all disabled at zero overrides | "Restore All Defaults" is disabled and the "N customized" count is hidden | `busy \|\| config.status !== 'ready' \|\| modifiedCount === 0` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:207` | fresh profile, open the reference | count shown at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:211`; `modifiedCount` counts profile keys including removed bindings (`:148`) |
| `B11` | restore-all outcome | `saved` or `stale` closes the confirmation; `saved` toasts success, a `write-failed` toasts the failure copy, and every other status is routed through `shortcutFailure` | `result.status === 'saved' \|\| result.status === 'stale'` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:123` | confirm Restore All after another window changed the profile | message mapping at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:124`; a `stale` still closes the confirmation and requires another one |
| `B12` | recording rejected by the binding itself | the recorder shows the localized issue, gets `aria-invalid`, and no write is attempted | `described.issue !== null` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:64` | press a combination the service reports as `reserved` | same text is also pushed as a toast via `onError` (`vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:130`) |
| `B13` | recording rejected as a conflict | the recorder shows "Already used by …" with the occupying commands' labels and does not write | `conflicts.length > 0` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:68` | bind `Mod+/` to `session.new` while `shortcuts.open` holds it | conflicts re-derived from `describeBinding` and filtered to drop the edited command itself (`vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:62`) |
| `B14` | stale draft | the draft is kept, a "Review" action appears, Retry Save is withheld, and nothing is written until the revision is re-read | `if (stale)` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:69` | another window saves a binding while this row is recording | `stale` is `revision !== config.revision` (`:46`); review re-reads at `:161`; `readonly` at `:158` |
| `B15` | accepted combination saved | the write goes through `edit`; `saved` closes the editor with a success toast, any other status keeps the draft, reveals "Retry Save" and toasts the failure | `void save({ type: 'set', id, binding })` | `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:71` | record an unused `Mod+K` on a ready config → row closes, "Saved" toast | default; status split at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:56`, success toast at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:129`, retry button at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:178` |

Excluded, because: keystroke plumbing guards (`writing.current`, `event.repeat` at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:105`, modifier-only keys at `:106`) only decide whether a keystroke becomes a draft; `held.size > 2` (`:113`) reuses the retained-draft error surface of `B12`/`B13` with only different copy; `composition.guards(event)` / `AltGraph` (`:90`) and `event.key === 'Dead'` (`:98`) deliberately record nothing; `config.status !== 'ready'` inside `capture` (`:70`) reproduces `B06`'s copy and fires only in the race where the snapshot turns unreadable while the editor is mounted; focus placement (`vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:133`, `:151`, `Editor.tsx:156`) moves the caret, not a control's state; group omission at `Reference.tsx:183` is a consequence of `B09`'s filter and has no independent trigger.

## Selection paths

```mermaid
flowchart TD
  E1(["Mod+/ — shortcuts.open resolve"])
  P1{"modal !== null && modal !== 'settings' && modal !== 'shortcuts'<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:59"}
  P2{"modal === 'shortcuts'<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:61"}
  B01["B01 blocked: status 'blocked', reason 'modal'"]
  B02["B02 closes the reference"]
  B03["B03 opens the reference (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03
  E2(["Settings row 'Edit shortcuts' click"])
  P3{"!shortcut?.keys.length<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:61"}
  B04["B04 tooltip disabled, no aria-keyshortcuts"]
  B05["B05 tooltip and aria-keyshortcuts, opens the dialog (default)"]
  E2 --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> B05
```

```mermaid
flowchart TD
  E3(["shell.overlay renders ShortcutReference"])
  P4{"open && config.status === 'unreadable'<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:96"}
  P5{"matches.length === 0<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:204"}
  P6{"target?.id === row.id<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:193"}
  P7{"row.keys.length === 0<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:197"}
  P8{"busy #124;#124; config.status !== 'ready' #124;#124; modifiedCount === 0<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:207"}
  P9{"result.status === 'saved' #124;#124; result.status === 'stale'<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:123"}
  B06["B06 recovery toast, editing disabled"]
  B09["B09 no-results status line, groups omitted"]
  B07["B07 row swaps to inline ShortcutEditor"]
  B08["B08 'No shortcut' instead of a key badge"]
  B10["B10 Restore All disabled, count hidden"]
  B11["B11 confirmation closes with saved/stale toast"]
  R(["no branch: dialog, row or confirmation renders normally"])
  E3 --> P4
  E3 --> P5
  E3 --> P6
  E3 --> P7
  E3 --> P8
  E3 --> P9
  P4 -- "yes" --> B06
  P5 -- "yes" --> B09
  P6 -- "yes" --> B07
  P7 -- "yes" --> B08
  P8 -- "yes" --> B10
  P9 -- "yes" --> B11
  P4 -- "no" --> R
  P5 -- "no" --> R
  P6 -- "no" --> R
  P7 -- "no" --> R
  P8 -- "no" --> R
  P9 -- "no" --> R
  E4(["recorder key-up on a focused row"])
  P10{"described.issue !== null<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:64"}
  P11{"conflicts.length > 0<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:68"}
  P12{"if (stale)<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:69"}
  P13{"config.status !== 'ready'<br/>vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:70"}
  B12["B12 issue copy, aria-invalid, no write"]
  B13["B13 conflict copy, no write"]
  B14["B14 stale: draft kept, Review required"]
  B15["B15 saved closes with toast, otherwise Retry Save (default)"]
  E4 --> P10
  P10 -- "yes" --> B12
  P10 -- "no" --> P11
  P11 -- "yes" --> B13
  P11 -- "no" --> P12
  P12 -- "yes" --> B14
  P12 -- "no" --> P13
  P13 -- "yes" --> R
  P13 -- "no" --> B15
```

## Invariants and traps

- Both slot registrations must share one store instance; the handle is spread with `create: () => instance` so the Settings row and the dialog cannot diverge — enforced at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:33`. A third registration that spreads the raw `handle` would create a second store and a second, independently opened dialog.
- Fixed actions must be registered inside `ctx.effect` so unload removes their rows, and their ids carry the `fixed.` prefix the service expects — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/index.ts:37`, id built at `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/fixed.ts:16`.
- Display order is owned solely by `coreActionOrder`; unknown ids fall after it by `?? coreActionOrder.size` and `response.stop` is pinned last — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:143`. A new core action that is not added to the map (`:26`) silently sorts into the tail.
- `describeBinding` is the single source for displayed keys, reserved-key rejection and conflict detection: the recorder re-derives the draft from it (`vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:119`), the badge re-derives the display keys (`:172`). A save path that skips it would accept combos the row renders as invalid.
- Conflict detection must drop the edited command's own id, otherwise re-recording the same binding would always be rejected — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:62`.
- On macOS/Windows desktop the committed binding is the one held at the first non-modifier key-up, and `held` is cleared afterwards, so a sequential A-then-B records only A — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:126`, clear at `:130`.
- Escape is handled on `document` in the capture phase before the focus check, so the inline editor closes even when focus moved away — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:91` versus the focus gate at `:103`.
- `mounted.current` is re-checked after every awaited write; the component can be unmounted while `edit` is in flight — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:53`, `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:115`.
- The desktop recording guard must be released in cleanup, and the rejection is swallowed because the owning window may already be closing — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:151`.
- Trap: `readonly` disables normal actions but the recorder is only `disabled={!nativeReady}` with `aria-disabled={busy || !nativeReady}` — disabling it while busy would prevent a new recording from starting — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Editor.tsx:158`, `:168`.
- Trap: `notify` collapses a repeated identical error into the previous state, so the toast's dismissal deadline is not restarted; different text bumps `seq` and remounts it — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:91`.
- Trap: closing the reference clears the reset confirmation, so the nested confirmation's `open` requires both flags — `vendor/dsh-harness/packages/client/ui-shortcuts/src/client/Reference.tsx:111`, `:215`.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/client/ui-shortcuts/tests
cd vendor/dsh-harness && pnpm exec tsc -b packages/client/ui-shortcuts/tsconfig.json
cd vendor/dsh-harness && pnpm --filter @deepseek-ai/dsh-client-ui-shortcuts run bundle
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the browser face of the same package (no own `package.json`), and `locale/` holds only translated JSON.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-shortcuts`
<!-- study:end -->
