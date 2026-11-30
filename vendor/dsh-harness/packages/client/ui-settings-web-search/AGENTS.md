# ui-settings-web-search

<!-- study:begin -->
## Scope

The Plugins-page card that lets a user choose which provider the web client's search and fetch use, and edit the three settings namespaces behind them: `web` (`searchProvider`, `fetchProvider`), `web-deepseek-api` (`count`, `searchBilling`, `fetchBilling`, with the YAML-only `*BaseURL` / `*ApiKeyEnv` read back as an override tag), and `web-search-deepseek` (legacy Messages search's `baseURL`, `maxUses`, and the API key written through the credentials domain rather than the settings document). Callers get: a `plugins.item` slot contribution whose visibility follows the Host's `web` namespace, a staged form whose single Save writes the API and legacy sections before the provider selection, and a snapshot (`WebSearchCardState`) whose fields decide which control exists, is disabled, or is marked missing. The Host half is an empty `apply`: this package registers no service and no settings namespace of its own.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply()` | Loader row for `@deepseek-ai/dsh-client-ui-settings-web-search` (`main: lib/index.js`) | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/index.ts:11` |
| Browser plugin `apply(ctx)` | cordis fiber activation of the `./client` export; injects `slots`, `locale`, `remote`, `remote.credentials`, `remote.web`, `configForms` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:49` |
| `plugins.item` slot contribution | entry `id: 'web-search'`, `order: 20`, `label: () => t('title')`, component `WebSearchCard` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:72` |
| Injected page face | `save`, `discard`, `edit`, `resetField`, `selectProvider`, `selectBilling`, `retryProviders`, `resolveText` + `hooks.webSearchCard` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:575` |
| Forwarded events | `credentials/reference-updated`, `web/providers-changed`, `connection/reset` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:59` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty host half | the Host fiber activates with no service, namespace, or event registration; nothing but the Loader row exists | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/index.ts:11` | `cordis.yml` lists the package for the `web` profile; `ctx.configForms.get('web')` still comes from the `web` plugin | default for the host entry point; the browser half is discovered from `dsh.client` (`vendor/dsh-harness/packages/client/ui-settings-web-search/package.json:29`) |
| `B02` | page absent | no `web-search` entry on the Plugins page; a served card is retracted when the declaration collapses | `ctx.configForms.whileServed([WEB_NS], () => ctx.slots.inject('plugins.item', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:72` | a profile whose `web` plugin is disabled boots the client without the card | default for the browser half; `dsh.client.inject` is informational package edges only, not activation order (`vendor/dsh-harness/packages/client/ui-settings-web-search/package.json:31`) |
| `B03` | search = DeepSeek Search API | the Search section renders the result-count field and the Search billing menu below the provider menu | `if (id === PROVIDER_IDS.apiSearch) return this.api.shell().available ? 'deepseek' : 'none'` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:383` | `web.searchProvider = deepseek-search-api` while `web-deepseek-api` is served | an unserved `web-deepseek-api` collapses to B05; the `api` scope is bound at `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:53` |
| `B04` | search = legacy Messages | the Search section renders the API-key control, the Messages endpoint, and the max-uses field | `if (id === PROVIDER_IDS.legacySearch) return this.legacy.shell().available ? 'legacy' : 'none'` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:384` | `web.searchProvider = deepseek-official` while `web-search-deepseek` is served | `legacyKey` is `undefined` for every other kind (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:468`), so the key panel and the draft rule disappear together |
| `B05` | search = no panel | no provider-specific panel; a third-party provider shows the configure-in-its-plugin hint, an empty or unknown selection shows nothing | `return this.providers === undefined ? 'none' : 'plugin'` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:385` | a registered plugin provider named `acme-search`; or `searchProvider` unset | default; the earlier guard `if (id === '' \|\| !this.registered('search', id)) return 'none'` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:382`) covers empty and unregistered ids |
| `B06` | fetch = DeepSeek Fetch API | the Fetch section renders the Fetch billing menu | `if (id === PROVIDER_IDS.apiFetch) return this.api.shell().available ? 'deepseek' : 'none'` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:392` | `web.fetchProvider = deepseek-fetch-api` while `web-deepseek-api` is served | shares the `web-deepseek-api` availability with B03, so the two billing menus appear together or not at all |
| `B07` | fetch = no billing panel | `http` renders no panel and no hint; any other registered provider renders the configure hint; nothing else renders nothing | `return this.providers === undefined ? 'none' : 'plugin'` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:393` | `web.fetchProvider = http` (direct fetch), the shipped default | default; `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:390` rejects empty/unregistered ids and `:391` returns `local` without reading any scope |
| `B08` | Automatic entry offered | the provider menu's first entry is `Automatic`, mapping to the empty id; with a composed value the entry is absent | `auto: base?.searchProvider === undefined,` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:455` | a deployment that composes no `web.searchProvider` | fetch mirrors it at `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:461`; `base` is the deployment's composed layer (`:446`), not the user layer |
| `B09` | provider choice clears the override | choosing `Automatic` or the id the deployment composes stages a reset, so the saved document keeps no `web.*Provider` user entry and no overridden badge | `if (id === '' \|\| composed === id) this.selection.actions().resetField(field)` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:610` | deployment composes `searchProvider: deepseek-search-api`; the user picks DeepSeek Search API | any other id stages `edit` and writes a user-layer entry; `composed` comes from `base` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:609`) |
| `B10` | billing choice clears the override | choosing the composed billing stages a reset instead of a copy; an unset section reads as `auto` | `if (composed === billing) this.api.actions().resetField(field)` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:623` | no composed `searchBilling`, user picks `auto` → reset; picks `api-key` → a user-layer `searchBilling` | the `?? 'auto'` at `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:622` is the default that makes `auto` the clearing choice |
| `B11` | billing menu locked | a non-empty `*BaseURL` / `*ApiKeyEnv` in the served section shows a tag naming the fields and disables the menu, because the provider ignores billing while one is set | `.filter(name => (section?.[name] ?? '') !== '')` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:477`) and `disabled={props.disabled \|\| billing.advancedOverride.length > 0}` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/WebSearchCard.tsx:234`) | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:477` | `web-deepseek-api.searchBaseURL: https://…` in YAML → the Search billing menu is locked | the tag renders from `billing.advancedOverride` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/WebSearchCard.tsx:226`); those fields are never staged, so Save cannot clear the lock |
| `B12` | save stops after a refused section | the API/legacy writes happen first; a refused section returns before the selection save, so the provider choice is not written and every draft stays for correction | `if (form.shell().failed) return` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:642` | a read-only deployment refuses the legacy `baseURL` write → `web.searchProvider` is untouched and `saveFailed` shows | order is `[this.api, this.legacy]` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:639`), the selection is saved last (`:646`), clean or unserved sections are skipped (`:640`) |
| `B13` | save refused up front | Save does nothing at all: no write, no error, drafts unchanged, while the page is unavailable, has an invalid draft, or is already saving | `if (!state.available \|\| state.invalid \|\| state.saving) return` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:638` | `count` staged as `99` → `state.invalid`, pressing Save writes nothing | `invalid` producers: `count` outside 1–50 (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:298`) and `maxUses` below 1 (`:309`); blank stages `{ kind: 'clear' }` (`:296`, `:307`) |
| `B14` | key draft pinned to its reference | a staged key survives every republish while the key control is shown and the reference is unchanged; it is cleared once the control is hidden or `apiKeyEnv` renamed, and is never written under another reference | `if (this.keyShown() && this.draftRef === this.ref()) return` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:413` | type a key with `deepseek-official` selected, then switch Search to the DeepSeek Search API → the draft is dropped instead of being saved to a key nobody sees | the complement clears at `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:416`; the write uses `savingRef`, captured at `:645` before `selection.save()` and read at `:656`; `editKey` records `draftRef` on each keystroke (`:429`) |
| `B15` | provider list unreadable | menus keep the last successful list, or before any list only the selected id, and each menu shows the `providersFailed` notice with a Retry that re-reads | `this.providersFailed = !response.ok` | `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:497` | `remote.web.listProviders` rejects on a fresh page → two menus holding only their selected ids plus two notices | notice rendered at `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/WebSearchCard.tsx:293`; only the newest read publishes (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:495`); a later success clears the flag; `retryProviders` re-reads (`:592`) |

Not inventory rows, and why: menu ordering (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:362`) — presentation order only, no field or write differs; the pre-list single-entry menu (`:359`) and the appended `missing: true` entry (`:371`) — both are the shape of the same incomplete-list state B15 already reports; a `credentials/reference-updated` for a reference this page does not watch (`:567`) — the visible badge is unchanged; teardown guards `if (this.disposed || …` (`:494`, `:538`) — suppression after `dispose()` is unobservable to a caller that has already dropped the card.

## Selection paths

```mermaid
flowchart TD
  EH(["host Loader row<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/index.ts:11"]) --> B01["B01 empty host half"]
  EB(["apply(ctx) in the ./client bundle<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:49"]) --> PS{"ctx.configForms.whileServed([WEB_NS], () => ctx.slots.inject('plugins.item', ...<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:72"}
  PS -- "retracted" --> B02["B02 page absent"]
  PS -- "served" --> P1{"id === PROVIDER_IDS.apiSearch<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:383"}
  P1 -- "yes" --> P1A{"this.api.shell().available<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:383"}
  P1A -- "yes" --> B03["B03 search = DeepSeek Search API panel"]
  P1A -- "no" --> B05["B05 search = no panel"]
  P1 -- "no" --> P2{"id === PROVIDER_IDS.legacySearch<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:384"}
  P2 -- "yes" --> P2A{"this.legacy.shell().available<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:384"}
  P2A -- "yes" --> B04["B04 search = legacy Messages panel"]
  P2A -- "no" --> B05
  P2 -- "no" --> P2B{"return this.providers === undefined ? 'none' : 'plugin'<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:385"}
  P2B -- "plugin or none" --> B05
  PS -- "served" --> P3{"if (id === PROVIDER_IDS.apiFetch) return this.api.shell().available ? 'deepseek' : 'none'<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:392"}
  P3 -- "yes" --> P3A{"this.api.shell().available<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:392"}
  P3A -- "yes" --> B06["B06 fetch = DeepSeek Fetch billing"]
  P3A -- "no" --> B07["B07 fetch = no billing panel"]
  P3 -- "no" --> B07
  PS -- "served" --> P4{"auto: base?.searchProvider === undefined,<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:455"}
  P4 -- "yes" --> B08["B08 Automatic entry offered"]
  P4 -- "no" --> P4N(["menu lists registered providers only"])
  EU(["gesture on the mounted card"]) --> P5{"if (id === '' || composed === id)<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:610"}
  P5 -- "yes" --> B09["B09 provider choice clears the override"]
  P5 -- "no" --> P5N(["user-layer provider entry staged"])
  EU --> P6{"if (composed === billing)<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:623"}
  P6 -- "yes" --> B10["B10 billing choice clears the override"]
  P6 -- "no" --> P6N(["user-layer billing staged"])
  EU --> P7{"disabled={props.disabled || billing.advancedOverride.length > 0}<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/WebSearchCard.tsx:234"}
  P7 -- "locked" --> B11["B11 billing menu locked"]
  P7 -- "open" --> P7N(["billing choice offered"])
  EU --> P8{"if (this.keyShown() && this.draftRef === this.ref()) return<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:413"}
  P8 -- "kept" --> B14["B14 key draft pinned to its reference"]
  P8 -- "cleared" --> B14N(["draft dropped, nothing written"])
  EU --> P9{"if (!state.available || state.invalid || state.saving) return<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:638"}
  P9 -- "refused" --> B13["B13 save refused up front"]
  P9 -- "proceeds" --> P10{"if (form.shell().failed) return<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:642"}
  P10 -- "failed" --> B12["B12 save stops after a refused section"]
  P10 -- "accepted" --> P10N(["sections and selection written"])
  EU --> P11{"this.providersFailed = !response.ok<br/>vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:497"}
  P11 -- "failed read" --> B15["B15 provider list unreadable"]
  P11 -- "read" --> P11N(["menus show the read list"])
```

## Invariants and traps

- **The key control's lock is the credential's, not the document's.** `disabled={!state.legacyKey.writable || state.saving}` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/WebSearchCard.tsx:103`) ignores `state.writable` deliberately: credentials and the settings document are separate stores with separate refusals. Reusing the form lock here makes a key the credentials domain accepts unwritable in a read-only deployment.
- **An unknown reference reads as writable.** `configured: view?.configured ?? false, writable: view?.writable ?? true` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:550`) leaves the control enabled and lets the Host refuse, rather than guessing a refusal in the page. `writable: false` only ever comes from the credentials domain's own answer.
- **Only the newest read publishes, and only while its reference is unchanged** (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:541`, `:542`); a save's readback keeps its own answer even when another read starts, which is what makes `writeKey`'s boolean trustworthy (`:660`).
- **A key write is addressed by `savingRef`, not by `ref()`.** It is fixed at `vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:645`, immediately before `this.selection.save()` (`:646`), and read at `:656`. Replacing it with `this.ref()` lets a provider change during the save redirect the key to a reference the user never typed it under.
- **A dropped key draft publishes once.** `publish()` returns while `droppingDraft` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:336`) because clearing the draft itself stages an edit that republishes; the single projection is set at `:343`.
- **The shell is composed across served forms.** `writable: served.every(...)` but `dirty`/`invalid`/`saving`/`failed` are `served.some(...)` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:436`–`:443`), so one read-only section locks Save for the whole page and one failed section marks the page failed.
- **A billing outside `BILLINGS` renders as `auto` without erasing the draft** (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:478`); drafts only enter through `selectBilling`, which pre-validates the value (`:620`–`:624`).
- **A reference switch forgets the old answer immediately** (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts:503`, used at `:529`–`:534`) — keeping it would report a key configured under a name nobody has checked.
- **`whileServed` is the only gate on the page.** The registration lives inside `configForms.whileServed([WEB_NS], …)` (`vendor/dsh-harness/packages/client/ui-settings-web-search/src/client/index.ts:72`); a bare `slots.register` into `plugins.item` would install the card for a Host that cannot serve any of its scopes, and that effect's disposer is the only thing that retracts it.

## Verify

```
# this unit only (vitest path filter from the repo root)
pnpm exec vitest run packages/client/ui-settings-web-search/tests/controller.client.spec.ts
pnpm exec vitest run packages/client/ui-settings-web-search/tests/card.client.spec.tsx
# inner loop for any client change
pnpm run test:gui
```

The unit's own suites are `vendor/dsh-harness/packages/client/ui-settings-web-search/tests/controller.client.spec.ts` (scopes, provider lists, credentials, save order), `…/tests/card.client.spec.tsx` (jsdom, rendered controls), `…/tests/apply.client.spec.ts` (what the browser half registers, when, and that it leaves with the fiber), and `…/tests/styles.client.spec.ts`. No build, install, or test run was performed for this study: the tree is a read-only vendored snapshot.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds only dictionaries exported as `./locale/*.json` (`vendor/dsh-harness/packages/client/ui-settings-web-search/package.json:27`), and there is no nested `package.json` below this root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-web-search`
<!-- study:end -->
