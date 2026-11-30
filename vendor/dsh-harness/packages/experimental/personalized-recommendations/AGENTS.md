# @deepseek-ai/dsh-personalized-recommendations

<!-- study:begin -->
## Scope

This directory ships one optional Cordis **bundle layer**: installing it adds six Loader rows — the shared action-card service, the card frame, and the two recommendation features with their card bodies — so the Plugins page lists one experimental bundle with six switches. A caller gets no JavaScript API: `src/index.ts` is empty, and every observable effect is the presence of those rows and what each contributes below an answer (two skills, two card kinds, the card frame, the background creation behind a Create click). The feature logic, the card schema, and the enable flow live in the sibling row packages; this unit only declares the composition, its ids, and the Plugins-page metadata.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile bundle layer | a profile lists `@deepseek-ai/dsh-personalized-recommendations` in `dsh.profile.bundles`; the composer applies the file named by `dsh.bundle.patch` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/package.json:70` |
| ESM package entry `.` | `import '@deepseek-ai/dsh-personalized-recommendations'` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/src/index.ts:2` |
| Subpath `./cordis.patch.yml` | `@deepseek-ai/dsh-personalized-recommendations/cordis.patch.yml` resolved as a package resource | `vendor/dsh-harness/packages/experimental/personalized-recommendations/package.json:24` |
| Plugins-page metadata | the experimental-page card title/description/icon read from `locale/*.json` `meta` and `icon` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/locale/en.json:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bundle layer inserts six rows | all six entries exist in the Loader, the Plugins page lists them in patch order, and the skill catalog holds `official-plugins` and `personalized-pages` | `- insert:` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:1` | a profile whose `dsh.profile.bundles` names this package | default path of the bundle-layer entry point; cross: `dsh-app-boot` reads `dsh.bundle.patch` and applies the list |
| `B02` | shared card service row | the `actionCards` service resolves, the card frame has a service to register with, and both features can register their card kinds | `- id: action-cards` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:2` | bundle enabled; `ctx.get('actionCards')` is defined | cross: `dsh-action-cards` owns the service, the `propose_action` tool and `queuedMessageLimit` |
| `B03` | card frame row | a card frame appears below answers for both card kinds | `- id: client-ui-action-cards` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:4` | bundle enabled in the Web client | cross: `dsh-client-ui-action-cards` owns the rendered frame |
| `B04` | personalized-pages feature row | the `personalized-pages` skill is in the catalog, a page need produces a page card, and Create starts background creation | `- id: creation-recommendations` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:6` | asking for "a small tool I can keep" | cross: `dsh-creation-recommendations` owns the skill, the card kind and the generator |
| `B05` | personalized-page card body row | the page card renders its full body with Create and Not now; without it the card keeps title and brief with Not now only | `- id: client-ui-creation-recommendations` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:8` | page proposal answered with only this row switched off | cross: `dsh-client-ui-creation-recommendations`; degraded-card rule stated in `vendor/dsh-harness/packages/experimental/personalized-recommendations/README.md:39` |
| `B06` | plugin-recommendations feature row | the `official-plugins` skill is in the catalog, a question about an app capability produces a plugin card, and Enable turns that plugin row on | `- id: plugin-recommendations` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:10` | "can this app read PDFs?" | cross: `dsh-plugin-recommendations` owns the skill, the card kind and the enable operation |
| `B07` | plugin card body row | the plugin card renders its body with Enable; without it the card keeps title and brief with Not now only | `- id: client-ui-plugin-recommendations` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:12` | plugin recommendation answered with only this row switched off | cross: `dsh-client-ui-plugin-recommendations` |
| `B08` | one feature row switched off | that feature withdraws its skill and card kind, its earlier cards accept only Not now, and the other five rows keep running | `{ id: 'creation-recommendations', disabled: true }, { id: 'action-cards', disabled: true },` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/tests/bundle.spec.ts:137` | switch Personalized pages off; skills become `['official-plugins']` | cross: `dsh-plugin-manager` writes the `disabled: true` row into the profile patch, after which `creation-recommendations` is gone and skills are `['official-plugins']` (`tests/bundle.spec.ts:130`) |
| `B09` | shared card row switched off cascades | both feature rows stop contributing even though their own switches stay on: `ctx.get('actionCards')` is `undefined` and the skill catalog is empty | `await toggle('action-cards', false)` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/tests/bundle.spec.ts:133` | switch Action cards off while both features are on | precedence: the shared service row wins over both feature rows; re-enabling restores only features that are themselves on (`tests/bundle.spec.ts:139`) |
| `B10` | empty ESM entry (default) | the imported module has no exports, no plugin default export and no service; composition is the only effect | `export {}` | `vendor/dsh-harness/packages/experimental/personalized-recommendations/src/index.ts:2` | `import * as Bundle from '@deepseek-ai/dsh-personalized-recommendations'` yields `{}` | default path of the ESM entry point; the patch names the six row packages, never this package |

## Selection paths

```mermaid
flowchart TD
  E1(["profile lists the bundle; composer applies its layer"])
  E2(["import '@deepseek-ai/dsh-personalized-recommendations'"])
  P1{"- insert:<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:1"}
  P2{"- id: action-cards<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:2"}
  P3{"- id: client-ui-action-cards<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:4"}
  P4{"- id: creation-recommendations<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:6"}
  P5{"- id: client-ui-creation-recommendations<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:8"}
  P6{"- id: plugin-recommendations<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:10"}
  P7{"- id: client-ui-plugin-recommendations<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:12"}
  P8{"disabled: true<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/tests/bundle.spec.ts:137"}
  P9{"export {}<br/>vendor/dsh-harness/packages/experimental/personalized-recommendations/src/index.ts:2"}
  B01["B01 bundle layer inserts six rows"]
  B02["B02 shared card service row"]
  B03["B03 card frame row"]
  B04["B04 personalized-pages feature row"]
  B05["B05 personalized-page card body row"]
  B06["B06 plugin-recommendations feature row"]
  B07["B07 plugin card body row"]
  B08["B08 one feature row switched off"]
  B09["B09 shared card row switched off cascades"]
  B10["B10 empty ESM entry (default)"]
  E1 --> P1
  P1 -- "inserts" --> P2
  P1 -- "inserts" --> P3
  P1 -- "inserts" --> P4
  P1 -- "inserts" --> P5
  P1 -- "inserts" --> P6
  P1 -- "inserts" --> P7
  P1 -- "all six rows live" --> B01
  P2 -- "row live" --> B02
  P3 -- "row live" --> B03
  P4 -- "row live" --> B04
  P5 -- "row live" --> B05
  P6 -- "row live" --> B06
  P7 -- "row live" --> B07
  P4 -- "switched off on the Plugins page" --> P8
  P2 -- "switched off on the Plugins page" --> P8
  P8 -- "a feature row" --> B08
  P8 -- "the action-cards row" --> B09
  E2 --> P9
  P9 -- "no exports" --> B10
