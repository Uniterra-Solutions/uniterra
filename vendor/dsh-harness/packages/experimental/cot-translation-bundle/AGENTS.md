# cot-translation-bundle

<!-- study:begin -->
## Scope

This directory is a composition bundle, not code: installing it into a profile inserts the `translator` service plugin and the reasoning-translation GUI consumer (`cot-translation`) with Bing and interface-locale defaults, and supplies the Plugins-page card metadata (icon, eight locale strings, preview docs). The caller — a profile author or a reader toggling the card — gets the translation controls or none; there is no runtime export, so all behaviour behind the switch lives in `../translator` and `../client-ui-cot-translation` (siblings, not nested units). `src/index.ts` is deliberately empty; `cordis.patch.yml`, `locale/*.json`, and the manifest's `dsh.bundle` field are the actual public surface.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Bundle patch (profile composition) | profile names `@deepseek-ai/dsh-experimental-cot-translation-bundle`; the Loader applies `dsh.bundle.patch` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/package.json:53` |
| Plugins-page card (locale metadata) | Plugins page reads `locale/<lang>.json` → `meta.title`, `meta.description`, `meta.detail` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/locale/en.json:2` |
| Package import (ESM) | `import '@deepseek-ai/dsh-experimental-cot-translation-bundle'` (side effect only) | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/src/index.ts:2` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bundle composition | profile gains two fibers: the `translator` service and the `cotTranslation` Remote namespace, so plugins injecting `translator` can start and the Plugins card reports enabled | `"patch": "./cordis.patch.yml"` + `- insert:` (inserts `id: translator` at line 2, `id: cot-translation` at line 4) | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/cordis.patch.yml:1` | a profile including this bundle, then reading an expanded Think row | default path: no profile entry → no patch, no service, no controls; no shipped template selects it (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:50-51`, entry at line 65) |
| `B02` | provider = Bing | the card opens with Bing selected; a translation request naming another provider before the reader saves it fails the Remote call as `cotTranslation/failed` | `provider: bing` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/cordis.patch.yml:7` | fresh enable, expand Think, translate → one Bing endpoint POST | cross: `../translator` owns the routing switch and its own `bing` default (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:55`); the mismatch throw is `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:97`; a saved preference replaces this value at runtime (`.../client-ui-cot-translation/src/index.ts:32`) |
| `B03` | target language = auto | translated rows follow the browser/interface locale; a request naming an explicit language other than `auto` before a saved preference fails as `cotTranslation/failed` | `targetLanguage: auto` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/cordis.patch.yml:8` | zh browser locale, no language saved → Chinese translated body with "View original" | cross: the comparison that admits `auto` while rejecting a mismatch is `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:99`; schema default repeats this value at line 33 |
| `B04` | Chinese detail preview | a `zh` reader's card opens `docs/DETAIL.zh.md`, the Chinese screenshot | `"detail": "docs/DETAIL.zh.md"` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/locale/zh.json:5` | Plugins → Reasoning translation details with a `zh` UI locale | the only per-locale variation in the eight copies |
| `B05` | English detail preview (default) | every other locale's card opens `docs/DETAIL.md`, the English screenshot; the Chinese preview is never shown | `"detail": "docs/DETAIL.md"` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/locale/ja.json:5` | same card with UI locale `ja` (also `en`, `de`, `es`, `fr`, `pt`, `ru`) | default; the identical literal sits at `locale/en.json:5`, `de.json:5`, `es.json:5`, `fr.json:5`, `pt.json:5`, `ru.json:5` |
| `B06` | no runtime exports | importing the package binds nothing: a side-effect import links, a named or default import has no value to take, so callers configure it only through the bundle patch | `export {}` | `vendor/dsh-harness/packages/experimental/cot-translation-bundle/src/index.ts:2` | `import '@deepseek-ai/dsh-experimental-cot-translation-bundle'` inside another plugin | default path for the ESM entry point; the `./src/*` export map (`package.json:22`) exposes the same empty module as raw TypeScript |

