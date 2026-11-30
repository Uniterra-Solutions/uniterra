# @deepseek-ai/dsh-host-plugin-inventory

<!-- study:begin -->
## Scope

This package answers one question for a trusted GUI client: *what is loaded right now, and what would each agent preset load?* It projects the Cordis Loader's live entries — id, module specifier, effective enablement, root-fiber phase, startup failure message, optional localized display metadata — plus, when an agent-preset roster is composed, each preset's flattened composition rows. It is read-only and cache-free: every `list()` call walks `ctx.loader.entries()` in loader order, so the answer is always the current composition. It cannot enable, disable, add, or remove anything, and it carries no history.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote `pluginInventory/list` | `await ctx.remote.pluginInventory.list()` from a host client | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:70` |
| `PluginInventoryGateway` service | `ctx.plugin(PluginInventoryGateway)`, then `ctx.get('pluginInventory')` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:51` |
| `readPluginInventory(ctx)` | same-process import from the package root; called by `list()` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:82` |

`list()` (`src/index.ts:71`) is a one-line delegate to `readPluginInventory`, so rows `B01`–`B13` describe both entry points. `static inject = ['loader']` (`src/index.ts:52`) is the only reason the service can be absent: before a Loader exists the service is not constructed and the client's `pluginInventory` namespace has nothing to call.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no agent-preset roster | snapshot has `entries` and no `agentPresets` key at all (not an empty array) | `if (presets === undefined) return { entries, ...management }` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:106` | deployment without `dsh-agent-preset-registry`; `tests/inventory.spec.ts:188` asserts `snapshot.agentPresets` is `undefined` | the default path; roster absence is owned by composition, not by this package |
| `B02` | roster composed | snapshot gains `agentPresets`: one group per preset in roster order, each with flattened rows | `ctx.get('agentPresets')` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:104` | `ctx.provide('agentPresets', { compositionInventory })` as in `tests/inventory.spec.ts:225` | delegates to `agent-preset-registry/src/index.ts:403` `compositionInventory()`; reading a preset never mounts it; no roster → `B01` returns first |
| `B03` | structural group rows | group entries never appear in `entries`; only their leaves do | `if (entry.options.group) continue` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:86` | `ctx.loader.create({ name: 'cordis:active', group: true })` (`tests/inventory.spec.ts:184`) leaves `entries.length` at 3 | cross: `vendor/loader` owns `options.group` |
| `B04` | effective enablement | `enabled` is `false` when the entry or any owning parent group is disabled | `enabled: !entry.disabled,` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:98` | `ctx.loader.create({ name: 'cordis:not-installed', disabled: true })` → `enabled: false` (`tests/inventory.spec.ts:180`) | cross: `vendor/loader/src/config/entry.ts:76` folds ancestors and `!!js` gates; a group itself always reports enabled |
| `B05` | no live root fiber | `fiberPhase: null` | `fiber === undefined ? null : FIBER_PHASE[fiber.state]` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:90` | a `disabled: true` entry that never started (`tests/inventory.spec.ts:206`) | null never says *why* there is no live root — that is `B05` or `B06` |
| `B06` | disposed fiber | a fiber that was disposed also reports `fiberPhase: null`, indistinguishable from never-started | `[FIBER_STATE.DISPOSED]: null,` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:46` | list again after `entry.fiber.dispose()` → `null`, not a phase | the map at `src/index.ts:41-48` folds one of six `FiberState` arms; the other five map one-to-one |
| `B07` | failed entry | row gains `diagnostic: <startup failure message>` and the call awaits that fiber | `if (fiber !== undefined && fiberPhase === 'failed') {` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:92` | a `cordis:failing` builtin whose `apply` throws (`tests/inventory.spec.ts:152`) | recovery (entry updated, fiber active) removes the field — `tests/inventory.spec.ts:171`; only `failed` is awaited, `pending`/`loading` are not |
| `B08` | non-`Error` throw | `diagnostic` is `String(error)` instead of `.message` | `error instanceof Error ? error.message : String(error)` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:93` | plugin throws `{ stack, toString: () => 'native preparation unavailable' }` (`tests/inventory.spec.ts:155`) | only reachable inside `B07`; a thrown object without `toString` degrades to `[object Object]` |
| `B09` | loader-row display metadata | `meta` is present with localized title/description, or absent from the row | `base === undefined ? undefined : packages?.metaOf(entry.options.name, base)` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:88` | `PluginPackages` plugged + owning tree `baseUrl` set → `meta.title.en` from the package's `locale/en.json` (`tests/inventory.spec.ts:84`) | needs *both* the `pluginPackages` service and `entry.parent.tree.ctx.baseUrl` (`src/index.ts:87`); cross: `packages/boot/app-boot/src/profile-resolution/service.ts:137` reads metadata without loading the plugin |
| `B10` | preset-row display metadata | `meta` on a composition row, resolved from the gateway's own `ctx.baseUrl` | `ctx.baseUrl === undefined ? undefined : packages?.metaOf(row.moduleName, ctx.baseUrl)` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:111` | preset row `local-plugin/feature` gets `meta` from the profile base (`tests/inventory.spec.ts:120`) | deliberate asymmetry with `B09`: a preset row never resolves against the preset's tree base; needs `ctx.baseUrl` + `pluginPackages` |
| `B11` | management availability | `managementAvailable: true` present, or the field absent | `ctx.get('pluginManager') === undefined ? {} : { managementAvailable: true }` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:105` | a Host that plugged `ui-plugin-manager` reports `true`; absent means no persistent profile management | applied to both returns (`src/index.ts:106`, `src/index.ts:120`), so it is independent of `B01`/`B02` |
| `B12` | preset row with no live fiber | row `fiberPhase: null`; raw `fiberState` never reaches the caller | `fiberState === undefined ? null : FIBER_PHASE[fiberState],` | `vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:114` | row `{ entryId: null, moduleName: 'pkg-file', enabled: 'conditional' }` → `fiberPhase: null` (`tests/inventory.spec.ts:248`) | the destructure at `src/index.ts:110` strips `fiberState`, so this package is the only place the preset's state vocabulary becomes `PluginFiberPhase` |
| `B13` | broken preset | group stays listed with a `broken` reason string and `rows: []` | `...(broken === undefined ? {} : { broken }),` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:410` | `{ id: 'damaged', broken: 'the composition file is missing', rows: [] }` (`tests/inventory.spec.ts:236`) | predicate lives in the registry; local call site is `...composition,` at `src/index.ts:109` — this package only copies the field |

## Selection paths

```mermaid
flowchart TD
  EP["pluginInventory/list → readPluginInventory (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:70)"]
  EP --> G1{"for (const entry of ctx.loader.entries()) (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:85)"}
  G1 -->|"yes"| B03["B03 · if (entry.options.group) continue → row absent (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:86)"]
  G1 -->|"no"| G4{"enabled: !entry.disabled (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:98)"}
  G4 -->|"true"| B04["B04 · entry or an ancestor disabled → enabled: false (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:98)"]
  G4 -->|"false"| G5{"fiber === undefined ? null : FIBER_PHASE[fiber.state] (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:90)"}
  G5 -->|"undefined"| B05["B05 · fiberPhase: null, no live root fiber (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:90)"]
  G5 -->|"defined"| G6{"[FIBER_STATE.DISPOSED]: null (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:46)"}
  G6 -->|"disposed"| B06["B06 · disposed fiber also reports null (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:46)"]
  G6 -->|"other phase"| G7{"if (fiber !== undefined && fiberPhase === 'failed') { (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:92)"}
  G7 -->|"failed"| B07["B07 · diagnostic carries the startup failure message (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:92)"]
  B07 --> G8{"error instanceof Error ? error.message : String(error) (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:93)"}
  G8 -->|"non-Error"| B08["B08 · diagnostic is String(error) (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:93)"]
  G8 -->|"Error"| G9{"base === undefined ? undefined : packages?.metaOf(entry.options.name, base) (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:88)"}
  G7 -->|"not failed"| G9
  B08 --> G9
  G9 -->|"no base or no pluginPackages"| B09["B09 · meta absent on the loader row (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:88)"]
  G9 -->|"resolvable"| G11{"ctx.get('pluginManager') === undefined ? {} : { managementAvailable: true } (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:105)"}
  B09 --> G11
  G11 -->|"pluginManager absent"| B11["B11 · managementAvailable field absent (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:105)"]
  G11 -->|"pluginManager present"| G1b{"if (presets === undefined) return { entries, ...management } (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:106)"}
  B11 --> G1b
  G1b -->|"undefined"| B01["B01 · no agentPresets key in the snapshot (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:106)"]
  G1b -->|"roster"| B02["B02 · ctx.get('agentPresets') → agentPresets groups in roster order (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:104)"]
  B02 --> GP["presets.compositionInventory() → rows mapped (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:107)"]
  GP -->|"no fiberState"| B12["B12 · fiberState === undefined ? null : FIBER_PHASE[fiberState] (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:114)"]
  GP -->|"meta read"| B10["B10 · ctx.baseUrl === undefined ? undefined : packages?.metaOf(row.moduleName, ctx.baseUrl) (vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts:111)"]
  GP -->|"broken preset"| B13["B13 · ...(broken === undefined ? {} : { broken }) (vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:410)"]
```

## Invariants and traps

- **One lifecycle truth, no cache.** `list()` re-reads `ctx.loader.entries()` on every call (`src/index.ts:85`); the JSDoc at `src/index.ts:58-69` says a second cache would be a second lifecycle truth. A cached snapshot silently breaks the "recovery removes `diagnostic`" guarantee proven at `tests/inventory.spec.ts:171`.
- **The phase table is a hand-written mirror of a `const enum`.** `FIBER_STATE` (`src/index.ts:31-38`) re-declares Cordis `FiberState` numerically because the enum is cross-package; `src/index.ts:48` (`} as const satisfies Record<FiberState, PluginFiberPhase>`) is the only gate that a new state arm gets mapped. Add a state upstream and this file stops typechecking, which is the intended failure.
- **Failed is awaited, pending/loading are not.** `src/index.ts:92-94` awaits only a `failed` fiber, and `await fiber.await()` runs before the row is pushed. An inventory read therefore never waits for a loading entry, but can wait on a failing one — the documented asymmetry at `README.md:44`.
- **Preset rows lose their raw state vocabulary.** The destructure `({ fiberState, ...row })` at `src/index.ts:110` removes `fiberState` and re-adds `fiberPhase` (`src/index.ts:114`); nothing downstream can see the preset's original `FiberState` numbers.
- **Two different resolution bases for `meta`.** Loader rows resolve against `entry.parent.tree.ctx.baseUrl` (`src/index.ts:87`); preset rows resolve against the gateway's `ctx.baseUrl` (`src/index.ts:111`). A preset mounted from a different tree still gets the gateway's base — not a bug to "fix" without changing the roster contract.
- **Optional services are read through `ctx.get`, never `ctx.<name>`.** `pluginPackages` (`src/index.ts:84`), `agentPresets` (`src/index.ts:104`), `pluginManager` (`src/index.ts:105`) are all optional; only `loader` is declared (`src/index.ts:52`), because a property-proxy read of an optional service is topology-sensitive.
- **The snapshot has no mutation surface.** `remoteMethods()` exposes exactly one member, `{ method: 'list', invocation: { kind: 'direct' } }` (`tests/inventory.spec.ts:147`); the service is Remote-only and adds no same-process `Context` merge (`README.md:28`).
- **`pluginEntryId` is a cast, not a check** (`src/index.ts:26-28`). Ids arrive already branded at the Loader boundary; a hand-built `string` typechecks as an id and nothing here rejects it.
- **Order is the Loader's, not ours.** `entries` follows `ctx.loader.entries()`, which yields each tree's own store and recurses into subtrees (`vendor/loader/src/config/tree.ts:64-70`). Sorting or de-duplicating here would change what clients diff between snapshots.

## Verify

```sh
# cheapest: confirm every cited predicate still sits on its line
sed -n '46p;52p;86p;88p;90p;92p;93p;98p;104,107p;109p;111p;114p' \
  vendor/dsh-harness/packages/host/plugin-inventory/src/index.ts

# the package's own behaviour suite (metadata, diagnostics, phases, presets)
cd vendor/dsh-harness && pnpm vitest run packages/host/plugin-inventory/tests/inventory.spec.ts

# type gate for this package and its remote types
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only `index.ts` and `types.ts`, and the `./typert` / `./remote` artifacts referenced by `package.json:25-32` are build outputs, not source subpackages.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/host/plugin-inventory`
<!-- study:end -->
