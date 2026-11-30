# profile-resolution

<!-- study:begin -->
## Scope

Owns the process-local package routing that lets one profile launch load one copy of each plugin: an interception
installed on Node's default ESM and CommonJS resolvers answers a bare plugin specifier from the profile's
`RuntimeResolution` table (or from the physical copy nearer the importer), and the `PluginPackages` service publishes
that table to the process, locates the package behind a specifier without loading its code, and swaps in a successor
generation atomically for HMR, with a Worker bootstrap that installs the inherited table in a fresh isolate. It
consumes the table that `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts` computes and does not own the
table, bundle or profile loading, package metadata reading, or the caller's decision to restart.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported `installRuntimeInterception()` — installs both hooks | `installRuntimeInterception(resolution)`, called by the service (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:70`), the Worker bootstrap (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:12`) and the schema collector | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:829` |
| `RuntimeInterception.replace()` — publish a generation | `interception.replace(successor)`; the service exposes it as `ctx.pluginPackages.replace(r)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:1052` (router at `:470`) |
| `PluginPackages.packageOf()` | `ctx.pluginPackages.packageOf(specifier, parentURL)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:119` |
| `PluginPackages.metaOf()` — delegates | `ctx.pluginPackages.metaOf(specifier, parentURL)` forwards to `readPluginMeta` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:137` |
| `PluginPackages.refresh()` | `await ctx.pluginPackages.refresh()` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:106` |
| `registerWorkerResolution()` — write side of the Worker handoff | `registerWorkerResolution(resolution)` returns a disposer that restores the previous value | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:1066` |
| Worker bootstrap module body | the parent's subpath import runs it once per Worker isolate | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:7` |
| `barePackageName()` | `barePackageName(specifier)`, also imported by `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:8` and `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:11` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:163` |
| `realModuleDirectory()` / `realModuleFile()` | imported by `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:36` (link roots) and `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:9` (icon paths) | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/legacy-links.ts:19` / `:29` |

## Branches

