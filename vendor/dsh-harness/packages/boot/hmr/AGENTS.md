# @deepseek-ai/dsh-hmr

<!-- study:begin -->
## Scope

Hot reload of running plugin code and of the profile's configuration, behind one serialized queue. A caller
gets: the Cordis service `hmr` (whose registration starts module watching and, under a `profileContext`
launcher, the profile patch/manifest watches), `runExclusive()` to serialize its own mutation with every
automatic reload, `watchConfig()` to add an exact-path configuration watch, `reconcileProfile()` to recompose
the profile and replace the plugins whose loaded files changed on disk, and `getLinked()` to read a loaded
module's direct import edges. It owns the Node module-cache surgery (`src/module-files.ts`,
`src/package-manifest.ts`) that makes a replacement see the current files; it does not own profile parsing,
patch precedence or row activation, which are `@deepseek-ai/dsh-app-boot`'s. `getOuterStack` is a fixed
provider for `loader.import` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:508`) and has no branch.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `hmr` | `ctx.plugin(Hmr, { base, root, ignored, debounce })` — the base bundle's `id: hmr` row with `root: []` (`vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:28`) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:213` |
| startup and teardown | the `[Service.init]` async generator | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:355` |
| module watcher | a `change` event for a path under `root` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:482` |
| profile watches | a write to a profile patch file or `<profile>/package.json` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:406` |
| `runExclusive` | `await ctx.hmr.runExclusive(operation)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:268` |
| `watchConfig` | `await ctx.hmr.watchConfig(filename, refresh)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:289` |
| `reconcileProfile` | `await ctx.hmr.reconcileProfile(requiredIds)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:930` |
| `getLinked` | `await ctx.hmr.getLinked(url)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:514` |
| `getOuterStack` | `ctx.hmr.getOuterStack` handed to `loader.import` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:508` |
| `hmr/change` event | `ctx.on('hmr/change', (url) => …)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:35` |
| `hmr/reload` event | `ctx.on('hmr/reload', (reloads) => …)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:40` |
| read-only state | `ctx.hmr.baseDir`, `ctx.hmr.config` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:228` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no loader internals | `ctx.plugin(Hmr, …)` rejects with `--expose-internals is required for HMR service`; no `hmr` service, no watcher | `if (!this.ctx.loader.internal)` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:310` | Node started without `--expose-internals` | `cross: @deepseek-ai/cordis-plugin-loader` owns `loader.internal`; tested at `vendor/dsh-harness/packages/boot/hmr/tests/coordination.spec.ts:211` |
| `B02` | profile HMR active | the two patch files and `<profile>/package.json` get exact-path watches, and a write recomposes the profile | `if (profile !== undefined)` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:368` | launcher provides `profileContext`, as the base bundle requires | the arm is a state the startup flow passes through, so the graph continues from it |
| `B03` | module-only HMR | no profile watch is registered; only `root` module changes reload anything | `if (profile !== undefined)` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:368` | a host that enables the `hmr` entry without providing `profileContext` | the base bundle disables the entry in this case (`disabled: !!js "!ctx.get('profileContext')"` at `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:30`), so reaching it means the host overrode that |
| `B04` | profile HMR without readiness | registration rejects with `Profile HMR requires application readiness` | `if (ready === undefined)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:370` | `ctx.provide('profileContext', …)` with no `appReady` service | tested at `vendor/dsh-harness/packages/boot/hmr/tests/profile.spec.ts:156` |
| `B05` | `root: []` starts without a watcher | `Service.init` resolves without waiting for Chokidar; the ready state is `resolved` immediately | `root.length === 0` (true arm), config `root` default `['.']` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:217`) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:485` | the shipped base bundle's `config: { root: [] }` (`vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:32`) | this is the default deployment: profile reloads only |
| `B06` | startup waits for the watcher | `Service.init` resolves only after Chokidar emits `ready` | `root.length === 0` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:486` | a patch row `config: { root: ["."] }` | |
| `B07` | watcher error before ready | registration rejects and the watcher is not used; after `ready` the same error is only logged | `if (readyState === 'pending')` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:495` | Chokidar cannot start the watch root | the after-ready arm runs `this.ctx.logger.warn(error)` at `vendor/dsh-harness/packages/boot/hmr/src/index.ts:499` |
| `B08` | manifest edit that changes no bundle list | no recomposition; running plugins keep their code and configuration | `if (manifestOnly && bundles === lastBundles) return` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:390` | add a dependency to the profile `package.json` without touching `dsh.profile.bundles` | `cross: @deepseek-ai/dsh-app-boot` reads `dsh.profile.bundles`; tested at `vendor/dsh-harness/packages/boot/hmr/tests/profile.spec.ts:101` |
| `B09` | patch re-read identical to the last | no recomposition and no warning | `if (inputs === lastInputs) return` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:398` | `touch` the patch file without changing a byte of it or of the bundle list | the comparison is over serialized contents (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:391`), not mtimes |
| `B10` | changed profile input | the profile is recomposed; a restart reason or the pending modules are logged | neither early return above (default) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:399` | append a bundle to `dsh.profile.bundles` | default of the profile watch; `cross: @deepseek-ai/dsh-app-boot` owns the parse and applies the generation |
| `B11` | change before application readiness | no reload now; the path stays in `changed` and is processed by the next dispatch once readiness resolves true, and never if HMR is disposed first | `if (!await this.applicationReady) return` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:439` | write a watched module during startup | the batch set is read after the guard (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:440`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/profile.spec.ts:166` |
| `B12` | path matched by `ignored` | the watcher never reports it: no reload and no event | `ignored: path => match(relative(watchBaseDir, path))`, config `ignored` default `['**/node_modules', '**/.*', 'cache', 'data']` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:218`) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:432` | edit `<profile>/node_modules/x/index.js` with the default `ignored` | |
| `B13` | registered config path | the path is left to its `watchConfig` handler instead of being classified as a module change | `if (this.configPaths.has(filename) \|\| this.configPaths.has(configuredFilename)) continue` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:447` | register a patch path with `watchConfig()`, then edit that patch | both spellings are checked, because the watcher reports the canonical one |
| `B14` | external module changed | a full host reload is requested through `loader.exit()`; no module replacement runs | `if (this.externals.has(url))` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:453` | edit a module of `process.argv[1]`'s static graph | `externals` is `loadDependencies(mainJob)` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:424`) and empty when the process has no entry module (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:426`); `cross: @deepseek-ai/cordis-plugin-loader` owns `exit()` |
| `B15` | no ES module cache | no URL is ever recognised as a loaded module, so no file is staged for replacement | `cache !== undefined` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:328` | the packed worker loader, which exposes no `loadCache` | feeds `esmJob`/`esmHas`/`esmUrls`; the restart consequence is `B49` |
| `B16` | loaded module changed | its URL is stashed and the batch's `partialReload()` replaces the plugins that depend on it | `if (this.esmHas(url) \|\| this.esmHas(url, 'json'))` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:457` | edit `plugins/a.mjs`, which a Loader entry imported | the JSON type slot is what lets a manifest imported as a JSON module reload |
| `B17` | `package.json` outside `node_modules` | that package's cached configuration expires; the file is not reloaded unless it is itself cached | `if (isManifest) continue` (true arm), `isManifest` being a `package.json` basename with no `node_modules` segment (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:448`) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:461` | edit the `exports` field of a package the profile loads | the earlier arms win: an external manifest is also `B14`, a cached JSON manifest is also `B16`; tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-manifest-dispatch.spec.ts:94` |
| `B18` | `Include` tree changed | the Include entry's tree is refreshed through the queue | `if (include !== undefined)` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:464` | edit the `.yml` an `Include` entry points at | `cross: @deepseek-ai/cordis-plugin-include` owns what a refresh does with unsaved runtime changes |
| `B19` | unhandled file | listeners of `hmr/change` receive the canonical `file:` URL; nothing reloads | `if (include !== undefined)` (false arm; the `else` at `vendor/dsh-harness/packages/boot/hmr/src/index.ts:465`) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:464` | a watched `package.json.lock` that is neither a module nor an Include tree | tested at `vendor/dsh-harness/packages/boot/hmr/tests/coordination.spec.ts:91` |
| `B20` | batch selects no work | the dispatch returns without touching the loader | `if (!fullReload && includes.size === 0 && this.stashed.size === 0) return` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:467` | a batch whose only path was a non-cached, non-Include file | default of the module dispatch |
| `B21` | full reload wins | `loader.exit()` runs and every Include refresh and module replacement of the batch is skipped | `if (fullReload)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:468` | one batch holding an external file and a cached plugin module | precedence: the flags set by `B14` beat `B16`/`B18` |
| `B22` | failed `Include` refresh | the failure is warned and the running tree is kept; the rest of the batch still runs | `try { await include.refresh() } catch (error) { this.ctx.logger.warn(error) }` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:474` | refresh rejects with `config file has 1 unsaved change(s)` | the graph continues from this node; tested at `vendor/dsh-harness/packages/boot/hmr/tests/coordination.spec.ts:138` |
| `B23` | declined plugin | the plugin is not replaced and keeps running its previous code | `if (this.declined.has(url)) continue` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:606` | edit a file whose only dependents are externals | `declined` starts as `externals` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:532`) |
| `B24` | recorded namespace missing from the cache | a warning is logged and that entry is skipped; the other entries of the batch still reload | `url === undefined` (true arm of the resolve check) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:136` | a CommonJS-only entry namespace that Node's ESM cache never held | the error text is `HMR cannot locate the loaded module for …`; tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-manifest-dispatch.spec.ts:316` |
| `B25` | dependency walk excludes builtins and `node_modules` | a change to such a child does not make its importer a replacement candidate | `url.startsWith('node:') \|\| url.includes('/node_modules/')` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:534` | a plugin whose only changed import is a `node_modules` module | tested at `vendor/dsh-harness/packages/boot/hmr/tests/modules.spec.ts:250` |
| `B26` | plugin without an accepted dependency | it is not replaced; nothing about it changes | `if (!dependencies.some(dep => this.accepted.has(dep))) continue` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:628` | a loaded module exporting a plugin that imports no changed file | a plugin with no user-code dependency is dropped first (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:624`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/modules.spec.ts:193` |
| `B27` | shared runtime | the second entry joins the replacement already planned for the runtime instead of starting another | `if (ReloadModules.include(reloads, plugin, job, runtime)) continue` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:632` | two Loader entries importing the same module | each entry receives the implementation of its own module; tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-manifest-dispatch.spec.ts:552` |
| `B28` | replacement import failure | evicted caches are restored, no plugin is stopped, and the operation rejects | `} catch (e)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:671` | the replacement throws while `loader.import` evaluates it | `handleError` formats the diagnostic; tested at `vendor/dsh-harness/packages/boot/hmr/tests/modules.spec.ts:178` |
| `B29` | stop or start failure | partially activated replacements are removed and the previous plugins are reloaded; the operation rejects | `} catch (error)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:720` | the replacement's plugin callback throws in its constructor | tested at `vendor/dsh-harness/packages/boot/hmr/tests/modules.spec.ts:267` |
| `B30` | ambiguous replacement instance | throws before any fiber is replaced, so the whole reload rolls back | `if (previousFiber.entry === undefined && callbacks.size > 1)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:194` | a shared runtime whose replacement modules export different callbacks, plus an instance started by `ctx.plugin()` | tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-manifest-dispatch.spec.ts:576` |
| `B31` | replacement runs | every selected plugin is replaced and `hmr/reload` is emitted with the replaced plugins and their module locations | `if (this.stashed.size > 0)` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:476` | any successful `B16` batch | the emit is at `vendor/dsh-harness/packages/boot/hmr/src/index.ts:746`; `this.files.refresh()` records the new identities on the same path |
| `B32` | nested transaction | the inner `runExclusive` rejects with `HMR transactions cannot be nested`; the outer keeps its turn | `if (this.executing.getStore())` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:269` | `runExclusive(() => runExclusive(…))` | tested at `vendor/dsh-harness/packages/boot/hmr/tests/coordination.spec.ts:37` |
| `B33` | disposed service | a queued operation rejects with `HMR is disposed` instead of running | `if (this.closing)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:271` | `runExclusive` after `ctx.fiber.dispose()` | `closing` is set first in the disposer (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:360`) |
| `B34` | queued reload skipped | a config refresh or module batch waits for readiness and never runs once readiness resolved false | `if (await this.applicationReady)` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:280` | a patch edit made before startup finished, then disposal | tested at `vendor/dsh-harness/packages/boot/hmr/tests/profile.spec.ts:130` |
| `B35` | serialized execution | the operation runs after every queued reload and every other mutation, and the queue survives a rejection | neither guard above (default) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:272` | two `runExclusive` calls in sequence | default of `runExclusive`; the chain is `this.operations` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:274`) |
| `B36` | duplicate config path | rejects with `config path already registered: …`; the existing registration and its refresh stay | `if (paths.some(path => this.configPaths.has(path)))` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:291` | register the same patch path twice | both the resolved and the canonical spelling are held (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:290`); a second per-context guard sits at `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:45` |
| `B37` | sibling path ignored | only the target path and its required parents refresh; another file in the same directory produces nothing | `if (observed !== filename && observed !== target.filename) return` | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:60` | write `patch.yml.tmp` beside `patch.yml` | the native watcher already excludes those paths (`vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:50`) |
| `B38` | missing parent directories climbed | the watch registers on the nearest existing ancestor at depth `n`, so creating the missing directory later fires a refresh | `(error as NodeJS.ErrnoException).code !== 'ENOENT'` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:18` | register `<home>/.dsh/patch.yml` before `<home>/.dsh` exists | tested at `vendor/dsh-harness/packages/boot/hmr/tests/watch-config.spec.ts:203` |
| `B39` | unusable watch root | registration rejects and no watcher is left open | `if (!(await stat(root)).isDirectory())` | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:14` | the nearest existing ancestor is a regular file | the same rejection covers a non-`ENOENT` stat error (`vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:18`) and an exhausted ancestor chain (`vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:20`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/watch-config.spec.ts:315` |
| `B40` | change during a running refresh | the event only marks the registration dirty; exactly one more refresh runs after the current one | `if (running) return` | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:62` | two writes while the first refresh is still awaiting | the `while (state.dirty)` loop (`vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:64`) is what serializes them; tested at `vendor/dsh-harness/packages/boot/hmr/tests/watch-config.spec.ts:243` |
| `B41` | refresh failure contained | `config reload at %C failed` is warned and the registration keeps watching | `} catch (reason)` | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:68` | the caller's refresh rejects | no retry: the next file event is what tries again |
| `B42` | watcher error before ready | registration rejects and the watcher closes; after `ready` the error is only logged | `if (pending) { pending = false; ready.reject(error) } else { ctx.logger.warn(error) }` | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:87` | Chokidar cannot watch the ancestor | the catch at `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:105` disposes before rethrowing |
| `B43` | disposal from inside its own refresh | the disposer returns without awaiting the refresh that is disposing it; outside a transaction it drains that refresh | `if (!inTransaction()) await running` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:100` | the refresh callback disposes its own registration | the flag comes from `() => this.executing.getStore() === true` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:295`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/coordination.spec.ts:205` |
| `B44` | reconcile outside a transaction | rejects with `HMR profile reconciliation must run inside runExclusive`; nothing is recomposed | `if (this.executing.getStore() !== true)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:931` | `ctx.hmr.reconcileProfile()` called directly | `cross: @deepseek-ai/dsh-plugin-manager` is the caller that holds the transaction (`vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1315`) |
| `B45` | reconcile without `profileContext` | rejects with `HMR profile reconciliation requires profileContext` | `if (profile === undefined)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:933` | a host that enables the `hmr` entry with no profile | |
| `B46` | stale modules replaced in place | the plugins whose loaded files changed are stopped and started again with the current files during the recomposition | `if (!unavailable && compared !== undefined && pending.length > 0)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:953` | edit a plugin file, then save a profile patch | `cross: @deepseek-ai/dsh-app-boot` applies the generation and starts the stopped entries; the failed-import and dropped-mapping steps (`B51`, `B52`) run in this arm too |
| `B47` | host-graph module stays pending | `pending` carries the URL with reason `host-module` and the module keeps its old code | `[...affected].some(module => host.has(module))` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:845` | change a module of `process.argv[1]`'s static graph | the caller maps the first reason to `restartReason` (`vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1356`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-reload.spec.ts:849` |
| `B48` | plugin outside a Loader entry stays pending | `pending` carries the URL with reason `unmanaged-plugin` | `entries.length < running.length` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:846` | a plugin started by `ctx.plugin()` outside the Loader | tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-reload.spec.ts:216` |
| `B49` | restart required when modules cannot be compared | the result carries `restartReason: 'module-comparison'` even when no URL is known; nothing is replaced | `compared === undefined \|\| unavailable` (true arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:975` | the packed worker loader, or a failed directory listing | a failure inside a comparison step is contained and keeps every record (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:945`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-reload.spec.ts:948` |
| `B50` | configuration-only recomposition | running plugins are left as they are; the patch's composition is applied and `restartReason` is whatever app-boot reports | neither arm above (default) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:974` | edit a row's `config` in the patch and save | default; `restartReason: 'package-moved'` is `cross: @deepseek-ai/dsh-app-boot` (it publishes the resolution); entries whose fiber is not `ACTIVE` are excluded from `running` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:935`) |
| `B51` | failed imports retried | modules whose links or evaluation failed are evicted, so the recomposition imports them again | `job !== undefined && namespaceOf(job) === undefined` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:971` | install the dependency a failed entry was missing, then save the patch | skipped entirely without an ES module cache (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:964`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-reload.spec.ts:1035` |
| `B52` | dropped mappings evicted | modules below a directory the recomposition dropped are evicted, so a package that comes back is imported afresh | `if (dropped.length === 0) return` (false arm) | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:896` | remove a bundle from `dsh.profile.bundles`, then add it back | host-graph URLs and directories that are still mapped stay loaded (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:900`); tested at `vendor/dsh-harness/packages/boot/hmr/tests/package-reload.spec.ts:786` |
| `B53` | `getLinked` of an uncached module | returns `[]` instead of throwing | `if (!job)` | `vendor/dsh-harness/packages/boot/hmr/src/index.ts:516` | `getLinked(pathToFileURL('/tmp/never-imported.mjs').href)` | public contract stated at `vendor/dsh-harness/packages/boot/hmr/src/index.ts:512` |

**Excluded, because the caller cannot tell the arms apart.** `if (!this.config.base)` at
`vendor/dsh-harness/packages/boot/hmr/src/index.ts:412` chooses one of two log lines only; `config.base || '.'`
at `vendor/dsh-harness/packages/boot/hmr/src/index.ts:314` is a default expression with no arm; the
`switch (this.internal.version)` at `vendor/dsh-harness/packages/boot/hmr/src/index.ts:130` returns the same
name resolution through the v1 or v2 loader signature; `if (!job || !plugin) continue` at
`vendor/dsh-harness/packages/boot/hmr/src/index.ts:609` and `if (!runtime) continue` at
`vendor/dsh-harness/packages/boot/hmr/src/index.ts:699` leave the plugin untouched, the same outcome as the
`B23`/`B26` arms; `if (!Array.isArray(children)) continue` at
`vendor/dsh-harness/packages/boot/hmr/src/index.ts:806` guards `require.cache` entries Node never writes that
way (marked `v8 ignore`); the `isBuildFailure` arms in `vendor/dsh-harness/packages/boot/hmr/src/error.ts:17`
change only the diagnostic text, not whether the reload (`B28`, `B29`) rejects; the Node package-reader hooks
in `vendor/dsh-harness/packages/boot/hmr/src/package-manifest.ts:225-256` pick between the expired directory
and Node's own answer, whose caller-visible outcome is `B17`; the staleness verdicts of
`vendor/dsh-harness/packages/boot/hmr/src/module-files.ts:78-83` surface as `B46` or `B49`.

## Selection paths

A `continues` edge starts from a branch that is a state the flow passes through rather than an exit; a
predicate drawn with one outgoing edge has its other arm stated in the row's `notes`.

### Startup and the profile watches (`B01`–`B10`)

```mermaid
flowchart TD
  E1(["ctx.plugin(Hmr, config)"])
  E2(["profile patch or package.json write"])
  P01{"!this.ctx.loader.internal<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:310"}
  P02{"profile !== undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:368"}
  P03{"ready === undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:370"}
  P05{"root.length === 0<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:485"}
  P07{"readyState === 'pending'<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:495"}
  P08{"manifestOnly && bundles === lastBundles<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:390"}
  P09{"inputs === lastInputs<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:398"}
  B01["B01 registration rejects: no loader internals"]
  B02["B02 profile HMR active"]
  B03["B03 module-only HMR"]
  B04["B04 registration rejects: no appReady"]
  B05["B05 init resolves without a watcher"]
  B06["B06 init waits for the watcher"]
  B07["B07 registration rejects: watcher error"]
  B08["B08 no recomposition: bundle list unchanged"]
  B09["B09 no recomposition: identical inputs"]
  B10["B10 profile recomposed"]
  E1 --> P01
  P01 -- "yes" --> B01
  P01 -- "no" --> P02
  P02 -- "yes" --> B02
  P02 -- "no" --> B03
  B02 -- "continues" --> P03
  B03 -- "continues" --> P05
  P03 -- "yes" --> B04
  P03 -- "no" --> P05
  P05 -- "yes" --> B05
  P05 -- "no" --> B06
  E1 -- "watcher error event" --> P07
  P07 -- "yes, before ready" --> B07
  E2 --> P08
  P08 -- "yes" --> B08
  P08 -- "no" --> P09
  P09 -- "yes" --> B09
  P09 -- "no" --> B10
```

### Module watching and replacement (`B11`–`B31`)

```mermaid
flowchart TD
  E3(["watcher change event under root"])
  E4(["debounced batch"])
  E5(["stashed module replacement"])
  P11{"!await this.applicationReady<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:439"}
  P12{"match(relative(watchBaseDir, path))<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:432"}
  P13{"this.configPaths.has(filename) || this.configPaths.has(configuredFilename)<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:447"}
  P14{"this.externals.has(url)<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:453"}
  P15{"cache !== undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:328"}
  P16{"this.esmHas(url) || this.esmHas(url, 'json')<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:457"}
  P17{"isManifest<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:461"}
  P18{"include !== undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:464"}
  P20{"!fullReload && includes.size === 0 && this.stashed.size === 0<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:467"}
  P21{"fullReload<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:468"}
  P22{"include.refresh throws<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:474"}
  P31{"this.stashed.size > 0<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:476"}
  P23{"this.declined.has(url)<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:606"}
  P24{"url === undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:136"}
  P25{"url.startsWith('node:') || url.includes('/node_modules/')<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:534"}
  P26{"!dependencies.some(dep => this.accepted.has(dep))<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:628"}
  P27{"ReloadModules.include(reloads, plugin, job, runtime)<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:632"}
  P28{"replacement import throws<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:671"}
  P29{"stop or start throws<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:720"}
  P30{"previousFiber.entry === undefined && callbacks.size > 1<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:194"}
  B11["B11 change deferred until readiness"]
  B12["B12 ignored path never watched"]
  B13["B13 config path left to watchConfig"]
  B14["B14 external change: loader.exit()"]
  B15["B15 no ES module cache: nothing staged"]
  B16["B16 cached module staged for replacement"]
  B17["B17 manifest expiry only"]
  B18["B18 Include tree refreshed"]
  B19["B19 hmr/change emitted"]
  B20["B20 batch selects no work"]
  B21["B21 full reload wins"]
  B22["B22 failed Include refresh contained"]
  B23["B23 declined plugin not replaced"]
  B24["B24 namespace missing: warning, entry skipped"]
  B25["B25 dep walk skips node: and node_modules"]
  B26["B26 no accepted dependency: not replaced"]
  B27["B27 shared runtime replaced together"]
  B28["B28 import failure: caches restored, rejects"]
  B29["B29 stop/start failure: previous code restored"]
  B30["B30 ambiguous instance: throws, rolls back"]
  B31["B31 plugins replaced, hmr/reload emitted"]
  E3 --> P12
  P12 -- "yes, ignored" --> B12
  P12 -- "no" --> P11
  P11 -- "yes, not ready" --> B11
  P11 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> P15
  P15 -- "no" --> B15
  P15 -- "yes" --> P16
  P16 -- "yes" --> B16
  P16 -- "no" --> P17
  P17 -- "yes" --> B17
  P17 -- "no" --> P18
  P18 -- "yes" --> B18
  P18 -- "no" --> B19
  E4 --> P20
  P20 -- "yes" --> B20
  P20 -- "no" --> P21
  P21 -- "yes" --> B21
  P21 -- "no" --> P22
  P22 -- "yes" --> B22
  P22 -- "no" --> P31
  B22 -- "continues" --> P31
  P31 -- "yes" --> E5
  E5 --> P25
  P25 -- "yes, excluded" --> B25
  P25 -- "no" --> P23
  P23 -- "yes" --> B23
  P23 -- "no" --> P24
  P24 -- "yes" --> B24
  P24 -- "no" --> P26
  P26 -- "yes" --> B26
  P26 -- "no" --> P27
  P27 -- "yes" --> B27
  P27 -- "no" --> P28
  P28 -- "yes" --> B28
  P28 -- "no" --> P29
  P29 -- "yes" --> B29
  P29 -- "no" --> P30
  P30 -- "yes" --> B30
  P30 -- "no" --> B31
```

### The public methods and the recomposition (`B32`–`B53`)

```mermaid
flowchart TD
  E6(["ctx.hmr.runExclusive(operation)"])
  E7(["ctx.hmr.watchConfig(filename, refresh)"])
  E8(["dispose of the registration returned by watchConfig"])
  E9(["config file event on a registered path"])
  E10(["ctx.hmr.reconcileProfile(requiredIds)"])
  E11(["ctx.hmr.getLinked(url)"])
  E12(["queued reload from a config watch or a module batch"])
  P32{"this.executing.getStore()<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:269"}
  P33{"this.closing<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:271"}
  P34{"await this.applicationReady<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:280"}
  P36{"paths.some(path => this.configPaths.has(path))<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:291"}
  P37{"observed !== filename && observed !== target.filename<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:60"}
  P38{"(error as NodeJS.ErrnoException).code !== 'ENOENT'<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:18"}
  P39{"!(await stat(root)).isDirectory()<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:14"}
  P40{"running<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:62"}
  P41{"refresh throws<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:68"}
  P42{"pending<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:87"}
  P43{"!inTransaction()<br/>vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:100"}
  P44{"this.executing.getStore() !== true<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:931"}
  P45{"profile === undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:933"}
  P46{"!unavailable && compared !== undefined && pending.length > 0<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:953"}
  P47{"[...affected].some(module => host.has(module))<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:845"}
  P48{"entries.length < running.length<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:846"}
  P49{"compared === undefined || unavailable<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:975"}
  P51{"job !== undefined && namespaceOf(job) === undefined<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:971"}
  P52{"dropped.length === 0<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:896"}
  P53{"!job<br/>vendor/dsh-harness/packages/boot/hmr/src/index.ts:516"}
  B32["B32 nested transaction rejects"]
  B33["B33 disposed service rejects"]
  B34["B34 queued reload skipped"]
  B35["B35 serialized execution"]
  B36["B36 duplicate config path rejects"]
  B37["B37 sibling path ignored"]
  B38["B38 missing parents climbed"]
  B39["B39 unusable watch root rejects"]
  B40["B40 change coalesced into the running refresh"]
  B41["B41 refresh failure contained"]
  B42["B42 watcher error before ready rejects"]
  B43["B43 disposal inside its own refresh returns"]
  B44["B44 reconcile outside a transaction rejects"]
  B45["B45 reconcile without profileContext rejects"]
  B46["B46 stale modules replaced in place"]
  B47["B47 host-graph module stays pending"]
  B48["B48 unmanaged plugin stays pending"]
  B49["B49 restart required: module-comparison"]
  B50["B50 configuration-only recomposition"]
  B51["B51 failed imports evicted and retried"]
  B52["B52 dropped mappings evicted"]
  B53["B53 getLinked of an uncached module returns []"]
  E6 --> P32
  P32 -- "yes" --> B32
  P32 -- "no" --> P33
  P33 -- "yes" --> B33
  P33 -- "no" --> B35
  E12 --> P34
  P34 -- "no, readiness resolved false" --> B34
  E7 --> P38
  P38 -- "no, ENOENT: climb" --> B38
  P38 -- "yes, other stat error" --> P39
  P39 -- "yes" --> B39
  P39 -- "no, directory found" --> P36
  P36 -- "yes" --> B36
  P36 -- "no, registered" --> P42
  P42 -- "yes, error before ready" --> B42
  P42 -- "no, ready" --> E9
  E9 --> P37
  P37 -- "yes, sibling" --> B37
  P37 -- "no" --> P40
  P40 -- "yes, a refresh is running" --> B40
  P40 -- "no" --> P41
  P41 -- "yes" --> B41
  E8 --> P43
  P43 -- "yes, inside its own refresh" --> B43
  E10 --> P44
  P44 -- "yes" --> B44
  P44 -- "no" --> P45
  P45 -- "yes" --> B45
  P45 -- "no" --> P46
  P46 -- "yes" --> P47
  P46 -- "no" --> P49
  P47 -- "yes" --> B47
  P47 -- "no" --> P48
  P48 -- "yes" --> B48
  P48 -- "no, stop and replace" --> B46
  B46 -- "continues" --> P51
  P49 -- "yes" --> B49
  P49 -- "no" --> B50
  P51 -- "yes" --> B51
  P51 -- "no" --> P52
  P52 -- "no, evict" --> B52
  E11 --> P53
  P53 -- "yes" --> B53
```

## Invariants and traps

- One queue, one chain: `this.operations` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:274`) is the
  only way into a reload. `runReload()` and `partialReload()` must never be called outside `runExclusive`, or
  a module swap can interleave with a profile recomposition.
- Disposal from inside a transaction must not await the queue: the disposer closes the watcher and only then
  awaits `this.operations` when the current turn is not a transaction
  (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:363`). Removing that guard deadlocks a reload that
  disables its own `hmr` row.
- `applicationReady` starts resolved (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:256`) and only
  becomes a promise under `profileContext` (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:371`). It
  resolves false on disposal (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:383`), which permanently
  skips every queued operation (`B34`).
- An exact-path watcher compares *contents*, not mtimes, for the profile inputs
  (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:391`), and its own `lastInputs`/`lastBundles` are
  per-instance state: a recomposition that restarts the `hmr` entry forgets them and reloads on the next
  touching write.
- The config watcher re-attaches its `error` listener across `close()` because `close()` drops every listener
  and a straggling `stats` error would otherwise be rethrown as an uncaught exception
  (`vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:94-98`); errors after disposal are swallowed on
  purpose (`vendor/dsh-harness/packages/boot/hmr/src/watch-config.ts:86`) — not enforced by any assert.
- `evict()` deletes a whole `loadCache` entry through `Map.prototype` because Node's own `delete()` clears a
  single type slot (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:768`); the restorer it returns must run
  on both failure paths (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:673`,
  `vendor/dsh-harness/packages/boot/hmr/src/index.ts:722`), or the old modules are gone with nothing to
  restore.
- `namespaceOf` treats Node's `kErrored` status as "no namespace"
  (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:1033`,
  `vendor/dsh-harness/packages/boot/hmr/src/index.ts:1041`): a module whose evaluation threw exports no
  running plugin and must not be replaced as if it did.
- `ModuleFiles` records inode:size:mtime and deliberately not change time, because pnpm's hard links change it
  without changing content (`vendor/dsh-harness/packages/boot/hmr/src/module-files.ts:28`,
  `vendor/dsh-harness/packages/boot/hmr/src/module-files.ts:33`); its clock is read
  from a marker file, so a write in the same filesystem tick as the observation counts as earlier
  (`vendor/dsh-harness/packages/boot/hmr/src/module-files.ts:110`).
- The module watcher subscribes to `change` only (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:482`); a
  file added after startup is reloaded when it is next written, not when it appears.
- Watch paths and eviction keys use `canonicalPath`'s JS-realpath spelling
  (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:44`), which recurses through missing parents; native
  realpath spells Windows short names differently and would miss Node's cache keys.
- `PackageManifests` installs Node's internal hooks lazily on the first invalidation and each instance
  restores them on disposal (`vendor/dsh-harness/packages/boot/hmr/src/package-manifest.ts:150`,
  `vendor/dsh-harness/packages/boot/hmr/src/package-manifest.ts:165`); the caches it clears
  (`_pathCache`, the ESM `ResolveCache`) never recorded which manifests they consulted, which is why the whole
  cache is cleared.
- `debounce` (default `100` ms, `vendor/dsh-harness/packages/boot/hmr/src/index.ts:224`) coalesces watcher
  events into one batch (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:481`); raising it merges more
  changes into a single reload, and `0` still yields one asynchronous batch.

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/boot/hmr/tests
cd vendor/dsh-harness && pnpm exec vitest run packages/boot/hmr/tests/watch-config.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/boot/hmr/tests/package-reload.spec.ts
cd vendor/dsh-harness && pnpm run build:check
```

The suites split by surface: `vendor/dsh-harness/packages/boot/hmr/tests/coordination.spec.ts` holds the
queue, dispatch and Include cases, `vendor/dsh-harness/packages/boot/hmr/tests/package-manifest-dispatch.spec.ts`
the per-path classification, `vendor/dsh-harness/packages/boot/hmr/tests/module-files.spec.ts` the
identity comparison, and `vendor/dsh-harness/packages/boot/hmr/tests/package-reload.spec.ts` the
recomposition. Module replacement needs a real Node ESM cache, so a deployment without one takes `B15`/`B49`
instead of the replacement rows.

## Nested package roots

None — this directory is a leaf; `vendor/dsh-harness/packages/boot/hmr/src/` holds four modules and one entry
point, and every module is reached from `src/index.ts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/hmr`
<!-- study:end -->
