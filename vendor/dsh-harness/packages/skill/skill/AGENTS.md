# @deepseek-ai/dsh-skill

<!-- study:begin -->
## Scope

This package is the Service Definition role of the skill capability seam: it owns `ctx.skills` and nothing about where skills live. A caller registers providers (local directories, embedded data, remote catalogs) and runtime skills, then reads one merged catalog per viewing scope and loads a winning skill's full body on demand. The directory decides precedence (rank within a layer, nearest scope over global), validates every provider-supplied candidate and loaded definition, contains a failing provider instead of failing the read, and renders the canonical model-facing `<skill_content>` block. It contains no skill content and no tool; `dsh-skill-filesystem` supplies local skills, `dsh-tool-skill` gives the model access.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| method `ctx.skills.get(name, options)` | `await ctx.skills.get('pdf', { cwd, scope, signal })` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:500` |
| method `ctx.skills.list(options)` | `await ctx.skills.list({ cwd, scope, signal })` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:470` |
| method `ctx.skills.snapshot(options)` | `await ctx.skills.snapshot({ scope })` — summaries plus `complete` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:481` |
| method `ctx.skills.register(skill)` | `ctx.skills.register({ name: 'demo', description: '…', content: '…', source: 'custom' })` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:439` |
| method `ctx.skills.registerProvider(create)` | `ctx.skills.registerProvider(control => provider)` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:390` |
| exported fn `renderSkillContent(skill)` | `renderSkillContent(definition)` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:170` |
| event `skills/change` | `ctx.on('skills/change', () => refetchCatalog())` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:296` |
| config `collectCacheMaxEntries` | `- name: '@deepseek-ai/dsh-skill'` with `collectCacheMaxEntries: 32` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:358` |
| exported helpers `isSkillName` / `isModelInvocable` / `isUserInvocable` / `escapeText` | `isSkillName('pdf')`, `isModelInvocable(summary)` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:35` / `:126` / `:135` / `:226` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid skill name | `get()` resolves `undefined` without consulting any provider or cache, indistinguishable from a missing skill | `if (!isSkillName(name)) return undefined` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:501` | `ctx.skills.get('My_Skill')` | grammar is `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:21`); the same grammar rejects provider candidates in `B12` |
| `B02` | name not advertised | `undefined`; the caller falls back to "no such skill" even though providers were queried | `if (match === undefined) return undefined` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:505` | `await ctx.skills.get('nonexistent-skill')` on an empty registry | default for a well-formed name |
| `B03` | stale selection | `undefined`, plus a `skills/change` emit and a cache drop, so the next read rediscovers instead of re-serving the stale entry | `if (definition.name !== match.candidate.name) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:512` | a provider file is renamed between `list()` and `get()` and its `get()` returns the old body under a new name | invalidation runs only while the exact registration is still live (`vendor/dsh-harness/packages/skill/skill/src/index.ts:630`) |
| `B04` | incomplete provider discovery | that provider's usable candidates still appear, `snapshot().complete` is `false`, and the catalog is not cached | `if (!observation.complete) cacheable = false` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:611` | provider returns `{ candidates: [...], complete: false }` after a partial remote scan | default: a complete catalog is cached and `complete` is `true` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:540`); any layer reporting incomplete also clears it (`:561`) |
| `B05` | failing provider contained | the failing provider's skills are absent, every other provider's skills are returned, `complete` is `false`, one warning is logged | `} catch (error) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:604` | provider `list()` throws `Error('registry 503')` while a filesystem provider succeeds | the abort arm wins inside the same catch (`B06`); a provider returning `undefined` is skipped silently (`:609`) |
| `B06` | aborted discovery | `list()`, `snapshot()` or `get()` rejects with the signal's reason instead of returning a partial catalog | `if (options.signal?.aborted === true) throw toError(options.signal.reason)` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:605` | caller aborts while a provider's `list()` is in flight | rechecked before caching (`:532`), after selection (`:503`), and raced against `provider.get` so an uncooperative provider cannot hang the caller (`:506`, `:820`) |
| `B07` | duplicate name inside one layer | exactly one summary per name: lowest `rank`, then registration order, then provider-local order; losers log a warning and disappear from the catalog | `if (seen.has(skill.name)) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:574` | runtime `'demo'` (rank 250) and bundled `'demo'` (rank 600) in the global layer, so the runtime one wins | comparator at `vendor/dsh-harness/packages/skill/skill/src/index.ts:807`, sort at `:569`; `BUNDLED_SKILL_RANK` is 600 (`:28`), runtime 250 (`:25`) |
| `B08` | nearest layer shadows | a scoped read returns the viewing scope's entry for that name regardless of rank; an unscoped read still gets the global entry | `for (const entry of collected.entries) merged.set(entry.candidate.name, entry)` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:562` | agent-preset scope registers `'demo'`; that agent's `get('demo')` returns the preset body, other agents the global one | `cross:` chain order owned by `@deepseek-ai/dsh-scope` (`chainLayers`, `vendor/dsh-harness/packages/core/scope/src/store.ts:192`); the cache key carries the whole chain (`:527`) |
| `B09` | duplicate runtime registration | first registration survives; the second returns a no-op disposer and logs a warning, so disposing it cannot remove the winner | `if (existingLayer !== undefined && existingLayer.runtime.has(skill.name)) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:443` | two plugins both call `ctx.skills.register` with `name: 'todo'` in the global layer | per layer; a scoped registration with the same name is accepted and shadows the global one (`B08`) |
| `B10` | default invocation policy | the skill is advertised to both surfaces and attributed to provider `runtime` | `invocation: skill.invocation ?? { modelInvocable: true, userInvocable: true },` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:449` | `ctx.skills.register({ name: 'todo', description: 'x', content: 'y', source: 'custom' })` | `provider` defaults to `runtime` (`:450`); registry-side scope is `scopeOf(this.ctx)` (`:441`), so a preset-mounted plugin registers into that preset's layer |
| `B11` | reserved provider name | `registerProvider()` throws `"runtime" is reserved for runtime skill registrations` and no layer is touched | `if (name === RUNTIME_PROVIDER) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:406` | `ctx.skills.registerProvider(() => ({ name: 'runtime', list: async () => [], get: async () => undefined }))` | the factory already ran, so the failure also aborts `control.signal` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:424`) |
| `B12` | invalid provider catalog | the whole read rejects: one bad skill from one provider fails `list()`, `snapshot()` and `get()` for every consumer | `if (!SKILL_NAME.test(candidate.name)) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:711` | provider lists `{ name: 'My Skill', description: 'x', … }` | a non-object or non-`{ candidates, complete }` return throws `TypeError` at `vendor/dsh-harness/packages/skill/skill/src/index.ts:677`; the description/rank/provider checks continue at `:714`-`:737` |
| `B13` | skill with no resource base | `<skill_resources>` says the owning provider manages resources and names it; no path or URL appears | `if (base === undefined) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:187` | a runtime skill registered without `resourceBase` | default; the provider name is escaped through `escapeText` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:189`) |
| `B14` | directory-backed skill | the rendered block names the base directory and instructs the model to resolve relative paths against it | `case 'directory':` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:194` | filesystem skill with `resourceBase: { kind: 'directory', path: '/repo/.agents/skills/demo' }` | sibling arms `case 'url':` (`:200`) and `case 'opaque':` (`:204`); closed union via `assertNever` (`:211`) |
| `B15` | invalid cache-size config | plugin load throws `skill: collectCacheMaxEntries must be an integer greater than or equal to 1` and `ctx.skills` is never registered | `if (!Number.isInteger(value) \|\| value < minimum) {` | `vendor/dsh-harness/packages/skill/skill/src/index.ts:814` | `collectCacheMaxEntries: 0` in `cordis.yml` | default 128 read at `vendor/dsh-harness/packages/skill/skill/src/index.ts:375`, schema at `:358`, assertion call at `:376`; default path: 128 completed catalogs, oldest key evicted (`:542`) |

