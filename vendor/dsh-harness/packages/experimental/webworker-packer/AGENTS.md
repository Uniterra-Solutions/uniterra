# @deepseek-ai/dsh-experimental-webworker-packer

<!-- study:begin -->
## Scope

A build-time packer: given a shipped profile name, a package roster, a workspace index and a resolution root, it produces the single gzip-compressed ustar image the browser worker mounts as its filesystem, one content-addressed archive per page chunk that the base image does not carry, and (for preview data) opaque overlay tars — nothing is compiled from source, so the image holds exactly the built `lib/` products the served deployment ships. Its one caller-visible judgement is which files survive into the image: the npm publish view filters what each package contributes, a reachability sweep running the runtime loader's own resolution prunes every unreachable JavaScript body after lowering it to `WRAPPER_CONTRACT`, and a shebang or a page asset changes that fate. Two things it deliberately refuses rather than degrades: an unresolvable request from the repository's own code, and a page chunk its package does not publish.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Library `packVfsImage` | `packVfsImage({ profile, roster, workspaces, resolveFrom, installation?, root?, configTrees?, homePatch?, emptyDirectories?, entries? })` → `PackResult` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:677` |
| Library `packVfsOverlay` | `packVfsOverlay([{ mount: 'home', directory }])` → `PackOverlayResult` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:766` |
| Library `packPreviewFixture` | `packPreviewFixture([{ mount: 'home', directory }])` → overlay with encoded current Session successors | `vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:27` |
| Repository adapter | `packRepositoryImage(repoRoot, profile, root?)`, `profileRoster`, `configTrees`, `installationManifest`, `previewFixtures`, `describePack` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:181` |
| CLI `dsh-pack-vfs-image` | `dsh-pack-vfs-image --out <file> [--profile web] [--root /dsh]` (bin link target at `vendor/dsh-harness/packages/experimental/webworker-packer/bin.js:15`) | `vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:44` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default virtual root | image mounts at `/dsh`; `manifest.root` is `/dsh` and every key in `result.files` is relative to it | `options.root ?? DEFAULT_ROOT` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:678` | `packRepositoryImage(repoRoot, 'web')` with no third argument | `DEFAULT_ROOT` is `/dsh` (`vendor/dsh-harness/packages/experimental/webworker-runtime/src/image-layout.ts:9`); default path of the library entry, and the CLI passes `'/dsh'` when `--root` is absent at `vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:48` |
| `B02` | unresolvable dependency | the name appears in `result.missing`, contributes no files, and materialization continues; the CLI turns a non-empty list into a thrown error before writing (row `B14` is the CLI side) | `directory === undefined` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:547` | roster names a package with no `node_modules/<name>/package.json` up the tree from `resolveFrom` | resolution walks up from the importer at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:223-232`; `describePack` prints them at `vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:291` |
| `B03` | workspace publish view | a workspace/vendored package contributes only its `package.json` `files` slice minus `src/**` and `dist/**`; an external package contributes everything but the generic exclude table, so its `src/` and `dist/` may ship | `options.workspaces.has(name)` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:554` | workspace package with `files: ['lib']`: `lib/index.js` ships, `src/index.ts` and `dist/` do not | predicates at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:559-563`; `publishedFilter` always admits `package.json` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:287`); tables in `vendor/dsh-harness/packages/experimental/webworker-packer/src/rules.ts:16-40` |
| `B04` | declaration-only export face | that face becomes no sweep root, so its runtime file is pruned unless something imports it; a runtime import of it fails the pack with `does not export "./contract"` | `key.startsWith('.') && !key.includes('*') && !isDeclarationOnlyExport(target)` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:417` | `exports: { './contract': { types: './lib/index.d.ts' } }` | predicate defined at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:370-376`; the fatal side is the sweep queue at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:468`; pinned by `tests/exports.spec.ts` |
| `B05` | unresolvable module request: tolerated or fatal | tolerated → pack succeeds and the request is listed in `result.unresolvedExternalRequests`, failing only if the worker requires it; fatal → `Error: vfs image: N unresolvable module request(s) …` and no image | `external \|\| entry.meta === true` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:445` | tolerated: a third-party file requests `node:fs`; fatal: a workspace file requests an undeclared package | `external` means `importer.startsWith('node_modules/') && !importer.startsWith('node_modules/@deepseek-ai/')` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:442`); meta-resolve entries are queued at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:466` |
| `B06` | page asset ships untransformed | bytes are copied as-is (only the debugger-name line appended), never lowered, and the file is counted in `result.pageBundles` and `javascriptEntries` | `!/\.[cm]?js$/.test(key) \|\| pageAsset(key)` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:456` | `node_modules/@scope/ui/lib/client.js` | patterns at `vendor/dsh-harness/packages/experimental/webworker-packer/src/rules.ts:53-58`; the same test repeats in the final pass at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:482` |
| `B07` | unreachable JavaScript dropped | the entry is absent from `result.files` and counted by `result.droppedJavascriptEntries`; it stays a pack-time count only | `kept === undefined` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:488` | a third-party `lib/extra.js` nothing imports | candidates are only what the publish view kept; unreferenced non-page JavaScript cannot survive the sweep |
| `B08` | home patch written | image carries the entry `home/cordis.patch.yml` holding the rows dumped as YAML; an absent or empty array writes no such entry | `options.homePatch !== undefined && options.homePatch.length > 0` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:699` | `packRepositoryImage(repoRoot, 'web')`, which passes `platformHomePatch` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:190`) with `session-persistence-jsonl: { compression: 'none' }` | `HOME_PATCH_PATH` built at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:43` from `IMAGE_HOME_DIRECTORY` + `PROFILE_PATCH_FILENAME`; a patch replaces a row's whole config, so composed fields are merged in first at `vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:131` |
| `B09` | lazy chunk extracted | the file is deleted from the base image, becomes its own `lazy/<sha256 of archive>.tar.gz` in `result.lazyArchives`, and the manifest registers its path and size with `javascriptEntries` net of it | `!eager.has(target)` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:631` | page bundle containing `require.async("./client.pdf.js")` where `./client` does not name it | eager set comes from every `./client` export target under any condition (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:596-610`); name and manifest entry built at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:717-719`; CLI writes the archives beside the base image (`vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:57`) |
| `B10` | unpublished chunk request | pack throws `vfs image: <page asset> requests chunk "./client.missing.js", which the package does not publish`; nothing is written | `files[target] === undefined` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:628` | `lib/client.browser.js` containing `require.async("./client.missing.js")` | request form is `CHUNK_REQUEST` at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:587`; only the literal `./client.<name>.js` form is seen, so a computed path is not rejected here |
| `B11` | overlay mount outside the data directories | throws `vfs overlay: mount "config" must stay under home or workspace`; no archive | `mount === '' \|\| first === undefined \|\| !IMAGE_OVERLAY_DIRECTORIES.includes(first) \|\| mount.split('/').some(segment => segment === '' \|\| segment === '.' \|\| segment === '..')` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:774-775` | `packVfsOverlay([{ mount: 'config', directory }])` | `IMAGE_OVERLAY_DIRECTORIES` is `['home','workspace']` (`vendor/dsh-harness/packages/experimental/webworker-runtime/src/image-layout.ts:46`); a missing source directory refuses at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:770`; every accepted mount is the overlay entry's default path and packs at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:782` |
| `B12` | no Session needs a successor | returns the overlay from the plain pass, byte-identical to `packVfsOverlay(trees)`; no current-generation file is added | `successors.size === 0` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:62` | fixture whose only Session logs are already at `sessionFormatCatalog.currentVersion` | default path of the preview entry; the successor filename is chosen at `vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:58`, and prepended generations are packed through a temp tree mounted at `home/sessions` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:70`) removed in `finally` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:72`) |
| `B13` | `--profile` omitted | the `web` shipped profile is packed (`PROFILE_TEMPLATES.web` bundles plus `OPTIONAL_BUNDLES`); no refusal | `index === -1` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:32` | `dsh-pack-vfs-image --out dist/preview/vfs-image.tar.gz` | default path of the CLI; the fallback `'web'` is passed at `vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:44`, and `--out` has no fallback so the same arm throws at `vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:34` |
| `B14` | CLI aborts on an incomplete image | throws `vfs image: N dependencies did not resolve; the image would be incomplete`, before `mkdirSync`/`writeFileSync`, so no image, lazy archive or fixture is left behind | `result.missing.length > 0` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:50` | profile roster names a bundle that is not installed | the library call itself already returned successfully (row `B02`); only the CLI refuses |
| `B15` | unknown profile | throws `vfs image: no shipped profile template named "nope"`; `packRepositoryImage` writes nothing | `template === undefined` | `vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:149` | `dsh-pack-vfs-image --out /tmp/i.tar.gz --profile nope` | lookup at `vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:148`; shared by every caller of `profileRoster` and `platformHomePatch` |

Excluded, because the decision is not the caller's to choose or collapses into a row above: executable scripts are dropped on file bytes, not on an option, and are reported in `result.executables` — stated under Invariants (`!== '#!'` at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:519`); `tree.scanRoster === true` only widens the roster and surfaces solely as extra `packages` entries, the same map row `B02` walks (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:689`); the config-tree existence check (`!existsSync(tree.directory)` at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:682`) and the `dsh.configTrees` declaration validator (`vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:211-227`) refuse in the same shape as `B15` and fire only on a broken declaration in `apps/cli`; the installation-already-materialized check (`packages.has(installation.name)` at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:694`) is unreachable for this repository because the CLI installation is never on a bundle roster; `preserveDirectories` is the overlay's documented byte-preserving traversal (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:257`, enabled at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:780`) and is stated under Invariants.

## Selection paths

```mermaid
flowchart TD
  E1(["packVfsImage({ profile, roster, workspaces, resolveFrom, ... })"])
  P1{"options.root ?? DEFAULT_ROOT<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:678"}
  B01["B01 default: image mounts at /dsh"]
  P2{"directory === undefined<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:547"}
  B02["B02 name listed in result.missing"]
  P3{"options.workspaces.has(name)<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:554"}
  B03["B03 workspace publish view"]
  P4{"key.startsWith('.') && !key.includes('*') && !isDeclarationOnlyExport(target)<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:417"}
  B04["B04 declaration-only face is no sweep root"]
  P5{"external || entry.meta === true<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:445"}
  B05["B05 request tolerated, or the pack fails"]
  P6{"!/\.[cm]?js$/.test(key) || pageAsset(key)<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:456"}
  B06["B06 page asset ships untransformed"]
  P7{"kept === undefined<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:488"}
  B07["B07 unreachable JavaScript dropped"]
  P8{"options.homePatch !== undefined && options.homePatch.length > 0<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:699"}
  B08["B08 home/cordis.patch.yml written"]
  P9{"!eager.has(target)<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:631"}
  B09["B09 chunk becomes its own lazy archive"]
  P10{"files[target] === undefined<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:628"}
  B10["B10 unpublished chunk fails the pack"]

  E1 --> P1
  P1 -- "absent" --> B01
  P1 -- "given" --> P2
  P2 -- "unresolved" --> B02
  P2 -- "resolved" --> P3
  P3 -- "workspace" --> B03
  P3 -- "either arm" --> P4
  P4 -- "filtered from seeds" --> B04
  P4 -- "runtime face" --> P5
  P5 -- "either arm" --> B05
  P5 -- "either arm" --> P6
  P6 -- "page asset or non-JS" --> B06
  P6 -- "module body" --> P7
  P7 -- "unreached" --> B07
  P7 -- "reached" --> P8
  P8 -- "rows present" --> B08
  P8 -- "none" --> P9
  P9 -- "chunk" --> B09
  P9 -- "eager or unrequested" --> P10
  P10 -- "unpublished" --> B10
```

```mermaid
flowchart TD
  E2(["packVfsOverlay([{ mount, directory }])"])
  P11{"mount === '' || first === undefined || !IMAGE_OVERLAY_DIRECTORIES.includes(first) || mount.split('/').some(segment => segment === '' || segment === '.' || segment === '..')<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:774"}
  B11["B11 mount refused"]
  ROV(["home/ or workspace/ mount: one archive, later trees win"])
  E3(["packPreviewFixture(trees)"])
  P12{"successors.size === 0<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:62"}
  B12["B12 default: plain overlay returned"]
  RPR(["overlay with encoded current Session successors"])
  E4(["dsh-pack-vfs-image --out <file> [--profile web] [--root /dsh]"])
  E5(["packRepositoryImage(repoRoot, profile, root?)"])
  P13{"index === -1<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:32"}
  B13["B13 --profile omitted: web profile"]
  P15{"template === undefined<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:149"}
  B15["B15 unknown profile refused"]
  P14{"result.missing.length > 0<br/>vendor/dsh-harness/packages/experimental/webworker-packer/src/bin.ts:50"}
  B14["B14 CLI aborts on incomplete image"]
  RCLI(["image, lazy archives, fixture overlays and manifest written"])

  E2 --> P11
  P11 -- "refused" --> B11
  P11 -- "accepted" --> ROV
  E3 --> P12
  P12 -- "all current" --> B12
  P12 -- "older generation" --> RPR
  E4 --> P13
  E5 --> P15
  P13 -- "--profile absent" --> B13
  P13 -- "--profile given" --> P15
  P15 -- "absent template" --> B15
  P15 -- "shipped template" --> P14
  P14 -- "non-empty" --> B14
  P14 -- "all resolved" --> RCLI
```

## Invariants and traps

- **Byte-for-byte reproducibility is a shipped property.** `compressImage` pins gzip level 9 and overwrites the header's operating-system byte with `255` so a macOS and a Linux pack of the same tree agree — enforced at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:657-658`. A lazy archive's name is `sha256` of those compressed bytes (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:717`), so any nondeterministic input (unsorted key order, a `Date`) silently renames every archive.
- **The Worker does not verify the lazy digest** — the name is a lookup key, not an integrity check (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:112`). A corrupt archive surfaces as a tar error at first `require.async`.
- **Manifest counts are net of lazy chunks.** `manifest.javascriptEntries` is `javascriptEntries - lazy.length` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:727`) and the manifest is written into the entry map after lazy extraction (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:722-732`); moving either earlier makes the recorded count describe files the base image no longer has.
- **One wrapper contract for every body, all-or-nothing.** `WRAPPER_CONTRACT` is the runtime's `LOWERING_VERSION` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/transform-image.ts:18`) and is recorded as `manifest.lowered` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:726`); the host refuses a mismatched image at mount, so a pack cannot mix transform generations.
- **Page assets are never lowered** (`vendor/dsh-harness/packages/experimental/webworker-packer/src/rules.ts:53-58`). Lowering `lib/client.js` would inject wrapper calls the page's module system cannot resolve; the file's only change is the trailing `sourceURL` line (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:341-344`).
- **Executables never reach the sweep.** `dropExecutables` runs after materialization and before `sweepImage` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:705`), deleting every `#!` JavaScript entry and reporting it in `result.executables` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:514-525`) — a caller expecting a launcher file gets `undefined`, and the packages that expose launcher paths are replaced by stubs.
- **Empty directories are encoded as zero-byte entries**, not tar directory records (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:734-736`); the default set is `home/`, `workspace/`, `tmp/` (`vendor/dsh-harness/packages/experimental/webworker-runtime/src/image-layout.ts:40`). The tar layer must keep interpreting them as directories.
- **Config trees and the home patch are injected before the sweep** (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:699-703`), so their YAML is filtered by `EXCLUDE` but is never a sweep root and never lowered; `scanRoster` is the only way their plugin rows widen the roster (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:687-690`), and nothing validates that a `mount` matches the tree's content.
- **Overlay files keep dot directories and nested `node_modules`** (`preserveDirectories` at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:257`, enabled at `vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:780`) and later trees overwrite earlier files at the same path — fixture bytes reproduce exactly, which is why Session fixtures use raw JSONL only.
- **Preview Session inputs must be canonical raw generations.** A `.zstd` filename fails `parseSessionFormatLogFilename` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:79-82`), a torn physical tail is refused (`vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:32`), and a header that disagrees with its filename is refused (`vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:35`) instead of falling back to an older generation.
- **`IMAGE_ENTRY_SEEDS` must stay in step with the runtime's literal requests** (`vendor/dsh-harness/packages/experimental/webworker-packer/src/rules.ts:60-67`) — not enforced; a new literal `require`/`resolve` in `worker-host.ts` prunes its target unless someone adds the seed.
- **The packer assumes built `lib/` is current**; it never compiles (`vendor/dsh-harness/packages/experimental/webworker-packer/src/pack.ts:6-7`) — not enforced, and a stale workspace build packs stale bytes.
- `index.ts` re-exports the repository helpers but not `platformHomePatch` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/index.ts:14-17`), whose only caller today is `packRepositoryImage` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/repository.ts:190`); the package's `./src/*` export (`vendor/dsh-harness/packages/experimental/webworker-packer/package.json:24`) still makes it reachable untyped.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/experimental/webworker-packer/tests
pnpm run build && node packages/experimental/webworker-packer/bin.js --out /tmp/vfs-image.tar.gz --profile web
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/preview.ts` is a module of this package, not a nested package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/webworker-packer`
<!-- study:end -->
