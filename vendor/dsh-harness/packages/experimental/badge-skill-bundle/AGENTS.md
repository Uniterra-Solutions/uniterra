# @deepseek-ai/dsh-experimental-badge-skill-bundle

<!-- study:begin -->
## Scope

A data-only profile bundle: it contributes no JavaScript of its own, only a manifest (`dsh.bundle.patch`, `icon`, `locale/*.json`, `docs/`) and a one-row Cordis patch. A caller — the `dsh` boot composer, the plugin manager, or an importer of the module — gets one thing from it: when a profile lists `@deepseek-ai/dsh-experimental-badge-skill-bundle`, the composition gains an enabled row `{ id: 'skill-badge', name: '@deepseek-ai/dsh-skill-badge' }`, and that row's plugin registers the `dsh-badge` skill provider. Without that profile entry the package is inert; importing its entry point yields an empty namespace. Display text, the Plugins icon and the detail preview come from the shipped locale/icon/docs files.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Bundle patch layer (read by `dsh` boot when the profile selects it) | `dsh.profile.bundles` in the profile manifest lists `@deepseek-ai/dsh-experimental-badge-skill-bundle`; app-boot reads `package.json` `dsh.bundle.patch` and applies `cordis.patch.yml` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:1` |
| Bundle manifest binding | `bundlePatchPaths(packageDir, manifest.dsh.bundle)` resolves the patch file from the manifest | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:41` |
| Package root ESM import | `import '@deepseek-ai/dsh-experimental-badge-skill-bundle'` (main `lib/index.js`, types `lib/types/index.d.ts`) | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/src/index.ts:2` |
| Subpath `./cordis.patch.yml`, `./locale/*.json`, `./src/*` | `import '@deepseek-ai/dsh-experimental-badge-skill-bundle/locale/en.json'` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:22` |
| Plugin manager display metadata | `readPluginMeta('@deepseek-ai/dsh-experimental-badge-skill-bundle', parentURL)` resolves `<specifier>/locale/en.json` plus sibling language files, `<specifier>/package.json` and its `icon` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/en.json:3` |
| Plugin manager detail document | `meta.detail` from a locale file points at the bundle detail doc, which renders the preview image | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/en.json:5` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | row inserted | the composed entry list gains one enabled top-level row `{ id: 'skill-badge', name: '@deepseek-ai/dsh-skill-badge' }`; at boot `ctx.skills` gains provider `dsh-badge` and presets that load skills list the `dsh-badge` skill | `- insert:` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:1` | a `web` profile whose `dsh.profile.bundles` includes `@deepseek-ai/dsh-experimental-badge-skill-bundle` | the layer is unconditional once applied; what the row mounts is owned by `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:58` |
| `B02` | bundle not selected (default) | no `skill-badge` row exists in any profile layer, so no provider and no skill; Plugins still lists the bundle with its switch off, because the name is in `OPTIONAL_BUNDLES` and is an installation dependency | `selected.includes(name)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:522` | a fresh `web` or `desktop` profile: no `PROFILE_TEMPLATES` entry lists the package (`vendor/dsh-harness/scripts/optional-bundles.spec.ts:184` asserts it) | default of the patch entry point; cross: `dsh-boot-plugin-manager` owns the switch row, catalog membership at `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:62` |
| `B03` | row disabled by id | the row composes with `disabled: true`; the bundle stays selected and nothing mounts, so the skill is absent | `id: skill-badge` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:2` | a profile `cordis.patch.yml` layer containing `{ id: 'skill-badge', disabled: true }` (`vendor/dsh-harness/scripts/optional-bundles.spec.ts:70`) | cross: the override is applied by `vendor/dsh-harness/vendor/include/src/patch.ts:102`; the id must stay unique across the composition (`vendor/dsh-harness/scripts/optional-bundles.spec.ts:124`) |
| `B04` | enable-only override dropped | one warning `patch: entry "skill-badge" not found` reaches the caller's warn sink and no row is inserted; the profile still loads | `if (!target) {` | `vendor/dsh-harness/vendor/include/src/patch.ts:92` | profile bundles without this package plus a layer `[{ id: 'skill-badge', disabled: false }]` (`vendor/dsh-harness/scripts/optional-bundles.spec.ts:83`) | documented as "an override alone does not select the bundle" at `vendor/dsh-harness/packages/experimental/badge-skill-bundle/README.md:40` |
| `B05` | root import no-op (default) | the import yields an empty module namespace: no default export, no registration, no side effect, nothing for a Loader row to mount | `export {}` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/src/index.ts:2` | `import '@deepseek-ai/dsh-experimental-badge-skill-bundle'` in a host script registers nothing | default (only) path of the module entry; the runtime entry lives in `cordis.patch.yml` and names a different package (`vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:3`) |
| `B06` | English display metadata (default) | the Plugins row shows title "DSH badge skill" and the badge description; `en` is also the fallback entry of every language map | `"title": "DSH badge skill"` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/en.json:3` | the Official plugin list entry for this bundle | cross: resolution at `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:179`; a missing/blank `en.json` falls back to the manifest `name` and `description` |
| `B07` | localized display text | the same row shows the language's own title and description while `en` remains the fallback; a file whose name is not a language id, or a duplicate, turns metadata into a single `error` string with the text unchanged | `"title": "DSH-Abzeichen-Fertigkeit"` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/de.json:3` | choosing German in Plugins | 8 files (`de`, `en`, `es`, `fr`, `ja`, `pt`, `ru`, `zh`); each must sit in the directory of the resolved `en.json` and be named `<language>.json` (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:126`, `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:130`) |
| `B08` | detail document | the detail panel loads `docs/DETAIL.md`; its one line embeds `preview.svg` as the feature preview, and `zh` resolves `docs/DETAIL.zh.md` with `preview.zh.svg` | `"detail": "docs/DETAIL.md"` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/en.json:5` | opening this bundle's detail page in Plugins shows the preview image | cross: `languageChain(language)` at `vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:76` picks the language variant; an unreadable document becomes `plugin-manager/detail-unavailable` |
| `B09` | icon data URL | the row renders the shipped mark as an inlined `data:image/svg+xml` icon; an icon over 256 KiB or outside the manifest directory keeps the text and adds an `error` field | `"icon": "./icon.svg"` | `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:5` | the Plugins list icon for the bundle | cross: limits and failure handling at `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:16`; the icon also ships in `files` (`vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:28`) |

Not inventoried, with the reason:

- `export {}` coverage of `tsconfig.json` (`rootDir: src`, `outDir: lib/types`) — build plumbing; no caller sees it.
- The `publishConfig`, `repository`, `license`, `files` fields other than the icon/locale/docs paths already cited — packaging metadata with no runtime branch.
- `README.i18n.yaml` hashes — a documentation gate over this README pair, not a caller-visible outcome; its re-record command is in `Invariants and traps`.
- `README.zh.md` / `docs/DETAIL.zh.md` content — translated copies; the language selection branch is `B07`/`B08`.
- The `@deepseek-ai/cordis` peer/dev dependency — required topology, no branch of this unit.

## Selection paths

```mermaid
flowchart TD
  E1(["profile's dsh.profile.bundles lists the bundle"])
  E2(["import '@deepseek-ai/dsh-experimental-badge-skill-bundle'"])
  E3(["plugin manager reads the bundle's display metadata"])
  P1{"selected.includes(name)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:522"}
  P2{"- insert:<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:1"}
  P3{"if (!target) {<br/>vendor/dsh-harness/vendor/include/src/patch.ts:92"}
  P4{"export {}<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/src/index.ts:2"}
  P5{"optionalResourcePath(locale/en.json, parentURL)<br/>vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:179"}
  P6{"languageChain(language)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:76"}
  B01["B01 row inserted<br/>- insert:<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:1"]
  B02["B02 bundle not selected (default)<br/>selected.includes(name)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:522"]
  B03["B03 row disabled by id<br/>id: skill-badge<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:2"]
  B04["B04 enable-only override dropped<br/>if (!target) {<br/>vendor/dsh-harness/vendor/include/src/patch.ts:92"]
  B05["B05 root import no-op<br/>export {}<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/src/index.ts:2"]
  B06["B06 English display metadata<br/>#quot;title#quot;: #quot;DSH badge skill#quot;<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/en.json:3"]
  B07["B07 localized display text<br/>#quot;title#quot;: #quot;DSH-Abzeichen-Fertigkeit#quot;<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/de.json:3"]
  B08["B08 detail document<br/>#quot;detail#quot;: #quot;docs/DETAIL.md#quot;<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/locale/en.json:5"]
  B09["B09 icon data URL<br/>#quot;icon#quot;: #quot;./icon.svg#quot;<br/>vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:5"]
  E1 --> P1
  P1 -- "yes (bundle enabled)" --> P2
  P2 -- "layer applied" --> B01
  P1 -- "no (bundle not listed)" --> B02
  E1 -- "a later profile patch carries only the id" --> P3
  P3 -- "no (the inserted row exists)" --> B03
  P3 -- "yes (no row was inserted)" --> B04
  E2 --> P4
  P4 --> B05
  E3 --> P5
  P5 -- "en.json resolved (default language)" --> B06
  E3 -- "sibling `<language>.json` in the same directory" --> B07
  E3 --> P6
  P6 -- "language variant found" --> B08
  E3 -- "manifest icon readable within 256 KiB" --> B09
```

## Invariants and traps

- `src/index.ts` must stay an empty module (`export {}`) — enforced only by the absence of any composition row naming this package (`vendor/dsh-harness/packages/experimental/badge-skill-bundle/cordis.patch.yml:3` names `@deepseek-ai/dsh-skill-badge`); a service class or default export added here would never be mounted.
- `dsh.bundle.patch` is what makes this a bundle: dropping it from `package.json` yields `${binName}: profile bundle … declares no dsh.bundle` and app-boot skips the whole layer (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:694`) — enforced at `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:41`.
- The dependency on `@deepseek-ai/dsh-skill-badge` is the resolution path for the inserted row: without it the row names a package the profile cannot import — `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:45`.
- The row id `skill-badge` is the only handle a later patch can address, and it must be unique across the whole composed profile; an id may be inserted only once or the later insert silently replaces the earlier row (`vendor/dsh-harness/scripts/optional-bundles.spec.ts:121`).
- The published artifact must keep `locale/*.json`, `docs` and `icon.svg` in `files`; otherwise the published bundle loses title, description, detail and icon even though the workspace tree resolves them — `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:27`.
- `en.json` anchors the locale directory: every other language file is discovered by reading that directory and is refused unless its basename is a language id and it resolves back into the same directory — `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:126`, `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:130`, `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:134`.
- No `dsh.bundle.platforms` is declared, so every Host admits this bundle — `vendor/dsh-harness/packages/experimental/badge-skill-bundle/package.json:40`; the default admission for an omitted list is `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28`.
- `README.i18n.yaml` records a hash per README section; editing either `README.md` or `README.zh.md` without re-recording fails the pairing gate — `vendor/dsh-harness/packages/experimental/badge-skill-bundle/README.i18n.yaml:1`.
- Nothing enforces a language variant of `docs/DETAIL.md`; `docs/DETAIL.zh.md` exists today by convention only — not enforced.
- The preview images have no dark-theme variant, so the detail page keeps a light background in dark theme — stated at `vendor/dsh-harness/packages/experimental/badge-skill-bundle/README.md:67`.

## Verify

```sh
# Composition evidence: the bundle inserts one addressable row, ships switched off, and keeps its display metadata.
pnpm vitest run scripts/optional-bundles.spec.ts

# What the inserted row mounts (provider registration, skill listing).
pnpm vitest run packages/experimental/skill-badge/tests/skill-badge.spec.ts

# Docs pairing and README gates for this package.
pnpm run test:docs
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The capability implementation the row mounts is a sibling package, not a child: `vendor/dsh-harness/packages/experimental/skill-badge/` (`apply` at `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:58`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/badge-skill-bundle`
<!-- study:end -->
