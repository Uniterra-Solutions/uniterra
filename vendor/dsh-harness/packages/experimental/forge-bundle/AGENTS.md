# forge-bundle

<!-- study:begin -->
## Scope

A composition manifest, not code: the package's 2-line TypeScript entry exports nothing, and every runtime effect is the six `insert` rows in `cordis.patch.yml`. A caller gets one switch — enable this bundle in a profile — that mounts the forge change-request registry, the GitHub (`gh`) provider, the Session bindings, the model's `create_worktree` tool, and the Web/Desktop panel, with the worktree tool and the panel sharing the one `worktree` service so a single row override retunes both. The bundle ships in the official list switched off, and disabling it removes the panel and the tool while leaving existing checkouts and branches on disk.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Bundle patch (profile start) | profile lists `@deepseek-ai/dsh-experimental-forge-bundle` in its bundle list, so `dsh.bundle.patch` is applied | `vendor/dsh-harness/packages/experimental/forge-bundle/package.json:55` |
| Row override / disable by id | profile patch row `{ id: 'worktree', config }` or `{ id: 'forge-panel', disabled: true }` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:12` |
| Package import | `import '@deepseek-ai/dsh-experimental-forge-bundle'` | `vendor/dsh-harness/packages/experimental/forge-bundle/src/index.ts:2` |
| Locale metadata read | Plugins page card `meta.title` / `meta.description` / `meta.detail` for the display language | `vendor/dsh-harness/packages/experimental/forge-bundle/locale/en.json:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `worktree` service row | one shared worktree service exists; the panel's Worktree composer option and the model tool both read and write it, so a profile override of this row retunes both; one Session archive reclaims the checkout once | `id: worktree` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:2` | profile row `{ id: 'worktree', config: { directory: '.agents/custom-worktrees' } }` | cross: archive cleanup also needs the Workspace registry and Session query (`vendor/dsh-harness/packages/experimental/forge-bundle/README.md:40`); the panel keys its Plugins-page switch to `@deepseek-ai/dsh-experimental-forge-bundle#worktree` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:50`) |
| `B02` | `tool-worktree` row | the model's `create_worktree` tool joins the tool schema list; disabling the row removes the tool while the panel stays | `id: tool-worktree` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:4` | model calls `create_worktree` mid-conversation | cross: schema, results and directory notice belong to `tool-worktree`; enabling changes the cached tool list (`vendor/dsh-harness/packages/experimental/forge-bundle/README.md:60`) |
| `B03` | `forge` registry row | the change-request registry service exists, so the panel can ask for a Session's records; with the row absent the panel has no record source | `id: forge` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:6` | panel tab for a Session with a bound PR | cross: record shape and lifecycle owned by `forge` |
| `B04` | `forge-github` provider row | PRs created with `gh pr create`, opened/edited/checked out with `gh`, or pushed to appear as change requests, `github.com` only | `id: forge-github` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:8` | `gh pr create` inside a Session, then the panel lists the PR | cross: Enterprise hosts need a profile patch on this row's `hosts` (`vendor/dsh-harness/packages/experimental/forge-bundle/README.md:66`); sign-in failures are the row's own branch |
| `B05` | `forge-session` binding row | change requests are associated with a Session, which is what places them beside that conversation | `id: forge-session` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:10` | Session whose branch has a PR shows the PR in the header panel | cross: binding and projection owned by `forge-session` |
| `B06` | `forge-panel` UI row | header button, right-sidebar tab, Worktree composer option and session-row forge markers render; disabling the row hides all of them and leaves the model tool | `id: forge-panel` | `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:12` | profile patch `{ id: 'forge-panel', disabled: true }` → no header button, `create_worktree` still advertised | cross: controls and copy owned by `client-ui-forge` |
| `B07` | default: bundle not started | nothing mounts — no panel, no `create_worktree` tool, no worktree switch; the card is offered in the Official group with the Experimental badge | absence of every `insert` row above: the package is not in the profile's bundle list, so `dsh.bundle.patch` is never applied | `vendor/dsh-harness/packages/experimental/forge-bundle/package.json:54` | a fresh web or desktop profile: `PROFILE_TEMPLATES` selects no forge bundle, so the capability is off | default. Absence of `dsh.bundle.platforms` is why the offer is not filtered per platform; shipped-off list at `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:71`, badge at `vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:70` |
| `B08` | root import is inert | an importer of the package name gets an empty module namespace; importing it registers no service, tool or UI, and must not be read as "the panel is now available" | `export {}` | `vendor/dsh-harness/packages/experimental/forge-bundle/src/index.ts:2` | a consuming plugin does `import '@deepseek-ai/dsh-experimental-forge-bundle'` and still sees no `forge` service | the only runtime surface is the YAML patch; `main`/`exports` point at an empty `lib/index.js` (`vendor/dsh-harness/packages/experimental/forge-bundle/package.json:15`) |
| `B09` | localized card and detail document | the Plugins card shows the translated title/description and the long document that locale names (`docs/DETAIL.ja.md` for Japanese, `docs/DETAIL.md` for English) | `docs/DETAIL.ja.md` | `vendor/dsh-harness/packages/experimental/forge-bundle/locale/ja.json:5` | display language `ja` → title 変更リクエストとワークツリー and the Japanese detail page | cross: `plugin-manager` falls back through language prefixes to English when the file is absent (`vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:404`) |

