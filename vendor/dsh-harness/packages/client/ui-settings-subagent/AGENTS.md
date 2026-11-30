# ui-settings-subagent

<!-- study:begin -->
## Scope

The Subagent section of the web GUI's **Plugins** page: the browser page a user opens to set how deep and how wide delegation may go, and which exact provider/model routes an agent may pick for its subagents. Callers get one `plugins.item` card that is present only while the Host serves at least one of the two settings namespaces it edits, renders one section per served namespace, and saves both through a single footer action that writes each namespace separately under its own revision fence. It owns no settings namespace and no model-visible surface; the values it edits belong to the Host delegation plugins, and the page is pure presentation over `ctx.configForms` scopes and the `remote.session` model catalogue.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | Loader row for the package's Node entry (`main` → `lib/index.js`); body is empty | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/index.ts:11` |
| Client plugin `apply` | `exports["./client"]` value imported by the client module system; `inject = ['slots', 'locale', 'remote', 'remote.session', 'configForms']` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:59` |
| `plugins.item` page | `ctx.slots.register({ name: 'plugins.item', id: 'subagent', order: 10, … })`, only inside `ctx.configForms.whileServed` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:85` |
| Locale dictionary | `ctx.locale.register('settings.subagent', { zh, en, ja, es, fr, de, ru, pt })` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:61` |
| Card component | renderer binds `SubagentCard` with `subagentCardFace(limitsFace, modelsFace)` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/SubagentCard.tsx:22` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host half inert | the plugin loads with no host-side behaviour; only a Loader row appears | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/index.ts:11` | any profile boot including the package | default of the host entry point; the browser half is reached through `exports["./client"]` |
| `B02` | page mounted | a **Subagent** item (order 10) appears under the Plugins page whenever one namespace is served | `ctx.configForms.whileServed([SUBAGENT_NS, SUBAGENT_MODEL_SELECTION_NS], () => ctx.slots.inject('plugins.item', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:85` | Host serves only `subagent-model-selection-settings` | cross: `ui-settings` owns `whileServed` re-run/removal |
| `B03` | page absent | no Plugins-page item is registered at all | neither `subagent` nor `subagent-model-selection-settings` is served, so the `whileServed` body never runs | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:85` | a Host build without the delegation plugins | default of the client entry point |
| `B04` | summary view | the card collapses to one localized sentence instead of the form | `props.view === 'summary'` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/SubagentCard.tsx:27` | Plugins page collapsed list | no controls, no save footer |
| `B05` | section hidden | only the sections whose namespace the Host serves render; the page still mounts | `limits.available` / `models.available` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/SubagentCard.tsx:32` | Host serves `subagent` only → limits section alone (`…SubagentCard.tsx:41` hides models) | `available` is `snapshot.status === 'ready'`, owned by `ui-primitives`/`ui-settings` (`cross:`) |
| `B06` | save blocked | the footer action writes nothing and both drafts stay staged | `if (!state.available \|\| !state.writable \|\| !state.dirty \|\| state.invalid \|\| state.saving) return` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-card-controller.ts:66` | model switch on with zero routes selected | a model conflict alone sets `invalid` via `…subagent-card-controller.ts:39` |
| `B07` | one save, two namespaces | model routes are written first, then limits; a refused limits write leaves the model write landed | `if (modelState.available && modelState.dirty) models.save()` and `if (limitState.available && limitState.dirty) limits.save()` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-card-controller.ts:67` | both namespaces dirty, limits value below floor | no rollback across namespaces (`…subagent-card-controller.ts:68`) |
| `B08` | limit draft invalid | the field reports invalid and the save stays blocked | `Number.isSafeInteger(value) && value >= minimum && !Object.is(value, -0)` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-limits-card-controller.ts:36` | `maxActiveSubagents` = `0` (floor 1), or `maxDepth` = `1.5` | floors `limitField('maxDepth', 0)` / `limitField('maxActiveSubagents', 1)` (`…:48`); `-0` rejected |
| `B09` | staging controls inert | a click on the switch or a route checkbox changes nothing | `if (!this.enabled() \|\| this.saving \|\| !this.scope.getSnapshot().writable) return` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-model-selection-card-controller.ts:228` | read-only settings document; switch off → every checkbox disabled | switch has its own wider guard `if (this.disposed \|\| snapshot.status !== 'ready' \|\| !snapshot.writable \|\| this.saving) return` (`…:219`) |
| `B10` | enable needs a route | save refuses, nothing is written, the fieldset shows the "at least one" message | `(desiredEnabled && desired.length === 0)) return` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-model-selection-card-controller.ts:268` | turn the switch on with no adapter route ticked | `invalid` is published for the same case (`…:342`) |
| `B11` | revision conflict | the draft is kept but refused; a conflict notice replaces the write | `if (this.draftRoutes !== undefined && snapshot.revision !== this.draftRevision) {` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-model-selection-card-controller.ts:269` | another tab commits the model document while this card holds a draft | draft revision captured at `…:212`; fence passed to `scope.mutate(…, this.draftRevision)` at `…:286` |
| `B12` | catalogue settlement | `loading` → route checkboxes, or a `role="alert"` failure with **Retry**; a partially failed provider keeps the rest and adds a notice | `if (response.ok) {` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-model-selection-card-controller.ts:323` | `remote.session.modelCatalog()` returns `{ ok: true, failures: [ … ] }` → rows plus the partial notice (`…:325`) | error arm at `…:328`; duplicate loads suppressed by `if (this.disposed \|\| this.catalogStatus === 'loading') return` (`…:316`) |
| `B13` | stored route not advertised | the stored provider/model stays listed under "Saved but currently unavailable" and remains removable | `for (const route of storedByKey.values()) {` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-model-selection-card-controller.ts:106` | route saved last week, its adapter uninstalled | emitted with `available: false` (`…:113`); joining only the live catalogue would make the route unclearable |
| `B14` | catalogue invalidated | a new model catalogue is fetched, keeping any staged draft | `ctx.remote.$on('llm/adapters-updated', () => { models.refreshCatalog() })` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:73` | an adapter preset is installed | same handler on `settings/document-updated` (`…:77`); refresh keeps the draft (`…:298`–`:303`) |
| `B15` | connection reset | staged route changes are dropped, candidates cleared, catalogue reloaded | `ctx.on('connection/reset', () => { models.resetConnection() })` | `vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:81` | transport reconnect | `resetConnection` clears drafts and bumps `saveGeneration` (`…subagent-model-selection-card-controller.ts:306`) |

Excluded: `discard`'s `).saving) return` guard (`…subagent-card-controller.ts:74`) — the Save/Discard controls are already disabled from the same `saving` state, so the guard changes no visible outcome; the unchanged-save guard `(this.currentEnabled() === desiredEnabled && sameRoutes(this.currentRoutes(), desired))` (`…subagent-model-selection-card-controller.ts:267`) — a save that rewrites the committed value emits no changed value; `sameRoutes` (`…:120`) and the `catalogGeneration`/`saveGeneration` counters are late-settlement plumbing whose only observable effect is already covered by `B11`/`B12`/`B15`; `enabled && desired.length === 0` in `projection()` (`…:342`) only sets the flag read by `B06`/`B10`.

## Selection paths

```mermaid
flowchart TD
  E1(["apply() host — no behaviour<br/>src/index.ts:11"])
  E2(["apply(ctx) — src/client/index.ts:59"])
  P1{"ctx.configForms.whileServed([SUBAGENT_NS, SUBAGENT_MODEL_SELECTION_NS],<br/>src/client/index.ts:85"}
  P2{"props.view === 'summary'<br/>src/client/SubagentCard.tsx:27"}
  P3{"limits.available / models.available<br/>src/client/SubagentCard.tsx:32"}
  P4{"!state.available #124;#124; !state.writable #124;#124; !state.dirty #124;#124; state.invalid #124;#124; state.saving<br/>src/client/subagent-card-controller.ts:66"}
  P5{"Number.isSafeInteger(value) && value >= minimum && !Object.is(value, -0)<br/>src/client/subagent-limits-card-controller.ts:36"}
  P6{"!this.enabled() #124;#124; this.saving #124;#124; !this.scope.getSnapshot().writable<br/>src/client/subagent-model-selection-card-controller.ts:228"}
  P7{"(desiredEnabled && desired.length === 0)) return<br/>src/client/subagent-model-selection-card-controller.ts:268"}
  P8{"if (this.draftRoutes !== undefined && snapshot.revision !== this.draftRevision)<br/>src/client/subagent-model-selection-card-controller.ts:269"}
  P9{"if (response.ok)<br/>src/client/subagent-model-selection-card-controller.ts:323"}
  P10{"for (const route of storedByKey.values())<br/>src/client/subagent-model-selection-card-controller.ts:106"}
  E3(["ctx.remote.$on('llm/adapters-updated', () => { models.refreshCatalog() })<br/>src/client/index.ts:73"])
  E4(["ctx.on('connection/reset', () => { models.resetConnection() })<br/>src/client/index.ts:81"])
  B01["B01 host half inert"]
  B02["B02 page mounted"]
  B03["B03 page absent (default)"]
  B04["B04 summary view"]
  B05["B05 section hidden"]
  B06["B06 save blocked"]
  B07["B07 one save, two namespaces"]
  B08["B08 limit draft invalid"]
  B09["B09 staging controls inert"]
  B10["B10 enable needs a route"]
  B11["B11 revision conflict"]
  B12["B12 catalogue settlement"]
  B13["B13 stored route not advertised"]
  B14["B14 catalogue invalidated"]
  B15["B15 connection reset"]
  E1 --> B01
  E2 --> P1
  P1 -- "served: page registered" --> B02
  P1 -- "served: card render" --> P2
  P1 -- "neither served" --> B03
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "not served" --> B05
  P3 -- "served" --> P4
  P3 -- "served: limit fields" --> P5
  P5 -- "invalid draft" --> B08
  P4 -- "blocked" --> B06
  P4 -- "passes with a dirty section" --> B07
  P3 -- "model section" --> P6
  P6 -- "inert click" --> B09
  P6 -- "enabled" --> P7
  P7 -- "no route while enabling" --> B10
  P7 -- "valid draft" --> P8
  P8 -- "revision moved" --> B11
  P3 -- "catalogue request" --> P9
  P9 -- "ready / partial / error" --> B12
  P3 -- "stored routes" --> P10
  P10 -- "not advertised" --> B13
  E3 --> B14
  E4 --> B15
```

## Invariants and traps

- **Both namespaces are spelled here, never imported.** `SUBAGENT_NS = 'subagent'` (`vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:50`) and `SUBAGENT_MODEL_SELECTION_NS = 'subagent-model-selection-settings'` (`vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/subagent-model-selection-card-controller.ts:9`) must match the Host plugins' `name` — the model one is `packages/subagent/tool-subagent/src/model-selection-settings.ts:94`. A client package may not runtime-import a Host package, so a rename there silently empties this page rather than failing the build. `cross: tool-subagent`.
- **The model draft is fenced by the revision it read.** The revision is captured when the draft opens (`…subagent-model-selection-card-controller.ts:212`) and handed back to `scope.mutate` (`…:279`–`:286`); a newer Host revision produces `conflicted` and no write (`…:269`). Dropping the fence turns a conflict into a silent overwrite of another tab's routes.
- **One footer, two independent writes.** Model routes land before limits (`…subagent-card-controller.ts:67`–`:68`); the README's "the writes are independent" claim is this ordering, not a transaction — a rejected section keeps its draft and reports `failed` while the other stays committed (`…subagent-model-selection-card-controller.ts:290`).
- **A conflict blocks the footer even though neither section is invalid.** `invalid` folds `models.available && models.dirty && models.conflicted` (`…subagent-card-controller.ts:39`), so `B06` blocks the save before `B10`/`B11` are reached.
- **The catalogue is joined, never replaced.** Candidates are live routes plus stored routes the adapter no longer advertises, marked `available: false` (`…subagent-model-selection-card-controller.ts:106`–`:116`); rendering only the catalogue hides a chosen route and makes it unclearable.
- **`dispose()` is the only thing that suppresses late settlements.** `saveGeneration` and `catalogGeneration` are bumped there (`…subagent-model-selection-card-controller.ts:169`–`:170`), in `resetConnection` (`…:308`) and in `refreshCatalog` (`…:298`); both are held by effects in `apply` (`…src/client/index.ts:63`, `:84`), so a missing disposer makes a torn-down card publish.
- **Limit clearing is not this package's rule.** The subclass only passes non-`set` parse results through (`…subagent-limits-card-controller.ts:34`); an empty draft clears the override and saves, restoring the Host default. Owned by `ui-primitives` (`settingsNumberField`, `packages/client/ui-primitives/src/settings-form/form-model.ts:156`). `cross: ui-primitives`.
- **Every control is gated on `writable`, not on the switch.** Read-only settings disable the limit fields (`…SubagentLimitsFields.tsx:44`), the switch and checkboxes (`…SubagentModelSelectionFields.tsx:49`, `:69`) and the retry button (`…:87`); the controller guards repeat the check, so a disabled control and an ignored click agree.
- **Page copy and title come from `settings.subagent`.** The registration passes `label: () => t('subagentTitle')` and `locale: NS` (`vendor/dsh-harness/packages/client/ui-settings-subagent/src/client/index.ts:89`–`:90`); a new string added to the component without a key in `locales.ts` fails `verify-client-ui-i18n`, not the type check.

## Verify

```sh
# from vendor/dsh-harness
pnpm run test:gui     # vitest run packages/client packages/host — includes this package's three specs
pnpm run typecheck
pnpm --filter @deepseek-ai/dsh-client-ui-settings-subagent bundle   # rebuild lib/client.js before probing a live dsh web server
```

Specs: `tests/apply.client.spec.ts` (page registration, teardown, catalogue invalidations), `tests/controllers.client.spec.ts` (both controllers and the shared save), `tests/card.client.spec.tsx` (rendered card, sections, read-only and summary views).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds the two build faces (Node stub and browser half) and the tests live at package level.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573 HEAD -- vendor/dsh-harness/packages/client/ui-settings-subagent`
<!-- study:end -->
