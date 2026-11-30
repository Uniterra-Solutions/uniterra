# @deepseek-ai/dsh-permission-presets

<!-- study:begin -->
## Scope

Callers get one user-facing Permissions value out of two independent enforcement knobs: a named preset bundles a `SandboxMode` (owned by `dsh-shell` + `dsh-sandbox-policy`) with an `ApprovalPolicy` (owned by `dsh-user-approval`). The package advertises the selectable set as a process catalog (`catalog()`), reports the session's effective choice as the `permissions` Session projection (`currentValue`) or `current(session)`, and writes a switch by appending a log-only `permission/preset` event and then calling the knob owners' canonical setters. It also pins a default preset into every newly created Agent. It mounts only over a confining executor and refuses configurations it cannot represent (reserved names, an underivable default); a knob combination matching no preset is reported as `custom`, which is display-only and never selectable.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin (service `ctx.permissionPresets`) | `ctx.plugin(PermissionPresetService, { presets, defaultPreset })` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:174` |
| `/permission` command | `/permission` or `/permission <preset>` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:255` |
| Remote `catalog()` | `ctx.permissionPresets.catalog()` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:291` |
| `current(session)` | `ctx.permissionPresets.current(session)` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:343` |
| `set(session, name)` | `ctx.permissionPresets.set(session, 'workspace-write')` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:398` |
| `registerAuto(admit)` | `ctx.permissionPresets.registerAuto(admit)` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:306` |
| Session projection `permissions` | client reads `currentValue` off the projection frame | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:245` |
| Event `permission-presets/catalog-changed` | `ctx.on('permission-presets/catalog-changed', () => re-read catalog())` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:461` |
| `agent/created` pinning | fires on every Agent creation (prepend listener) | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:233` |
| Derived/display helpers | `names`, `defaultPreset`, `resolve(name)`, `optionOf(name)`, `CUSTOM_PRESET`, `AUTO_PRESET` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:73` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount binds a default preset | service publishes; `defaultPreset` is the configured value, else the preset matching the composed knobs | `config.defaultPreset.get() ?? inferredDefault` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:219` | mount with `presets` defaulted and no `defaultPreset`, shell `workspace-write` + approval `ask` → `defaultPreset === 'workspace-write'` | default path of mounting; `inferredDefault` comes from `derive(EMPTY_KNOBS)` (`index.ts:218`) |
| `B02` | mount refused: no derivable default | plugin load throws `permission: composed sandbox and approval defaults match no preset; configure defaultPreset explicitly` | `defaultPreset === CUSTOM_PRESET` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:220` | composed defaults `read-only` + `ask`, table only `workspace-write`/`danger-full-access`, no `defaultPreset` → throw at load | cross: composed values are `ctx.shell.sandboxMode` and `ctx.approval.config.policy` (`index.ts:349`-`350`) |
| `B03` | mount refused: reserved preset name | plugin load throws naming `custom` (or `auto`) as reserved | `CUSTOM_PRESET in this.presets` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:209` | `presets: { custom: { sandbox: 'read-only', approval: 'ask' } }` → throw at load | the `auto` key hits the same guard at `index.ts:212` |
| `B04` | mount refused: unconfined executor | plugin load throws `permission: the mounted bash executor does not confine (no sandboxMode)` | `ctx.shell.sandboxMode === undefined` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:215` | composing this plugin over a `ctx.shell` provider that reports no `sandboxMode` → throw at load | cross: `dsh-shell` owns `sandboxMode`; a preset cannot bundle what execution does not confine |
| `B05` | command hidden | no `permission` command is registered anywhere; a UI popup that submits `/permission …` has nothing to submit | `ctx.inject(['commands'], (commandCtx)` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:254` | a profile with `@deepseek-ai/dsh-commands` absent → command list contains no `permission` entry | the child contribution only activates with a command registry; the rest of the service works |
| `B06` | bare invocation reports state | success result `current preset <name> (available: <names>)`; no session event appended | `name === ''` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:265` | `/permission` with empty input → `{ kind: 'success', text: 'current preset workspace-write (available: workspace-write, danger-full-access)' }` | current value goes through `current(agent.session)` (`index.ts:266`) |
| `B07` | unknown preset rejected | error result `unknown preset "<name>" (available: <names>)`; session log unchanged | `!this.names.includes(name)` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:268` | `/permission danger` (typo) → `{ kind: 'error', text: 'unknown preset "danger" (available: …)' }` | `custom` is rejected here too: it is never in `names` |
| `B08` | preset switched | appends `permission/preset` plus only the knob events whose value differs; success result `preset <name>` | `this.apply(agent.session, name, (policy) => { this.ctx.approval.setPolicy(agent, policy) })` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:271` | `/permission danger-full-access` from `workspace-write` → appends `permission/preset`, `sandbox/mode` (`danger-full-access`), `approval/policy` (`never`); text `preset danger-full-access` | default path of the command; the approval setter here routes through `ctx.approval.setPolicy(agent, …)`, while `set()` uses `setApprovalPolicy(session, …)` (`index.ts:399`) |
| `B09` | catalog gains `auto` only while registered | `catalog().options` and `names` append `auto` after the configured entries; `defaultOptions` never contains it | `this.autoAdmit === undefined ? [] : [AUTO_PRESET]` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:284` | live `registerAuto(admit)` → `options` = `[workspace-write, danger-full-access, auto]`; disposer → back to two entries and one `catalog-changed` emit | `defaultOptions` is built from the configured table only (`index.ts:295`), so Auto can never be a default; a second `registerAuto` while live throws (`index.ts:308`) |
| `B10` | current value: recorded selection wins a shared-bundle tie | `current()` / `currentValue` returns the last recorded preset name, not the first table match | `spec !== undefined && matches(spec)` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:354` | table declares `fast` then `normal` with the same `workspace-write`/`ask` bundle; session recorded `permission/preset: normal` → `normal` | the recorded identity is what preserves user intent when bundles collide |
| `B11` | current value: recorded `auto` under `never` | returns `auto` although its fixed bundle uses `ask` | `state.preset === AUTO_PRESET && spec?.sandbox === sandbox && approval === 'never'` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:355` | session with `permission/preset: auto`, `sandbox/mode: danger-full-access`, `approval/policy: never` and a live Auto integration → `auto` | with no live integration `spec` is `undefined` (`index.ts:476`-`478`) and the value falls through to B10/B12; a delegated child pins `never` |
| `B12` | current value: `custom` | `current()` returns `custom` and the projection's `currentValue` is `custom`; clients may label the control with it | `return CUSTOM_PRESET` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:360` | session at `sandbox/mode: read-only` with no `read-only` entry in the table → `custom` | default of the whole derivation, reached after the table scan finds no match (`index.ts:357`-`359`); see `optionOf` (`index.ts:385`-`386`) for the display entry |
| `B13` | pinned `auto` without its integration | Agent creation rejects: `permission: cannot restore preset "auto" without its active integration`; session and Agent are not published | `this.autoAdmit === undefined` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:433` | resume a session whose log ends with `permission/preset: auto` before `registerAuto` is live → `ctx.agents.create(...)` throws | with the integration live the admission callback runs before creation completes (`index.ts:436`) |
| `B14` | fresh session pinned with the user default | three events appended at creation: `permission/preset` (the default), `sandbox/mode`, `approval/policy` | `preset === null && sandbox === null && approval === null && !seeded` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:438` | `ctx.agents.create({})` on an empty session → selection `workspace-write`, sandbox `workspace-write`, approval `ask` | default of session initialisation; the name comes from `this.defaultPreset` (`index.ts:439`), i.e. settings or B01 |
| `B15` | seeded/partial session keeps its knobs | effective knobs are preserved; only missing durable facts are appended (`permission/preset` only when derivable) | `preset === null && effective !== CUSTOM_PRESET` | `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:448` | restored session with only `sandbox/mode: read-only` and a `session/end-seed` marker → keeps `read-only`, gains `approval/policy` from the composed default, appends no preset | the seed marker is folded at `index.ts:139`-`140`; the missing-fact fills are `index.ts:451` and `index.ts:454` |

