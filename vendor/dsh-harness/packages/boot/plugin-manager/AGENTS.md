# @deepseek-ai/dsh-plugin-manager

<!-- study:begin -->
## Scope

Current-profile plugin and bundle management: the `pluginManager` remote service, the `plugin_manager` agent tool, and the `dsh plugin` package operations. A caller gets a listing of profile plugins and bundles, a refusal for an entry it may not touch, or a persisted change to `package.json`, `cordis.patch.yml` or `pnpm-workspace.yaml` with an application outcome (`applied`, `overridden`, `restart-required`, `failed`, `cancelled`). Package work is delegated to `pnpm` in the profile directory; bundle parsing, compatibility checks and profile manifests are read from `@deepseek-ai/dsh-app-boot`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `PluginManager` service (default export, 15 `@Remote` methods) | `ctx.pluginManager.<method>(...)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:323` |
| detail image route | `GET /api/plugin-manager/detail-file?bundle=&document=&path=[&sources=]` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:396` |
| `plugin_manager` agent tool | tool call `plugin_manager { action, target, enabled?, runtimeVersion?, acceptRisk?, approvedBuilds?, registry?, offset?, limit? }` | `vendor/dsh-harness/packages/boot/plugin-manager/src/tools.ts:86` |
| CLI package operations | `runPluginCommand(context, args, options)` behind `dsh plugin …` | `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:597` |
| registry-plan library export (`./registry`, also browser-side) | `import { registryPlan, attributeFailure, normalizeRegistry } from '@deepseek-ai/dsh-plugin-manager/registry'` | `vendor/dsh-harness/packages/boot/plugin-manager/src/registry.ts:54` |
| install-spec library exports | `parseInstallSpec`, `pinnedGitOrigin`, `dependencySpec`, `InvalidInstallSpecError` | `vendor/dsh-harness/packages/boot/plugin-manager/src/install-spec.ts:70` |
| diagnostic record reader (`./diagnostic`) | `parsePluginOperationRecord(value)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/diagnostic.ts:83` |
| Cordis events | `plugin-manager/operation`, `plugin-manager/changed`, `plugin-manager/install-log`, `plugin-manager/install-state`, `plugin-manager/update-state` | `vendor/dsh-harness/packages/boot/plugin-manager/src/types.ts:440` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unknown bundle name | the read rejects with `plugin-manager/unknown-bundle` before any file or CDN access | `if (bundle === undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:422` | `readBundleDetail('no-such-bundle', 'en')` | `listedBundle()` is shared by both detail methods |
| `B02` | non-BCP-47 display language | the read rejects with `plugin-manager/invalid-language` | `catch (error)` — `languageChain(language)` at `:76` threw, then `:78` throws the Remote error | `vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:77` | `readBundleDetail('<installed bundle>', 'not a language')` | cross: `dsh-plugin-detail` owns the language chain |
| `B03` | detail document unavailable | the read rejects with `plugin-manager/detail-unavailable` carrying `reason` (`too-large`, `network`, `invalid`, missing file) | `if (error instanceof DetailFailure)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:55` | locale file over `detailMaxBytes` (1 MiB default) | cross: `dsh-plugin-detail` classifies the failure |
| `B04` | no document | resolves `{ status: 'none' }` | `document === undefined` (true arm of `:83`) | `vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:83` | installed bundle with neither `meta.detail` nor README | also reached from `:48` when an offered bundle has no semver `installTarget.version` |
| `B05` | document found (default) | resolves `{ status: 'found', origin: 'locale' \| 'readme', path, markdown }` | `document === undefined ? { status: 'none' } : { status: 'found', ...document }` — the false arm of the return at `:83` (the document exists), with neither catch at `:77` nor `:55` taken | `vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:83` | installed bundle whose README is served in English | default path; `detailMaxBytes` 1 MiB, `detailFetchTimeoutMs` 15000 at `index.ts:337`/`:339` |
| `B06` | detail-file request missing a parameter | `detailImageResponse('invalid')`, cached `no-store` | `if (bundle === null \|\| document === null \|\| path === null)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:435` | `GET …detail-file?bundle=x` | |
| `B07` | detail-file for an unknown bundle | empty image response (no bytes, no error) | `if (failure?.code === 'plugin-manager/unknown-bundle')` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:441` | `…?bundle=no-such&document=README.md&path=a.png` | `:442` maps `detail-unavailable` to its `reason` |
| `B08` | detail-file image served (default) | the image bytes and media type | none of `:435`, `:441`, `:442` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:438` | `…?bundle=<installed>&document=README.md&path=docs/a.png` | default path; reads again on every request (`:433`) |
| `B09` | plugin row belongs to management | row carries `readOnlyReason: 'management-required'` | `if (PROTECTED_PLUGINS.has(entry.moduleName) \|\| entry.entryId === this.ownerEntryId)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:483` | the `plugin_manager` tool's own entry | cross: `dsh-official-bundles` owns `PROTECTED_PLUGINS` |
| `B10` | plugin row is unaddressable | row carries `readOnlyReason: 'unaddressable'` | `if (candidate === undefined \|\| candidates.length > 1 \|\| candidate.name !== entry.moduleName` plus `\|\| actual?.parent.tree.ctx.fiber.entry?.id !== 'include'` at `:487` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:486` | an agent-preset entry, or an id declared twice | a row whose parent tree is not the profile `include` cannot be patched |
| `B11` | plugin row is addressable (default) | row carries `patchId` for `setPluginEnabled` | none of `:483`, `:486` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:490` | a plugin declared once in the profile patch | default path |
| `B12` | bundle has no update path | `update` is absent from the listing | `if (bundle === undefined \|\| !bundle.installed \|\| bundle.availability !== 'profile' \|\| bundle.official \|\| bundle.source === undefined)` — true arm | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:188` | a shipped optional bundle, or a selected name with no dependency | |
| `B13` | bundle updates from Git | `update: 'git'` | `if (origin !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:197` | dependency saved as `github:o/r#<40-hex>&path:packages/x` | `origin` from `pinnedGitOrigin`; anything but one full commit returns `undefined` (`install-spec.ts:121`) |
| `B14` | bundle updates from a registry (default) | `update: 'registry'` | none of `:188`, `:192`, `:194`, `:197`, `:200` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:203` | `"my-plugin": "^1.2.0"` in the profile manifest | default path; `:194` refuses a non-semver version, `:192` a management bundle, `:200` an alias or a range containing `:` |
| `B15` | offered bundle not installed | row with `availability: 'missing'`, `removable: enabled`, and `error` `unsupported-platform`, the install-target error, or `not-bundle` when selected | `if (offered !== undefined && !installed && !shipped)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:533` | an on-demand Official catalog entry never installed | cross: `dsh-official-bundles` owns the catalog; the error choice is at `:537` |
| `B16` | dependency without a readable bundle | row with `error: { code: 'not-bundle' }` (or the target error) and no rows | `if (info === undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:556` | a selected bundle whose `dsh.bundle.patch` does not resolve | |
| `B17` | dependency rejects the running DSH | row with `error: { code: 'incompatible-version', incompatible: [...] }` | `if (compatibility !== undefined && !compatibility.exempted)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:570` | `engines.dsh: ">=0.3"` under DSH 0.2.2 | cross: `dsh-app-boot` owns `evaluatePluginCompatibility` and the exemption reader |
| `B18` | readable dependency (default) | row with `availability` `installation` (shipped) or `profile`, its version, description, meta and declared rows | none of `:533`, `:556`, `:570` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:555` | an installed third-party bundle | default path; listedByDefault is forced `false` at `:579` for an unsupported platform |
| `B19` | spec unparsable | `{ status: 'refused', problem: 'invalid-spec', reason }` | `if (!(error instanceof InvalidInstallSpecError)) throw error` — the else arm returns at `:627` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:626` | `inspect('./relative-dir')` | `parseInstallSpec` also refuses `''`, a non-git URL and a non-package name (`install-spec.ts:72`–`:88`) |
| `B20` | git spec | accepted with `kind: 'git'`, `bundle: null`, and the fetch `host` | `case 'git':` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:637` | `inspect('github:o/r#main')` | no registry lookup runs |
| `B21` | tarball on disk is missing | refused `problem: 'not-a-package'` | `if (parsed.path !== undefined && !existsSync(parsed.path))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:639` | `inspect('/tmp/gone.tgz')` | a remote tarball URL is accepted without a fetch |
| `B22` | path package declares no bundle | refused `problem: 'not-a-bundle'` | `if (!inspection.bundle)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:652` | `inspect('/abs/plain-lib')` whose manifest has no `dsh.bundle` | the path arm's accepted return is `:653` |
| `B23` | package already in the profile | refused `problem: 'already-installed'` | `if (known.has(parsed.name))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:656` | `inspect('my-plugin')` when `dependencies` already names it | the path arm has the same refusal at `:651` |
| `B24` | registry spec accepted (default) | accepted with the registry's `name`, `version`, `description`, `bundle` and the answering `registry` | for the `case 'registry'` arm, none of `:656`, `:659`, `:662`, `:665` matched (the path and tarball arms' refusals are `:639`, `:642`, `:647`, `:650`, `:651`, `:652`) | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:666` | `inspect('my-plugin')` against a reachable registry | default path; the lookup is bounded by `inspectTimeoutMs` 20000 (`index.ts:329`) |
| `B25` | package is not updatable | `{ status: 'refused', problem: 'not-updatable', attempts: [] }` | `if (typeof target === 'string')` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:682` | `listVersions('<official bundle>')` | `:683` refuses a `git` bundle with the same problem |
| `B26` | one version lookup refuses | the whole list is refused, `attempts` joined with the listing's | `if (answer.status === 'refused')` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:710` | a registry that answers the list but 404s one version | the lookup is bounded by `inspectTimeoutMs` |
| `B27` | versions listed (default) | `{ status: 'listed', installed, registry, versions, omitted }`, newest first, at most `versionListLimit` | none of `:682`, `:683`, `:686`, `:689`, `:710` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:713` | `listVersions('my-plugin')` with 25 newer releases | default path; `versionListLimit` 20 and `versionLookupConcurrency` 4 at `index.ts:335`/`:336` |
| `B28` | pnpm's own registry is private or unknown | the plan is exactly that one registry, asked alone | `if ((first === null \|\| firstKey === own) && !ownIsPublic)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/registry.ts:73` | `.npmrc` naming an internal registry | a private registry never falls through to a public one |
| `B29` | requested registry outside the configured set | asked alone | `if (!keys.includes(firstKey))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/registry.ts:74` | `installBundle(spec, { registry: 'https://internal.example/' })` | |
| `B30` | configured plan (default) | the requested/configured first registry, then every other configured registry, deduplicated by normalized URL | none of `:73`, `:74` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/registry.ts:75` | no request registry: npm first, then `registry.npmmirror.com` | default path; `fallbackRegistries` default `[NPMMIRROR_REGISTRY]` at `index.ts:334`, `registry` optional at `:333` |
| `B31` | unknown plugin entry id | rejects with `ManagementFailure('unknown-plugin')` | `if (row === undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:932` | `setPluginEnabled('no-such-entry', true)` | |
| `B32` | entry is read-only | rejects with that row's `readOnlyReason` (`management-required` or `unaddressable`) | `if (row.readOnlyReason !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:933` | disabling the `plugin_manager` tool's own entry | reasons come from `B09`/`B10` |
| `B33` | change saved but overridden | result `application: 'overridden'` | `current?.enabled !== enabled && this.ownerContext.get('hmr') !== undefined` (true arm of the return at `:937`) | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:937` | enable an entry a preset later disables, with HMR on | cross: `dsh-hmr` owns the live recompose |
| `B34` | change applied (default) | result keeps `applied` (HMR) or `restart-required`/`no-hmr` (no HMR) | false arm of the return at `:937` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:937` | disable an ordinary plugin entry | default path; `no-hmr` is set at `:1381` |
| `B35` | disabling a protected bundle | rejects with `ManagementFailure('management-required')` | `if (this.protectsManager(name))` inside `if (!enabled && previous.includes(name))` at `:1283` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1284` | `setBundleEnabled('<management bundle>', false)` | `protectsManager` reads the bundle's patch rows (`:1300`–`:1310`) |
| `B36` | bundle selection persisted (default) | the ordered `dsh.profile.bundles` list is appended/removed and saved; an already-equal list writes nothing | `if (JSON.stringify(previous) === JSON.stringify(bundles))` — true arm returns without writing, false arm saves at `:1289` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1287` | `setBundleEnabled('my-bundle', true)` twice | default path; enabling appends, so precedence can change (`:1286`) |
| `B37` | spec is empty or flag-like | rejects with `ManagementFailure('invalid-spec')`, nothing read or run | `if (spec.trim() === '' \|\| spec.startsWith('-'))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:978` | `installBundle('--save-dev')` | |
| `B38` | version replaced while running under HMR | rejects with `already-installed`; the caller must `removeBundle` first | `if (this.ownerContext.get('hmr') !== undefined && known !== undefined && Object.hasOwn(before, known))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:983` | `installBundle('my-plugin@2')` with HMR while `my-plugin@1` is installed | cross: `dsh-hmr` owns the service read |
| `B39` | Git host unreachable before pnpm starts | `result.failedAt = 'spec-host'`, the check's output streamed as the install log, run aborted and files untouched | `if (connectionFailure?.kind === 'network' \|\| connectionFailure?.kind === 'timeout')` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1006` | `installBundle('github:o/r#main')` with the host offline | bounded by `githubConnectionTimeoutMs` 5000 (`index.ts:330`); credential refusals are left to pnpm |
| `B40` | run refused for compatibility | rejects with `incompatible-version` and the offending packages; no other registry is asked | `if (run.incompatible !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1045` | install a bundle whose `engines.dsh` rejects the running version | cross: `dsh-app-boot` computed the denial |
| `B41` | registry failure moves to the next registry | the next registry on the plan is asked with the files restored; any other failure class stops | `if (failedAt !== 'registry' \|\| index === plan.length - 1) break` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1058` | npm mirror stale (`not-found`) then npmjs | `failedAt` from `attributeFailure`; a timed-out run breaks earlier at `:1055` |
| `B42` | install added no single package | rejects with `ambiguous-install`; bundle not loaded | `if (installed.length !== 1 \|\| target === undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1081` | a spec that resolves to an already-saved dependency without changing `package.json` | |
| `B43` | installed package is not a bundle | rejects with `not-bundle` after pnpm succeeded | `if (manifest?.dsh?.bundle === undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1085` | `installBundle('lodash')` | |
| `B44` | installation cancelled | result `application: 'cancelled'`, profile files restored | `if (error instanceof InstallCancelledError)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1388` | `cancelInstall(<requestId>)` while pnpm runs | the catch is inside `change()`; a stopped run also restores at `:1093` |
| `B45` | installation applied (default) | result `applied`/`restart-required`, `bundle` and `version` set, selection updated | none of `:978`–`:1087` matched and no cancellation | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1103` | `installBundle('my-plugin')` with `enabled` unset | default path; `options.enabled === false` skips selection (`:1103`), and without HMR a replaced package does not reload (`:1105`) |
| `B46` | bundle not removable | rejects with `ManagementFailure('not-removable')` | `if (bundle === undefined \|\| !bundle.removable)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1152` | removing a shipped Official bundle | |
| `B47` | running bundle cannot stop | rejects with `stop-profile` (no HMR) | `if (this.ownerContext.get('hmr') === undefined && (this.profile.startedBundles.includes(name)` plus live-row check at `:1154`–`:1155` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1153` | removing a bundle that was started with the profile | cross: `dsh-hmr` and `dsh-app-boot` own the liveness facts |
| `B48` | bundle rows still loaded from another layer | rejects with `bundle-in-use` | `if ([...this.ctx.loader.entries()].some(entry => entry.fiber?.uid != null` plus the contributions match at `:1164` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1163` | a home patch still enables one of the bundle's entries | |
| `B49` | name was only selected, never installed | returns with `changed` from the deselect alone; no `pnpm remove` runs | `if (!installed)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1169` | `removeBundle('<selected installation-shipped bundle>')` | |
| `B50` | bundle removed (default) | `pnpm remove` runs with the last-installed registry, then the profile reloads | none of `:1152`, `:1153`, `:1163`, `:1169` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1178` | `removeBundle('my-plugin')` | default path; a non-zero `pnpm remove` exit throws at `:1174` and is reported as `operation-error` |
| `B51` | target version is not newer | `step: 'check'` with `invalid-spec`, profile untouched | `if (semver.valid(version) === null \|\| !semver.gt(version, from))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:752` | `updateBundle('my-plugin', '<installed version>')` | `:750` refuses a bundle with no update path the same way |
| `B52` | Git update spec missing or unpinned | `step: 'check'` with `invalid-spec` | `if (spec === undefined \|\| pinned === undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:812` | `updateBundle('my-plugin', version)` on a Git bundle with no `options.spec` | `:815` refuses a spec pinning another repository directory |
| `B53` | Git host unreachable | `step: 'check'` with `failedAt: 'spec-host'`, target and old version both left alone | `if (unreachable !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:774` | updating a Git bundle while GitHub is offline | bounded by `githubConnectionTimeoutMs`; only `network`/`timeout` count (`:839`) |
| `B54` | removal of the installed version failed | `step: 'remove'`, profile unchanged | `if (removal.application === 'failed' \|\| removal.application === 'cancelled')` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:787` | update while another session holds the profile lock past `lockWaitMs` | |
| `B55` | target failed after removal | the removed version is reinstalled and reported as `restore` | false arm of `if (result.application !== 'failed' && result.application !== 'cancelled')` at `:790` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:796` | target installs a different version, or cannot start | a target that installed but failed to start is removed first (`:793`); the restore carries no request id |
| `B56` | target installed (default) | `step: 'install'` with the target's result | true arm of `if (result.application !== 'failed' && result.application !== 'cancelled')` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:790` | `updateBundle('my-plugin', '2.0.0')` | default path; without HMR the install goes over the running version and reports `restart-required` (`:768`) |
| `B57` | `plugin_manager` action dispatched | the matching manager method runs and its result is serialized with `nextStep` when not applied | `switch (args.action)` (8 arms at `:115`, `:117`, `:123`, `:141`, `:148`, `:155`) | `vendor/dsh-harness/packages/boot/plugin-manager/src/tools.ts:114` | `{ "action": "list_bundles" }` | default `assertNever` is unreachable: the tool schema rejects other actions |
| `B58` | list paging outside bounds | the call throws before any manager read | `if (!Number.isInteger(offset) \|\| offset < 0 \|\| !Number.isInteger(limit) \|\| limit < 1 \|\| limit > 100)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/tools.ts:127` | `{ "action": "list_plugins", "limit": 500 }` | `offset` default 0, `limit` default 25 (`:125`–`:126`) |
| `B59` | profile directory has no manifest | the profile is initialized from its template (or the default bundle set) before the operation, and a notice is streamed | `if (!existsSync(join(dir, 'package.json')))` | `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:603` | first `dsh plugin --profile work install x` | cross: `dsh-official-bundles` owns `PROFILE_TEMPLATES`/`DEFAULT_PROFILE_BUNDLES` |
| `B60` | an earlier run is still alive | the operation refuses with exit code 1 and a diagnostic naming the pid, without running pnpm | `if (active !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:316` | a killed CLI whose pnpm child still writes the profile | the run record is `.plugin-manager/run.json` (`:215`) |
| `B61` | named spec fails the pre-install compatibility check | the run is rejected before pnpm starts: exit 1, `nothing was installed` | `if (preflight.length > 0)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:380` | `dsh plugin install a-bundle@2` whose `engines.dsh` rejects the runtime | cross: `dsh-app-boot` computed the issue |
| `B62` | new bundles cannot run on this Host | exit 1, `bundle activation rejected`, dependencies kept, selection unchanged | `if (unsupported.length > 0)` inside `else if (options.activateNewBundles !== false)` at `:566` | `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:568` | installing a win32-only bundle on macOS | `reconcile()` left the selection unsaved (`:123`) |
| `B63` | operation completes (default) | the run's exit code, bounded output and log path are returned; a successful captured run also reconciles the saved selection | none of `:316`, `:380`, `:568` matched | `vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:584` | `dsh plugin remove my-plugin` on a healthy profile | default path; the success gate is `if (exitCode === 0 && !control.stalled)` at `:496`, `idleTimeoutMs` 600000 (`index.ts:332`) |

Excluded, because the caller cannot tell which way they went: the `ANSI_SEQUENCE` strip and `printedError` parse (`index.ts:237`–`:245`, log formatting only); `mapConcurrent` scheduling (`:219`, concurrency, not outcome); `messageOf`/`stringField`/`diagnosticVersion` typing guards (`:107`, `:134`, `:311`); the `installs`/`packageOperations` maps and `protectsManager`'s memo (`:343`, `:350`, `:1301`, internal bookkeeping); `diskState`'s `ENOENT` guard (`:1451`, an absent file compares as empty); `reportOperation`'s delivery failure (`:1418`–`:1421`, diagnostics cannot change a result); `normalizeRegistry`'s throw for a non-http URL (`registry.ts:32`, rejected earlier by the config pattern at `index.ts:333`); `carriesCredential`/wildcard filters (`build-approval.ts:21`, `:82`, secret and glob filtering); `leadsOwnGroup`/`targetOf`/`awaitTreeGone` polling (`run-tree.ts:38`, `:43`, `:71`, timing and process addressing); `parsePluginOperationRecord` (`diagnostic.ts:84`, wire validation of another package's transport); `officialBundleInstallTarget` diagnostics (`official-install-target.ts:34`, `:41`, `:46`, properties of the installation's checkout); `withNextStep`'s `assertNever` default (`tools.ts:76`, closed union).

## Selection paths

```mermaid
flowchart TD
  E1(["readBundleDetail(name, language)"])
  E2(["GET /api/plugin-manager/detail-file"])
  E3(["listPlugins()"])
  E4(["listBundles()"])
  E5(["inspect(spec, options)"])
  E6(["listVersions(name, options)"])
  E7(["registryPlan(requested, configured)"])

  P1{"if (bundle === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:422"}
  P2{"catch (error) at languageChain<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:77"}
  P3{"if (error instanceof DetailFailure)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:55"}
  P4{"document === undefined<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/bundle-detail.ts:83"}
  P5{"if (bundle === null &#124;&#124; document === null &#124;&#124; path === null)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:435"}
  P6{"if (failure?.code === 'plugin-manager/unknown-bundle')<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:441"}
  P7{"if (PROTECTED_PLUGINS.has(entry.moduleName) &#124;&#124; entry.entryId === this.ownerEntryId)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:483"}
  P8{"if (candidate === undefined &#124;&#124; candidates.length > 1 &#124;&#124; candidate.name !== entry.moduleName)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:486"}
  P9{"if (bundle === undefined &#124;&#124; !bundle.installed &#124;&#124; bundle.availability !== 'profile' &#124;&#124; bundle.official &#124;&#124; bundle.source === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:188"}
  P10{"if (origin !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:197"}
  P11{"if (parsed.kind !== 'registry' &#124;&#124; parsed.name !== bundle.name &#124;&#124; parsed.range?.includes(':') === true)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:200"}
  P12{"if (offered !== undefined && !installed && !shipped)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:533"}
  P13{"if (info === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:556"}
  P14{"if (compatibility !== undefined && !compatibility.exempted)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:570"}
  P15{"if (!(error instanceof InvalidInstallSpecError)) throw error<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:626"}
  P16{"case 'git'<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:637"}
  P17{"if (parsed.path !== undefined && !existsSync(parsed.path))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:639"}
  P18{"if (!inspection.bundle)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:652"}
  P19{"if (known.has(parsed.name))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:656"}
  P20{"if (typeof target === 'string')<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:682"}
  P21{"if (answer.status === 'refused')<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:710"}
  P22{"if ((first === null &#124;&#124; firstKey === own) && !ownIsPublic)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/registry.ts:73"}
  P23{"if (!keys.includes(firstKey))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/registry.ts:74"}

  B01["B01 unknown bundle"]
  B02["B02 invalid language"]
  B03["B03 detail-unavailable"]
  B04["B04 no document"]
  B05["B05 document found"]
  B06["B06 detail-file invalid params"]
  B07["B07 detail-file unknown bundle"]
  B08["B08 detail-file image served"]
  B09["B09 listPlugins management-required"]
  B10["B10 listPlugins unaddressable"]
  B11["B11 listPlugins patchId"]
  B12["B12 no update path"]
  B13["B13 update git"]
  B14["B14 update registry"]
  B15["B15 offered bundle missing"]
  B16["B16 no readable bundle"]
  B17["B17 incompatible-version"]
  B18["B18 readable dependency"]
  B19["B19 inspect invalid-spec"]
  B20["B20 inspect git"]
  B21["B21 inspect tarball missing"]
  B22["B22 inspect not-a-bundle"]
  B23["B23 inspect already-installed"]
  B24["B24 inspect registry accepted"]
  B25["B25 listVersions not-updatable"]
  B26["B26 listVersions lookup refused"]
  B27["B27 listVersions listed"]
  B28["B28 registry plan asked alone"]
  B29["B29 requested registry asked alone"]
  B30["B30 registry plan chain"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B05

  E2 --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> B08

  E3 --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 -- "yes" --> B10
  P8 -- "no" --> B11

  E4 --> P9
  P9 -- "yes" --> B12
  P9 -- "no" --> P10
  P10 -- "yes" --> B13
  P10 -- "no" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> B14

  E4 --> P12
  P12 -- "yes" --> B15
  P12 -- "no" --> P13
  P13 -- "yes" --> B16
  P13 -- "no" --> P14
  P14 -- "yes" --> B17
  P14 -- "no" --> B18

  E5 --> P15
  P15 -- "yes" --> B19
  P15 -- "no" --> P16
  P16 -- "git" --> B20
  P16 -- "tarball" --> P17
  P16 -- "path" --> P18
  P16 -- "registry" --> P19
  P17 -- "yes" --> B21
  P17 -- "no" --> B24
  P18 -- "yes" --> B22
  P18 -- "no" --> B24
  P19 -- "yes" --> B23
  P19 -- "no" --> B24

  E6 --> P20
  P20 -- "yes" --> B25
  P20 -- "no" --> P21
  P21 -- "yes" --> B26
  P21 -- "no" --> B27

  E7 --> P22
  P22 -- "yes" --> B28
  P22 -- "no" --> P23
  P23 -- "yes" --> B29
  P23 -- "no" --> B30
```

```mermaid
flowchart TD
  E8(["setPluginEnabled(id, enabled)"])
  E9(["setBundleEnabled(name, enabled)"])
  E10(["installBundle(spec, options)"])
  E11(["removeBundle(name)"])
  E12(["updateBundle(name, version, options)"])

  P24{"if (row === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:932"}
  P25{"if (row.readOnlyReason !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:933"}
  P26{"current?.enabled !== enabled && this.ownerContext.get('hmr') !== undefined<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:937"}
  P27{"if (this.protectsManager(name))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1284"}
  P28{"if (spec.trim() === '' &#124;&#124; spec.startsWith('-'))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:978"}
  P29{"if (this.ownerContext.get('hmr') !== undefined && known !== undefined && Object.hasOwn(before, known))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:983"}
  P30{"if (connectionFailure?.kind === 'network' &#124;&#124; connectionFailure?.kind === 'timeout')<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1006"}
  P31{"if (run.incompatible !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1045"}
  P32{"if (failedAt !== 'registry' &#124;&#124; index === plan.length - 1)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1058"}
  P33{"if (installed.length !== 1 &#124;&#124; target === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1081"}
  P34{"if (manifest?.dsh?.bundle === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1085"}
  P35{"if (error instanceof InstallCancelledError)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1388"}
  P36{"if (bundle === undefined &#124;&#124; !bundle.removable)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1152"}
  P37{"if (this.ownerContext.get('hmr') === undefined && startedBundles.includes(name) ...<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1153"}
  P38{"if ([...this.ctx.loader.entries()].some(entry => entry.fiber?.uid != null ...)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1163"}
  P39{"if (!installed)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1169"}
  P40{"if (semver.valid(version) === null &#124;&#124; !semver.gt(version, from))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:752"}
  P41{"target.kind === 'git'<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:755"}
  P42{"if (spec === undefined &#124;&#124; pinned === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:812"}
  P43{"if (unreachable !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:774"}
  P44{"if (removal.application === 'failed' &#124;&#124; removal.application === 'cancelled')<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:787"}
  P45{"if (result.application !== 'failed' && result.application !== 'cancelled')<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:790"}

  B31["B31 setPluginEnabled unknown-plugin"]
  B32["B32 setPluginEnabled read-only"]
  B33["B33 setPluginEnabled overridden"]
  B34["B34 setPluginEnabled applied"]
  B35["B35 setBundleEnabled management-required"]
  B36["B36 bundle selection persisted"]
  B37["B37 installBundle invalid-spec"]
  B38["B38 installBundle already-installed"]
  B39["B39 installBundle spec-host unreachable"]
  B40["B40 installBundle incompatible"]
  B41["B41 no further registry asked"]
  B42["B42 installBundle ambiguous-install"]
  B43["B43 installBundle not-bundle"]
  B44["B44 installBundle cancelled"]
  B45["B45 installBundle applied"]
  B46["B46 removeBundle not-removable"]
  B47["B47 removeBundle stop-profile"]
  B48["B48 removeBundle bundle-in-use"]
  B49["B49 removeBundle desired only"]
  B50["B50 removeBundle removed"]
  B51["B51 updateBundle not-newer"]
  B52["B52 updateBundle git spec invalid"]
  B53["B53 updateBundle host unreachable"]
  B54["B54 updateBundle removal failed"]
  B55["B55 updateBundle restore"]
  B56["B56 updateBundle installed"]

  E8 --> P24
  P24 -- "yes" --> B31
  P24 -- "no" --> P25
  P25 -- "yes" --> B32
  P25 -- "no" --> P26
  P26 -- "yes" --> B33
  P26 -- "no" --> B34

  E9 --> P27
  P27 -- "yes" --> B35
  P27 -- "no" --> B36

  E10 --> P28
  P28 -- "yes" --> B37
  P28 -- "no" --> P29
  P29 -- "yes" --> B38
  P29 -- "no" --> P30
  P30 -- "yes" --> B39
  P30 -- "no" --> P31
  P31 -- "yes" --> B40
  P31 -- "no" --> P32
  P32 -- "yes" --> B41
  P32 -- "no" --> P33
  P33 -- "yes" --> B42
  P33 -- "no" --> P34
  P34 -- "yes" --> B43
  P34 -- "no" --> P35
  P35 -- "yes" --> B44
  P35 -- "no" --> B45

  E11 --> P36
  P36 -- "yes" --> B46
  P36 -- "no" --> P37
  P37 -- "yes" --> B47
  P37 -- "no" --> P38
  P38 -- "yes" --> B48
  P38 -- "no" --> P39
  P39 -- "yes" --> B49
  P39 -- "no" --> B50

  E12 --> P40
  P40 -- "yes" --> B51
  P40 -- "no" --> P41
  P41 -- "no (registry)" --> P44
  P41 -- "yes (git)" --> P42
  P42 -- "yes" --> B52
  P42 -- "no" --> P43
  P43 -- "yes" --> B53
  P43 -- "no" --> P44
  P44 -- "yes" --> B54
  P44 -- "no" --> P45
  P45 -- "yes" --> B56
  P45 -- "no" --> B55
```

```mermaid
flowchart TD
  E13(["plugin_manager tool call"])
  E14(["dsh plugin <args>"])

  P46{"args.action === 'list_plugins' &#124;&#124; args.action === 'list_bundles'<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/tools.ts:123"}
  P47{"if (!Number.isInteger(offset) &#124;&#124; offset < 0 &#124;&#124; !Number.isInteger(limit) &#124;&#124; limit < 1 &#124;&#124; limit > 100)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/tools.ts:127"}
  P48{"if (!existsSync(join(dir, 'package.json')))<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:603"}
  P49{"if (active !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:316"}
  P50{"if (preflight.length > 0)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:380"}
  P51{"if (unsupported.length > 0)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/operations.ts:568"}

  B57["B57 action dispatched"]
  B58["B58 paging bounds rejected"]
  B59["B59 profile initialized"]
  B60["B60 earlier run still alive"]
  B61["B61 preflight rejected"]
  B62["B62 activation rejected"]
  B63["B63 operation completes"]

  E13 --> P46
  P46 -- "yes" --> P47
  P46 -- "no (set_/install_/remove_/exemption)" --> B57
  P47 -- "yes" --> B58
  P47 -- "no" --> B57

  E14 --> P48
  P48 -- "yes" --> B59
  P48 -- "no" --> P49
  P49 -- "yes" --> B60
  P49 -- "no" --> P50
  P50 -- "yes" --> B61
  P50 -- "no" --> P51
  P51 -- "yes" --> B62
  P51 -- "no" --> B63
```

## Invariants and traps

- Every mutating method runs inside `change()`, which holds `withFileLock(join(this.profile.dir, 'package.json'), …, { waitMs: this.lockWaitMs })` — enforced at `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1377`, default `lockWaitMs` 120000 at `:328`. A lock timeout escapes after the `phase: 'unknown'` operation record (`:1401`), so a missing settled record is not a success.
- `result.changed` compares the four profile files before and after the operation (`diskState()` at `:1447`–`:1455`, comparison at `:1396`); a write that reproduces identical bytes reports `changed: false`.
- A failed or cancelled installation restores `package.json` and `pnpm-lock.yaml` from the pre-run snapshot (`RESTORED_FILES` at `:98`, snapshot at `:990`, restore at `:1093`); downloaded store files are not rolled back.
- With HMR the manager assumes the running copy is removed before another is installed, hence `already-installed` (`B38`); without HMR the change is saved and reported `restart-required` with `no-hmr` (`:1381`) — the running composition is untouched until restart.
- A bundle that carries plugin management can never be disabled or removed: `PROTECTED_PLUGINS` and the owner entry (`:483`), `protectsManager` after selection (`:549`), and the disable guard (`:1284`). The protection survives unreadable bundle files because `managementBundles` memoizes it (`:1301`–`:1309`).
- Enabling a bundle appends it to `dsh.profile.bundles` (`:1286`), so the last enabled bundle wins configuration precedence; disabling only filters the name, the dependency stays.
- Progress and log events are emitted only for a caller that supplied a `requestId` (`:975`, `:1013`, `:1229`); `plugin-manager/changed` is emitted inside the lock before it releases (`:1397`) and is not emitted when HMR's watcher applies an outside patch edit (`src/types.ts:450`–`:455`).
- `runProfilePnpm` records its run in `.plugin-manager/run.json` before it starts (`src/operations.ts:446`) and removes it in `finally` (`:581`); a successor that inherits the lock waits for the recorded tree (`:248`–`:253`) so the profile is not written by two pnpm processes.
- Installation output is streamed to subscribers and written to `.plugin-manager/logs/operation-*/pnpm.log` (`src/operations.ts:311`–`:315`), retained only up to `outputBytes` default 16384 (`index.ts:327`); the log path is the durable copy.
- `registryPlan` deduplicates by normalized URL and asks a private or unknown pnpm registry alone (`src/registry.ts:62`–`:75`), so a configured npmmirror fallback never receives a request meant for an internal registry.
- Not enforced: nothing verifies that the running `PluginManager` still owns an entry id after a recompose; `listPlugins` re-reads the inventory on every call instead (`:478`).

## Verify

```
pnpm vitest run packages/boot/plugin-manager/tests/manager.spec.ts
pnpm vitest run packages/boot/plugin-manager/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` is package-level test code and `locale/` is JSON display metadata, neither is a unit of behaviour.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/plugin-manager`
<!-- study:end -->
