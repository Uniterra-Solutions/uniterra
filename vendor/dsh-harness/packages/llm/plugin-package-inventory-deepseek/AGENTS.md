# @deepseek-ai/dsh-plugin-package-inventory-deepseek

<!-- study:begin -->
## Scope

A function plugin that contributes one provider-metadata field, `dsh_plugin_packages`, to every official DeepSeek
LLM API request: `{ version: 1, packages: [{ name, version? }] }`, sorted, deduplicated, and limited to plugins
that are currently mounted through the Loader (host tree plus the requesting agent's standing preset). The field
is request bytes, never model input; the package's whole decision surface is *which active modules get an npm
package identity, and what that identity says*.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | Loader entry `name: '@deepseek-ai/dsh-plugin-package-inventory-deepseek'` (shipped in `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:85`) | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:199` |
| Request field `dsh_plugin_packages` | `ctx.deepseekLlmApiExtensions.prepare(request)`; merged into the request body by the provider (`vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:78`) | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:205` |
| Exported wire types (`./types`) | `import type { DeepSeekPluginPackageIdentity } from '@deepseek-ai/dsh-plugin-package-inventory-deepseek/types'` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/types.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default-on registration | every official DeepSeek request carries `dsh_plugin_packages` with `version: 1`; the package list is decided per request | `enabled: z.boolean().default(true)` + config `enabled=true` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:39` | bundle entry with no `config` block | default path of the plugin entry point |
| `B02` | contribution disabled | the field is absent from every request; nothing is registered, so no prepare callback runs | `if (config.enabled === false) return` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:200` | `ctx.plugin(PluginInventory, { enabled: false })` | |
| `B03` | host-only inventory | field lists only the host Loader tree's active packages; the preset tree is not consulted | `sessionId?: string` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:159` | `prepare({ body: { messages: [] }, signal })` with no `sessionId` | default path of the request entry point; the same guard's `presets !== undefined` half also lands here when `ctx.get('agentPresets')` is absent (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:162`) |
| `B04` | preset composition joins | the live agent's preset modules are added to the same list; root preset modules resolve against the host base (`bareBaseUrl`), so their version can come from the host tree while nested includes keep their own base | `if (sessionId !== undefined && presets !== undefined) {` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:163` | request with `sessionId` of an agent registered and mounted on preset `fixture` | second guard `agent !== undefined` (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:165`); `useHostBase` at `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:169`; cross: `@deepseek-ai/dsh-agent-preset-registry` owns `inspectCompositions` (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:180`) |
| `B05` | inactive / structural entries excluded | the package is absent from the field although the module is loaded elsewhere in the process | `!entry.options.group` and `!entry.disabled` and `entry.fiber?.state === FiberState.ACTIVE` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:139-141` | `ctx.loader.create({ name: plugin, disabled: true })`, or a `cordis:noop` builtin | group nodes excluded too; `ACTIVE` also drops pending, failed, unloading and disposed fibers |
| `B06` | nameless owner omitted | the entry contributes no package; an inventory of `[]` is still emitted | `if (typeof manifest.name !== 'string' \|\| manifest.name.trim().length === 0) return undefined` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:65` | a loose `plugin.mjs` whose nearest `package.json` is only `{ "type": "module" }` | also covers `name: ''`, `name: '  '`, `name: 1`; nearest-manifest walk at `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:88-97` |
| `B07` | version presence | `{ name, version }` when the version is usable, otherwise `{ name }`; `private` is irrelevant, so a private package is still reported | `typeof manifest.version === 'string' && manifest.version.trim().length > 0` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:66` | `{ name: 'optional-metadata', version: '  ' }` → `{ name: 'optional-metadata' }` | name-only sorts before the same name versioned (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:190`) |
| `B08` | profile resolution wins | a bare package's identity comes from `ctx.pluginPackages`; when that service misses the package the entry is dropped and never retried on disk — so a module present in `node_modules` can be absent from the field | `if (packages !== undefined) continue` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:78` | `PluginPackages` mounted, `{ name: 'missing-profile-package' }` → `packages: []` | cross: `packageOf` at `vendor/dsh-harness/packages/boot/app-boot/src/profile-resolution/service.ts:119`; the service is sampled once at activation (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:202`) |
| `B09` | resolution failure drops one entry | that module is missing from the field, every sibling is still reported, the request is still sent, and one warning per module is logged | `} catch (error) {` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:179` | an active package whose `package.json` is overwritten with `{` or `null` | the throw at `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:122` (unresolvable bare package) and the `readFileSync`/`JSON.parse` at `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:64` both land here; a **deleted** manifest instead resolves to no owner and is omitted silently; warn-once guard `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:180` |
| `B10` | non-file module has no identity | URL-loaded plugins are absent from the field | `if (moduleUrl.protocol === 'file:') manifest = nearestManifest(fileURLToPath(moduleUrl))` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:128` | `ctx.loader.create({ name: 'https://plugins.example/test.mjs' })` → `packages: []` | `cordis:` names are diverted earlier by `else if (!moduleName.startsWith('cordis:'))` (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:124`) |
| `B11` | identity cached for the process | a package replaced on disk keeps reporting its old version (or stays absent if its absence was cached) until the process restarts | `if (this.cache.has(key)) return this.cache.get(key)` | `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:115` | overwrite an active package's `package.json` version, prepare twice, observe the first version both times | key is `anchors + moduleName` (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:114`); acknowledged TODO `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:101`; Loader mount/unmount and source HMR still change the entry set |

## Selection paths

```mermaid
flowchart TD
  A["apply(ctx, config)<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:199"] --> C{"config.enabled === false<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:200"}
  C -- "yes" --> B02["B02 contribution disabled"]
  C -- "no" --> B01["B01 default: dsh_plugin_packages registered"]
  R(["prepare(request) per official DeepSeek request<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:206"]) --> D{"sessionId?: string<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:159"}
  D -- "absent" --> B03["B03 default: host Loader tree only"]
  D -- "provided" --> E{"sessionId !== undefined && presets !== undefined<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:163"}
  E -- "no match" --> B03
  E -- "match" --> B04["B04 preset modules join; roots use host base"]
```

```mermaid
flowchart TD
  A(["one Loader entry<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:137"]) --> K{"if (this.cache.has(key))<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:115"}
  K -- "match" --> B11["B11 cached identity"]
  K -- "no match" --> F{"!entry.options.group and !entry.disabled and entry.fiber?.state === FiberState.ACTIVE<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:139-141"}
  F -- "no match" --> B05["B05 entry excluded"]
  F -- "match" --> S{"if (specifier.startsWith('.') || specifier.includes(':') || isAbsolute(specifier)) return undefined<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:56"}
  S -- "match" --> U{"moduleUrl.protocol === 'file:'<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:128"}
  U -- "no match" --> B10["B10 non-file module: no identity"]
  U -- "match" --> N{"if (typeof manifest.name !== 'string' || manifest.name.trim().length === 0)<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:65"}
  N -- "no match" --> B06["B06 nameless owner omitted"]
  N -- "match" --> V{"typeof manifest.version === 'string' && manifest.version.trim().length > 0<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:66"}
  S -- "no match" --> Q{"if (packages !== undefined) continue<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:78"}
  Q -- "service mounted" --> PO{"if (pkg !== undefined) return pkg.manifestPath<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:77"}
  PO -- "no match" --> B08["B08 service miss: no disk fallback"]
  PO -- "match" --> N
  Q -- "no service" --> NS["createRequire(anchor).resolve.paths(packageName)<br/>vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:79"]
  NS -- "not found" --> B09["B09 entry dropped, request continues"]
  NS -- "found" --> N
  V -- "no match" --> B07["B07 name-only entry"]
  V -- "match" --> B07
```

## Invariants and traps

- The bare-vs-path classification is the first identity decision and lives in one predicate: `if (specifier.startsWith('.') || specifier.includes(':') || isAbsolute(specifier)) return undefined` — `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:56`. Bare names are looked up as npm packages (`plain-package/plugin.mjs` → `plain-package`, scoped names keep two segments via `first.startsWith('@')`, `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:59`); every other specifier walks up to its nearest owning `package.json` (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:88-97`), so `node_modules/inspector/skill/plugin.js` reports `inspector-skill`, not `inspector`.
- The contribution is an effect: `deepseekLlmApiExtensions.register` returns the disposer, so disposing the plugin
  withdraws the field on the next request with no restart — enforced at
  `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:205` (behaviour pinned by
  `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/tests/inventory.spec.ts:327-334`).
- Deduplication key is `name\0version`, so the same name at two versions stays two entries while a duplicate mount
  collapses to one — `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:187`.
- Ordering is a byte comparison (`<`/`>`), deliberately not `localeCompare`, and the sort key is
  name-then-version — `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:149-151`
  and `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:190`. Changing it changes request bytes on every request.
- `ctx.get('agentPresets')` must stay a `get`: the peer is optional (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/package.json:51-53`,
  `peerDependenciesMeta`), so `ctx.agentPresets` would throw in profiles that do not mount the registry —
  `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:162`.
- `ctx.get('pluginPackages')` is read once at activation (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:202`); a resolver mounted later does not
  upgrade a live plugin, which is why low-level embedders must mount `PluginPackages` first.
- The manifest cache is process-lifetime by design (TODO `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/index.ts:101`); in-place version replacement is not
  an upgrade path, only restart is.
- `version: 1` is a wire literal in the value, not a config knob — `vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/src/types.ts:11`; bumping it is a protocol
  change for the official DeepSeek request body.
- The field is provider metadata outside messages, system prompt and tool schemas (`vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek/README.md:51`), so nothing here
  needs a session event; it never appears in model input tokens.

## Verify

From `vendor/dsh-harness/` (after the workspace install these commands expect):

```
pnpm exec vitest run packages/llm/plugin-package-inventory-deepseek/tests/inventory.spec.ts
pnpm exec vitest run packages/llm/plugin-package-inventory-deepseek/tests/private-package-composition.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its Loader, preset and app-boot dependencies
are separate units that own their own branch tables.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/plugin-package-inventory-deepseek`
<!-- study:end -->
