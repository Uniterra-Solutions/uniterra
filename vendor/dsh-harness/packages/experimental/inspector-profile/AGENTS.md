# inspector-profile

<!-- study:begin -->
## Scope

This directory ships no runtime code: it is the optional Web profile layer that turns three separate experimental plugins into one user-facing switch, "Developer tools". A caller who selects the bundle gets a Session log view, a Statistics conversation tab and the NodeJS inspector backend (with unredacted Host fetch capture) mounted together, and a Plugin Manager card with localized title, description, detail document and icon. Importing the package itself contributes nothing; the behaviour lives entirely in `cordis.patch.yml` and in the display metadata beside it.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile bundle layer | add `@deepseek-ai/dsh-experimental-inspector-profile` to a Web profile's `dsh.profile.bundles`, or toggle **Enable Developer tools** in Plugin Manager | `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:41` |
| Node ESM import | `import '@deepseek-ai/dsh-experimental-inspector-profile'` | `vendor/dsh-harness/packages/experimental/inspector-profile/src/index.ts:3` |
| Locale display metadata | Plugin Manager resolves `<package>/locale/<language>.json` for the card | `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:23` |
| Bundle detail document | Plugin Manager detail view reads the locale's `meta.detail` | `vendor/dsh-harness/packages/experimental/inspector-profile/locale/en.json:5` |
| npm package install | `pnpm add @deepseek-ai/dsh-experimental-inspector-profile` | `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:7` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | layer inserts all three plugins | Session log nav entry, Statistics conversation tab and the NodeJS inspector backend appear together; rows are appended in file order `experimental-inspector` → `session-inspector` → `client-ui-stats` | `- insert:` (`cordis.patch.yml:1`) | `vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:1` | toggling **Enable Developer tools** on a running Web page mounts the bottom DevTools panel | default path of the layer; there is no arm that inserts only some rows |
| `B02` | bundle not selected | none of the three mount: no Session log, no Statistics tab, no DevTools backend, no fetch capture | `const patchPaths = bundlePatchPaths(packageDir, bundle)` (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:701`) | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:701` | a fresh `web` profile, whose bundles are only `@deepseek-ai/dsh-base` and `@deepseek-ai/dsh-web-app` | default; `cross: packages/boot/app-boot` owns selection — only bundles in `dsh.profile.bundles` contribute a layer |
| `B03` | unredacted fetch capture | enabling the bundle captures Host fetch traffic unredacted without any debug flag or argument | `captureFetch: true` (`cordis.patch.yml:6`) | `vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:6` | enable the bundle with no `--inspect` and watch Host fetch calls arrive in the inspector | `cross: packages/experimental/inspector` — its own default is already `true` (`vendor/dsh-harness/packages/experimental/inspector/src/index.ts:78`), so this line restates it; the bundle makes the behaviour reachable without flags, it does not create it |
| `B04` | one panel removable by id | a later overlay naming `session-inspector` with `disabled: true` removes the Session log view while Statistics and the DevTools backend keep running | `id: experimental-inspector` (`cordis.patch.yml:2`) | `vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:2` | the profile's own `cordis.patch.yml` holding `- id: session-inspector` plus `disabled: true` | the three `id` values are the keys users override; renaming one silently orphans saved profile patches |
| `B05` | import is a no-op | importing the package registers no plugin, service, tool or event; a composition that only imports it has no inspector | `export {}` (`src/index.ts:3`) | `vendor/dsh-harness/packages/experimental/inspector-profile/src/index.ts:3` | `import '@deepseek-ai/dsh-experimental-inspector-profile'` in a hand-built composition → nothing mounts | default path of the module entry point |
| `B06` | localized card text | the Plugin Manager card renders the title and description in the UI language: `Developer tools` in English, `开发者工具` in Chinese | `"./locale/*.json": "./locale/*.json"` (`package.json:23`) | `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:23` | Plugin Manager opened with a `zh-CN` locale shows 开发者工具 | `cross: packages/boot/app-boot` — without the export the loader falls back to the manifest name `@deepseek-ai/dsh-experimental-inspector-profile` (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:183`) |
| `B07` | preview-image detail | the card's long description is `docs/DETAIL.md`, a single embedded preview of the sidebar log table and the inspector console | `"detail": "docs/DETAIL.md"` (`locale/en.json:5`) | `vendor/dsh-harness/packages/experimental/inspector-profile/locale/en.json:5` | open the Developer tools detail in an English UI | Chinese reads `docs/DETAIL.zh.md` (`vendor/dsh-harness/packages/experimental/inspector-profile/locale/zh.json:5`); `cross:` a bundle with no `meta.detail` falls back to its README (`vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:2`) |
| `B08` | public install | the package resolves from the public npm registry; a non-public publish makes the same install fail with a 404 | `"access": "public"` (`package.json:7`) | `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:7` | `pnpm add @deepseek-ai/dsh-experimental-inspector-profile` outside the workspace | asserted at `vendor/dsh-harness/packages/experimental/inspector-profile/tests/profile.spec.ts:15` |
| `B09` | card glyph | the card shows `icon.svg` | `"icon": "./icon.svg"` (`package.json:5`) | `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:5` | the Developer tools card in Plugin Manager | resolved as a filesystem path from the manifest (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:35`); `./icon.svg` is not in `exports`, so the `${specifier}/icon` fallback (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:41`) cannot stand in for it |

## Selection paths

```mermaid
flowchart TD
  E1(["profile selects @deepseek-ai/dsh-experimental-inspector-profile"])
  E2(["import '@deepseek-ai/dsh-experimental-inspector-profile'"])
  P1{"'- insert:'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:1"}
  B01["B01 three panels mounted"]
  B02["B02 nothing mounted (default)"]
  B05["B05 import contributes nothing"]
  E1 --> P1
  P1 -- "bundle in dsh.profile.bundles" --> B01
  P1 -- "bundle not selected" --> B02
  E2 --> B05
  B01 --> P3{"'captureFetch: true'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:6"}
  P3 -- "inserted unconditionally" --> B03["B03 unredacted Host fetch capture"]
  B01 --> P4{"'id: experimental-inspector'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:2"}
  P4 -- "a later overlay names the id" --> B04["B04 one panel removable by id"]
  B01 --> P6{"'./locale/*.json': './locale/*.json'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/package.json:23"}
  P6 -- "subpath exported" --> B06["B06 localized card text"]
  B06 --> P7{"'detail': 'docs/DETAIL.md'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/locale/en.json:5"}
  P7 -- "file named" --> B07["B07 preview-image detail"]
  B01 --> P9{"'icon': './icon.svg'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/package.json:5"}
  P9 -- "declared in manifest" --> B09["B09 icon.svg card glyph"]
  E1 --> P8{"'access': 'public'<br/>vendor/dsh-harness/packages/experimental/inspector-profile/package.json:7"}
  P8 -- "published public" --> B08["B08 installs from public npm"]
```

## Invariants and traps

- The layer is all-or-nothing: a malformed `cordis.patch.yml`, a module-resolution failure, or an unmet DSH requirement skips the whole bundle into `skippedBundles` (printed once by the launcher) — all three panels vanish, not one — enforced at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:701`.
- `disabled: false` restates the loader default; deleting the line changes nothing, because absent `disabled` evaluates to `false` — `vendor/dsh-harness/vendor/loader/src/config/entry.ts:94`.
- `captureFetch: true` restates the inspector's own default (`z.boolean().default(true)`), so the security-relevant fact is "the bundle turns the extra plugin on", not "the bundle enables capture" — `vendor/dsh-harness/packages/experimental/inspector/src/index.ts:78`.
- The patch has no top-level `id`, so `insert` appends to the end of the composed entry list — `vendor/dsh-harness/vendor/include/src/patch.ts:80`. Adding an `id` turns the operation into insert-into-group, which warns and skips when the id is missing or is not a group — `vendor/dsh-harness/vendor/include/src/patch.ts:67`.
- Omitting `dsh.bundle.listedByDefault` keeps the card under **More** until it is enabled; enabling pins it to the main list — the field is read as `undefined` at `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:563`, and `vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:69` ranks it there.
- Only `experimental-inspector` receives `config`; the other two rows are inserted bare (`vendor/dsh-harness/packages/experimental/inspector-profile/cordis.patch.yml:5`), so all their plugin defaults apply and no profile-level override exists.
- The published payload must keep `cordis.patch.yml` and `docs` in `files`, or the installed bundle loses its layer and its detail document — `vendor/dsh-harness/packages/experimental/inspector-profile/package.json:30`.
- Locale files must be language-id filenames sharing the English directory; a violation turns the card into a metadata diagnostic instead of copy — `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:130`.
- The exact composed tuple (`experimental-inspector` first, with `captureFetch: true`) is pinned by a unit test, so a fourth plugin or a config change fails the suite before it ships — `vendor/dsh-harness/packages/experimental/inspector-profile/tests/profile.spec.ts:24`.

## Verify

```
pnpm run test -- packages/experimental/inspector-profile/tests/profile.spec.ts
pnpm run test:e2e -- apps/web/tests/inspector-panels.e2e.ts
```

The second command needs Playwright browsers; `apps/web/tests/inspector-late-enable.e2e.ts` covers enabling the bundle on an already-loaded page without a reload.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The three plugins it mounts live in sibling units: `vendor/dsh-harness/packages/experimental/inspector/`, `vendor/dsh-harness/packages/experimental/session-inspector/` and `vendor/dsh-harness/packages/experimental/client-ui-stats/`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/inspector-profile`
<!-- study:end -->