The default path of every entry point is present: `installRuntimeInterception` reaches `B01`, `replace` reaches
`B10`, `refresh` reaches `B13`, `packageOf` and `barePackageName` reach `B12` then the routing rows, the Worker
bootstrap reaches `B14`, and `realModuleFile`/`realModuleDirectory` reach `B15`. Two entry points decide nothing
themselves and are named in the rows instead: `registerWorkerResolution` writes the thread environment data
unconditionally (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:1070`, read at `B14`),
and `metaOf` forwards to `readPluginMeta`, whose branches the parent's `B27`/`B28` keep.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unscoped importer | the request is resolved by Node alone; no table lookup, route cache or error rewriting runs | `if (parent === undefined \|\| !router.hasInterceptionLayerForUrl(parent)) return native(request, parent, attributes)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:843` | `import('@scope/plugin')` from a test harness module outside `~/.dsh/profiles` | default; the layer set is the profiles tree, the active profile and linked roots (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:232`) |
| `B02` | package-imports alias | a `#`-prefixed import inside a scoped importer is mapped through its owning `package.json` `imports`, and the mapped bare target is routed from that manifest's own URL, so a failure names the original importer | `const target = request[0] === '#'` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:846` | a linked plugin's `import '#db'` where its manifest maps `#db` to `@scope/db` and the table maps `@scope/db` to the installation copy | the mapping itself is computed by `resolve.exports` in `packageImportsTarget` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:333`), called from the local site at `:846`; an unmapped `#` request or a mapping target that is not a bare package is left to Node (`:849`, `:337`); the CommonJS twin is `:1012` |
| `B03` | self-reference stays native | a request for the importer's own manifest name resolves through Node's self-reference against that manifest's `exports`, not through the table entry for the same name | `if (parentRoutes.selfReferenceName === name \|\| parentRoutes.selfReferenceName === null) {` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:580` | an npm-aliased linked package (manifest name `lib`, installed as `a2`) importing `lib/x` | `null` means the owning manifest is unreadable JSON and Node keeps the diagnostic (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:305`); the name is computed once per importer and memoized |
| `B04` | profile-local package wins | a package physically installed under the active profile's `node_modules` is loaded from there; the table's mapping for the same name is not used | `if (candidates.length > 0) {` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:597` | adding a dependency into the profile with pnpm makes that copy load even though the table still maps the installation copy | ESM takes the first directory candidate (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:617`); CommonJS keeps a candidate only when the native resolution lands inside it (`:601`), so an empty local directory wins for ESM and loses to the table for CommonJS (`vendor/dsh-harness/packages/boot/app-boot/tests/profile-resolution.spec.ts:943`) |
| `B05` | entry interception | the request is resolved from the entry's `declarer`, so the package the table names loads even when the importer has no such package nearby, and `packageOf` reports the entry's `packageDir` | `&& (target.scope === 'installation' \|\| layer.active)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:628` | a plugin in `~/.dsh/profiles/web` importing a dependency that exists only in the installation — the installation copy loads | the condition continues `target !== undefined` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:627`); with no entry, or a profile-scope entry seen from another profile (`layer.active` false from `:236`), the request continues at `layer.nativeAfter`, the shared profiles tree (`:630`, computed at `:226`) |
| `B06` | installation importer excluded | importers inside an installation-scope package directory get no interception layer even when a linked root overlaps them, so their imports keep the installation's own lookup order | `if (startsWithin(path, resolution.installationPaths)) return undefined` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:238` | an installation plugin importing a name the table maps to a profile package — Node resolves from the installation's `node_modules` | installation prefixes are built from the installation-scope entries (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:207`); the test runs after the linked-root answer, so an overlapping root cannot reorder installation lookups |
| `B07` | linked peer mapping | at each `D/node_modules` ancestor position of a linked importer, a name that `D/package.json` declares as a peer and the table maps is resolved from the entry's `declarer`; a nearer physical package still wins and an untabled name stays native | `if (ancestorSet.has(searchPath) && readPeerNames(directory).has(name)) {` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:647` | linked plugin `/work/plugins/a` with `/work/package.json` peers `@scope/core`: the table's `@scope/core` loads with no `/work/node_modules` at all | peers are read from the current manifest at every resolution, an unreadable manifest lists none (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:243`, `:250`); a name absent from the table returns native (`:641`); linked routes are not memoized (`:573`) |
| `B08` | explicit CommonJS paths bypass routing | `require` with caller-supplied `paths`, a parent without `filename`, or a re-entrant call inside the interception uses Node's original resolver; the table is never consulted | `if (delegatedCjs \|\| !parent?.filename \|\| options?.paths !== undefined) {` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:991` | `require.resolve('@scope/core', { paths: [profileDir] })` returns the profile directory's copy even when the table maps the name elsewhere | `delegatedCjs` is the re-entry counter around routed calls (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:1001`); an ordinary `require` from an importer with no layer returns the original result at `:1015` |
| `B09` | publication refused | `replace` throws `ResolutionRestartRequired` naming every offending package joined by `; `, and the previously published generation stays current for routing, `packageOf` and Worker data | `if (rejected.length > 0) throw new ResolutionRestartRequired(rejected.join('; '))` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:512` | HMR recomposing after a profile package was replaced by a different real directory → `profile resolution: replacing "@scope/pkg" requires a process restart` | rejected changes: a retained profile mapping whose real directory moved (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:484`), an installation mapping removed or changed in directory, declarer, version or scope (`:492`), a new local name over an existing mapping (`:498`); a `profilesDir`/`profileDir` change throws a plain `Error` first (`:474`), which the parent's restart path does not catch |
| `B10` | retained profile mapping accepted (default) | a profile-scope entry that stays in the table keeps its name and the successor publishes; a changed `packageDir` spelling, declarer or version is adopted while the canonical real directory is unchanged | `if (current.realDir === canonicalPath(next.packageDir)) continue` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:483` | a bundle re-declaring `private-lib` from the same shared `node_modules` with a new declarer, or the package upgraded in place | default of `replace`; an unchanged or additive successor leaves `rejected` empty and becomes current at `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:521`; the enclosing test is `current.scope === 'profile' && next.scope === 'profile'` (`:481`); publication does not unload modules or clear Node caches (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:88`) |
| `B11` | profile mapping removed | a successor that omits a profile-scope mapping publishes without restart; the name stops being intercepted and later imports fall back to Node's lookup above the layer | `if (next === undefined && current.scope === 'profile') continue` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:480` | removing a bundle that carried a private package, after which a later successor may map the same name to a new directory | profile-local names and linked-root membership may be removed the same way — the loops only reject a new local override and never a removal (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:496`, `:504`); an installation mapping never disappears silently (`B09`) |
| `B12` | non-package specifier | `packageOf` and `barePackageName` return `undefined`; no package table, manifest read or diagnostic is involved | `if (!request \|\| request[0] === '.' \|\| request[0] === '/' \|\| request[0] === '\\'` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:164` | `ctx.pluginPackages.packageOf('./local-plugin.ts', parentURL)` → `undefined` | `#`, any `:` (URL scheme or `node:`) and builtins continue on `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:165`; a scoped name without a second segment is not a package request (`:168`); the default returns `name` or `@scope/name` |
| `B13` | refresh needs a computed resolution | `refresh()` rejects with `plugin-packages: the installed runtime resolution cannot be recomputed` for a plain-data table or none; a computed resolution recomputes from its captured profile and installation and publishes through `replace` | `if (!(this.current instanceof ProfileRuntimeResolution)) {` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:107` | `ctx.plugin(PluginPackages, { resolution: plainTable })` then `await ctx.pluginPackages.refresh()` → rejects (identical rejection when no resolution was installed) | default; the recomputation is `computeLatestResolution()` (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:460`), called at `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:110` and owned by the parent; a computed resolution without a profile refreshes too (`vendor/dsh-harness/packages/boot/app-boot/tests/profile-resolution-service.spec.ts:86`) |
| `B14` | Worker inherits the published table | the import installs the table its parent published as thread environment data, so the Worker resolves profile packages in its own isolate; without that data nothing is installed and native resolution applies | `if (registration !== undefined) installRuntimeInterception(registration.resolution)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:12` | a bundled Worker whose banner imports the subpath while its parent called `registerWorkerResolution` | default = no data (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:7`); the data is written by `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:1069` and re-registered on every `replace` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:96`), so only Workers created afterwards see the successor |
| `B15` | packaged-executable canonicalization | under a `pkg` executable a regular file canonicalizes to `<realpath(dir)>/<basename>` so the archive's file identity survives, while a symlinked file and every plain-Node path go through `realpathSync`; directories use `realpathSync.native` on plain Node and `realpathSync` under `pkg` | `return !isPackagedExecutable() \|\| lstatSync(path).isSymbolicLink()` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/legacy-links.ts:30` | `realModuleFile()` on a plugin icon inside a pkg archive keeps the archive path instead of following the virtual file to a host path | default = plain Node (`process.pkg` unset, `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/legacy-links.ts:11`); `realModuleDirectory` chooses `realpathSync.native` only outside `pkg` (`:20`); callers are `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:266` and `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:36` |

