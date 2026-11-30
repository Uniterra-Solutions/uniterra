# @deepseek-ai/dsh-app-boot

<!-- study:begin -->
## Scope

Shared boot glue for every `dsh` app surface (and the CLI packaged by the Python runtime wheel). A caller hands this
package an absolute config path and gets back a settled Cordis `Context`, or a `StartupError` naming the plugin that
did not activate and its cause. Along the way it loads the layered environment (inherited > invoking-directory
`.env` > Harness-home `.env`, refusing variables that decide how the process starts), resolves a profile's bundle
layers and user patch layers, applies bundle/profile/home/CLI patch lists through the Cordis include, denies
plugins whose declared `engines.dsh`/dsh-peer requirements the running runtime does not satisfy, installs the
runtime package interception that lets out-of-workspace plugins share one Cordis instance, and turns an unhandled
rejection into a single fatal diagnostic instead of a partial boot. It owns configuration *composition*; it does
not own the Loader, the include's patch algorithm, or the profile and bundle catalogs.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported `boot()` — the app launch | `await boot(binName, absoluteConfigPath, patches?, prepare?, bareModuleBaseUrl?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1220` |
| Exported `installFailLoud()` | `installFailLoud(binName, proc?, release?)` before `boot()` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:899` |
| Exported `auditStartupEntries()` | `await auditStartupEntries(ctx, binName, warn?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1173` |
| Exported `mountRootInclude()` | `await mountRootInclude(ctx, absoluteConfigPath, patches?, bareModuleBaseUrl?, binName?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:758` |
| Exported `recomposeProfile()` / `reconcileProfilePatches()` — HMR reload | `recomposeProfile(ctx, patches, binName, options?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:325` |
| Exported `resolveConfigPath()` | `resolveConfigPath(configPath, snapshotMode, cwd?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:102` |
| Exported `loadLayeredEnv()` | `loadLayeredEnv(binName, cwd?, warn?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:256` |
| Exported `loadOptionalPatches()` / `loadOverlayPatches()` | `loadOptionalPatches(binName, file)` / `loadOverlayPatches(binName, file)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:536` |
| Exported `renderConfigDump()` | `renderConfigDump(binName, absoluteConfigPath, layers[], warn?)` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:651` |
| Exported `loadProfile()` | `loadProfile(binName, name, installAnchor, home?, { userLayer? })` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:728` |
| Exported `loadProfileDirectory()` | `loadProfileDirectory(binName, dir, installAnchor, { userLayer? })` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:678` |
| Exported `prepareProfilePatches()` / `prepareProfileEntries()` | `prepareProfilePatches(ctx, patches, parentURL, binName?)` | `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:180` |
| Exported `evaluatePluginCompatibility()` | `evaluatePluginCompatibility(manifest, exemptions?, runtimeVersion?)` | `vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:87` |
| Exported `assertBundlePlatform()` | `assertBundlePlatform(platforms, platform, facts?)` | `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:27` |
| Exported `createRuntimeResolution()` | `await createRuntimeResolution({ installAnchor, profile?, home? })` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:386` |
| Exported `PluginPackages` service | `ctx.plugin(PluginPackages, { resolution })`, then `ctx.pluginPackages.packageOf(specifier, parentURL)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:60` |
| Exported `readProfileCompatibility()` / `setProfileVersionExemption()` | `readProfileCompatibility(profileDir)` / `setProfileVersionExemption(profileDir, pkg, dsh, enabled, acceptRisk)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:113` |
| Exported `readProfilePatches()` / `resolveTelemetryPatch()` | `readProfilePatches(binName, context, initialProfile?)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:74` |
| Exported `sanitizeProfile()` | `sanitizeProfile(binName, profileDir, bundles)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-sanitize.ts:18` |
| Exported `readPluginMeta()` / `metaOf()` | `ctx.pluginPackages.metaOf(specifier, parentURL)` | `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:175` |
| Exported `generateConfigSchema()` | `await generateConfigSchema(profile, layers, installAnchor)` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/index.ts:21` |
| Subpath `./worker/profile-resolution-bootstrap` | `import '@deepseek-ai/dsh-app-boot/worker/profile-resolution-bootstrap'` inside a Worker | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/worker-bootstrap.ts:7` |

## Branches

The default path of every entry point is present. Rows are the decisions a caller can observe; the excluded list
after the table names the conditionals that were dropped and why.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host-resolved bare names | bare plugin specifiers are imported through the installed host's module loader base, not the config directory; absolute, `.`-relative and `cordis:` names stay native | `ctx.loader.builtins.include = bareModuleBaseUrl === undefined` — arm `false` (a base URL was passed) | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:765` | `boot('dsh', cfg, [], undefined, '/opt/dsh/package.json')` in a packaged runtime | the default arm is `B02`; `HostResolvedRootInclude.import` keeps `.` and `cordis:` on the native path (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:770`) |
| `B02` | ambient resolution (default) | bare specifiers resolve through the ambient module pipeline (tsx/vite/plain ESM) beside the config file | `ctx.loader.builtins.include = bareModuleBaseUrl === undefined` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:765` | `boot('dsh', '/repo/cordis.yml')` | default; the package build embeds Include and leaves Loader external so host and tree share one peer |
| `B03` | tree disposed mid-startup | `boot()` returns that already-disposed `Context`; no activation audit, no warning, no throw | `if (ctx.get('loader') === undefined) return ctx` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1254` | a headless run whose surface disposes the tree while entries still mount | reading `ctx.loader` after disposal would throw a `TypeError` over an app that exited as asked |
| `B04` | required entry inactive | throws `StartupError` whose message lists every inactive plugin (failed and pending) and whose `cause` aggregates the failures | `if (required.size > 0) {` — arm `true`; `required` = the bootstrap Include or an id in `requiredStartupEntryIds` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1181` | a `web` composition whose `webserver` row fails to import | required set built at `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1179`; ids absent from the tree and disabled required entries are ignored |
| `B05` | optional entry inactive only | one warning line `{bin}: warning: N entries did not activate` plus per-entry detail; `boot()` still resolves | `if (failures.length > 0) warn(activationDiagnostic(binName, failures))` — arm `true` with no required entry inactive | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1186` | an optional plugin's module throws at import | successful siblings keep running |
| `B06` | clean startup (default) | no diagnostics; `boot()` resolves with the settled `Context` | `if (failures.length > 0) warn(activationDiagnostic(binName, failures))` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1186` | `boot('dsh', headlessCfg)` with every entry active | default of both `boot()` and `auditStartupEntries()` |
| `B07` | `StartupError` rethrown enriched | root fiber disposed, then the same `StartupError` is rethrown carrying `composition` (bounded plugin/service snapshot) and `startup` (`configurationPath`, warn/error log records) | `if (cause instanceof StartupError) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1258` | `await boot(...)` rejecting with `StartupError` | a failed composition capture only warns and leaves `composition` unset (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1259`) |
| `B08` | wrapped boot failure | `Error("{bin}: {stage}: {detail}")` with `cause` preserved; `stage` is `host preparation failed` before the mount and `plugin tree failed to load` after | `if (cause instanceof StartupError) {` (second test) — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1267` | `prepare` throws before any config-tree entry mounts | deepest cause and `AggregateError` members are appended to the message (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1273`) |
| `B09` | folded activation rejection ignored | no stderr line and no `exit(1)` for a rejection the startup/reload audit already folded into its own diagnostic | `if (assembledActivationRejections.has(err)) return` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:936` | the same failure object reaching `unhandledRejection` during the checkpoint | the reason is retained for one `setImmediate` checkpoint only (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:844`) |
| `B10` | release hook awaited before exit | one labelled stderr line, then `release()` raced against `FAIL_LOUD_RELEASE_TIMEOUT_MS` = `2000` ms, then `exit(1)` | `if (release === undefined) {` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:912` | a terminal-owning surface passes a hook that restores raw mode and bracketed paste | `release` failure is swallowed; the timer stays referenced so a hanging disposer cannot let Node exit 0 |
| `B11` | immediate exit (default) | one stderr line (`{bin}: fatal load failure: …` for a rejection, `fatal uncaught exception` for an exception), then `exit(1)` | `if (release === undefined) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:912` | `installFailLoud('dsh')` | default; `if (exiting) return` (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:909`) makes the first failure the reported one; labels chosen at `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:938` and `:940` |
| `B12` | reload publishes a new package generation | `recomposeProfile` computes and publishes the latest profile resolution *before* the patch generation mounts; `reconcileProfilePatches` leaves the table alone | `const current = withResolution ? ctx.get('pluginPackages')?.resolution : undefined` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:365` | HMR recomposing after a package was installed into the profile | publication is skipped when the table is identical (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:498`); the table itself is owned by `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts` (type at `:146`, constructed by `createRuntimeResolution` at `:386`), and `src/profile-resolution/` keeps only the current pointer, the per-generation route caches and the relocation records — verified by round 2: vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/AGENTS.md |
| `B13` | publication needs a restart | returns `{ warnings: [], restartReason: 'package-moved' }`; no patch generation is applied and the caller restarts | `if (!(error instanceof ResolutionRestartRequired)) throw error` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:397` | a profile package replaced by a different real directory | rows dropped before the rejected publication are put back by `B16`; the error class is owned by `src/profile-resolution/` |
| `B14` | new or changed failure rejects the reload | throws the activation diagnostic; `app-boot/config-reload` is not emitted | `if (introduced.length > 0) throw new Error(activationDiagnostic(binName, introduced, false).trimEnd())` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:426` | a newly inserted plugin fails to import | a `requiredIds` target's pre-existing failure always counts (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:419`), a pending entry never does (`:421`), an entry the caller stopped always does (`:423`) |
| `B15` | reload success (default) | `app-boot/config-reload` is emitted and the unchanged pre-existing inactive entries are returned as `warnings` | `ctx.emit('app-boot/config-reload')` — reached when `introduced.length === 0` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:427` | a patch edit that starts a previously stopped plugin | default; the event carries no diff, so listeners re-read Loader entries (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:49`) |
| `B16` | reload failure rolls back | rows removed before the failing generation are put back at their original positions and started, `running` entries are resumed, and each still-inactive restored row warns | `if (!applying && (stopped.length > 0 \|\| running.length > 0)) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:431` | `entry.update` rejects after the drop-then-publish step | rollback errors are logged and never replace the original failure (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:446`) |
| `B17` | bootstrap-only name rejected | throws naming the file, the variable and one of three remedies; neither `.env` is applied | `if (!isBootstrapOnly(name)) continue` — arm `false`, with `if (isHome && homeLayerName) continue` also `false` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:224` | project `.env` containing `PATH=/tmp/bin` | the list is `BOOTSTRAP_NAMES` + `BOOTSTRAP_PREFIXES` (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:134`); remedy texts at `:231` |
| `B18` | home-layer route name accepted | proxy names in any letter case and exactly-spelled DeepSeek endpoint names load from the Harness-home `.env`; the same names in the invoking directory's file still throw | `if (isHome && homeLayerName) continue` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:226` | `HTTP_PROXY=http://proxy:8080` in `~/.dsh/.env` | `isHomeLayerRouteName` at `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:180`; `DSH_HOME` is itself bootstrap-only, so no `.env` can relocate the exemption |
| `B19` | inherited value wins | a name already present in the process environment is not replaced; the snapshot records it under source `process` | `if (process.env[name] === undefined) process.env[name] = value` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:269` | `PATH=/usr/bin` exported in the shell plus `.env` `PATH=/opt/bin` | layers apply project then home (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:266`); both files are validated before either is applied (`:263`) |
| `B20` | no `.env` (default) | that layer is `undefined`, nothing is warned, the ambient environment is used | `if ((error as NodeJS.ErrnoException \| null)?.code !== 'ENOENT') {` — arm `false` in `readEnvLayer` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:215` | a fresh checkout with no `.env` | default; a non-ENOENT read failure warns and skips the layer too (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:216`) |
| `B21` | replay snapshot config | the requested basename is rewritten by `/cordis\.ya?ml$/` to `cordis.snapshot.yml` in the same directory | `if (snapshotMode !== 'replay')` — arm `false`; config `DSH_SNAPSHOT`, default unset | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:106` | `DSH_SNAPSHOT=replay` with `cordis.yml` | a config not named `cordis.yml`/`cordis.yaml` is returned unchanged even in replay mode (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:108`) |
| `B22` | requested config path (default) | the absolute path is returned unchanged | `if (snapshotMode !== 'replay')` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:106` | `resolveConfigPath('cordis.yml', undefined)` | default |
| `B23` | optional patch layer absent (default) | `undefined`; the caller mounts no layer | `if ((error as NodeJS.ErrnoException \| null)?.code === 'ENOENT') return undefined` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:541` | a profile without `cordis.patch.yml` read through `readProfilePatches` | default; any other read failure throws (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:542`) |
| `B24` | named overlay unreadable | throws `{bin}: failed to read overlay {file}: …` | the read's `catch (error)` always rethrows; message `failed to read overlay ${file}: ${String(error)}` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:561` | `--patch missing.yml` | no `ENOENT` exemption, unlike `loadOptionalPatches`: a caller-named file's absence is misconfiguration |
| `B25` | patch list is not a top-level array | throws `{bin}: {patches\|overlay} {file} must be a top-level YAML array of loader patch entries` | `if (!Array.isArray(parsed)) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:600` | an empty `cordis.patch.yml` (parses to `null`); write `[]` instead | same guard for the dump's base config (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:669`); a non-mapping entry throws at `:604` |
| `B26` | dump source labels | each contiguous run of rows is preceded by `# == {file}` or `# == {file}, patched by {layers}`; an unmatched patch warns per layer | `const label = record.patchedBy.length === 0` — both arms select one label form | `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:733` | `--dump-config` over `cordis.yml` plus one inserted layer | labels are positional diffs of prefix snapshots (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:704`); skipped-patch warnings at `:701` |
| `B27` | plugin metadata skipped (default) | `undefined` for a non-package specifier; the resource resolver is not called | `if (packageName === undefined) return undefined` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:177` | `metaOf('./local-plugin.ts', parentURL)` | default of `readPluginMeta`/`metaOf`; also `undefined` when no title, description or icon resolves (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:195`) |
| `B28` | icon failure keeps display text | returns the title/description plus an `error: "Plugin metadata for {specifier}: …"` field instead of throwing or dropping the row | `} catch (error) {` — arm: any icon failure | `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:192` | a 300 KiB PNG icon | the returned metadata carries the text plus `error` (`vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:193`); limits and media types at `:16` and `:46` |
| `B29` | schema dump reports unloadable bundles | one `level: 'error'` diagnostic per skipped bundle and `x-cordis.complete: false`; the document still prints | `for (const { packageName } of profile.skippedBundles) {` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/index.ts:27` | `--dump-config-schema` on a profile whose bundle excludes this Host | delegates projection and per-entry status to `src/config-schema/`; `complete` at `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:163` |
| `B30` | missing compatibility file (default) | no exemptions, no warnings, `rewritable: true` | `if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { exemptions: {}, warnings: [], rewritable: true }` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:69` | a profile that never granted an exemption | default; no manifest fallback ever applies (`vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:60`) |
| `B31` | damaged compatibility file | accepted records still apply, each rejected record warns on stderr, `rewritable: false`; the profile still starts | `if (value === null \|\| typeof value !== 'object' \|\| Array.isArray(value)) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:75` | `compatibility.json` holding an array | unparsable JSON at `:74`, bad key at `:82`, bad version list at `:86`; a bad file can never make the profile unusable |
| `B32` | exemption write refused | throws instead of rewriting the file, so user content is never discarded | `if (enabled && !acceptRisk) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:117` | granting without `--accept-risk` | also a stale runtime (`vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:121`) and a non-rewritable file (`:128`); the write is atomic under a file lock (`:126`) |
| `B33` | telemetry opt-out patched | appends `{ id: 'session-telemetry-otel', disabled: true }` to the ordered patch list, so that row never exports | `if ((disabledEnv ?? '') === '' \|\| !hasRow) return undefined` — arm `false`; config `DSH_TELEMETRY_DISABLED`, default empty (any non-empty value opts out, including `0`) | `vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:53` | `DSH_TELEMETRY_DISABLED=0 dsh` | no telemetry row in the composition contributes no patch (`vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:81`) |
| `B34` | sanitize backs up the user patch layer | renames `cordis.patch.yml` to `cordis.patch.yml.bak-{ms}` (`-{ordinal}` on collision), writes the recovery bundle list, and returns the backup path | `if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-sanitize.ts:29` | `sanitizeProfile('dsh', dir, ['@deepseek-ai/dsh-base'])` on a profile with a patch file | no patch file leaves `backupPath` `undefined` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-sanitize.ts:30`); the manifest is rewritten only when present (`:32`); the caller must stop the profile and exclude concurrent writes |
| `B35` | service without a resolution (default) | `packageOf` uses Node's own lookup; no interception is installed and no worker registration is published | `if (config.resolution === undefined) return` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:68` | `ctx.plugin(PluginPackages)` in a test host | default; with a resolution both installs are disposed as one `ctx.effect` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:73`), and `replace` then throws without one (`:92`) |
| `B36` | bundle reconciliation rewrites the selection | `dsh.profile.bundles` is rewritten only when the selection changed; new bundle dependencies activate (platform-checked) unless preserved as disabled | `const changed = bundles.length !== previous.length \|\| bundles.some((name, index) => name !== previous[index])` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:123` | `dsh plugin --profile web add <bundle-package>` | `preserveDisabled` keeps explicitly disabled bundles off (`vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:112`); a rejected platform throws before any selection is written (`:119`) |
| `B37` | invalid profile name | throws `dsh: invalid profile name "<name>"` | `if (name === '' \|\| name.includes('/') \|\| name.includes('\\') \|\| name === '.' \|\| name === '..'` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:166` | `loadProfile('dsh', '../escape', anchor)` | `node_modules` is also refused because Node reserves it for dependency lookup (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:168`) |
| `B38` | shipped template initialized | creates `package.json`, `cordis.patch.yml` and `pnpm-workspace.yaml` in `$DSH_HOME/profiles/<name>` and then loads; existing files are never touched | `if (!existsSync(join(dir, 'package.json'))) {` — arm `true` with `if (template === undefined) {` arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:733` | `dsh --profile web` on a machine with no `web` profile directory | templates come from `PROFILE_TEMPLATES` in `@deepseek-ai/dsh-official-bundles` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:10`) — cross: `dsh-official-bundles` |
| `B39` | unknown profile | throws `… does not exist; create it with 'dsh plugin --profile <name> add <package>'` | `if (template === undefined) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735` | `dsh --profile typo` | only shipped template names auto-initialize |
| `B40` | selected bundle skipped | the bundle contributes no layer, is listed in `skippedBundles` with its reason, and the profile still loads; `reportSkippedBundles` prints each once | `if (bundle === undefined) {` — arm `true`, inside the `try` whose `catch` records the skip | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:694` | a profile bundle removed from `node_modules` | the same `catch` (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:704`) folds unresolved bundles, a Host-platform rejection (`:697`), unmet requirements (`:700`), and a malformed `dsh.bundle.patch` (`:56`) |
| `B41` | bundle layer applied | the bundle's patch files are concatenated in application order into the composition | `if (issue !== undefined && !issue.exempted) throw new Error(pluginCompatibilityWarning(issue))` — arm `false` (compatible or exempted) | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:700` | a compatible bundle, or one whose exact `pkg@version` this runtime is exempted on | exemptions are read only when the profile selects a bundle (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:688`); the compatible evaluator arm is `B49` |
| `B42` | user patch layer not read | `patches: []` even when `cordis.patch.yml` exists or is malformed | `const patches = options.userLayer !== false && existsSync(patchPath)` — arm `false`; option `userLayer`, default `undefined` (read) | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:709` | `--dump-default-config` reading bundles only | a read layer goes through `loadOverlayPatches`, so a malformed one fails loudly as in `B25` |
| `B43` | retired bundle dropped | `dsh.profile.bundles` is rewritten without `RETIRED_BUNDLES`, all other manifest fields preserved | `if (kept.length === bundles.length) return manifest` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:615` | a profile manifest still listing a bundle retired in this release | `RETIRED_BUNDLES` and `INSTALLATION_OWNED_PROFILE_TUPLES` are owned by `@deepseek-ai/dsh-official-bundles` — cross: `dsh-official-bundles`; installation-owned tuples normalize to the template at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:596` |
| `B44` | profile-less resolution | profile-scope entries, `localPackageNames` and `linkedRoots` are all empty; only installation packages are mapped | `const localPackageNames = profile === undefined ? [] : installedProfilePackageNames(profile, manifest)` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:397` | `await createRuntimeResolution({ installAnchor })` | `profile === undefined` short-circuits the same way at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:398` and `:401` |
| `B45` | resolution with a profile (default) | the table adds profile-declared local names, bundle-carried packages the installation lacks, and external link roots | `const localPackageNames = profile === undefined ? [] : installedProfilePackageNames(profile, manifest)` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:397` | `createRuntimeResolution({ installAnchor, profile })` during `dsh --profile web` | default; bundle-carried packages exclude names the installation already supplies (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:535`) |
| `B46` | bundle platform rejects the Host | throws `UnsupportedBundlePlatformError("Bundle supports Host platforms …; the DSH Host is running …")`; the bundle is then skipped by `B40` | `if (!platforms.includes(platform) && !(platforms.includes('wsl') && isWsl({ ...facts, platform })))` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:33` | `"dsh": {"bundle": {"platforms": ["darwin"]}}` on Linux | a malformed list throws a plain `Error` first (`vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:31`); `isWsl` is owned by `@deepseek-ai/dsh-native-command` — cross: `dsh-native-command` |
| `B47` | no platform declaration (default) | every Host is admitted; a declaration that lists the Host, or lists `wsl` on a WSL Linux Host, is admitted too | `if (platforms === undefined) return` — arm `true`; config `dsh.bundle.platforms`, default omitted | `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28` | a bundle whose package.json has no `platforms` | default; the admitted-declaration arm is the `false` arm of `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:33` |
| `B48` | unmet requirements reported | returns a `PluginCompatibility` record with the unmet keys, identity fields and `exempted`; the caller denies or admits | `if (Object.keys(requirements).length === 0) return undefined` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:95` | `"engines": {"dsh": "^0.3.0"}` on runtime `0.2.2-rc.5` | which fields were compared is decided first: an own `engines.dsh` alone (`vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:57`), else every `@deepseek-ai/dsh*` peer (`:69`), where `workspace:^`/`~`/`*` means the running runtime (`:70`); `exempted` is true only for an exact `name@version` listing this exact runtime (`:100`) |
| `B49` | compatible plugin (default) | returns `undefined`; admission and bundle loading proceed | `if (Object.keys(requirements).length === 0) return undefined` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:95` | a plugin whose ranges match `0.2.2-rc.5` | default of `evaluatePluginCompatibility`; a manifest with neither `engines.dsh` nor dsh peers also lands here (`vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:62`); prereleases participate (`:52`) |
| `B50` | non-profile context (default) | rows come back unchanged (detached clone); no compatibility file is read and nothing is denied | `if (profile === undefined) return { rows, blocked: false }` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:94` | an embedder calling `prepareProfileEntries` outside `dsh` | default; the sibling guard of `prepareProfilePatches` is `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:183` |
| `B51` | row admitted (default) | the row keeps its configured fields; `prepareProfilePatches` returns one `insert` patch for the empty profile root | `if (conflict !== undefined) {` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:124` | a compatible plugin row in `cordis.patch.yml` | default; the insert patch is built at `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:186`; an Include row continues to `B53` |
| `B52` | incompatible row denied | the row becomes `disabled: true` (a group also loses `group`), one stderr line `{bin}: disabling profile plugin {label}: {reason}` is printed, and the profile file is never edited | `if (conflict !== undefined) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:124` | a patch inserting a plugin whose `engines.dsh` excludes this runtime | an explicitly disabled non-group row is skipped, not re-reported (`vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:122`); unvalidatable requirement metadata also denies (`:111`) |
| `B53` | Include cascade denied | the `cordis:include` row itself is disabled, so the whole included file never mounts, with reason `its included file … reaches an incompatible plugin, and that file is never rewritten` | `if (reached !== undefined) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:134` | a bundle whose `cordis.yml` includes a plugin denied by policy | only literal `.yml`/`.yaml`/`.json` paths are walked (`vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:144`); cycles are guarded by `includes` (`:150`); a missing file with `initial` uses the inline rows (`:156`) |

Not inventoried, with the reason:

- `loadEnv`'s non-`ENOENT` warning (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:126`) — a diagnostic sink;
  the readable outcome is identical to `loadLayeredEnv`'s layer handling.
- `readEnvLayer`'s unreadable-file warning arm (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:215`, true arm)
  — logging only; the layer is skipped exactly as in `B20`.
- `if (exiting) return` (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:909`) — which of two concurrent
  crash reports is written; documented in `B11`.
- `if (loader === undefined) return undefined` (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:801`) — the
  same disposed-tree state as `B03`, one call level lower.
- `prepared.length > 0 ? { patches: prepared } : {}` (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:792`) —
  an empty patch list is omitted from the config, which no caller can distinguish.
- The `withResolution` false arm (`reconcileProfilePatches`, `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:365`)
  — publishes no package generation; it is the absence of `B12` and its outcome is stated in that row.
- The false arm of the rollback guard (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:431`) — nothing is
  restored; the original failure is unchanged.
- `if (row.disabled === true && !row.group) continue` (`vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:122`)
  — an already-disabled row is not re-reported, folded into `B52`.
- `captureStartupComposition`'s 256-row caps (`vendor/dsh-harness/packages/boot/app-boot/src/startup-diagnostics.ts:86`)
  — bounded diagnostic payload; the failure mode is unchanged.
- `if (template === undefined || bundles === undefined) return manifest` / `if (!isRetiredTuple) return manifest`
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:600`) — the shipped-tuple normalization is the same
  manifest-rewrite decision as `B43`, with a template instead of a retirement list.
- `optionalManifest` / `bundleManifest` catching a read failure (`vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:44`)
  — keeps an unreadable dependency visible for repair; no branch a caller chooses.
- `removeLinkProjections`'s `if (!existsSync(owned)) return` (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:231`)
  — one-shot cleanup of a retired link backend, run unconditionally on every profile load.
- `enabledEntry` swallowing a throwing `disabled` expression (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:511`)
  — the expression failure is reported by the activation judgment that reads it, not here.
- Pure/plumbing exports with no decision of their own: `bundlePatchPaths`, `composeEntries`,
  `readProfileManifest`, `writeProfileManifest`, `writeProfileBundles`, `reportSkippedBundles`,
  `readBundlePatches`, `readProfileVersionExemptions`, `validatePluginVersionExemption`,
  `isExactPluginVersion`, `getDshRuntimeVersion`, `pluginCompatibilityWarning`, `barePackageName`,
  `isNativeConfigSchema`, `LOADER_EXPRESSION_SCHEMA`, `FAIL_LOUD_RELEASE_TIMEOUT_MS`, `PROFILE_COMPATIBILITY_FILENAME`.
- Branches implemented below this unit, recorded at the boundary only: the ESM/CJS interception
  (`installRuntimeInterception`, `RuntimeInterception.replace`, `registerWorkerResolution`,
  `ResolutionRestartRequired`) and the JSON Schema projector/collector belong to the nested package roots below.

## Selection paths

Every row appears exactly once as a terminal. A predicate drawn with a single armed edge has no observable branch on
the other arm; the excluded list above names it. Edge labels read as the predicate's outcome, so a path from an
entry point to a terminal is the row's `trigger` cell, drawn.

```mermaid
flowchart TD
  E1(["boot(binName, absoluteConfigPath, patches?, prepare?, bareModuleBaseUrl?)"])
  E2(["auditStartupEntries(ctx, binName, warn?)"])
  E3(["installFailLoud(binName, proc?, release?)"])
  E4(["recomposeProfile / reconcileProfilePatches(ctx, patches, binName, options?)"])
  P1{"bareModuleBaseUrl === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:765"}
  P2{"ctx.get('loader') === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1254"}
  P3{"required.size > 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1181"}
  P4{"failures.length > 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1186"}
  P5{"cause instanceof StartupError<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1258"}
  P6{"assembledActivationRejections.has(err)<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:936"}
  P7{"release === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:912"}
  P8{"withResolution<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:365"}
  P9{"error instanceof ResolutionRestartRequired<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:397"}
  P10{"introduced.length > 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:426"}
  P11{"!applying && (stopped.length > 0 #124;#124; running.length > 0)<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:431"}
  B01["B01 host-resolved bare names"]
  B02["B02 ambient resolution (default)"]
  B03["B03 tree disposed mid-startup"]
  B04["B04 required entry inactive"]
  B05["B05 optional entry inactive only"]
  B06["B06 clean startup (default)"]
  B07["B07 StartupError rethrown enriched"]
  B08["B08 wrapped boot failure"]
  B09["B09 folded rejection ignored"]
  B10["B10 release hook awaited before exit"]
  B11["B11 immediate exit (default)"]
  B12["B12 reload publishes a new package generation"]
  B13["B13 publication needs a restart"]
  B14["B14 new failure rejects the reload"]
  B15["B15 reload success (default)"]
  B16["B16 reload failure rolls back"]
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no (base URL passed)" --> B01
  E1 -- "root Include mounts" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  E2 --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> B06
  E1 -- "mount or audit throws" --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> B08
  E3 --> P6
  P6 -- "yes (folded into the boot diagnostic)" --> B09
  P6 -- "no" --> P7
  P7 -- "no (release hook installed)" --> B10
  P7 -- "yes" --> B11
  E4 --> P8
  P8 -- "yes (recomposeProfile)" --> B12
  E4 -- "publication rejects" --> P9
  P9 -- "yes" --> B13
  P9 -- "no (another error)" --> P11
  E4 -- "generation applies" --> P10
  P10 -- "yes" --> B14
  P10 -- "no" --> B15
  E4 -- "failure before the generation applies" --> P11
  P11 -- "yes" --> B16
```

```mermaid
flowchart TD
  E5(["loadLayeredEnv(binName, cwd?, warn?)"])
  E6(["resolveConfigPath(configPath, snapshotMode, cwd?)"])
  E7(["loadOptionalPatches(binName, file) / loadOverlayPatches(binName, file)"])
  E8(["renderConfigDump(binName, absoluteConfigPath, layers[], warn?)"])
  E9(["readPluginMeta(specifier, parentURL) / metaOf()"])
  E10(["generateConfigSchema(profile, layers, installAnchor)"])
  E17(["readProfileCompatibility(profileDir) / setProfileVersionExemption(...)"])
  E18(["readProfilePatches(binName, context, initialProfile?)"])
  E19(["sanitizeProfile(binName, profileDir, bundles)"])
  E20(["ctx.plugin(PluginPackages, { resolution })"])
  E21(["reconcileProfilePlugins(options)"])
  P12{"(error as NodeJS.ErrnoException #124; null)?.code !== 'ENOENT'<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:215"}
  P13{"!isBootstrapOnly(name)<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:224"}
  P14{"isHome && homeLayerName<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:226"}
  P15{"process.env[name] === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:269"}
  P16{"snapshotMode !== 'replay'<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:106"}
  P18{"!Array.isArray(parsed)<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:600"}
  P19{"record.patchedBy.length === 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/index.ts:733"}
  P20{"packageName === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:177"}
  P21{"readProfileCompatibility(profileDir)<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:62"}
  P22{"(disabledEnv ?? '') === '' #124;#124; !hasRow<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:53"}
  B17["B17 bootstrap-only name rejected"]
  B18["B18 home-layer route name accepted"]
  B19["B19 inherited value wins"]
  B20["B20 no .env (default)"]
  B21["B21 replay snapshot config"]
  B22["B22 requested config path (default)"]
  B23["B23 optional patch layer absent (default)"]
  B24["B24 named overlay unreadable"]
  B25["B25 patch list is not a top-level array"]
  B26["B26 dump source labels"]
  B27["B27 plugin metadata skipped (default)"]
  B28["B28 icon failure keeps display text"]
  B29["B29 schema dump reports unloadable bundles"]
  B30["B30 missing compatibility file (default)"]
  B31["B31 damaged compatibility file"]
  B32["B32 exemption write refused"]
  B33["B33 telemetry opt-out patched"]
  B34["B34 sanitize backs up the user patch layer"]
  B35["B35 service without a resolution (default)"]
  B36["B36 bundle reconciliation rewrites the selection"]
  E5 -- "1. read each .env" --> P12
  P12 -- "no (file missing: ENOENT)" --> B20
  E5 -- "2. each declared variable" --> P13
  P13 -- "no (bootstrap-only)" --> P14
  P14 -- "yes (Harness-home file)" --> B18
  P14 -- "no" --> B17
  E5 -- "3. apply accepted values" --> P15
  P15 -- "no (already inherited)" --> B19
  E6 --> P16
  P16 -- "yes" --> B22
  P16 -- "no (snapshotMode === 'replay')" --> B21
  E7 -- "loadOptionalPatches: file absent" --> B23
  E7 -- "loadOverlayPatches: read fails" --> B24
  E7 --> P18
  P18 -- "yes" --> B25
  E8 --> P19
  P19 -- "origin only, or patched by layers" --> B26
  E9 --> P20
  P20 -- "yes (non-package specifier)" --> B27
  E9 -- "icon resolution fails" --> B28
  E10 -- "a selected bundle could not be loaded" --> B29
  E17 --> P21
  P21 -- "missing (ENOENT)" --> B30
  P21 -- "damaged" --> B31
  P21 -- "write without consent or for another runtime" --> B32
  E18 --> P22
  P22 -- "non-empty and the telemetry row exists" --> B33
  E19 -- "patch layer present" --> B34
  E20 -- "no resolution configured" --> B35
  E21 -- "selection changed" --> B36
```

```mermaid
flowchart TD
  E11(["loadProfile(binName, name, installAnchor, home?, options?)"])
  E12(["loadProfileDirectory(binName, dir, installAnchor, options?)"])
  E13(["evaluatePluginCompatibility(manifest, exemptions?, runtimeVersion?)"])
  E14(["prepareProfilePatches / prepareProfileEntries(ctx, patches, parentURL, binName?)"])
  E15(["createRuntimeResolution({ installAnchor, profile?, home? })"])
  E16(["assertBundlePlatform(platforms, platform, facts?)"])
  P23{"name === '' #124;#124; name.includes('/') #124;#124; name.includes('#92;#92;') #124;#124; name === '.' #124;#124; name === '..'<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:166"}
  P24{"!existsSync(join(dir, 'package.json'))<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:733"}
  P25{"template === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735"}
  P26{"kept.length === bundles.length<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:615"}
  P27{"bundle === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:694"}
  P28{"issue !== undefined && !issue.exempted<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:700"}
  P29{"options.userLayer !== false && existsSync(patchPath)<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:709"}
  P30{"profile === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:397"}
  P31{"platforms === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28"}
  P32{"!platforms.includes(platform) && !(platforms.includes('wsl') && isWsl(...))<br/>vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:33"}
  P33{"Object.keys(requirements).length === 0<br/>vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:95"}
  P34{"profile === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:94"}
  P35{"conflict !== undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:124"}
  P36{"reached !== undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/compatibility-preflight.ts:134"}
  B37["B37 invalid profile name"]
  B38["B38 shipped template initialized"]
  B39["B39 unknown profile"]
  B40["B40 selected bundle skipped"]
  B41["B41 bundle layer applied"]
  B42["B42 user patch layer not read"]
  B43["B43 retired bundle dropped"]
  B44["B44 profile-less resolution"]
  B45["B45 resolution with a profile (default)"]
  B46["B46 bundle platform rejects the Host"]
  B47["B47 no platform declaration (default)"]
  B48["B48 unmet requirements reported"]
  B49["B49 compatible plugin (default)"]
  B50["B50 non-profile context (default)"]
  B51["B51 row admitted (default)"]
  B52["B52 incompatible row denied"]
  B53["B53 Include cascade denied"]
  E11 --> P23
  P23 -- "yes" --> B37
  P23 -- "no" --> P24
  P24 -- "yes (no package.json)" --> P25
  P24 -- "no (manifest exists)" --> P26
  P25 -- "no (shipped template)" --> B38
  P25 -- "yes (unshipped name)" --> B39
  E12 --> P26
  P26 -- "yes (nothing retired)" --> P27
  P26 -- "no (a retired bundle is listed)" --> B43
  P27 -- "yes (unresolved, no dsh.bundle, or unreadable)" --> B40
  P27 -- "no" --> P28
  P28 -- "yes (unmet and not exempted)" --> B40
  P28 -- "no (compatible or exempted)" --> B41
  E12 -- "after the bundle layers" --> P29
  P29 -- "no (userLayer: false)" --> B42
  E13 --> P33
  P33 -- "yes (nothing unmet)" --> B49
  P33 -- "no (unmet requirements)" --> B48
  E16 --> P31
  P31 -- "yes (omitted: every Host)" --> B47
  P31 -- "no (declared)" --> P32
  P32 -- "yes (excludes this Host)" --> B46
  E15 --> P30
  P30 -- "yes (no profile)" --> B44
  P30 -- "no (profile given)" --> B45
  E14 --> P34
  P34 -- "yes (no profileContext)" --> B50
  P34 -- "no" --> P35
  P35 -- "no (ordinary row admitted)" --> B51
  P35 -- "yes (conflict)" --> B52
  P35 -- "no (Include row continues)" --> P36
  P36 -- "yes (reaches a denied plugin)" --> B53
  P36 -- "no (nothing denied inside)" --> B51
```

## Invariants and traps

- Both `.env` files are parsed and validated before either is applied, so a rejected variable leaves no file
  applied — enforced at `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:263`.
- Precedence is fixed: inherited environment > invoking-directory `.env` > Harness-home `.env`, and only unset names
  are written — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:266`.
- `BOOTSTRAP_NAMES` plus `BOOTSTRAP_PREFIXES` are the security boundary, and the only exemptions are the four proxy
  names in any case and two exactly-spelled endpoints, from the Harness-home file only
  (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:134`, `:158`, `:180`). Adding a name here weakens every
  profile launch at once.
- The root Include's id is pinned to `include` because it appears in Loader failure chains; a generated id would make
  startup diagnostics and snapshot fixtures unstable — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:795`.
- `cordis:group` and `cordis:include` are registered as Loader builtins so an agent preset outside this workspace
  resolves them — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:783`.
- Patch parsing, config dumping and mounting share one YAML dialect imported from the include
  (`entryListSchema`), so they cannot drift — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:286`.
- A reload disposes the dropped rows and awaits their fibers *before* publishing the successor resolution, so packages
  are still mapped while their plugins stop — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:391`.
- The `stopped` copy is taken before the Loader mutates row options, and rollback re-inserts in ascending original
  index — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:380`, `:434`.
- The dropped-row filter keeps only rows of the root Include's tree: a nested Include file has its own id index
  (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:375`). Applying the root patch list to a child's
  descendant ids silently matches nothing.
- `boot()`'s dispose cannot replace the original cause; a repeated dispose returns the settled single-shot result —
  `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1266`.
- `requiredStartupEntryIds` is global, not profile metadata: a missing or disabled required id never fails startup,
  only an enabled one that does not activate — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:966`,
  `:1179`.
- `resolveBundleDir` resolves installation-first and profile-second, so an in-box bundle always comes from the running
  installation, never a profile-local copy — `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:654`.
- `initProfile` never overwrites an existing file, so re-running is a no-op on an initialized profile —
  `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:204`, `:214`, `:216`.
- `assertBundlePlatform` omission admits every platform; `wsl` needs `isWsl` on a Linux Host, and `linux` admits all
  Linux Hosts — `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28`, `:33`.
- `evaluatePluginCompatibility` reads only own manifest fields (`Object.hasOwn`); an inherited `engines` or
  `peerDependencies` is ignored, and a `workspace:` value in `engines.dsh` is unmet —
  `vendor/dsh-harness/packages/boot/app-boot/src/plugin-compatibility.ts:56`, `:62`, `:70`.
- A damaged `compatibility.json` never blocks startup and becomes read-only, so a later grant refuses instead of
  discarding user content — `vendor/dsh-harness/packages/boot/app-boot/src/profile-compatibility.ts:70`, `:92`.
- The runtime interception and the Worker environment registration are one effect, and `replace` clears the package
  cache and re-registers the Worker data — `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:73`,
  `:91`.
- Plugin icons must stay inside the declaring manifest directory or the owning package, be SVG/PNG/JPEG/WebP, and fit
  in 256 KiB — `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:37`, `:46`, `:51`.
- `app-boot/config-reload` carries no diff; a listener must re-read Loader entries, and it fires only after every
  entry update settled without a new failure — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:49`, `:427`.
- `sanitizeProfile` assumes the caller stopped the profile and excluded concurrent writes; failures may leave
  completed changes behind for a retry — `vendor/dsh-harness/packages/boot/app-boot/src/profile-sanitize.ts:10`.
- An empty or comments-only patch file parses to `null` and fails boot; the documented way to disable a layer is `[]`
  — `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:600`.

## Verify

```sh
# Unit tests for this package only (fastest signal; includes the loader-shape compat matrix).
pnpm vitest run packages/boot/app-boot/tests/app-boot.spec.ts

# The whole unit, including profile resolution, patches, config dump and schema suites.
pnpm vitest run packages/boot/app-boot

# Types and the workspace gate.
pnpm run typecheck
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/` | owns the package's second entry point, the `./worker/profile-resolution-bootstrap` subpath export (`vendor/dsh-harness/packages/boot/app-boot/package.json:21`), plus the ESM/CJS interception router and the `pluginPackages` service | 2 |
| `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/` | owns its own module-tree entry (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/index.ts`), the Schemastery-to-JSON-Schema projection, and the boot-free collector | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/app-boot`
<!-- study:end -->