## Selection paths

```mermaid
flowchart TD
  E1(["mount PermissionPresetService"])
  E2(["/permission <preset>"])
  E3(["catalog()"])
  E4(["current(session) / permissions.currentValue"])
  E5(["agent/created -> pinInitialPermission"])
  P1{"CUSTOM_PRESET in this.presets<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:209"}
  P2{"ctx.shell.sandboxMode === undefined<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:215"}
  P3{"defaultPreset === CUSTOM_PRESET<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:220"}
  P5{"ctx.inject(['commands'], (commandCtx)<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:254"}
  P6{"name === ''<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:265"}
  P7{"!this.names.includes(name)<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:268"}
  P9{"this.autoAdmit === undefined ? [] : [AUTO_PRESET]<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:284"}
  P13{"this.autoAdmit === undefined<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:433"}
  P14{"preset === null && sandbox === null && approval === null && !seeded<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:438"}
  P15{"preset === null && effective !== CUSTOM_PRESET<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:448"}
  P10{"spec !== undefined && matches(spec)<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:354"}
  P11{"state.preset === AUTO_PRESET && spec?.sandbox === sandbox && approval === 'never'<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:355"}
  B01["B01 mount binds default: config.defaultPreset.get() ?? inferredDefault<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:219"]
  B02["B02 mount refused: no derivable default"]
  B03["B03 mount refused: reserved preset name"]
  B04["B04 mount refused: unconfined executor"]
  B05["B05 command hidden"]
  B06["B06 bare invocation reports state"]
  B07["B07 unknown preset rejected"]
  B08["B08 preset switched: this.apply(agent.session, name, (policy) => { this.ctx.approval.setPolicy(agent, policy) })<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:271"]
  B09["B09 catalog gains auto only while registered"]
  B10["B10 current: recorded selection wins shared-bundle tie"]
  B11["B11 current: recorded auto under never"]
  B12["B12 current: return CUSTOM_PRESET<br/>vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:360"]
  B13["B13 pinned auto without its integration"]
  B14["B14 fresh session pinned with the user default"]
  B15["B15 seeded session keeps its knobs"]
  E1 --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "yes" --> B02
  P3 -- "no" --> B01
  E2 --> P5
  P5 -- "absent" --> B05
  P5 -- "present" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B08
  E3 --> P9
  P9 -- "autoAdmit === undefined: auto omitted" --> B09
  P9 -- "auto live: auto appended" --> B09
  E4 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> B12
  E5 --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> P15
  P15 --> B15
```