Excluded, because the caller cannot tell which way they went: the cache hit (`vendor/dsh-harness/packages/skill/skill/src/index.ts:528`) reuses a completed catalog, so only the provider's `list()` call count changes; eviction of the oldest key (`:542`) is invisible except by that count; the `scopeId` memo (`:633`) only builds cache keys; `toError` / `errorMessage` coercion guards (`:850`-`:865`) still yield an `Error`; `assertNever(base, 'SkillResourceBase.kind')` (`:211`) is unreachable while the union is closed; `output === undefined` (`:609`) cannot be produced by a provider typed `Promise<readonly SkillCandidate[] | SkillProviderObservation>`; `RUNTIME_SKILL_PROVIDER.list()` returning `[]` (`:683`) is never called because runtime candidates are injected directly (`:589`). The revision race (`if (revision !== this.revision)`, `:533`) is recorded as a trap below, not a row: it is reachable only when a registration lands mid-discovery, and its sole observable is `complete: false` after the retry. A duplicate provider name in one layer is thrown by `NamedEntries.insert` (`vendor/dsh-harness/packages/core/scope/src/store.ts:45`), whose own study owns that row (`vendor/dsh-harness/packages/core/scope/AGENTS.md` B10); the local call site is `vendor/dsh-harness/packages/skill/skill/src/index.ts:414`. Listener containment for `skills/change` (`:648`-`:657`) is an invariant, not a row.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.skills.get(name, options)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:500"])
  P1{"if (!isSkillName(name)) return undefined<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:501"}
  P2{"if (match === undefined) return undefined<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:505"}
  P3{"if (definition.name !== match.candidate.name) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:512"}
  B01["B01 invalid skill name"]
  B02["B02 name not advertised"]
  B03["B03 stale selection"]
  R1["definition returned to the caller"]

  E2(["ctx.skills.list / snapshot(options)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:470"])
  P4{"} catch (error) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:604"}
  P4b{"if (options.signal?.aborted === true) throw toError(options.signal.reason)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:605"}
  P5{"if (!observation.complete) cacheable = false<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:611"}
  P5b{"if (!SKILL_NAME.test(candidate.name)) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:711"}
  P6{"if (seen.has(skill.name)) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:574"}
  P7{"for (const entry of collected.entries) merged.set(entry.candidate.name, entry)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:562"}
  B04["B04 incomplete provider discovery"]
  B05["B05 failing provider contained"]
  B06["B06 aborted discovery"]
  B07["B07 duplicate name inside one layer"]
  B08["B08 nearest layer shadows"]
  B12["B12 invalid provider catalog"]
  R2["complete:true catalog returned"]

  E3(["ctx.skills.register(skill)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:439"])
  P8{"if (existingLayer !== undefined && existingLayer.runtime.has(skill.name)) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:443"}
  P9{"invocation: skill.invocation ?? { modelInvocable: true, userInvocable: true },<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:449"}
  B09["B09 duplicate runtime registration"]
  B10["B10 default invocation policy"]
  R3["registered with the supplied policy"]

  E4(["ctx.skills.registerProvider(create)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:390"])
  P10{"if (name === RUNTIME_PROVIDER) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:406"}
  P11{"if (data.has(name)) throw this.duplicateError(name)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:45"}
  B11["B11 reserved provider name"]
  X1["throws duplicate-provider error (cross: dsh-scope B10)"]
  R4["registered; disposer removes the provider"]

  E5(["renderSkillContent(skill)<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:170"])
  P12{"if (base === undefined) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:187"}
  P13{"case 'directory':<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:194"}
  B13["B13 skill with no resource base"]
  B14["B14 directory-backed skill"]
  R5["skill_content block rendered"]

  E6(["plugin load: collectCacheMaxEntries<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:358"])
  P14{"if (!Number.isInteger(value) || value < minimum) {<br/>vendor/dsh-harness/packages/skill/skill/src/index.ts:814"}
  B15["B15 invalid cache-size config"]
  R6["registry constructed with 128 entries"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> R1

  E2 --> P4
  P4 -- "thrown" --> P4b
  P4b -- "yes" --> B06
  P4b -- "no" --> B05
  E2 --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P5b
  P5b -- "yes" --> B12
  P5b -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 --> B08
  P7 --> R2

  E3 --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "omitted" --> B10
  P9 -- "supplied" --> R3

  E4 --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes" --> X1
  P11 -- "no" --> R4

  E5 --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> P13
  P13 -- "yes" --> B14
  P13 -- "no" --> R5

  E6 --> P14
  P14 -- "yes" --> B15
  P14 -- "no" --> R6
```

## Invariants and traps

- Model-facing framing is shared verbatim by the `skill` tool and user-explicit invocation, so any edit to `renderSkillContent` changes both surfaces at once — `vendor/dsh-harness/packages/skill/skill/src/index.ts:170`-`:183`.
- `escapeText` does not escape `"`, only `&`, `<`, `>` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:227`); only the skill name goes through `escapeAttr`, which does escape `"` (`:217`). Prose is safe from closing tags; a quote in provider prose survives.
- `renderSkillContent` trusts its argument: validation of loaded definitions happens in `get()` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:511`, checks at `:757`-`:766`). Rendering a definition obtained any other way skips `validateDefinition`.
- `metadata` is never validated, only `content`, `name`, `description`, `invocation`, `source`, `provider`, `path` are (`vendor/dsh-harness/packages/skill/skill/src/index.ts:748`-`:767`); providers may put anything there and `toSummary` does not project it (`:769`).
- The registry never filters by invocation policy: `list()` and `get()` return model-invisible or user-invisible skills too. `isModelInvocable` / `isUserInvocable` are the consumer's obligation (`vendor/dsh-harness/packages/skill/skill/src/index.ts:126`, `:135`).
- Cancellation is rechecked after selection, on cache hits as well (`vendor/dsh-harness/packages/skill/skill/src/index.ts:503`), and raced against the provider call (`:506`, `:820`-`:841`); a provider that ignores its signal cannot hang the caller, but a provider that ignores the abort keeps doing work.
- The collect cache key carries the cwd, the scope chain and the revision (`vendor/dsh-harness/packages/skill/skill/src/index.ts:527`); dropping the chain would make a re-parented scope serve the previous preset's catalog.
- A registration landing mid-discovery makes the read retry once and then return `complete: false` rather than a mixed catalog (`vendor/dsh-harness/packages/skill/skill/src/index.ts:533`-`:538`, `MAX_COLLECT_ATTEMPTS` at `:23`).
- Disposing a provider aborts its `control.signal` with `skill provider "<name>" disposed` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:419`), and `control.invalidate()` is ignored once that exact registration is gone (`:398`).
- `skills/change` is an unfiltered invalidation emit whose listener failures are contained and cannot veto the mutation (`vendor/dsh-harness/packages/skill/skill/src/index.ts:649`-`:657`); consumers must refetch rather than treat the event as a patch.
- Runtime skills are first-wins per layer while provider names are unique per layer (`vendor/dsh-harness/packages/skill/skill/src/index.ts:443` vs `:414`); rank orders candidates only inside one layer (`:807`), never across scopes.
- A candidate claiming another provider's label is rejected, not relabelled (`if (candidate.provider !== providerName)`, `vendor/dsh-harness/packages/skill/skill/src/index.ts:733`) — `cross:` the provider name also decides which `get()` is called back.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/skill/skill
pnpm run typecheck
```

The suite to extend is `vendor/dsh-harness/packages/skill/skill/tests/skill.spec.ts`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Sibling packages (`../skill-filesystem`, `../skill-office`, `../tool-skill`, `../tool-workspace-dependencies`) are separate units, not nested roots of this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/skill/skill`
<!-- study:end -->
