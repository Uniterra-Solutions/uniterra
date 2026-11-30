# `@deepseek-ai/dsh-web-frontend` — the Web application build

<!-- study:begin -->
## Scope

This member turns the shell library `@deepseek-ai/dsh-client-web` into the artifact a browser can load: one Vite
build that emits `dist/index.html`, hashed chunks, fonts and the worker-preview page, plus a script that renders
the install icons. It owns the artifact layout and the guards that keep a page without a boot manifest from being
served as a working GUI. It does not own the shell runtime (`packages/client/web`) and never injects
`window.__DSH_BOOT__`: the `web-app` bundle serves `dist/index.html` at request time
(`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:126`) and the host writes the boot rows.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Build, product bundle | `pnpm --filter @deepseek-ai/dsh-web-frontend run build` → `vite build` | `vendor/dsh-harness/apps/web/package.json:25` |
| Build, dev/serve guard | `pnpm run dev`, or bare `vite` started from `vendor/dsh-harness/apps/web`; must fail | `vendor/dsh-harness/apps/web/vite.config.ts:52` |
| Build, worker preview | `pnpm run build:preview` | `vendor/dsh-harness/apps/web/package.json:28` |
| Page, served shell | browser loads the emitted `dist/index.html` — `dsh web` through the `web-app` fallback, or the desktop shell loading that host URL | `vendor/dsh-harness/apps/web/index.html:16` |
| Page, worker preview | browser loads `dist/preview.html` | `vendor/dsh-harness/apps/web/src/preview.ts:13` |
| Script, install icons | `pnpm --filter @deepseek-ai/dsh-web-frontend run render:app-icons` | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:189` |
| Exported plugins | `productWebBundleIsolation(repository, webRoot)` / `browserDependencyAnalysis()` mounted by another Vite build | `vendor/dsh-harness/apps/web/product-isolation.ts:30` |
| Exported icon API | `tileDocument`, `maskableDocument`, `renderAppIcons`, `APP_ICON_VARIANTS` imported by a caller | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:171` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | serve rejected | `vite` / `pnpm run dev` exits non-zero with `apps/web is not a standalone application: bare Vite cannot inject window.__DSH_BOOT__.`; Vite never calls `Server.listen`, so no page is served | `if (env.command === 'serve') throw new Error(STANDALONE_ERROR)` — the `yes` arm; message from `STANDALONE_ERROR` (`vendor/dsh-harness/apps/web/vite.config.ts:12`) | `vendor/dsh-harness/apps/web/vite.config.ts:52` | `pnpm run dev` from `apps/web` | pinned by `vendor/dsh-harness/apps/web/tests/vite-entry.e2e.ts` (a listen probe must not fire) |
| `B02` | product build writes the artifact | `dist/index.html`, hashed `assets/*`, `assets/fonts/*` and `dist/preview.html` are written; the page title is the `DSH_CLIENT_TITLE` value or `DSH Local Build` | `if (env.command === 'serve')` — `no` arm (`vendor/dsh-harness/apps/web/vite.config.ts:52`), then `if (!write) return` — `no` arm; config `build.write` default `true` (Vite) | `vendor/dsh-harness/apps/web/vite.config.ts:80` | `pnpm --filter @deepseek-ai/dsh-web-frontend run build` | default. `preview.html` is spliced by `emitPreviewPage` (`:88` gate; `:84` and `:91` throw instead of shipping a page without its bootstrap) |
| `B03` | analysis build writes nothing | build completes; `dist/` is untouched and no preview page exists | `if (!write) return` — `yes` arm; caller sets `build.write: false` | `vendor/dsh-harness/apps/web/vite.config.ts:80` | a Vite build invoked with `build: { write: false }` by the dependency-analysis path | also skips `writeBundle` / `closeBundle`, so the `:88` splice never runs |
| `B04` | vendored chunk | the module lands in `assets/vendor-<hash>.js`; editing shell code re-hashes only `assets/index-*.js`, so returning clients keep the vendor chunk | `return VENDOR_PACKAGES.has(pkg) ? 'vendor' : undefined` — `yes` arm; `VENDOR_PACKAGES` = `katex`, `shiki`, the micromark/mdast families (`:118`) | `vendor/dsh-harness/apps/web/vite.config.ts:223` | `katex` imported from workspace code | boot grammars `typescript`/`shellscript`/`json` (`:147`) ride `vendor` via `:221`; lazy grammars fall to `B05` |
| `B05` | index chunk (default) | workspace code and unlisted npm packages stay in `assets/index-<hash>.js`; lazy grammar chunks get their own `assets/langs/*.js` | `if (pkg === undefined) return undefined` (`:219`) and `return VENDOR_PACKAGES.has(pkg) ? 'vendor' : undefined` — `no` arm | `vendor/dsh-harness/apps/web/vite.config.ts:219` | `react`, `@deepseek-ai/dsh-client-web`, `anser` | default chunk placement; fonts route to `assets/fonts/` at `:215` |
| `B06` | product ownership verified | build succeeds when every module reachable from the emitted `index.html` is owned by a non-experimental package; one reachable experimental package fails it with `Web product isolation: …` | `if (!dependencyAnalysis) inputs.verify(bundle, id => this.getModuleInfo(id))` — `yes` arm; `dependencyAnalysis` is false when no `dsh-browser-dependency-analysis` plugin is mounted (`:68`) | `vendor/dsh-harness/apps/web/product-isolation.ts:101` | `src/main.ts` importing an experimental package's client entry | default. The walk and its nine throw sites live in `vendor/dsh-harness/scripts/web-product-bundle-isolation.ts:117` (cross) |
| `B07` | dependency-analysis mode accepted | build runs to completion without writing; chunk capture and ownership verification are skipped, so an analysis bundle is never rejected | `if (dependencyAnalysis)` — `yes` arm (`:69`), and `if (write !== false)` not taken; caller sets `build.write: false` | `vendor/dsh-harness/apps/web/product-isolation.ts:69` | `browserDependencyAnalysis()` mounted by `vendor/dsh-harness/scripts/browser-bundled-externals.ts:146` | reachable only together with `B08`'s predicate; the caller is the repo-root `scripts/` owner |
| `B08` | dependency-analysis mode rejected | build fails immediately, nothing written | `if (write !== false) throw new Error('browser dependency analysis requires build.write: false')` — `yes` arm | `vendor/dsh-harness/apps/web/product-isolation.ts:21` | mounting `browserDependencyAnalysis()` with Vite's default `build.write: true` | the same check runs again at `:70` for the mounted product plugin |
| `B09` | KaTeX CSS reduced to WOFF2 | each `@font-face` keeps only `url(...) format("woff2")` sources; `dist/assets/fonts/*` carries no woff/ttf | `if (!/\/node_modules\/katex\/dist\/katex(?:\.min)?\.css(?:\?\|$)/u.test(id.replaceAll('\\', '/'))) return` — `no` arm (the id is KaTeX dist CSS) | `vendor/dsh-harness/apps/web/katex-fonts.ts:16` | `node_modules/katex/dist/katex.min.css` through the pipeline | a face with no WOFF2 source fails the build at `:21` / `:24` |
| `B10` | other stylesheets untouched (default) | stylesheet passes through with every declared format and rule intact | `if (!/\/node_modules\/katex\/dist\/katex(?:\.min)?\.css(?:\?\|$)/u.test(id.replaceAll('\\', '/'))) return` — `yes` arm (the id does not match) | `vendor/dsh-harness/apps/web/katex-fonts.ts:16` | `@deepseek-ai/dsh-client-ui-theme/brand-font.css` | default of the `enforce: 'pre'` transform |
| `B11` | desktop boot completes | `__DSH_TRANSPORT__ = { ownsHost: true, streamBaseUrl }` is installed, injection rows are appended in order, `__DSH_BOOT_READY__` resolves; later client failures reach `dshDesktopBoot.failed` | `if (desktop !== undefined)` — `yes` arm; then `if (gate === undefined)` not taken (`:23`), `desktop.ready()` resolves (`:24`), every injected script fires `onload` (`:30`) | `vendor/dsh-harness/apps/web/src/main.ts:21` | the Electron shell, whose preload exposes `dshDesktopBoot` (`vendor/dsh-harness/apps/desktop/src/preload-app.ts:113`) | cross: `apps/desktop` owns the preload object; the same boot gates are installed by `packages/experimental/webworker-runtime` |
| `B12` | browser boot (default) | the shell's own boot kernel presents failures; a client-init failure is rethrown rather than reported to native recovery | `void entry.run(desktop === undefined ? undefined : reportFailure)` — `desktop === undefined` arm; `if (desktop === undefined) throw reason` (`:13`) | `vendor/dsh-harness/apps/web/src/main.ts:37` | the page served by `dsh web` in an ordinary browser | default. `#root` must exist; `window.__DSH_BOOT__` belongs to the host |
| `B13` | missing `#root` | recovery runs before any client code: desktop → `dshDesktopBoot.failed('web app: missing #root')`, browser → rethrow | `if (el === null) throw new Error('web app: missing #root')` — `yes` arm | `vendor/dsh-harness/apps/web/src/main.ts:19` | an `index.html` whose `<div id="root">` (`vendor/dsh-harness/apps/web/index.html:15`) was removed | only reachable if the emitted page is replaced; the built page always carries it |
| `B14` | desktop without boot readiness | same recovery path with `desktop web: boot readiness is missing`; no injection, no `entry.run` | `if (gate === undefined) throw new Error('desktop web: boot readiness is missing')` — `yes` arm | `vendor/dsh-harness/apps/web/src/main.ts:23` | a shell that exposes `dshDesktopBoot` but whose host never injects `__DSH_BOOT_READY__` | cross: `apps/desktop` + the host injection table (`vendor/dsh-harness/packages/host/webserver/src/injections.ts:86`) |
| `B15` | desktop host cannot start | `__DSH_BOOT_READY__.promise` rejects with the host's error; no injections applied and the page never settles | `}).catch((error: unknown) => { gate.reject(error) })` — the rejecting arm of `desktop.ready()` | `vendor/dsh-harness/apps/web/src/main.ts:35` | the Host fails to start (pinned by `vendor/dsh-harness/apps/web/tests/desktop-boot.spec.ts`) | cross: the host owns the failure and its message |
| `B16` | injection bundle fails to load | the same gate rejection, message naming the failing `src`; later injection rows never apply | `script.onerror = () => { reject(new Error(\`desktop web: failed to load ${src}\`)) }` — fires | `vendor/dsh-harness/apps/web/src/main.ts:31` | a stale `__DSH_BOOT__.entries` URL (404) in the desktop shell | cross: `@deepseek-ai/dsh-client-web` supplies the injection row list |
| `B17` | preview page boots | `dist/preview.html` boots a worker host from `preview/vfs-image.tar.gz`, applies the chosen overlays, resolves `__DSH_BOOT_READY__`; the page becomes interactive | both awaits settle: `const source = await chooseWorkerHostSource({ image })` then `await connectWorkerHost(new DshWorker({ name: 'dsh-host' }), { image, overlays: source.overlays })` | `vendor/dsh-harness/apps/web/src/preview.ts:13` | serving `dist/` statically and opening `preview.html` (pinned by `vendor/dsh-harness/apps/web/tests/preview-boot.e2e.ts`) | cross: `@deepseek-ai/dsh-experimental-webworker-runtime` owns the source chooser, the overlay list, the handshake and the failure arm — this file has no local branch |
| `B18` | tile icon variant | three PNGs written (`icon-192`, `icon-512`, `apple-touch-icon-180`), canvas cropped to `viewBox="40 32 1024 1024"`, desktop drop shadow stripped | `case 'tile': return tileDocument(source)` — the `tile` arm of `AppIconVariant['kind']` | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:160` | `pnpm run render:app-icons` | default variant: 3 of the 4 `APP_ICON_VARIANTS` entries |
| `B19` | maskable icon variant | `public/icon-maskable-512.png` with only the whale group scaled by `MASKABLE_ARTWORK_SCALE` = `0.82`; the tile gradient fills the border | `case 'maskable': return maskableDocument(source)` — the `maskable` arm | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:161` | the same run; `vendor/dsh-harness/apps/web/tests/pwa-manifest.e2e.ts` checks the safe circle | shadow crop applies here too |
| `B20` | unknown icon kind | would throw; no PNG for that file | `default: return assertNever(kind)` — the `default` arm | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:162` | none — `kind` is `'tile' \| 'maskable'` and `APP_ICON_VARIANTS` is the only list | `unreachable` |
| `B21` | direct run writes icons | four PNGs are written under `public/`, one `app icons: wrote …` line on stdout | `if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) await main()` — `yes` arm | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:189` | `pnpm --filter @deepseek-ai/dsh-web-frontend run render:app-icons` | rewrites committed files; rerun only after the desktop tile artwork changes |
| `B22` | import writes nothing (default) | importing the module exposes `tileDocument` / `maskableDocument` / `renderAppIcons` / `APP_ICON_VARIANTS` and touches no file | `if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) await main()` — `no` arm | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:189` | `vendor/dsh-harness/apps/web/tests/app-icons.spec.ts` importing the module | default for library callers |
| `B23` | malformed tile source | the script exits non-zero before any write; committed PNGs stay as they were, and the message names the missing part | `if (root === null) throw new Error('app icons: the tile source has no root element')` — `yes` arm; siblings `TILE_SHADOW_GROUP` (`:109`) and `TILE_ARTWORK_GROUP` (`:110`) | `vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:108` | `tileDocument('')` | the generator's only failure mode; the source is owned by `apps/desktop/resources/icon.svg` (`:29`) |

Excluded, with reason: `escapeHtmlText` (`vendor/dsh-harness/apps/web/vite.config.ts:18`) is invisible for the default title; `brandFontLicense`
(`:37`) emits unconditionally; `entryFileNames` / `assetFileNames` beyond the font grouping (`:194`, `:214`) are a
fixed layout; `dedupe` (`:240`), the alias (`:251`) and the `define` entries (`:254`) are unconditional
substitutions whose traps are in Invariants; `sourcemap: true` (`:181`) is a fixed option; `createRequire`'s throw
(`vendor/dsh-harness/apps/web/src/node-module-stub.ts:7`) has no second arm; the second `write !== false` check (`vendor/dsh-harness/apps/web/product-isolation.ts:16`)
duplicates `B08`; `renderPng`'s `Math.max(TILE_EDGE, size * RENDER_SCALE)` (`vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:146`)
changes sampling density only, not the file set; `console.info` (`:186`) and `console.error` (`vendor/dsh-harness/apps/web/src/main.ts:14`)
are logging.

## Selection paths

```mermaid
flowchart TD
  E1(["pnpm build (vite build)"])
  E2(["vite build: one npm module through manualChunks"])
  E3(["vite build: one stylesheet through the transform"])
  E4(["vite build: emitted bundle under the isolation plugin"])
  P1{"if (env.command === 'serve')<br/>vendor/dsh-harness/apps/web/vite.config.ts:52"}
  P2{"if (!write) return<br/>vendor/dsh-harness/apps/web/vite.config.ts:80"}
  P3{"return VENDOR_PACKAGES.has(pkg) ? 'vendor' : undefined<br/>vendor/dsh-harness/apps/web/vite.config.ts:223"}
  P4{"if (!/\/node_modules\/katex\/dist\/katex(?:\.min)?\.css(?:\?|$)/u.test(id.replaceAll('\\', '/'))) return<br/>vendor/dsh-harness/apps/web/katex-fonts.ts:16"}
  P5{"if (!dependencyAnalysis) inputs.verify(bundle, id => this.getModuleInfo(id))<br/>vendor/dsh-harness/apps/web/product-isolation.ts:101"}
  P6{"if (write !== false) throw ...<br/>vendor/dsh-harness/apps/web/product-isolation.ts:21"}
  B01["B01 serve rejected: exit 1, never listen"]
  B02["B02 product build writes dist, incl. preview.html"]
  B03["B03 analysis build writes nothing"]
  B04["B04 assets/vendor-*.js"]
  B05["B05 assets/index-*.js (default)"]
  B06["B06 ownership verified; build fails on an experimental input"]
  B07["B07 analysis mode accepted, no verify"]
  B08["B08 analysis mode rejected: write must be false"]
  B09["B09 KaTeX CSS reduced to WOFF2"]
  B10["B10 other stylesheets untouched (default)"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes, build.write:false" --> B03
  P2 -- "no" --> B02
  E2 --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> B05
  E3 --> P4
  P4 -- "yes, not KaTeX" --> B10
  P4 -- "no, KaTeX dist CSS" --> B09
  E4 --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes, write true" --> B08
  P6 -- "no" --> B07
```

```mermaid
flowchart TD
  E11(["browser loads dist/index.html (dsh web / desktop shell)"])
  E12(["browser loads dist/preview.html (build:preview)"])
  P11{"if (el === null)<br/>vendor/dsh-harness/apps/web/src/main.ts:19"}
  P12{"if (desktop !== undefined)<br/>vendor/dsh-harness/apps/web/src/main.ts:21"}
  P13{"if (gate === undefined)<br/>vendor/dsh-harness/apps/web/src/main.ts:23"}
  P14{"desktop.ready() rejects?<br/>vendor/dsh-harness/apps/web/src/main.ts:35"}
  P15{"script.onerror fires?<br/>vendor/dsh-harness/apps/web/src/main.ts:31"}
  B11["B11 desktop boot completes: transport, injections, gate resolved"]
  B12["B12 browser boot (default), failures rethrown"]
  B13["B13 missing #root"]
  B14["B14 desktop without boot readiness"]
  B15["B15 desktop host cannot start"]
  B16["B16 injection bundle fails to load"]
  B17["B17 preview page boots the worker host"]

  E11 --> P11
  P11 -- "yes" --> B13
  P11 -- "no" --> P12
  P12 -- "yes" --> P13
  P12 -- "no, desktop undefined" --> B12
  P13 -- "yes" --> B14
  P13 -- "no" --> P14
  P14 -- "no, resolves" --> P15
  P14 -- "yes" --> B15
  P15 -- "yes" --> B16
  P15 -- "no, onload" --> B11
  E12 --> B17
```

```mermaid
flowchart TD
  E21(["pnpm run render:app-icons"])
  E22(["import scripts/render-app-icons.ts"])
  E23(["renderAppIcons(source): one APP_ICON_VARIANTS entry"])
  P21{"if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1]))<br/>vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:189"}
  P22{"case 'maskable'<br/>vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:161"}
  P23{"case 'tile'<br/>vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:160"}
  P24{"if (root === null) throw ...<br/>vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:108"}
  P25{"if (root === null) throw ...<br/>vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:108"}
  B18["B18 tile icons: 192, 512, apple-touch 180"]
  B19["B19 maskable icon: whale scaled 0.82"]
  B20["B20 unknown kind: unreachable"]
  B21["B21 direct run writes public/*.png"]
  B22["B22 import writes nothing (default)"]
  B23["B23 malformed source: fail loudly, no write"]

  E21 --> P21
  E22 --> P21
  P21 -- "yes, direct run" --> B21
  P21 -- "no, import" --> B22
  E23 --> P22
  P22 -- "yes" --> P24
  P22 -- "no" --> P23
  P23 -- "yes" --> P25
  P23 -- "no" --> B20
  P24 -- "no" --> B19
  P24 -- "yes" --> B23
  P25 -- "no" --> B18
  P25 -- "yes" --> B23
```

## Invariants and traps

- Bare Vite must never serve. The `config` hook throws on `env.command === 'serve'` (`vendor/dsh-harness/apps/web/vite.config.ts:52`), before `Server.listen`; `vendor/dsh-harness/apps/web/tests/vite-entry.e2e.ts` asserts the listen probe never fires. `pnpm run dev` is a decoy that must fail — the working dev flow is the repository-root `scripts/dev-web.ts`.
- `window.__DSH_BOOT__` is injected by the host only, never by this package — enforced at `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:126` (served page) and `vendor/dsh-harness/packages/host/webserver/src/injections.ts:86` (boot rows). That is why `B01` exists.
- The document-title transform replaces the literal `<title>DSH Local Build</title>` (`vendor/dsh-harness/apps/web/index.html:12`). Change the static title and `DSH_CLIENT_TITLE` silently stops applying — the `replace` at `vendor/dsh-harness/apps/web/vite.config.ts:28` has no fallback.
- `resolve.dedupe: ['react', 'react-dom']` (`vendor/dsh-harness/apps/web/vite.config.ts:240`) requires `react` to stay a devDependency of this package and every watcher to run Vite from this directory; a second React copy splits hook and element identity.
- The worker bootstrap must stay a separate rollup input (`vendor/dsh-harness/apps/web/vite.config.ts:188`). As an `index.html` module tag, Vite folds it into the page entry and the shared page chunks stop being bootstrap-free.
- `build.target: 'es2022'` (`vendor/dsh-harness/apps/web/vite.config.ts:180`) is required by the bootstrap's top-level `await` (`vendor/dsh-harness/apps/web/src/preview.ts:13`).
- `'process.versions.node': '"0.0.0"'` (`vendor/dsh-harness/apps/web/vite.config.ts:259`) is deliberate: the vendored loader's `fromInternal()` takes neither branch, returning the empty internal slot the shell boot fills. Setting a "correct" version would activate Node-only loader paths in the browser.
- `node:module` resolves to a stub whose `createRequire` throws (`vendor/dsh-harness/apps/web/vite.config.ts:251` → `vendor/dsh-harness/apps/web/src/node-module-stub.ts:7`). Any browser-reachable call fails loudly instead of silently working; keep it that way.
- Artifact contract: `files` ships `dist` but excludes `dist/preview.html` and `dist/preview` (`vendor/dsh-harness/apps/web/package.json:18`–`:22`). The preview surface is a standalone deployment, not part of the package payload — a packaging change that drops the exclusion ships the preview page to every install.
- The isolation check runs at `generateBundle` `order: 'post'` (`vendor/dsh-harness/apps/web/product-isolation.ts:98`), after Vite removes pure-CSS chunks, so the CSS input set is captured by wrapping `vite:css`'s transform (`:79`). A Vite upgrade that renames that plugin makes the build throw at `:75` rather than verify half a graph.
- Icons: every variant crops the tile's drop shadow and the maskable one scales only the whale group (`vendor/dsh-harness/apps/web/scripts/render-app-icons.ts:134`); the committed artwork is checked against `MASKABLE_SAFE_RADIUS_RATIO` (`:58`) by `vendor/dsh-harness/apps/web/tests/pwa-manifest.e2e.ts`.
- `DSH_CLIENT_*` values are frozen at build time by `clientBuildEnvironmentDefines(process.env)` (`vendor/dsh-harness/apps/web/vite.config.ts:255`); the profile selector `DSH_BUILD_CLIENT_PROFILE` and the `official` / `local` defaults live in `vendor/dsh-harness/scripts/client-build-environment.ts:195` (cross) — a build run with the wrong profile ships the wrong stamp into the GUI.

## Verify

```
pnpm --filter @deepseek-ai/dsh-web-frontend run build
pnpm vitest run apps/web/tests/app-icons.spec.ts apps/web/tests/desktop-boot.spec.ts
pnpm --filter @deepseek-ai/dsh-web-frontend run render:app-icons
pnpm vitest run scripts/web-product-bundle-isolation.spec.ts
pnpm vitest run --config vitest.web.config.ts apps/web/tests/vite-entry.e2e.ts   # needs dist + chromium
```

`pnpm test:web` is the full lane: build, then every `apps/web/tests/**/*.e2e.ts` against `dist/`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/apps/web/tests/` (284 files)
is the browser e2e harness — scaffolds, goldens and fixtures — not a package with its own entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/web`
<!-- study:end -->