Not inventoried, with the reason:

- Route memoization (`memo`, `cacheable`, the per-importer `requests` maps,
  `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:573`, `:705`) — a cache; the selected
  route is the same on a hit and a miss, and `replace` drops the maps wholesale.
- `canonicalPath`/`realSpellings` failure arms (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:179`,
  `:188`) — a removed or not-yet-created directory keeps its recorded spelling; the route is unchanged.
- `parse`d-package memo in `packageOf` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:127`)
  and the `manifest.name`/`version` fallbacks (`:51`, `:52`) — same `PluginPackage` fields for a well-formed
  manifest; a manifest without `name` reports the requested bare name, which is the only observable arm.
- The Node-generation adapter choice (`modern`, `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:753`,
  `:907`) — the same interception surface on both supported generations; only which private method is wrapped
  differs.
- The CommonJS mirrors of `B05`/`B02` — the `native-after-interception` retry after an intercepted subpath miss
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:1031`) and the `#` twin at `:1012`:
  same observable outcome as the ESM rows, one hook lower.
- Error-message rewriting (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:791`,
  `:801`) — replaces the routing anchor with the original importer in `ERR_MODULE_NOT_FOUND`,
  `ERR_PACKAGE_PATH_NOT_EXPORTED` and `MODULE_NOT_FOUND` text and the require stack; the error class, code and throw
  site are Node's, so no caller selects a different outcome there.
- `metaOf` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:137`) — delegates to
  `readPluginMeta` (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:175`); the parent's `B27`/`B28`
  own those decisions.

## Selection paths

Every row appears exactly once as a terminal and is reachable from an entry point. Labels read as the predicate's
outcome; the table's `trigger` cell holds the exact quote. `P14`, `P15` and `P16` carry one edge each because their
row states both arms of that predicate.

```mermaid
flowchart TD
  E1(["installRuntimeInterception(resolution)"])
  E2(["RuntimeInterception.replace / PluginPackages.replace"])
  E3(["PluginPackages.packageOf(specifier, parentURL)"])
  E4(["PluginPackages.refresh()"])
  E5(["worker-bootstrap module import"])
  E6(["realModuleDirectory(path) / realModuleFile(path)"])
  E7(["barePackageName(specifier)"])
  P1{"parent is undefined or has no interception layer<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:843"}
  P2{"path starts inside an installation package<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:238"}
  P3{"state is undefined and the request starts with the imports prefix<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:846"}
  P4{"selfReferenceName equals name, or is null<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:580"}
  P5{"layer.kind is linked<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:586"}
  P6{"ancestor position declares the name as a peer<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:647"}
  P7{"candidates.length greater than 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:597"}
  P8{"installation scope or active profile<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:628"}
  P9{"delegatedCjs, or no parent filename, or explicit paths<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:991"}
  P10{"rejected.length greater than 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:512"}
  P11{"retained profile mapping with the same real directory<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:483"}
  P12{"next is undefined and current scope is profile<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:480"}
  P13{"request is not a bare package name<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:164"}
  P14{"current is a ProfileRuntimeResolution<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:107"}
  P15{"registration is defined<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:12"}
  P16{"isPackagedExecutable, or the file is a symlink<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/legacy-links.ts:30"}
  B01["B01 unscoped importer (default)"]
  B02["B02 package-imports alias"]
  B03["B03 self-reference stays native"]
  B04["B04 profile-local package wins"]
  B05["B05 entry interception"]
  B06["B06 installation importer excluded"]
  B07["B07 linked peer mapping"]
  B08["B08 explicit CommonJS paths bypass routing"]
  B09["B09 publication refused"]
  B10["B10 retained profile mapping accepted (default)"]
  B11["B11 profile mapping removed"]
  B12["B12 non-package specifier"]
  B13["B13 refresh needs a computed resolution"]
  B14["B14 Worker inherits the published table"]
  B15["B15 packaged-executable canonicalization"]
  E1 --> P9
  P9 -- "yes (native resolver)" --> B08
  P9 -- "no" --> P1
  P1 -- "yes (no layer applies)" --> P2
  P2 -- "yes (installation prefix)" --> B06
  P2 -- "no (outside the profiles tree and every link)" --> B01
  P1 -- "no (a layer applies)" --> P3
  P3 -- "yes" --> B02
  P3 -- "no" --> P4
  P4 -- "yes (self reference)" --> B03
  P4 -- "no" --> P5
  P5 -- "yes (linked importer)" --> P6
  P6 -- "yes (peer declared here)" --> B07
  P6 -- "no (physical or untabled name)" --> B01
  P5 -- "no (profile layer)" --> P7
  P7 -- "yes (physical copy in the profile)" --> B04
  P7 -- "no" --> P8
  P8 -- "yes (installation or active-profile entry)" --> B05
  P8 -- "no (continues above the layer)" --> B01
  E2 --> P10
  P10 -- "yes" --> B09
  P10 -- "no (a generation becomes current)" --> P11
  P11 -- "yes" --> B10
  P11 -- "no" --> P12
  P12 -- "yes (profile mapping removed)" --> B11
  P12 -- "no (installation change or additive successor)" --> B10
  E3 --> P13
  E7 --> P13
  P13 -- "yes (non-package)" --> B12
  P13 -- "no (bare name, routed as a request)" --> P1
  E4 --> P14
  P14 -- "yes (recomputes and publishes); no (rejects)" --> B13
  E5 --> P15
  P15 -- "yes (installs); no (no data, native resolution)" --> B14
  E6 --> P16
  P16 -- "either arm, a different canonical spelling" --> B15
```

## Invariants and traps

- The interception replaces Node's private resolver methods through `node-addon-require-builtin`; an unsupported
  Node shape throws `profile resolution: unsupported Node module loader` during installation instead of letting
  resolution silently differ — enforced at `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:762`.
- ESM and CJS hooks install together and each restore fires only while its own wrapper is still the current
  method, so stacking two interceptions does not clobber the older one (the schema collector depends on this) —
  `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:923`, `:940`, `:1055`.
- Route caches belong to the compiled generation, so `replace` invalidates every memoized hit and miss at once,
  while already-loaded modules keep their resolved URLs — `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:212`,
  `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:88`.
- `replace` validates the whole successor before mutating anything: rejections are collected first, and `current`,
  `linkedTargets` and `moved` change only after the throw arm is passed —
  `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:512`, `:513`.
- A profile mapping's identity is its canonical real directory, never its `packageDir` spelling: a symlink
  spelling, declarer and version may change, a different real directory cannot —
  `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:483`, `:481`.
- Installation mappings are immutable in a successor: a removed entry, or a changed directory, declarer, version
  or scope, is a restart — `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:487`, `:492`.
  Never build a successor by editing installation entries.
- `findInterceptionLayer` marks a profile layer `active` or not (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:236`),
  and only an active profile may use profile-scope entries (`:628`); dropping the flag leaks one profile's packages
  into another profile's modules.