## Selection paths

```mermaid
flowchart TD
  E1(["profile lists the bundle"])
  P0{"&quot;patch&quot;: &quot;./cordis.patch.yml&quot;<br/>vendor/dsh-harness/packages/experimental/cot-translation-bundle/package.json:53"}
  P1{"provider: bing<br/>vendor/dsh-harness/packages/experimental/cot-translation-bundle/cordis.patch.yml:7"}
  P2{"targetLanguage: auto<br/>vendor/dsh-harness/packages/experimental/cot-translation-bundle/cordis.patch.yml:8"}
  B01["B01 bundle composition (insert at cordis.patch.yml:1)"]
  B02["B02 provider = Bing"]
  B03["B03 target language = auto"]
  E1 --> P0
  P0 -- "declared" --> B01
  B01 --> P1
  B01 --> P2
  P1 -- "applied" --> B02
  P2 -- "applied" --> B03
  E2(["Plugins page reads locale/<lang>.json"])
  P3{"&quot;detail&quot;: &quot;docs/DETAIL.zh.md&quot;<br/>vendor/dsh-harness/packages/experimental/cot-translation-bundle/locale/zh.json:5"}
  P4{"&quot;detail&quot;: &quot;docs/DETAIL.md&quot;<br/>vendor/dsh-harness/packages/experimental/cot-translation-bundle/locale/ja.json:5"}
  B04["B04 Chinese detail preview"]
  B05["B05 English detail preview (default)"]
  E2 --> P3
  P3 -- "zh" --> B04
  P3 -- "other locale files" --> P4
  P4 -- "en de es fr ja pt ru" --> B05
  E3(["import the package"])
  P5{"export &#123;&#125;<br/>vendor/dsh-harness/packages/experimental/cot-translation-bundle/src/index.ts:2"}
  B06["B06 no runtime exports"]
  E3 --> P5
  P5 -- "always" --> B06
```

## Invariants and traps

- `translator` must be inserted before `cot-translation`; the consumer declares `static inject = ['translator', 'typert', 'sessionController']`, so a reordered or split insert leaves the GUI contribution waiting on a missing service — enforced at `vendor/dsh-harness/packages/experimental/cot-translation-bundle/cordis.patch.yml:2` and required by `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:30`.
- The patch's `provider: bing` and `targetLanguage: auto` duplicate the consumer's schema defaults (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:32-33`); precedence is patch config over schema default, and a Plugins-page save over both, because both fields are `Volatile` — so changing only a sibling default changes nothing for a bundle-composed profile.
- Enabling the bundle turns off settings auto-enable for this consumer (`child.settings.configure({ auto: false }, ...)`, `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:38`): the feature is opt-in and starts only from the patch or a saved preference.
- `dsh.bundle.patch` must stay declared: the official bundle catalog rejects a listed bundle whose manifest has no patch (`vendor/dsh-harness/scripts/gen-official-bundle-catalog.ts:52-53`), and this package must stay listed in `OPTIONAL_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:65`) as well as `MORE_BUNDLES`, which is why its card starts in the Plugins page's More list (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:53`).
- The eight `locale/*.json` files are hand-maintained copies of the same three keys (`meta.title`, `meta.description`, `meta.detail`); nothing in this package compares them, so a key added to `locale/en.json` alone ships untranslated — not enforced here.

## Verify

```
pnpm run verify-cordis-config          # validates this bundle patch's entries and their plugins
pnpm run verify-official-bundle-catalog
pnpm run test:e2e -- apps/web/tests/cot-translation.e2e.ts   # real profile + recorded Session
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The behaviour behind the switch belongs to the sibling packages `../translator` (provider protocols, limits, durable records) and `../client-ui-cot-translation` (settings, paragraph scheduling, display cache), which own their own branch rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/cot-translation-bundle`
<!-- study:end -->
