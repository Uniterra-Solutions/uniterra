# @deepseek-ai/dsh-package-manifest

<!-- study:begin -->
## Scope

This package is the shared, declaration-only vocabulary for `package.json.dsh` and plugin display metadata: `DshPackageManifest` for package identity and dependencies, `DshManifest` for the public `dsh` fields, and the per-domain types (`DshBundleManifest`, `DshProfileManifest`, `DshClientManifest`, `DshEnginesManifest`, `LocalizedText`, `PluginLocalizedMeta`). What a caller gets is compile-time acceptance or rejection of a manifest literal, plus the alternate runtime forms the type permits (one path vs an ordered list, plain text vs a language map, an omitted optional field vs a declared one). It parses no JSON, writes no file, and resolves no default: every consumer owns validation and defaults, so the observable consequences of these declarations are enforced by the reader named in each row's `notes`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported type `DshPackageManifest` | `import type { DshPackageManifest } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:11` |
| exported type `DshManifest` | `import type { DshManifest } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:10` |
| exported type `DshBundleManifest` | `import type { DshBundleManifest } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:7` |
| exported type `DshProfileManifest` | `import type { DshProfileManifest } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:12` |
| exported type `DshClientManifest` | `import type { DshClientManifest } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:8` |
| exported type `DshEnginesManifest` | `import type { DshEnginesManifest } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:9` |
| exported type `LocalizedText` | `import type { LocalizedText } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:13` |
| exported type `PluginLocalizedMeta` | `import type { PluginLocalizedMeta } from '@deepseek-ai/dsh-package-manifest'` | `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:14` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | package identity required | a manifest literal without both identity fields is rejected by the compiler; published declarations can rely on `name`/`version` existing | `name: string` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:10` | `const m: DshPackageManifest = { name: 'x' }` fails: `version` missing | default: callers declare both (the sibling `version: string` is at `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:12`); `cross: app-boot` relaxes this for local profiles, see `B02` |
| `B02` | local profile manifest is partial | a profile `package.json` may omit `name`/`version` and still typecheck; profile readers accept it | `export type ProfileManifest = Partial<DshPackageManifest>` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:45` | a profile directory whose `package.json` has only `dsh.profile.bundles` | `cross: app-boot` owns this alias; local declaration is `DshPackageManifest` at `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:8` |
| `B03` | declared manifest format version | declaring `1` compiles; any other literal is a type error, while no runtime reader rejects it | `manifestVersion?: 1` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:34` | `dsh: { manifestVersion: 2 }` fails typecheck but loads unchanged | compatibility is declarative and unenforced, `vendor/dsh-harness/packages/util/package-manifest/README.md:96` |
| `B04` | bundle patch: one file or an ordered list | the launcher reads either form; a string becomes a one-element list, a list is applied in declared order as one layer | `patch: string \| string[]` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:75` | `dsh.bundle.patch: './cordis.patch.yml'` vs `['./01.yml', './02.yml']` | `cross: app-boot` expands the string at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:55` |
| `B05` | malformed patch fails the profile load | profile composition throws `dsh.bundle.patch must be a file path or a list of file paths`; no layer is applied | `if (!Array.isArray(declared) \|\| !declared.every(file => typeof file === 'string')) {` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:56` | `dsh.bundle.patch: 42`, or `['./a.yml', 3]` | `cross: app-boot`; the throw is at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:57` |
| `B06` | bundle platforms omitted | omission admits every operating system; the bundle composes on any Host | `if (platforms === undefined) return` | `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28` | `dsh.bundle: { patch: './cordis.patch.yml' }` with no `platforms` | default path; declaration at `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:73`, `cross: app-boot` |
| `B07` | bundle platform excludes the Host | selection/composition throws `UnsupportedBundlePlatformError` and the bundle is not composed | `if (!platforms.includes(platform) && !(platforms.includes('wsl') && isWsl({ ...facts, platform })))` | `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:33` | `dsh.bundle.platforms: ['darwin']` on a Linux Host | `cross: app-boot`; the throw is at `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:34` |
| `B08` | unsupported bundle hidden from default lists | the manager records `listedByDefault: false`, so GUI default lists omit the bundle while the management inventory keeps it | `...platformError?.code === 'unsupported-platform' ? { listedByDefault: false } : {}` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:539` | an installable bundle declaring `platforms: ['darwin']` on Linux | `cross: plugin-manager`; field declared at `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:77` |
| `B09` | listedByDefault omitted | the bundle appears in GUI lists before the profile enables or installs it; omission means true | `listedByDefault?: boolean` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:77` | `dsh.bundle: { patch: './cordis.patch.yml' }` with no `listedByDefault` | default path; stated at `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:76` and `vendor/dsh-harness/packages/util/package-manifest/README.md:48`, `cross: plugin-manager` |
| `B10` | invalid listedByDefault is a diagnostic, not a load error | `meta.error` carries `dsh.bundle.listedByDefault must be a boolean` and the plugin remains manageable | `listedByDefault === undefined \|\| typeof listedByDefault === 'boolean'` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:565` | `dsh.bundle.listedByDefault: 'hidden'` | `cross: plugin-manager`; diagnostic appended at `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:567` |
| `B11` | client platform required | a `dsh.client` declaration without `platform` is a type error and the client build rejects it during parse | `platform: string` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:89` | `dsh.client: { immediately: true }` fails typecheck and `parseDshClient` | `cross: client-modules`; runtime throw at `vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:179` |
| `B12` | client immediately omitted | registration joins the shared application batch instead of the phase-one barrier | `immediately?: boolean` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:93` | a client declaration without `immediately` is filtered out of the phase-one set | default path; `cross: client` filters on the flag at `vendor/dsh-harness/packages/client/web/src/boot.ts:122` |
| `B13` | client external omitted | the client bundle gets only the implicit baseline externals; listing adds exact module-table requests | `external?: string[]` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:99` | `external: ['react']` adds one request beyond the baseline | default path; `cross: client` reads it at `vendor/dsh-harness/packages/client/tsdown.client.ts:447` |
| `B14` | localized text: literal string or language map | the consumer either renders one text or selects a locale with the `en` entry as fallback; a map without `en` is a type error | `string \| { readonly en: string; readonly [locale: string]: string }` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:44` | `title: 'Runner'` vs `title: { en: 'Runner', zh: '運行器' }` | default: plain string; `cross: app-boot` builds the map with `en` at `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:155` |
| `B15` | plugin metadata diagnostic | display text is retained, the plugin stays manageable, and the unmodified diagnostic is surfaced | `readonly error?: string` | `vendor/dsh-harness/packages/util/package-manifest/src/types.ts:55` | an icon larger than 256 KiB yields `Plugin metadata for <specifier>: …` | `cross: app-boot` fills it at `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:193` |

Excluded, because no local decision reaches the caller: `DshPackageManifest.icon` and `private` (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:16`-`18`) are npm/reader-owned fields with no branch in this package; `dependencies`/`optionalDependencies`/`peerDependencies` (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:20`-`24`) are pass-through records whose skip behavior belongs to the installer; `DshProfileManifest.bundles` (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:83`) is passed unchanged and ordered by the profile launcher; `PluginLocalizedMeta.title`/`description`/`icon` (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:49`-`53`) are resolved by app-boot's `readPluginMeta`, whose omission fallback is documented there.

## Selection paths

```mermaid
flowchart TD
  E1(["import type { … } from '@deepseek-ai/dsh-package-manifest'"])
  M1["DshPackageManifest<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:8"]
  M2["DshManifest<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:32"]
  M3["DshBundleManifest<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:71"]
  M5["DshClientManifest<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:87"]
  M6["LocalizedText<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:44"]
  M7["PluginLocalizedMeta<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:47"]

  E1 --> M1
  E1 --> M2
  E1 --> M3
  E1 --> M5
  E1 --> M6
  E1 --> M7

  M1 --> P01{"name: string<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:10"}
  P01 -- "declared" --> B01["B01 identity required"]
  P01 -- "absent" --> P02{"export type ProfileManifest = Partial<DshPackageManifest><br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:45"}
  P02 --> B02["B02 profile manifest partial"]

  M2 --> P03{"manifestVersion?: 1<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:34"}
  P03 --> B03["B03 format version literal"]

  M3 --> P04{"patch: string | string[]<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:75"}
  P04 --> B04["B04 patch union"]
  P04 --> P05{"if (!Array.isArray(declared) || !declared.every(file => typeof file === 'string'))<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:56"}
  P05 --> B05["B05 malformed patch throws"]

  M3 --> P06{"if (platforms === undefined) return<br/>vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28"}
  P06 -- "omitted" --> B06["B06 every platform admitted"]
  P06 --> P07{"if (!platforms.includes(platform) && !(platforms.includes('wsl') && isWsl(…)))<br/>vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:33"}
  P07 --> B07["B07 platform mismatch throws"]
  B07 --> P08{"...platformError?.code === 'unsupported-platform' ? { listedByDefault: false } : {}<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:539"}
  P08 --> B08["B08 hidden from default lists"]

  M3 --> P09{"listedByDefault?: boolean<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:77"}
  P09 -- "omitted" --> B09["B09 default true"]
  P09 --> P10{"listedByDefault === undefined || typeof listedByDefault === 'boolean'<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:565"}
  P10 --> B10["B10 boolean diagnostic"]

  M5 --> P11{"platform: string<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:89"}
  P11 --> B11["B11 client platform required"]
  M5 --> P12{"immediately?: boolean<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:93"}
  P12 -- "omitted" --> B12["B12 shared application batch"]
  M5 --> P13{"external?: string[]<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:99"}
  P13 -- "omitted" --> B13["B13 baseline externals only"]

  M6 --> P14{"string | { readonly en: string; readonly [locale: string]: string }<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:44"}
  P14 --> B14["B14 literal or language map"]

  M7 --> P15{"readonly error?: string<br/>vendor/dsh-harness/packages/util/package-manifest/src/types.ts:55"}
  P15 --> B15["B15 diagnostic retained"]
```

## Invariants and traps

- The package has no runtime exports; `index.ts` contains only `export type` statements, so an ordinary (non-type) import yields an empty module and cannot be used to read or validate a manifest — enforced at `vendor/dsh-harness/packages/util/package-manifest/src/index.ts:6`.
- No JSON parser, getter, file check, or default lives here; the module header says each reader owns validation and resolved defaults (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:3`), and the README repeats it (`vendor/dsh-harness/packages/util/package-manifest/README.md:95`). A type-level `?` is not a runtime default.
- `manifestVersion` and `engines.dsh` are declarative only: declaring a range does not reject an incompatible host and no loader enforces either field — not enforced (`vendor/dsh-harness/packages/util/package-manifest/README.md:96`).
- `LocalizedText` requires an `en` key on the map arm (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:44`); consumers rely on that fallback instead of re-deriving one, so widening the map arm to make `en` optional would break `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:155` at runtime while still compiling there.
- `listedByDefault` omission means true, but the plugin manager materializes the field only when it is a boolean (`vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:568`); a consumer must not read `listedByDefault === undefined` as "hidden".
- The `icon` contract (SVG/PNG/JPEG/WebP, at most 256 KiB, contained after realpath resolution) is expressed as prose in a type comment (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:15`) and enforced by the reader's file checks, not by the type — not enforced here.
- `DshBundleManifest.patch` is required (`vendor/dsh-harness/packages/util/package-manifest/src/types.ts:75`); a bundle manifest without it does not typecheck, so "no patch layer" is not a representable state.

## Verify

```
pnpm run typecheck    # aggregate typecheck includes this package's tsconfig (types only)
pnpm run hygiene      # publint + package/dependency checks cover the exports map in package.json
pnpm run build:check  # consumer typecheck against built lib/types
pnpm run test -- packages/boot/app-boot/tests/bundle-platform.spec.ts packages/boot/app-boot/tests/user-patches.spec.ts
```

This package owns no tests of its own; the behaviour above is exercised by the reader suites in `packages/boot/app-boot` and `packages/boot/plugin-manager`.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/` holds only `index.ts` and `types.ts`.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/package-manifest`
<!-- study:end -->