```

## Invariants and traps

- Row order in `cordis.patch.yml` is the Plugins-page row order; the suite pins the exact six rows and their order, so reordering is a user-visible change — `vendor/dsh-harness/packages/experimental/personalized-recommendations/tests/bundle.spec.ts:58`.
- The ids must stay the package-owned ids (`action-cards`, `creation-recommendations`, …): this bundle is the only layer that declares them, which is what makes each row addressable and switchable — `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:2`.
- `dependencies` must equal exactly the six row package names — adding a row without the dependency fails the suite and, in a profile, leaves the row unresolvable — `vendor/dsh-harness/packages/experimental/personalized-recommendations/tests/bundle.spec.ts:66`.
- Both features inject `actionCards`, so disabling the shared row cascades and disabling it again is idempotent for the feature rows' own switches — `vendor/dsh-harness/packages/experimental/personalized-recommendations/README.md:39`.
- The only tunable reachable through this bundle is the `action-cards` row's `queuedMessageLimit`, and it has no settings page: the caller overrides it with an `id: action-cards` entry in the profile's `cordis.patch.yml` — `vendor/dsh-harness/packages/experimental/personalized-recommendations/README.md:39` (cross: `dsh-action-cards` owns the field).
- Shipped profiles leave the bundle disabled; enabling pins it to the main Plugins list, disabling returns it to the Experimental page only — `vendor/dsh-harness/packages/experimental/personalized-recommendations/README.md:12` (not enforced here; cross: `dsh-plugin-manager` and `dsh-official-bundles`).
- Adding runtime code to `src/index.ts` composes nothing: the patch rows name the six row packages, not this one, so an export here is dead for the bundle — `vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:3` (not enforced).
- Display text comes from `locale/*.json` `meta.title`/`meta.description`, with `package.json` `name`/`description` as fallback and `icon` taking priority over `<specifier>/icon` — `vendor/dsh-harness/packages/experimental/personalized-recommendations/package.json:5` (cross: `dsh-app-boot` `readPluginMeta` at `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:183`).

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/experimental/personalized-recommendations/tests/bundle.spec.ts
pnpm run build:check   # after build:artifacts, when the manifest or patch changed
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The six row packages it inserts are sibling members (`packages/experimental/action-cards/`, `creation-recommendations/`, `plugin-recommendations/` and their `client-ui-*` counterparts), not nested below this directory, and each owns its own branches.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/personalized-recommendations`
<!-- study:end -->