## Selection paths

```mermaid
flowchart TD
  E1(["profile starts the bundle: dsh.bundle.patch"])
  P0{"six insert rows<br/>vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:1"}
  B01["B01 worktree service<br/>id: worktree @ vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:2"]
  B02["B02 tool-worktree<br/>id: tool-worktree @ vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:4"]
  B03["B03 forge registry<br/>id: forge @ vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:6"]
  B04["B04 forge-github provider<br/>id: forge-github @ vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:8"]
  B05["B05 forge-session bindings<br/>id: forge-session @ vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:10"]
  B06["B06 forge-panel UI<br/>id: forge-panel @ vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:12"]
  B07["B07 default: nothing mounts<br/>no bundle row, package.json:54"]
  E1 --> P0
  P0 -- "insert applied" --> B01
  P0 -- "insert applied" --> B02
  P0 -- "insert applied" --> B03
  P0 -- "insert applied" --> B04
  P0 -- "insert applied" --> B05
  P0 -- "insert applied" --> B06
  P0 -- "bundle not in the profile's list" --> B07

  E2(["import '@deepseek-ai/dsh-experimental-forge-bundle'"])
  P1{"export {}<br/>vendor/dsh-harness/packages/experimental/forge-bundle/src/index.ts:2"}
  B08["B08 root import is inert"]
  E2 --> P1
  P1 -- "always, the namespace is empty" --> B08

  E3(["Plugins page reads locale/*.json"])
  P2{"docs/DETAIL.ja.md<br/>vendor/dsh-harness/packages/experimental/forge-bundle/locale/ja.json:5"}
  B09["B09 localized card and detail document"]
  X["cross: plugin-manager readBundleDetail falls back to English"]
  E3 --> P2
  P2 -- "locale file present" --> B09
  P2 -- "locale file absent" --> X
```

## Invariants and traps

- The row ids `worktree`, `tool-worktree` and `forge-panel` are a public contract: profile patches address them and the panel's Plugins-page switch is keyed `@deepseek-ai/dsh-experimental-forge-bundle#worktree`. Rename an id and the override does not fail loudly — the composer only warns `patch: entry %C not found` and the row keeps its default — enforced by the ids at `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:2`, `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:4`, `vendor/dsh-harness/packages/experimental/forge-bundle/cordis.patch.yml:12`, the panel key at `vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:50`, and the warning at `vendor/dsh-harness/vendor/include/src/patch.ts:93`.
- Every inserted row must carry an explicit `id`. An insert without one receives a random id (`ensureIds`), after which runtime changes and profile overrides can no longer be routed to it — enforced at `vendor/dsh-harness/vendor/include/src/patch.ts:39`.
- The package root exports nothing (`vendor/dsh-harness/packages/experimental/forge-bundle/src/index.ts:2`): the sole runtime surface is `dsh.bundle.patch` (`vendor/dsh-harness/packages/experimental/forge-bundle/package.json:55`). Any change that keeps the TypeScript compiling but breaks the YAML path silently demotes the bundle to a no-op.
- The published tarball must keep `cordis.patch.yml`, `locale/*.json` and `docs` (`vendor/dsh-harness/packages/experimental/forge-bundle/package.json:27`). `meta.detail` is resolved inside the installed directory, so omitting `docs` fails with `missing detail resource` at `vendor/dsh-harness/scripts/verify-locale-metadata.ts:45`.
- The locale set must equal `SHIPPED_LOCALE_IDS` — adding a shipped language without a fully translated `meta.title`/`meta.description`/`meta.detail` in this package fails the check, and copying the English description into another language is itself rejected — enforced at `vendor/dsh-harness/scripts/shipped-locales.ts:2` and `vendor/dsh-harness/scripts/verify-locale-metadata.ts:54`.
- `README.i18n.yaml` records per-section hashes of `README.md` against `README.zh.md`; editing either side without re-recording leaves the pairing check failing at the committed hashes (`vendor/dsh-harness/packages/experimental/forge-bundle/README.i18n.yaml:4`).
- `tsdown.config.ts` builds entry `lib/types/index.js` into `lib/index.js` while `tsconfig.json` emits `src` into `lib/types` — the two paths must stay in lockstep (`vendor/dsh-harness/packages/experimental/forge-bundle/tsdown.config.ts:3`, `vendor/dsh-harness/packages/experimental/forge-bundle/tsconfig.json:5`); no test in this unit enforces it.
- Disabling the bundle removes the panel and the tool but must not delete existing worktrees or branches (`vendor/dsh-harness/packages/experimental/forge-bundle/README.md:30`) — not enforced here; teardown belongs to the `worktree` package.

## Verify

```
npx tsx scripts/verify-locale-metadata.ts                         # 8 locale files, meta.detail targets, translated copy
npx vitest run scripts/optional-bundles.spec.ts                   # six rows composed over the shipped profile, override/disable by id
pnpm run verify-translation-pairing                               # README.md / README.zh.md pairing and recorded hashes
pnpm run build:check                                              # tsconfig reference and the empty entry compile
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The packages the rows mount (`forge`, `forge-github`, `forge-session`, `worktree`, `tool-worktree`, `client-ui-forge`) are siblings under `vendor/dsh-harness/packages/experimental/`, each owning the branches inside its row.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/forge-bundle`
<!-- study:end -->
