# @deepseek-ai/dsh-cua-bundle

<!-- study:begin -->
## Scope

This directory is the profile-bundle manifest for optional macOS Computer Use: a `package.json` that declares a composition patch, a platform allow-list and a native provider as an optional dependency, plus the patch itself. Callers get three Loader entries when the bundle is enabled on a Mac (`cua-provider-registry`, `cua`, `ui-cua`), which is what makes CUA tools, their model guidance and the permission page appear; on any other host they get a disabled plugin card and a refused enablement. There is no runtime TypeScript here — `src/index.ts` exports nothing (`src/index.ts:2`), so the import surface is inert by design.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile bundle activation (patch overlay) | enabling the bundle in a profile; `dsh` loads `dsh.bundle.patch` | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:41` |
| Bundle admission (plugin manager / Plugins UI) | `ctx.pluginManager.listBundles()`, the Experimental plugins list, `data-plugin-package="@deepseek-ai/dsh-cua-bundle"` | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:42` |
| Exported patch used as an explicit overlay | `--patch …/cua-bundle/cordis.patch.yml` (bypasses bundle admission) | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:22` |
| ESM module import | `import '@deepseek-ai/dsh-cua-bundle'` | `vendor/dsh-harness/packages/experimental/cua-bundle/src/index.ts:2` |
| Locale metadata for the card and detail page | `@deepseek-ai/dsh-cua-bundle/locale/{en,zh,…}.json` | `vendor/dsh-harness/packages/experimental/cua-bundle/locale/en.json:1` |
| Cold install of the release that ships the bundle | `pnpm install` of `@deepseek-ai/dsh-cli` | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:61` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | native row skipped off macOS | the `cua` entry is still inserted but disabled, so the native provider is never imported: registry and permission UI mount, CUA tools and native components do not | `disabled: !!js process.platform !== 'darwin'` | `vendor/dsh-harness/packages/experimental/cua-bundle/cordis.patch.yml:6` | a `linux` Host loading the exported patch as an overlay | cross: `cua-macos` owns the provider; `vendor/dsh-harness/packages/experimental/cua-bundle/tests/platform.spec.ts:17` pins that the absent package must not be imported |
| `B02` | all three rows mount (default) | `cua-provider-registry`, `cua`, `ui-cua` load in that order: CUA tools register, `cua` reaches the `ptc` SDK, the permission page renders | `'darwin'` (the `process.platform` value the row compares against, `cordis.patch.yml:6`) | `vendor/dsh-harness/packages/experimental/cua-bundle/cordis.patch.yml:6` | `dsh web` on macOS 15 with the bundle enabled | default; order in the file is the mount order (`cordis.patch.yml:2`, `:4`, `:9`) |
| `B03` | platform allow-list | host listed → bundle in the Experimental plugins list, switch enabled, detail page reachable; host not listed → card disabled with the Host-restriction reason, switch `aria-checked="false"`, activation refused before settings change | `"platforms": [` with the sole element `"darwin"` | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:42` | `dsh web` on `win32`: card disabled, profile `package.json` untouched | `"darwin"` is `package.json:43`; cross: `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:113` (`assertBundlePlatform`) owns the refusal |
| `B04` | PTC-only preset | the mounted native provider contributes CUA only to PTC sessions; other presets get no CUA tools or guidance | `agentPreset: ptc` | `vendor/dsh-harness/packages/experimental/cua-bundle/cordis.patch.yml:8` | a new session on preset `ptc` vs preset `default` | cross: `cua-macos` owns preset gating; the bundle only fixes the value |
| `B05` | patch is the whole composition | the bundle's contribution comes from `cordis.patch.yml`; nothing is imported from `lib/index.js`, so a code-only change here reaches no caller | `"patch": "./cordis.patch.yml"` | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:41` | enabling the bundle inserts three rows and runs no bundle JS | pairs with `B07`; the comment at `src/index.ts:1` states the same |
| `B06` | optional native provider | on macOS the provider tarball is fetched and importable; on other targets it is absent and the rest of the bundle still installs | `"@deepseek-ai/dsh-experimental-cua-macos": "workspace:*"` (in `optionalDependencies`) | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:61` | cold `pnpm install` on `linux` | cross: `cua-macos` declares `"os": ["darwin"]` (`vendor/dsh-harness/packages/experimental/cua-macos/package.json:106`); proven in `vendor/dsh-harness/apps/desktop/tests/cua-optional-package.spec.ts:42` |
| `B07` | empty module export | `import … from '@deepseek-ai/dsh-cua-bundle'` resolves to a module with no exports; there is no `default` and no `apply`, so the type entry cannot register anything | `export {}` | `vendor/dsh-harness/packages/experimental/cua-bundle/src/index.ts:2` | `import '@deepseek-ai/dsh-cua-bundle'` in a plugin: no effect | default for the ESM entry; package rules make a function plugin's default export fatal, so this shape is deliberate |
| `B08` | subpath exports | importers can read the patch text and locale JSON by subpath; any other subpath fails to resolve | `"./cordis.patch.yml": "./cordis.patch.yml"` | `vendor/dsh-harness/packages/experimental/cua-bundle/package.json:22` | `import.meta.resolve('@deepseek-ai/dsh-cua-bundle/locale/en.json')` | `./src/*` is exported for source consumers (`package.json:24`) |
| `B09` | localized card copy and detail page | the Plugins list shows the locale's `meta.title` / `meta.description`; the detail page renders the markdown named by `meta.detail`, which is locale-specific | `"detail": "docs/DETAIL.md"` | `vendor/dsh-harness/packages/experimental/cua-bundle/locale/en.json:5` | `zh` UI: title `Computer Use`, detail `docs/DETAIL.zh.md` (`locale/zh.json:5`) | a locale file missing `meta.detail` leaves the detail page without its source; 8 locales ship as a set (`locale/`) |

## Selection paths

```mermaid
flowchart TD
  E1(["enable @deepseek-ai/dsh-cua-bundle in a profile"])
  E2(["import the package (ESM)"])
  E3(["cold install of the release that ships the bundle"])
  P3["&quot;patch&quot;: &quot;./cordis.patch.yml&quot;<br/>vendor/dsh-harness/packages/experimental/cua-bundle/package.json:41"]
  P0["&quot;platforms&quot;: [<br/>&quot;darwin&quot;<br/>vendor/dsh-harness/packages/experimental/cua-bundle/package.json:42"]
  P1["disabled: !!js process.platform !== 'darwin'<br/>vendor/dsh-harness/packages/experimental/cua-bundle/cordis.patch.yml:6"]
  P5["&quot;@deepseek-ai/dsh-experimental-cua-macos&quot;: &quot;workspace:*&quot;<br/>vendor/dsh-harness/packages/experimental/cua-bundle/package.json:61"]
  B05["B05 patch is the whole composition"]
  B03["B03 platform allow-list"]
  B01["B01 native row skipped off macOS"]
  B02["B02 all three rows mount"]
  B04["B04 agentPreset: ptc<br/>vendor/dsh-harness/packages/experimental/cua-bundle/cordis.patch.yml:8"]
  B06["B06 optional native provider"]
  B07["B07 export {}<br/>vendor/dsh-harness/packages/experimental/cua-bundle/src/index.ts:2"]
  B08["B08 &quot;./cordis.patch.yml&quot;: &quot;./cordis.patch.yml&quot;<br/>vendor/dsh-harness/packages/experimental/cua-bundle/package.json:22"]
  B09["B09 &quot;detail&quot;: &quot;docs/DETAIL.md&quot;<br/>vendor/dsh-harness/packages/experimental/cua-bundle/locale/en.json:5"]
  E1 --> P3
  E1 --> B05
  P3 -- "declared" --> P0
  P0 -- "host listed" --> P1
  P0 -- "host not listed" --> B03
  P1 -- "true" --> B01
  P1 -- "false" --> B02
  P1 -- "false, PTC session" --> B04
  E2 --> B07
  E2 --> B08
  E2 --> B09
  E3 --> P5
  P5 -- "darwin target" --> B06
```

## Invariants and traps

- `src/index.ts` must stay an empty export: `dsh.bundle.patch` (`package.json:41`) is the only composition channel, so behaviour added to `index.ts` reaches nobody — enforced by the pair `package.json:41` + `src/index.ts:2`.
- Row order in `cordis.patch.yml` is mount order: registry (`:2`) before the native provider (`:4`) before the permission UI (`:9`); reordering changes what the UI can resolve at first paint.
- `disabled` uses `!!js` interpolation, never `!js`; the value is evaluated per entry at load, not at package build (`cordis.patch.yml:6`, `vendor/dsh-harness/packages/experimental/cua-bundle/tests/platform.spec.ts:24`).
- The row-level `disabled` is the only guard when the exported patch is used as an explicit overlay — bundle admission is bypassed, so deleting that line makes a non-macOS Host import an absent native package (`vendor/dsh-harness/packages/experimental/cua-bundle/tests/platform.spec.ts:1`).
- The native provider must stay in `optionalDependencies` (`package.json:60`), never `dependencies`: `cua-macos` declares `"os": ["darwin"]` (`vendor/dsh-harness/packages/experimental/cua-macos/package.json:106`), so a hard dependency breaks non-macOS installs.
- `dsh.bundle.platforms` must be a non-empty list of Node platform names — validated by the consumer, not here (`vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:31`).
- Entry ids `cua-provider-registry`, `cua`, `ui-cua` are handles other profile overlays target; renaming one silently detaches an existing override.
- Every locale file must carry `meta.title`, `meta.description` and a locally existing `meta.detail` path; a stale path leaves the detail page blank and is not enforced here (`locale/en.json:5`).

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/experimental/cua-bundle/tests/platform.spec.ts
# composition on a real Web Host (needs a build and a browser):
pnpm run build && pnpm vitest run apps/web/tests/cua-optin.e2e.ts
# macOS-only, self-skips elsewhere: the composition test for this bundle
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` It composes three sibling packages (`vendor/dsh-harness/packages/computer-use/computer-use/`, `vendor/dsh-harness/packages/experimental/cua-macos/`, `vendor/dsh-harness/packages/experimental/cua/`), each of which owns its own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/cua-bundle`
<!-- study:end -->
