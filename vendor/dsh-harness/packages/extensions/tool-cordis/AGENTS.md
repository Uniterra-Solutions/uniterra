# tool-cordis

<!-- study:begin -->
## Scope

Read-only runtime API discovery for agents that are about to write or configure a DSH plugin. It ships two model-facing tools (`cordis_inspect_list`, `cordis_inspect_query`) that the caller uses to enumerate Inspect Providers and then ask one provider one declared method, plus a Host-composition module that registers the four first-party Host providers (`Service`, `Event`, `Config`, `Tool`) once per process. Nothing here mutates the runtime: queries read catalogs, the live Loader tree, or the requesting agent's tool registry. The Client platform is not implemented here — a `client` query is forwarded to `cordis-host-runner`, which owns the page round-trip and timeout.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Tool `cordis_inspect_list` | model tool call, no parameters | `vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:22` |
| Tool `cordis_inspect_query` | model tool call `{platform, provider, method, input?}` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:43` |
| Host composition plugin `cordis-inspect-providers` (`@deepseek-ai/dsh-tool-cordis/host`) | `ctx.plugin(CordisInspectProviders)` once beside `cordis-host-runner` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/host.ts:16` |
| Exported factory `hostInspectProviders(ctx)` | `hostInspectProviders(ctx)` returns the four registrations | `vendor/dsh-harness/packages/extensions/tool-cordis/src/providers.ts:39` |
| Exported fn `queryServiceApi(key?, services?)` | `queryServiceApi('tools')` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10889` |
| Exported fn `queryEventApi(name?, events?)` | `queryEventApi('agent/status')` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10923` |
| Exported fn `queryLiveConfig(ctx, input?)` | `queryLiveConfig(ctx, { entry })` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:98` |
| Render intents `presentInspectListCall` / `presentInspectQueryCall` | `presentCall` hooks on both tools | `vendor/dsh-harness/packages/extensions/tool-cordis/src/present.ts:8` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | list all providers | response is `{providers: [...]}` — every Host manifest plus the latest Client-synced manifests, each with `platform`, `description`, and its method list; no filtering exists | `parameters: {}` (`vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:30`) | `vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:38` | `cordis_inspect_list({})` in the `cordis` preset | default of the list tool: the only behaviour; the projection is `{ platform, ...manifest }` (`vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:246`) |
| `B02` | no Agent-backed session | tool call fails with `Cordis inspection requires an Agent-backed session`; no provider is read and no query runs | `if (exec.agent === undefined) throw new Error('Cordis inspection requires an Agent-backed session')` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:13` | a session whose `exec.agent` is unset calls `cordis_inspect_query` | guard is shared by both tools |
| `B03` | host platform (default) | answer arrives in the same tool call; the provider's `query` runs in-process against the Host registry | `if (platform === 'host')` (`vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:127`) | `vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:127` | `{"platform":"host","provider":"Config","method":"listConfigs"}` | cross: `cordis-host-runner` owns the split; handoff at `vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:65` |
| `B04` | client platform | call waits for the first valid page response inside the configured timeout, fails fast when no page is connected, and reports the first failure diagnostic on timeout | `enum: ['host', 'client']` (`vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:53`) | `vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:53` | `{"platform":"client","provider":"Theme","method":"themes"}` with a Web GUI page attached | cross: `cordis-host-runner` owns the wait/retry; this package only forwards `platform` verbatim |
| `B05` | Service directory (default) | `{mode: "catalog", services:[{key, description, methods:[{signature}]}]}` — no bodies, no descriptions per method | `if (key === undefined)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10890` | `{"provider":"Service","method":"listService","input":{}}` | default when `service` is omitted, null, or non-string (`readExact`, `providers.ts:115`) |
| `B06` | one Service contract | `{mode: "service", service:{key, description, access:{optional, hardDependency}, methods}, referencedTypes}` — full method docs plus the referenced type closure | `candidate.key === key` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10900` | `{"input":{"service":"tools"}}` | the closure is transitive (`referencedTypeClosure`, `api-catalog.ts:10862`) |
| `B07` | unknown name or id | tool call errors: `no catalogued Service named "x"` / `no catalogued Event named "x"` / `unknown entry id "x"`; nothing is returned | `if (service === undefined) throw new Error(\`no catalogued Service named "${key}"\`)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10901` | `{"input":{"service":"toolz"}}` | same shape at `api-catalog.ts:10936` (Event) and `config.ts:110` (entry id) |
| `B08` | Event directory (default) | `{mode:"catalog", events:[{name, description, mode, signature}]}`; `cordis/`-prefixed events are absent from it | `if (name === undefined)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10924` | `{"provider":"Event","method":"listEvents","input":{}}` | the filter is `const HOST_EVENTS = EVENT_API.filter(event => !event.name.startsWith('cordis/'))` (`providers.ts:32`); a `cordis/` name can never be queried exactly and lands in B07 |
| `B09` | one Event contract | `{mode:"event", event:{name, description, mode, signature, parameters}, referencedTypes}` — listener parameter docs plus type closure | `candidate.name === name` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10935` | `{"input":{"event":"agent/status"}}` | searched against `HOST_EVENTS`, not `EVENT_API` (`providers.ts:53`) |
| `B10` | Config directory page (default) | `{entries:[{id,patchId,name,status}], total, nextOffset}`; one page per call | `if (query.entry === undefined)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:103` | `{"provider":"Config","method":"listConfigs","input":{"limit":25}}` | `limit` default 25, 1..100 and `offset` >= 0 enforced at `config.ts:65`; `nextOffset` is `null` on the last page (`config.ts:107`) |
| `B11` | Config name filter | the page is restricted to entries of one exact plugin package; `total` counts only matches | `entries.filter(candidate => candidate.name === query.name)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:104` | `{"input":{"name":"@deepseek-ai/dsh-tool-cordis"}}` | exact match, not a glob; a disabled entry still matches (`tests/config.spec.ts:87`) |
| `B12` | entry without a projected schema | response is `{id, patchId, name, status}` plus `packageDir` when resolvable, and no `schema` key at all | `if (entry.native === undefined) return listed` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:112` | `{"input":{"entry":"<disabled-entry-id>"}}` → `status:"inactive"` | the arm behind `inactive`, `absent`, and `unsupported`; `status` is the only explanation the caller gets |
| `B13` | Loader carrier entry | `status:"tree"`, no Config and no schema: `config` is a child entry list (`cordis:group`, `cordis:include`) | `if (entry.subgroup !== undefined \|\| entry.subtree !== undefined)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:31` | `{"input":{"entry":"<group-entry-id>"}}` | first arm of the status chain; follow-ups at `config.ts:33` (`inactive`), `config.ts:35` (`absent`), `config.ts:36` (`unsupported`), `config.ts:37` (`schema`) |
| `B14` | native Config → JSON Schema | response adds `acceptsMissing`, `limitations`, and one self-contained 2020-12 `schema` whose `$defs` merge the projector definitions with `loaderExpression` | `isNativeConfigSchema(config)` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:36` | `{"input":{"entry":"<with-schema-entry-id>"}}` → `schema.anyOf[0].properties.port` | the positive arm of `if (!isNativeConfigSchema(config))`; projection at `config.ts:113`; validators/transforms are not executed |
| `B15` | Tool.listTools (default for provider `Tool`) | `{tools: [...]}` — every schema currently callable by the requesting agent, including scoped and dynamic registrations | `name: 'listTools',` | `vendor/dsh-harness/packages/extensions/tool-cordis/src/providers.ts:70` | `{"provider":"Tool","method":"listTools"}` | the provider declares exactly this one method; any other name errors at `providers.ts:77`; the list is agent-scoped via `ctx.tools.schemas(context.agent)` (`providers.ts:78`) |

Excluded from the table, because they change no field the caller reads: `Config` query when no Loader mounted the Host — it throws `Config inspection requires the Loader…` (`config.ts:100`) and is the same failure shape as `B07`; the `requested !== method` guard that rejects a method a provider never declared (`providers.ts:104`); `presentInspectQueryCall`'s title interpolation (`present.ts:18`), which only labels the card; and the `toJson` round-trip (`config.ts:80`), which is observable only as dropped `undefined` fields (see traps).

## Selection paths

```mermaid
flowchart TD
  H0(["ctx.plugin(CordisInspectProviders)"]) --> H1["register Service, Event, Config, Tool via ctx.effect<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/host.ts:18"]
  E1(["cordis_inspect_list"]) --> G1{"exec.agent === undefined<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/index.ts:13"}
  E2(["cordis_inspect_query {platform, provider, method}"]) --> G1
  G1 -- "yes" --> B02["B02 no Agent-backed session"]
  G1 -- "no, list" --> B01["B01 list all providers"]
  G1 -- "no, query" --> G2{"if (platform === 'host')<br/>vendor/dsh-harness/packages/extensions/cordis-host-runner/src/inspect-registry.ts:127"}
  G2 -- "yes" --> B03["B03 host query, in-process"]
  G2 -- "no, platform client" --> B04["B04 client query waits for a page"]
  B03 --> G3{"provider / method"}
  G3 -- "Service" --> G4{"if (key === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10890"}
  G3 -- "Event" --> G5{"if (name === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10924"}
  G3 -- "Config" --> G6{"if (query.entry === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:103"}
  G3 -- "Tool / listTools" --> B15["B15 agent-visible tool schemas"]
  G4 -- "yes" --> B05["B05 Service directory"]
  G4 -- "no" --> G7{"if (service === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10901"}
  G7 -- "yes" --> B07["B07 unknown name or id, tool error"]
  G7 -- "no" --> B06["B06 one Service contract"]
  G5 -- "yes" --> B08["B08 Event directory without cordis/*"]
  G5 -- "no" --> G8{"if (event === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:10936"}
  G8 -- "yes" --> B07
  G8 -- "no" --> B09["B09 one Event contract"]
  G6 -- "yes" --> G10{"entries.filter(candidate => candidate.name === query.name)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:104"}
  G10 -- "name omitted" --> B10["B10 directory page"]
  G10 -- "name given" --> B11["B11 filtered page"]
  G6 -- "no" --> G11{"if (entry === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:110"}
  G11 -- "yes" --> B07
  G11 -- "no" --> G12{"if (entry.subgroup !== undefined || entry.subtree !== undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:31"}
  G12 -- "yes" --> B13["B13 status tree, carrier"]
  G12 -- "no" --> G14{"if (entry.native === undefined)<br/>vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:112"}
  G14 -- "yes" --> B12["B12 listed only, no schema"]
  G14 -- "no" --> B14["B14 projected JSON Schema"]
```

## Invariants and traps

- The four Host providers are one process-global set registered through `ctx.effect`, one id each — enforced at `vendor/dsh-harness/packages/extensions/tool-cordis/src/host.ts:18`. Mounting the `/host` row twice in one profile collides on the registry's duplicate-id rejection instead of merging; that is why per-agent-preset rows mount `src/index.ts` only.
- `cordis/`-prefixed events are removed before the Event provider exists — `vendor/dsh-harness/packages/extensions/tool-cordis/src/providers.ts:32`. An exact query for one is indistinguishable from a typo (`B07`).
- Service/Event input decoding is deliberately lenient: a non-object `input` returns `undefined` and silently yields the full directory — `vendor/dsh-harness/packages/extensions/tool-cordis/src/providers.ts:115`. Config input is the opposite: `additionalProperties: false` (`providers.ts:27`) rejects unknown fields before `parseQuery` sees them.
- `queryLiveConfig` walks `loader.entries()` of the profile tree only — `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:102`. Plugins mounted only inside an agent-preset declaration are invisible, and a Host composed without a Loader fails every Config query (`config.ts:100`).
- The projected schema is JSON round-tripped (`toJson`, `config.ts:80`), so any function or `undefined` a projector puts on the document is dropped; `acceptsMissing` and `limitations` must survive as plain data.
- `src/api-catalog.ts` is generated — `vendor/dsh-harness/packages/extensions/tool-cordis/src/api-catalog.ts:2`. Hand edits move the catalog away from `docs/cordis-catalog` and trip `pnpm run verify-cordis-api`.
- `tests/cordis-lifecycle.spec.ts` exercises the vendored Cordis ownership substrate, not this package's surface; a red run there is not evidence about tool-cordis.

## Verify

```
pnpm vitest run packages/extensions/tool-cordis/tests/config.spec.ts
pnpm vitest run packages/extensions/tool-cordis/tests
pnpm run verify-cordis-api
```

## Nested package roots

None — this directory is a leaf. `locale/` holds message catalogs and `tests/` holds specs; neither owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/extensions/tool-cordis`
<!-- study:end -->
