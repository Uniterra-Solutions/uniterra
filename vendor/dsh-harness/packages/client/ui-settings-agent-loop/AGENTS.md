# ui-settings-agent-loop

<!-- study:begin -->
## Scope

The **Agent loop** card on the web client's Plugins page and the page it opens: one numeric control, **Parallel tool calls**, over the `agent-loop` settings namespace that the agent loop registers. The browser half publishes this package's own dictionary, binds the namespace through `ctx.configForms.get`, and contributes `AgentLoopCard` to the Plugins page's `plugins.item` slot *while the Host serves `agent-loop`*; a Host that serves no such namespace shows no trace of the page. The node half is an empty `apply()`, present only so the Loader has a row. The page edits one field (`maxParallelToolCalls`), stages drafts, writes only on Save, and marks/resets a user-layer override. It owns no host behaviour and no settings namespace of its own.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin body | Loader calls the node-side `apply()` (no-op) | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/index.ts:10` |
| Client plugin body | host loads `exports["./client"]` and calls `apply(ctx)`; `inject` = `['slots', 'locale', 'configForms']` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:36`) | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:42` |
| Slot component `plugins.item` / `agent-loop` | the Plugins page renders the entry with `view` `'summary'` (list row) or `'page'` (opened card) | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:20` |
| Injected face (`edit`, `resetField`, `save`, `discard`) | `inject()` on the slot entry returns `hooks.agentLoopCard` plus the form actions, bound into the component's props | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts:57` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host half inert | the package can appear as a Loader row and has no host-side effect; nothing changes on the Host | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/index.ts:10` | Loader loads the package with no `agent-loop` namespace served | default path of the host entry point |
| `B02` | page present while served | one `plugins.item` entry appears: `id: 'agent-loop'`, `order: 30`, label `t('title')` in the active locale, `locale: NS`, face key `agentLoopCard` | `ctx.configForms.whileServed([AGENT_LOOP_NS], () => ctx.slots.inject('plugins.item', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47` | Host `settings.describe` lists `['agent-loop', 'shell']` → "Agent loop" / "Agent 循环" row | cross: `ui-settings` owns the gate — `if (watched && off === undefined) off = register(served)` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:313`) |
| `B03` | page absent or withdrawn | `slots.entries('plugins.item')` stays empty; when the Host stops serving the namespace the entry is removed and the card torn down | absence of the `whileServed([AGENT_LOOP_NS]` arm (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47`); withdrawal is `else if (!watched && off !== undefined) {` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:314`) | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47` | `bench(['shell'])` → 0 entries; then `settings/document-updated` with `agent-loop` → 1; then with `[]` → 0 | default path of the client entry point; `cross: ui-settings (whileServed)` |
| `B04` | summary one-liner | the list row renders the plain description text only; no input, no Save, no status line | `if (props.view === 'summary') return t('description')` | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:23` | Plugins page, Official group, "Agent loop" row closed → "Control how the Agent dispatches tool calls." | |
| `B05` | page view renders the form | the opened card shows one labelled numeric field plus Save; the field renders the effective value, empty when the section carries no number | absence of `props.view === 'summary'` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:23`) | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:24` | click the Agent loop row → "Parallel tool calls" input + "Save" | default path of the component entry point; also the arm when the document is writable |
| `B06` | read-only field disabled | the input renders the stored value but is not typeable; the page is not hidden | `disabled={!state.writable}` | `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:34` | Host `describe` answers `writable: false` → input `disabled`; Save also stays disabled | `writable` comes from the shell (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:240`); `SettingsForm` adds the read-only status line (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:59`) |
| `B07` | unavailable namespace | the form is replaced by a `role="status"` line with the `unavailable` copy; the field is not rendered at all | `if (!state.available) return <p className={css.unavailable} role="status">{labels.unavailable}</p>` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:55` | the card is rendered while the scope's status is not `'ready'` (failed read) → "This plugin is not loaded…" | cross: `ui-primitives`; shell `available` is `snapshot.status === 'ready'` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:239`) |
| `B08` | invalid draft blocks the save | the draft is kept, `aria-invalid` is set, the hint is replaced by `invalidNumber` copy, and Save does nothing | `invalid: plan.some(item => item.run === undefined && item.op === undefined)` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:242` | type `abc` (or `1e`) in Parallel tool calls → "Enter a number, or leave blank to use the default." | this page's spec is `settingsNumberField('maxParallelToolCalls')` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts:45`); quoted at `return Number.isFinite(parsed) ? { kind: 'set', value: parsed } : undefined` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:166`) |
| `B09` | nothing staged / unchanged draft | Save is disabled on open, and retyping the value the field already shows leaves it disabled | `dirty: plan.length > 0` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:241` | open the page and change nothing → Save greyed out; retype `10` over `10` → still greyed | driven by `const blocked = !state.dirty \|\| state.invalid \|\| state.saving` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:56`); retyping only differs when no write is planned (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:345`) |
| `B10` | rejected save keeps the draft | the failure copy appears under the control, the typed text stays, and Save becomes clickable again | `{state.failed ? <p className={css.failed} role="status">{labels.saveFailed}</p> : null}` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:62` | Host `mutate` resolves `false` (or throws) on `3` → "The deployment did not accept these values; they were left for you to correct." | `this.failed = !landed` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:313`); drafts are only cleared when `landed` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:312`) |
| `B11` | overridden value marked and resettable | an "Overridden" badge and a "Reset to default" button appear beside the label; the button is disabled on a read-only document | `{props.overridden` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/fields.tsx:79` | save `4` → badge "Overridden" + "Reset to default"; reset button `disabled` when `!state.writable` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/fields.tsx:86`) | the page spreads the field state in (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:35`); `overridden` is true when the write planned for the draft is a `set` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:265`) |
| `B12` | reset writes an unset | saving after Reset removes the user-layer entry; the field falls back to the deployment's base value and the badge disappears | `if (this.stored(field)) plan.push({ field, op: { op: 'unset', path: [field] } })` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:342` | value `4` overridden, click "Reset to default" then Save → `mutate([{ op: 'unset', path: ['maxParallelToolCalls'] }])` | reset stages a clear, it does not write: `onReset={() => { props.resetField('maxParallelToolCalls') }}` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:37`), `resetField: (field) => {` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:277`) |
| `B13` | blank draft saves as a clear | emptying the input and saving removes the override instead of reporting an error | `if (trimmed === '') return { kind: 'clear' }` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:164` | clear the field, press Save on a previously overridden value → same `unset` write as Reset | same outcome as `B12` by a different input; both paths must stay mutually consistent |
| `B14` | accepted save writes the number | one `set` op crosses the wire, then the draft clears: `dirty: false`, `overridden: true`, text reseeded from the Host | `else plan.push({ field, op: { op: 'set', path: [field], value: write.value } })` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:349` | type `4`, Save → `mutate([{ op: 'set', path: ['maxParallelToolCalls'], value: 4 }], undefined)`, snapshot `{ dirty: false, maxParallelToolCalls: { text: '4', overridden: true } }` | default path of the save action; the write is gated first by `if (!plan.length \|\| this.saving \|\| !this.scope.getSnapshot().writable` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:302`) |
| `B15` | leaving the page drops the draft | unmounting the card discards staged edits silently; reopening shows the stored value again | `useEffect(() => () => { discard.current() }, [])` | `vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:54` | type `4` without saving, close the card, reopen → field shows the previous value | `discard: () => {` clears staged edits and the failure flag (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:281`); the page also disposes its subscription on fiber teardown (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:46`) |

## Selection paths

```mermaid
flowchart TD
  E1(["host apply()<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/index.ts:10"])
  E2(["client apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:42"])
  E3(["AgentLoopCard(props)<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:20"])
  E4(["injected face edit / resetField / save / discard<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts:57"])
  P2{"ctx.configForms.whileServed([AGENT_LOOP_NS]<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47"}
  P4{"if (props.view === 'summary') return t('description')<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:23"}
  P7{"if (!state.available)<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:55"}
  P6{"disabled={!state.writable}<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:34"}
  P8{"invalid: plan.some(item => item.run === undefined && item.op === undefined)<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:242"}
  P9{"dirty: plan.length > 0<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:241"}
  P12{"if (this.stored(field)) -> op unset<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:342"}
  P13{"if (trimmed === '') return { kind: 'clear' }<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:164"}
  P14{"else -> op set<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:349"}
  P10{"state.failed ? saveFailed copy<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:62"}
  P11{"props.overridden<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/fields.tsx:79"}
  P15{"useEffect(() => () => { discard.current() }, [])<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:54"}
  B01["B01 host half inert<br/>export function apply(): void {}<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/index.ts:10"]
  B02["B02 page present while served<br/>whileServed([AGENT_LOOP_NS]<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47"]
  B03["B03 page absent or withdrawn<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47"]
  B04["B04 summary one-liner<br/>if (props.view === 'summary') return t('description')<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:23"]
  B05["B05 page view renders the form<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:24"]
  B06["B06 read-only field disabled<br/>disabled={!state.writable}<br/>vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:34"]
  B07["B07 unavailable namespace<br/>if (!state.available)<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:55"]
  B08["B08 invalid draft blocks the save<br/>invalid: plan.some(...)<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:242"]
  B09["B09 nothing staged<br/>dirty: plan.length > 0<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:241"]
  B10["B10 rejected save keeps the draft<br/>state.failed ? saveFailed : null<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:62"]
  B11["B11 overridden value marked<br/>props.overridden<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/fields.tsx:79"]
  B12["B12 reset writes an unset<br/>if (this.stored(field)) -> op unset<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:342"]
  B13["B13 blank draft saves as a clear<br/>if (trimmed === '') -> kind clear<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:164"]
  B14["B14 accepted save writes the number<br/>else -> op set<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:349"]
  B15["B15 leaving the page drops the draft<br/>useEffect(() => () => { discard.current() }, [])<br/>vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx:54"]

  E1 -->|"always"| B01
  E2 --> P2
  P2 -->|"yes"| B02
  P2 -->|"no"| B03
  E3 --> P4
  P4 -->|"yes"| B04
  P4 -->|"no"| P7
  P7 -->|"yes"| B07
  P7 -->|"no"| P6
  P6 -->|"yes"| B06
  P6 -->|"no"| B05
  E3 -->|"unmount"| P15
  P15 -->|"cleanup"| B15
  E4 -->|"edit / resetField"| P11
  P11 -->|"yes"| B11
  E4 -->|"save, draft invalid"| P8
  P8 -->|"yes"| B08
  P8 -->|"no"| P9
  P9 -->|"no"| B09
  P9 -->|"yes"| P12
  P12 -->|"yes"| B12
  P12 -->|"no"| P13
  P13 -->|"yes"| B13
  P13 -->|"no"| P14
  P14 -->|"default"| B14
  E4 -->|"save settles"| P10
  P10 -->|"yes"| B10
```

## Invariants and traps

- **Two halves, one package.** The node `apply` must stay empty (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/index.ts:10`); the browser half is reached only through `exports["./client"]` and the `dsh.client` declaration in `package.json`. Adding host behaviour here would need a Host package, which this client package must not depend on.
- **`AGENT_LOOP_NS = 'agent-loop'` is spelled, not imported.** The reason is stated in the source at `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts:10-12` ("a client package must not depend on a Host package"). Change the string and `whileServed` never matches, so the page silently disappears; the namespace itself is registered by the agent loop (`cross: core/agent-loop`).
- **The Host section carries one field only.** `agents` is deliberately excluded (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts:16-22`); a second spec added to the `SettingsFormModel` constructor (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts:45`) renders a control but writes a key the Host does not serve.
- **Registration lives inside `whileServed`, and the returned unregisterer is the effect's cleanup.** Replacing it with a bare `ctx.slots.register` would leave a dead Agent loop row on a deployment that stops serving the namespace — the exact case the Host-stops-serving test covers (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:47`). The card subscription is disposed by its own effect (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:46`), which must return a closure, not call `dispose()` eagerly.
- **`inject` is the required-service list** (`['slots', 'locale', 'configForms']`, `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:36`); a missing service means `apply` never runs: no dictionary, no page, no error visible to the user.
- **The dictionary namespace and the slot's `locale` must stay the same string.** `NS = 'settings.agentLoop'` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:33`), the `LocaleNamespaceMap` key (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:28`) and the registration's `locale: NS` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:48`) are one contract; a divergence renders raw keys in the card.
- **Slot identity is the page's address.** `id: 'agent-loop'`, `order: 30` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:48`) — renaming the id orphans the Plugins-page row; the label is a function so it re-reads the active locale (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:48`).
- **Controls never write; `save()` is the only write point.** `onEdit`/`onReset` stage only (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:36-37`), matching the form's single mutation site (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:309`). Adding a write to a control would bypass the invalid-draft guard (`B08`).
- **Read-only is rendered, not hidden.** `disabled={!state.writable}` (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx:34`) keeps the effective value visible while refusing edits; hiding the page would be a different, unrequested behaviour.
- **A refused save is sticky until the next edit.** `failed` is cleared by `stage()` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:357`) and by the next save, not by re-rendering; the drafts survive on purpose (`B10`).
- **The card's locale keys are a closed union** (`vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/locales.ts:6-9`) and all eight dictionaries (`en`, `zh`, `ja`, `es`, `fr`, `de`, `ru`, `pt`, `vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts:43`) must stay exhaustive; a new key without a translation fails the type check rather than rendering English in `zh`.
- **Ordering trap:** `B12` (Reset) and `B13` (blank draft) are the same write, and `B14` skips the write when the staged text equals the rendered value (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:345`) — which is why `B09`'s Save stays disabled. A change to the number `format` (`vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts:161`) can therefore silently make `10` vs `10.0` a no-op.

## Verify

```
# cheapest first: reopen the quoted predicate of each row (read-only)
sed -n '10p' vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/index.ts
sed -n '23p;34p' vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/AgentLoopCard.tsx
sed -n '42p;46p;47p;48p' vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/index.ts
sed -n '57p' vendor/dsh-harness/packages/client/ui-settings-agent-loop/src/client/agent-loop-card-controller.ts
sed -n '55p;56p;62p;54p' vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/SettingsForm.tsx
sed -n '164p;166p;241p;242p;342p;345p;349p' vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/form-model.ts
sed -n '79p' vendor/dsh-harness/packages/client/ui-primitives/src/settings-form/fields.tsx

# this unit's suites (client-side; not run by the study)
pnpm vitest run vendor/dsh-harness/packages/client/ui-settings-agent-loop/tests
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-agent-loop`
<!-- study:end -->