- Installation package directories are excluded before the linked-root answer
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:238`), so a link root that overlaps
  the installation cannot reorder installation lookups.
- Node never refreshes the real path of a link it resolved, so `MovedDirectories.relocate` re-points a load at the
  same file below the current target, and leaves it alone when the importer sits inside the moved package or the
  file is gone — `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:448`,
  `:453`, fed by `:509`. Without it a retargeted link keeps loading the previous target.
- The routing anchor must not be published on the importing module: `resolveRoutedCjs` builds the synthetic parent
  and assigns `parent` after construction so Node's require stack omits the anchor —
  `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:952`, `:954`.
- `selfReferenceName` memoizes `null` for an unreadable owning manifest and `null` routes natively, leaving the
  `ERR_*` code and message to Node — `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/resolver.ts:305`,
  `:580`. Turning it into a throw steals Node's diagnostic.
- `packageOf` returns `undefined` when the selected directory has no `package.json`
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:46`), so an entry may map a name
  whose metadata is unavailable; consumers must handle `undefined` instead of assuming a manifest.
- Worker data is read once, at bootstrap module evaluation
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:7`): a Worker created before
  `registerWorkerResolution` never installs the table, and a `replace` re-registers for later Workers only
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:96`).
- The published table is not owned here: its type and construction live in
  `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:146` and `:386`, while this directory keeps the current
  pointer, the per-generation route caches and the relocation records — the parent's `B12` note that the table is
  owned by `src/profile-resolution/` names the wrong file.
- Under a `pkg` executable there is no native `realpath` and archive files are not symlinks; use
  `realModuleDirectory`/`realModuleFile` instead of `realpathSync.native` for anything under the executable's
  virtual filesystem — `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/legacy-links.ts:11`, `:20`, `:30`.

## Verify

From `vendor/dsh-harness`:

```sh
# Resolver routing (ESM and CommonJS), generation publication and the relocated-link cases.
pnpm vitest run packages/boot/app-boot/tests/profile-resolution.spec.ts

# Service surface, Worker bootstrap and the linked-root differential matrix.
pnpm vitest run packages/boot/app-boot/tests/profile-resolution-service.spec.ts packages/boot/app-boot/tests/profile-resolution-worker-bootstrap.spec.ts packages/boot/app-boot/tests/linked-resolution-matrix.spec.ts

pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf. It holds exactly four modules (`resolver.ts`, `service.ts`, `legacy-links.ts`,
`worker-bootstrap.ts`), no subdirectory and no `package.json`; no deeper unit owns an entry point. The parent's
nested-root row names this directory itself, so nothing below it is a candidate.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/boot/app-boot`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution`
<!-- study:end -->
