# @deepseek-ai/dsh-client-ui-plugin-market

<!-- study:begin -->
## Scope

The Discover tab of the Web **Plugins** page. The package reads plugin-market indexes through the `remote.pluginMarket` / `remote.pluginRegistryProbe` Remotes and turns them into one user-visible surface: a tab contributed to `plugins.tab`, a toolbar that picks the index, searches, filters and sorts, a card list with one install/update/open action per entry, an entry page with the version's Markdown detail document, a source-editor dialog, and an install confirmation that hands the chosen version's spec to the Plugins page. It owns no install transaction and no index fetching, validation, matching or paging — those belong to the Host `plugin-market` service; what this package decides is *what the user sees and which read is in flight*. Its second caller is the Plugins page (`ui-plugin-manager`), which declares the `plugins.tab` slot and supplies `install` / `update` / `openPackage` owner props.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis client plugin `apply` | profile boots the row; services come from `inject` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/index.ts:38` |
| `plugins.tab` contribution `discover` | Plugins page renders the tab ledger and mounts `DiscoverSection` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/index.ts:55` |
| `DiscoverSection` render | user opens the Plugins page and selects **Discover** | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:595` |
| `PluginDetailSection` render | an entry page renders its version's detail document | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/PluginDetailSection.tsx:25` |
| Search field debounce (250 ms) | user types in the Discover search box | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:444` |
| Injected `DiscoverFace` actions | the registered component calls `face.*` (`market-store.ts:187`) | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:187` |
| Host invalidation events | Host emits `plugin-market/changed`, `plugin-manager/changed`, `connection/reset` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/index.ts:44` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Discover tab contribution | the Plugins page shows a **Discover** tab labelled from the `pluginMarket` dictionary and mounts `DiscoverSection` with the injected `face`; the contribution leaves with the caller's fiber | `ctx.slots.inject('plugins.tab', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/index.ts:55` | any `dsh web` profile with `remote.pluginMarket` present | default of `apply`; `plugins.tab` is declared by `ui-plugin-manager` (`packages/client/ui-plugin-manager/src/client/slot-contract.ts:141`), and the registration waits for that declaration instead of failing |
| `B02` | sort follows search text | typing the first words switches **Default order** to **Best match**; clearing the text switches back; an order chosen while text is present is kept | `was && !blank && query.sort.kind === 'index'` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/presentation.ts:26` | empty field with Default order, type `git` → sort menu shows Best match | second arm on the same line is `blank && query.sort.kind === 'relevance'` (`presentation.ts:28`); both arms sit in one ternary |
| `B03` | invalidation while tab unrendered | a host change or reset before the tab ever rendered fetches nothing; the tab reads sources from scratch when it first renders | `this.state().status !== 'idle'` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:248` | `plugin-market/changed` arrives while the user is on the Installed tab | cross: `ui-plugin-manager` emits `plugin-manager/changed`; listeners registered at `index.ts:44-50` |
| `B04` | first-render skeleton | four card skeletons under `role="status"`, search box and index menu absent | `state.status === 'idle' \|\| state.status === 'loading'` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:603` | open Plugins → Discover for the first time | `initial status` is `idle` (`market-store.ts:133`); `ensure` fires once on mount (`DiscoverSection.tsx:601`) |
| `B05` | source list failed | red alert "source list could not be read" plus **Retry**, in place of the whole tab | `state.status === 'error'` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:605` | `pluginMarket.listIndexes()` answers `ok: false` | Retry calls `props.reload`, which re-reads unconditionally (`market-store.ts:194`) rather than honouring the idle guard of `B03` |
| `B06` | no index source | empty state: default artwork, title, explanation, and a primary **Add index source** button that opens the source dialog | `state.listing === null` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:612` | fresh profile with `setIndexes([])` returning `ok: true` | the read that reaches it is `if (selected === null) this.patch({ listing: null })` (`market-store.ts:309`) |
| `B07` | browser (list) | toolbar (index menu, search, labels menu, sort menu, refresh), optional category pills, failure banner with **Retry**, and either cards, an empty-results sentence, or **Show more** | `state.listing === null` — false arm (the `else` of the chain at `DiscoverSection.tsx:612`) | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:623` | one index selected, first page of 50 entries loaded | default of the `DiscoverSection` render; `Browser` is keyed by `state.listing.url` (`DiscoverSection.tsx:625`), so switching index remounts the component-local search text and open entry |
| `B08` | Update offered | the entry's only action is **Update**; pressing it calls the Plugins page's `update({ packageName, version, spec })` without a Discover dialog | `target !== undefined` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:109` | Git-installed bundle at an older commit, newest stable version marked `update` | precedence: this arm is tested before `B09` and `B10`, so an installed-but-updatable entry shows Update, not "Installed". Target selection in `updateTarget` (`DiscoverSection.tsx:84-88`) prefers `presentedVersion`, else the newest non-prerelease update, and requires `installable(version.compatibility)` |
| `B09` | installed / provided action | a ghost button labelled Installed, Update available, or Provided by DSH; pressing it calls `openPackage(name)` to jump to that bundle's page on the Installed tab | `status !== 'not-installed'` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:118` | entry whose `installation.status` is `'provided'` | label chosen by `status === 'update-available' ? 'statusUpdate' : status === 'provided' ? 'statusProvided' : 'statusInstalled'` (`DiscoverSection.tsx:121`); this arm is inert when `B08` already matched |
| `B10` | install blocked | **Install** renders disabled (`aria-disabled`, `.blocked`) with a tooltip naming the running runtime version; no dialog opens | `!version.compatibility.compatible && !version.compatibility.exempted` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/DiscoverSection.tsx:125` | entry whose default version requires `dsh >=0.3` while the app runs 0.2.2 | third arm of the same `EntryAction` chain; an exempted version falls through to an enabled **Install** |
| `B11` | index selection after a list read | the newly added source becomes the selected index and its first page loads; otherwise the previous selection is kept if still listed, else the first index, else no listing | `this.selectAdded && last !== undefined` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:304` | user adds a second source URL in the dialog | the `selectAdded` flag is set by `addSource` (`market-store.ts:215`) and cleared after use (`:307`); empty index list also forces `editing: false` (`:308`) |
| `B12` | index document replaced mid-load | first replacement silently restarts the whole read from offset 0; a second replacement settles a **changed** failure whose **Retry** re-runs the same `load` | `restarted` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:340` | index republished between page 1 and page 2 | comparison is `answer.value.fetchedAt === value.fetchedAt` (`market-store.ts:338`); the restart arm sets `restarted = true` and drops `value` (`:344-345`), so pages are never mixed across documents |
| `B13` | undeclared filter or sort dropped | a label pill, category selection, or sort key the answering index no longer declares disappears from the toolbar and the list reloads with the reduced query | `declared !== query` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:349` | index republished without the previously selected label | reduction rules in `declaredQuery` (`presentation.ts:38-44`); the reload passes `refresh: false` so the second read may hit the Host cache |
| `B14` | npm detail read asks the registry probe | an npm version's detail read first awaits the Host registry comparison and passes `npmFileSources: ['npmmirror']` only when npmmirror answered fastest; a Git version is read immediately | `request.npm` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:269` | entry page of an npm entry while npmmirror is the fastest registry | the flag comes from `npm: version.source.type === 'npm'` (`DiscoverSection.tsx:265`); the answer is discarded if a retry or reset took the key meanwhile (`market-store.ts:272`); npmmirror check at `market-store.ts:273` |
| `B15` | detail image addressing | absolute, protocol-relative, or fragment destinations are returned `undefined` and render as written by the Markdown primitive; any other destination becomes an authenticated Host URL under `api/plugin-market/detail-file` | `/^(?:[a-z][a-z\d+.-]*:\|\/\/\|#)/iu.test(destination)` | `vendor/dsh-harness/packages/client/ui-plugin-market/src/client/market-store.ts:231` | detail document with `images/shot.png` vs `https://cdn.example/x.png` | the Host URL is resolved against `document.baseURI` (`market-store.ts:232`), so a deployment prefix and the desktop `dsh-app://app/` origin survive; `DETAIL_FILE_ROUTE` at `market-store.ts:147` |

Excluded, because no caller can tell them apart: the failure-code → message maps (`market-store.ts:137-143`, `:149-151`, `PluginDetailSection.tsx:7-14`, `DiscoverSection.tsx:30-42`), which only choose a localized string, the `PAGE_SIZE`/`MAX_PAGE` page arithmetic (`market-store.ts:331`), and the `/* v8 ignore */` sort-key arm (`DiscoverSection.tsx:489-490`).

## Selection paths

```mermaid
flowchart TD
  E1(["client plugin apply<br/>src/client/index.ts:38"]) --> B01["B01 discover tab registered<br/>ctx.slots.inject('plugins.tab', ...)<br/>src/client/index.ts:55"]
  E2(["Plugins page mounts DiscoverSection<br/>src/client/DiscoverSection.tsx:595"]) --> P1{"state.status === 'idle' || state.status === 'loading'<br/>src/client/DiscoverSection.tsx:603"}
  P1 -- "yes" --> B04["B04 first-render skeleton"]
  P1 -- "no" --> P2{"state.status === 'error'<br/>src/client/DiscoverSection.tsx:605"}
  P2 -- "yes" --> B05["B05 source list failed + Retry"]
  P2 -- "no" --> P3{"state.listing === null<br/>src/client/DiscoverSection.tsx:612"}
  P3 -- "yes" --> B06["B06 no index source + Add index source"]
  P3 -- "no" --> B07["B07 browser list (default)"]
  E3(["entry card / entry page head renders EntryAction<br/>src/client/DiscoverSection.tsx:102"]) --> Q1{"target !== undefined<br/>src/client/DiscoverSection.tsx:109"}
  Q1 -- "yes" --> B08["B08 Update -> page update dialog"]
  Q1 -- "no" --> Q2{"status !== 'not-installed'<br/>src/client/DiscoverSection.tsx:118"}
  Q2 -- "yes" --> B09["B09 Installed / Update available / Provided"]
  Q2 -- "no" --> Q3{"!version.compatibility.compatible && !version.compatibility.exempted<br/>src/client/DiscoverSection.tsx:125"}
  Q3 -- "yes" --> B10["B10 Install disabled + tooltip"]
  Q3 -- "no" --> N1["Install -> Discover ConfirmDialog"]
  E4(["user types in the search field<br/>src/client/DiscoverSection.tsx:444"]) --> W1{"was && !blank && query.sort.kind === 'index'<br/>src/client/presentation.ts:26"}
  W1 -- "yes" --> B02["B02 Default order -> Best match"]
  W1 -- "no" --> N2["sort kept, or Best match -> Default order when cleared"]
  E5(["host event before first render<br/>src/client/index.ts:44"]) --> S1{"this.state().status !== 'idle'<br/>src/client/market-store.ts:248"}
  S1 -- "no" --> B03["B03 stay idle, no fetch"]
  S1 -- "yes" --> N3["re-read sources (listing reload)"]
```

```mermaid
flowchart TD
  C1(["pluginMarket.listIndexes settles<br/>src/client/market-store.ts:292"]) --> I1{"this.selectAdded && last !== undefined<br/>src/client/market-store.ts:304"}
  I1 -- "yes" --> B11["B11 newly added source selected"]
  I1 -- "no" --> N4["previous index kept if listed, else first, else no listing"]
  C2(["listing page answers<br/>src/client/market-store.ts:332"]) --> R1{"restarted<br/>src/client/market-store.ts:340"}
  R1 -- "yes (second replacement)" --> B12["B12 changed failure + Retry"]
  R1 -- "no (first replacement)" --> N5["restart read from offset 0"]
  C3(["first page settled<br/>src/client/market-store.ts:348"]) --> D1{"declared !== query<br/>src/client/market-store.ts:349"}
  D1 -- "yes" --> B13["B13 undeclared filter/sort dropped, reload"]
  D1 -- "no" --> N6["publish ready results"]
  C4(["PluginDetailSection mounts or language changes<br/>src/client/PluginDetailSection.tsx:25"]) --> M1{"request.npm<br/>src/client/market-store.ts:269"}
  M1 -- "yes" --> B14["B14 registry probe -> npmFileSources: ['npmmirror']"]
  M1 -- "no" --> N7["read at once"]
  C5(["detail Markdown image<br/>src/client/market-store.ts:230"]) --> G1{"/^(?:[a-z][a-z\d+.-]*:\|\/\/\|#)/iu.test(destination)<br/>src/client/market-store.ts:231"}
  G1 -- "yes" --> B15["B15 image left as written"]
  G1 -- "no" --> N8["rewrite to api/plugin-market/detail-file"]
```

## Invariants and traps

- A detail read is keyed by language as well as by request (`detailKey` = `JSON.stringify([language, request])`, `market-store.ts:79-81`), and the section loads whenever the snapshot has no entry for that key (`PluginDetailSection.tsx:31-32`). Loading once per entry instead of per key would leave a language switch on a permanent skeleton.
- A connection reset must forget every detail read (`detailsReset`, `market-store.ts:241-244`, invoked from `index.ts:46-49`): a restarted Host no longer knows the document ids that address images, so a kept entry would render broken images. The reset deliberately leaves the listing intact.
- Only the newest read of a key may settle it: `detailReads.get(key) === read` plus the `disposed` flag (`market-store.ts:265`), with `retryDetail` bumping the sequence (`market-store.ts:229-230`, `:260`). Adding a settle path that skips `current()` publishes a stale document over a newer one.
- `const { remote } = this.ctx` is captured before the first await (`market-store.ts:264`): the plugin context may be disposed while the registry comparison runs. Any new read must take its services before awaiting for the same reason.
- The listing stores the query its results answer (`answered`), and the empty-results wording reads `listing.answered`, not `query` (`DiscoverSection.tsx:571`): during a running or failed query change `query` is ahead of the shown results, so reading it would label a populated index "no matches".
- `EntryAction` order is a precedence chain — Update, then installed, then blocked, then install (`DiscoverSection.tsx:109`, `:118`, `:125`). Reordering it changes which single control a Git-installed entry offers.
- Installation never goes over an installed copy; only an update replaces one — the per-version **Install** is gated on `accepted && entry.installation.status === 'not-installed'` (`DiscoverSection.tsx:208`, comment at `:207`).
- `presentedVersion` assumes the Host lists at least one version and names a listed default (`presentation.ts:74-77`); the `?? entry.versions[0]` result is cast, so an empty `versions` array throws rather than degrading. Not enforced client-side.
- Every page request keeps `limit` at or below the Host's 100-entry bound via `Math.min(count - offset, MAX_PAGE)` (`market-store.ts:130`, `:331`); raising `PAGE_SIZE` without that clamp would be rejected by the Remote.
- Every product string goes through the `pluginMarket` namespace (`index.ts:29`, `:39`) and its typed key map (`index.ts:21-26`); a new `t('…')` without a dictionary entry fails typecheck, and hardcoded copy fails `verify-client-ui-i18n`.
- The component holds no subscription machinery: reactive facts arrive as the bound hooks `useDiscover` / `useDetails` / `useLocale` from the inject face (`market-store.ts:85-90`, `:104-107`); the unsent search text, the open entry, and the install choice are local state (`DiscoverSection.tsx:439-441`, `:600`).

## Verify

Not run in this study (read-only snapshot). Cheapest first:

```
pnpm exec vitest run packages/client/ui-plugin-market       # tests/presentation.client.spec.ts, market-store.client.spec.ts, discover.client.spec.tsx, plugin-detail.client.spec.tsx, node-plugin.client.spec.ts
pnpm run verify-client-ui-i18n
pnpm run test:gui
DSH_SNAPSHOT=replay pnpm run test:web                       # only when visible output changes
pnpm --filter @deepseek-ai/dsh-client-ui-plugin-market bundle   # before probing a live dsh web server; the registry serves lib/client.js, not sources
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/client/` is the whole browser half (no sub-domain directories), `src/index.ts` is an empty Host half, and `locale/*.json` is data.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-plugin-market`
<!-- study:end -->
