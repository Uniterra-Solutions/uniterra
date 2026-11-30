# @deepseek-ai/dsh-client-ui-agent-preset

<!-- study:begin -->
## Scope

This package owns every agent-preset surface the browser renders over one Host roster: the chip on the
new-session screen that stages the preset the *next* task will start with, the read-only label in a running
session's header, the Settings section that lists the roster, marks and rewrites the new-task default, and opens
a preset's declared composition read-only, plus the "create a plugin" entry that lands the user in the `cordis`
Creator-mode flow. What a caller gets is a fixed set of slot registrations (`conversation.hero.agentPreset`,
`conversation.session.header.actions`, `settings.section`, `plugins.add.actions`) whose visible state is one
`agentPresets.list` roster read, one settings field (`agent-preset-registry.selectedDefault`), and the Host's
`agentPresets.select` commit — nothing is composed locally, so a choice that cannot be committed is shown as a
refusal instead of being applied optimistically (see the browser-half header comment,
`vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:1-18`). The node half is intentionally
empty: `apply()` exists only so the plugin appears in the host loader
(`vendor/dsh-harness/packages/client/ui-agent-preset/src/index.ts:1-9`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Node plugin body `apply()` | host cordis loader mounts the package | `vendor/dsh-harness/packages/client/ui-agent-preset/src/index.ts:9` |
| Browser plugin `apply(ctx)` | host client loader discovers it via `dsh.client` → `./client` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:73` |
| Slot `conversation.hero.agentPreset` | new-session screen renders the preset chip | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:226` |
| Slot `conversation.session.header.actions` id `agent-preset` (`order: -10`) | session header renders the preset label | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:231` |
| Slot `settings.section` id `agent-presets` (`order: 20`, nav label `settings.agentPreset:nav`) | Settings nav opens the "Agent presets" page | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:283` |
| Slot `plugins.add.actions` id `create-plugin` | Add-plugin menu shows the Creator entry | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:246` |
| Exported `writeDefaultPreset(ctx, id, expectedRevision?)` | any consumer persists the new-task default | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/settings-store.ts:30` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Coding Tools gate on the roster | built-in `ptc` and `minimal` disappear from the chip menu and from the Settings cards; the section still renders its custom group | `developerTools \|\| !requiresCodingTools(option)` — false arm hides the option | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/AgentPresetSeat.tsx:106` | General settings → Coding Tools off, then open the new-session chip: menu lists only `standard` | same filter reads `developerTools` again in the section (`src/client/AgentPresetSection.tsx:107`); `requiresCodingTools` is built-in-only (`src/client/settings-store.ts:54`) |
| `B02` | Stage cleared when Developer tools go off | a staged `ptc`/`minimal` pick is dropped and every seat immediately re-applies, so the chip falls back to the current/default preset without a Host write | `developerTools.getSnapshot()` — the fall-through (false) arm clears `staged.id`/`staged.introduce` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:114` | stage `PTC` on the new-session screen, then disable Coding Tools in another pane: chip reverts to `standard` | the gate also runs on mount via `subscribe` (`src/client/index.ts:113-119`); clears the *shared* stage, so it affects bound seats too |
| `B03` | Hidden default auto-corrected | the persisted default is rewritten to `standard`, or the section shows `standardUnavailable` and keeps the old default | `!requiresCodingTools(rows.find(row => row.isDefault))` — true arm needs a reset | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/section-store.ts:93` | default is `PTC`, Coding Tools is off, `standard` is healthy on the roster → default becomes `standard` | guarded by settings writable+revision (`src/client/section-store.ts:89`) and by `rows.some(row => row.id === 'standard' && row.broken === undefined)` (`:94`); save is fenced with the read revision (`:98`) |
| `B04` | Preset service absent | the roster reads as an empty one, so every surface renders nothing instead of an error | `result.error.code === 'gateway/invocation-unavailable'` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/settings-store.ts:76` | deployment without the agent-preset service: chip absent, header label falls back to the bare preset id, section lists no cards | deliberately indistinguishable from B05 for callers; the refusal is not shown because presets are optional |
| `B05` | Mounted but no presets | roster state becomes `unavailable`; chip/section render no options, Add-plugin item says Creator is unavailable | `presets.length === 0` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/settings-store.ts:168` | a deployment with the service mounted and no configured roots | default path of `AgentPresetSettingsController.load()` |
| `B06` | Broken preset excluded from pickers | the chip menu never offers a broken preset; the Settings card for it is `aria-disabled`, keeps the `brokenBadge` and its `row.broken` text, but its composition viewer stays clickable | `preset.broken === undefined` — false arm drops the option | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/settings-store.ts:122` | roster entry with a YAML parse error: no chip option, red badge in Settings, browse icon still opens the broken YAML | card disable predicate is `row.isDefault \|\| (row.broken === undefined && state.saving)` (`src/client/AgentPresetSection.tsx:123`); the section intentionally renders the full roster (`src/client/settings-store.ts:104-111`) |
| `B07` | Pick before a session exists | outcome `staged`: chip shows the name at once, no `agentPresets.select` call, and the stage waits for a session to become current | `session === undefined` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:225` | click `PTC` on a new-session screen whose blank session the main view does not yet retain | survives list updates through the subscriber that calls `seat.apply()` (`src/client/index.ts:100`) |
| `B08` | Pick that cannot be served | stage is cleared and the chip snaps back; nothing is written to the Host | `!session.blank \|\| presetOf(session) === staged` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:228` | pick on a session that already ran a turn (history was produced under its composition), or re-pick the preset it already carries | **default path of `select()`**; comment at `:226-227` states the host would refuse the swap |
| `B09` | Host refusal surfaced | the chip's label strips the refused preset's name into a `switchRefused` Toast held 8 s, with the reason in the button title and `error.preset` kept for the banner | `!result.ok` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:245` | Host answers `select` with a revision conflict | reason preference: `'reason' in error.details && typeof error.details.reason === 'string'` (`:248`) else `error.message`; hold is `REFUSAL_HOLD_MS = 8000` (`src/client/AgentPresetSeat.tsx:58`), cleared via `dismissRefusal` when the Toast finishes (`:216`) |
| `B10` | Pick while a selection is in flight | the menu is closed but the click does nothing; the chip is `disabled` while `state.busy` | `this.store.getSnapshot().busy` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:141` | double-click two presets quickly: only the first reaches the Host | button disable is `state.busy \|\| options.length === 0` (`src/client/AgentPresetSeat.tsx:196`); same guard opens `apply()` (`src/client/seat-store.ts:216`) |
| `B11` | Chip opens on the effective default | with no stage the chip shows the current session's `projectionValues.agentPreset`, else the Host default (`isDefault`, else first), and writes nothing | `staged === undefined` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:219` | open the app: chip reads `Standard` without any pick | **default path of chip mount/`load()`**; precedence staged → session → fallback is the ternary at `:124`, documented as the anti-regression rule (`:118-123`) |
| `B12` | Header label hidden | no label element at all for a session that records no preset; the roster is then never fetched by this surface | `preset === undefined` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/AgentPresetLabel.tsx:58` | a session created before presets existed, or one whose projection omits `agentPreset` | **default path of the label**; laziness is deliberate (`:52-56`) — a custom preset name renders as the bare id |
| `B13` | Chip hidden outside the main view | the chip renders nothing (and its refusal Toast with it) when the session is not retained by the main view | `!main` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/AgentPresetSeat.tsx:140` | open a session in a side pane so `retainedBy.mainView` is 0 | `main` is `sessionId === undefined \|\| (info?.retainedBy.mainView ?? 0) > 0` (`src/client/AgentPresetSeat.tsx:86-87`) — an undefined `sessionId` keeps the chip |
| `B14` | Creator entry on the Settings page | the `+` "author in Creator mode" button appears in the custom group and, on click, stages `cordis` and starts a new session with `agentPreset: 'cordis'`; absent otherwise | `startCreatorDraft !== undefined && state.rows.some(row => row.id === 'cordis')` — true arm yields `startCreatorDraft` | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/AgentPresetSection.tsx:85` | open Settings from a workspace with a conversation flow and `cordis` on the roster | `startCreatorDraft` exists only while the conversation-scope registration is live (`src/client/index.ts:183-184,224-225`); the stage is skipped when the main blank already lists another non-`cordis` preset (`src/client/index.ts:220`) |
| `B15` | Add-plugin Creator item | item is `disabled` and its description explains the roster state (`createPluginChecking` / `createPluginUnavailable` / `createPluginMissing`) instead of navigating | `roster.status === 'ready' && roster.options.some(option => option.id === 'cordis')` — false arm disables | `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/CreatePluginMenuItem.tsx:31` | open Add plugin before the roster read settles: item disabled, description "checking…" | roster comes from the shared `controller.store` (`src/client/index.ts:251`), so it shares B04/B05's unavailable state |

Excluded, because the caller cannot tell them apart from the rows above: stale-read generations
(`src/client/seat-store.ts:106`, `src/client/section-store.ts:63`) only decide which read publishes; the
settings-event namespace filter (`src/client/index.ts:165`) is covered by the namespace invariant below; the
"unopened section is not reloaded" gate (`src/client/index.ts:156`) is an optimisation; keyboard handling in the
guide/reader (`src/client/PresetGuideDialog.tsx:39-53,103-109`) and the intro stagger (`:66` of
`src/client/AgentPresetSeat.tsx`) change motion and focus only, not roster state.

## Selection paths

```mermaid
flowchart TD
  E0(["browser apply(ctx)<br/>src/client/index.ts:73"])
  E1(["hero chip<br/>src/client/index.ts:226"])
  E2(["header label<br/>src/client/index.ts:231"])

  E0 --> E1
  E0 --> E2
  E1 --> P1{"!main<br/>src/client/AgentPresetSeat.tsx:140"}
  P1 -- "true" --> B13["B13 chip hidden outside main view"]
  P1 -- "false" --> P2{"developerTools || !requiresCodingTools(option)<br/>src/client/AgentPresetSeat.tsx:106"}
  P2 -- "false" --> B01["B01 Coding Tools gate on the roster"]
  P2 -- "true" --> P3{"this.store.getSnapshot().busy<br/>src/client/seat-store.ts:141"}
  P3 -- "true" --> B10["B10 pick while a selection is in flight"]
  P3 -- "false" --> P4{"staged === undefined<br/>src/client/seat-store.ts:219"}
  P4 -- "true" --> B11["B11 chip opens on the effective default"]
  P4 -- "false" --> P5{"session === undefined<br/>src/client/seat-store.ts:225"}
  P5 -- "true" --> B07["B07 pick before a session exists"]
  P5 -- "false" --> P6{"!session.blank || presetOf(session) === staged<br/>src/client/seat-store.ts:228"}
  P6 -- "true" --> B08["B08 pick that cannot be served"]
  P6 -- "false" --> P7{"!result.ok<br/>src/client/seat-store.ts:245"}
  P7 -- "true" --> B09["B09 Host refusal surfaced"]
  P7 -- "false" --> R1["chip shows the committed preset"]

  E2 --> P8{"preset === undefined<br/>src/client/AgentPresetLabel.tsx:58"}
  P8 -- "true" --> B12["B12 header label hidden"]
  P8 -- "false" --> R2["label renders the preset name or id"]
```

```mermaid
flowchart TD
  E3(["settings.section #agent-presets<br/>src/client/index.ts:283"])
  E4(["plugins.add.actions #create-plugin<br/>src/client/index.ts:246"])

  E3 --> R5["cards filtered by B01's predicate<br/>src/client/AgentPresetSection.tsx:107"]
  E3 --> P10{"result.error.code === 'gateway/invocation-unavailable'<br/>src/client/settings-store.ts:76"}
  P10 -- "true" --> B04["B04 Preset service absent"]
  P10 -- "false" --> P11{"presets.length === 0<br/>src/client/settings-store.ts:168"}
  P11 -- "true" --> B05["B05 Mounted but no presets"]
  P11 -- "false" --> P12{"preset.broken === undefined<br/>src/client/settings-store.ts:122"}
  P12 -- "false" --> B06["B06 Broken preset excluded from pickers"]
  P12 -- "true" --> R3["card and chip option rendered"]
  E3 --> P13{"!requiresCodingTools(rows.find(row => row.isDefault))<br/>src/client/section-store.ts:93"}
  P13 -- "true" --> B03["B03 Hidden default auto-corrected"]
  E3 --> P14{"startCreatorDraft !== undefined && state.rows.some(row => row.id === 'cordis')<br/>src/client/AgentPresetSection.tsx:85"}
  P14 -- "true" --> B14["B14 Creator entry on the Settings page"]
  E4 --> P15{"roster.status === 'ready' && roster.options.some(option => option.id === 'cordis')<br/>src/client/CreatePluginMenuItem.tsx:31"}
  P15 -- "false" --> B15["B15 Add-plugin Creator item"]
  P15 -- "true" --> R4["item enabled, opens Creator"]

  E0(["developerTools.subscribe<br/>src/client/index.ts:113"]) --> P16{"developerTools.getSnapshot()<br/>src/client/index.ts:114"}
  P16 -- "false" --> B02["B02 Stage cleared when Developer tools go off"]
```

## Invariants and traps

- The stage is one mutable object (`AgentPresetStage`) shared by the unbound seat and every bound seat;
  `stage()` sets both fields and `clearStage()` clears both — a third field must be reset in the
  Developer-tools gate too, or a stale cue survives the gate — `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:94,157-161` and `src/client/index.ts:115-116`.
- Display precedence is staged → session `projectionValues.agentPreset` → Host default, and the middle term is
  what stops a late roster reply from regressing a just-applied pick — `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:124` (rationale at `:118-123`).
- Only an exact Host commit counts as applied: `return result.value === staged ? { kind: 'applied' } : UNCHANGED`
  — the `agent_preset_switch` analytics event is gated on that same outcome plus a known from/to category —
  `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/seat-store.ts:254`, `src/client/index.ts:198-203`.
- The wire contract is the namespace string `'agent-preset-registry'` plus the `selectedDefault` field; both are
  read by the host at session creation, so renaming either silently stops the default from persisting —
  `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/settings-store.ts:17,35`.
- `reconcileCodingTools` serialises against an in-flight save and re-checks `shouldReset()` after every await;
  dropping the second check lets a re-enabled preference be overwritten by the correction —
  `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/section-store.ts:86,91`.
- Slot ordering is load-bearing: the header label claims the leading negative band (`order: -10`) and the
  settings page sorts after Models (`order: 20`) — `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:235,286`.
- The chip and header label are registered only inside `ctx.inject(['slots','conversation','sessions','uiWorkspace'])`;
  the settings section is registered outside it — so the section's `startCreatorDraft` is spread conditionally
  and is simply absent before the flow binds — `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/index.ts:184,277`.
- No options means no chip at all, not an empty menu: the menu is gated on `ready = state.options.length > 0 && state.current !== ''` — `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/AgentPresetSeat.tsx:117,164`.
- Shipped help is available only for `trust === 'system'` roster rows, so custom presets never get "mode
  explanation"/"how to use" buttons — `vendor/dsh-harness/packages/client/ui-agent-preset/src/client/PresetGuideDialog.tsx:33`; not enforced by type, only by the `builtIn ? 'system' : 'user'` argument at `src/client/AgentPresetSection.tsx:115`.

## Verify

```
pnpm vitest run packages/client/ui-agent-preset
pnpm vitest run packages/client/ui-agent-preset/tests/apply.client.spec.ts
pnpm --filter @deepseek-ai/dsh-client-ui-agent-preset bundle   # tsdown → lib/index.js + lib/client.js
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the browser half of the
same package (its own `inject` list, one `apply`), not a separate package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-agent-preset`
<!-- study:end -->