## Invariants and traps

- The Auto bundle is a module constant, not configuration: `sandbox: 'danger-full-access'`, `approval: 'ask'` — enforced at `vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:83`-`86`. Rotating it changes what every restored `auto` session means.
- `custom` must stay unreachable as a selection: `names` never contains it (`index.ts:284`), the command rejects it (`index.ts:268`), and `set()`/`apply()` reach `resolve()` which throws `unknown preset` (`index.ts:371`-`372`). `optionOf('custom')` is the only constructor of the display entry (`index.ts:385`).
- A switch writes only what changed: the selection event is appended under `current !== name` (`index.ts:416`) while each knob is written under its own inequality (`index.ts:409`, `index.ts:412`). Removing either guard changes the session log shape for every switch, and the selection guard is what makes two presets sharing a bundle distinguishable (B10).
- The projection is a versioned, strict fold: `stateVersion: 2` (`index.ts:241`) with `zod.object(...).strict()` (`index.ts:107`-`116`); a new knob event type needs both. Unrelated events return the same state reference (`index.ts:141`-`142`), which is the registry's change gate.
- Readiness is a precondition, not a fallback: before projection registration completes, `permissionState` throws `permission: presets are not ready` (`index.ts:328`-`329`), so Agent creation during activation is rolled back (see `tests/initialization.spec.ts:72`). The `agent/created` listener is installed *before* registration (`index.ts:233`) and with `prepend: true` (`index.ts:235`) so pinning precedes ordinary creation observers.
- `permission/preset` is log-only user intent and never enters the model transcript (`index.ts:45`-`54`); the knob events are what execution, narration and replay read.
- `permission-presets/catalog-changed` is payload-free and fires only on Auto register/unregister (`index.ts:461`); consumers must subscribe first, then re-read `catalog()`. The catalog is a process snapshot, not session history, so it appends no Session event and no projection frame.
- A configured default must be a configured preset: enforced by `Object.hasOwn` at `index.ts:226` when `defaultPreset` is re-read, but only *after* mount for later settings edits — removing a referenced preset from the table requires the Config edit in the same breath.
- Not rows (one-clause reasons): `spec.name ?? name` label fallback and the `description` spread (`index.ts:389`) are presentation of an already-chosen option; `emitCatalogChanged` swallowing listener throws to a warn (`index.ts:465`-`471`) is logging; the `settings.configure({ auto: false })` call (`index.ts:206`) is a settings-editor presentation flag owned by `dsh-settings`, not a decision this package routes on.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/interaction/permission-presets/tests/projection.spec.ts
pnpm vitest run packages/interaction/permission-presets
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/`, `tests/` and `locale/` hold no deeper unit that owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/interaction/permission-presets`
<!-- study:end -->
