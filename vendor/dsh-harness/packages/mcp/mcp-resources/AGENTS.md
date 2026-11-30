# dsh-mcp-resources

<!-- study:begin -->
## Scope

This package turns configured MCP servers into one model-facing resource surface: a scope-keyed registry of per-connection resource providers, three shared tools (`list_mcp_resources`, `list_mcp_resource_templates`, `read_mcp_resource`), a system-prompt section that lists the server names the calling agent may pass, and a text renderer that attributes results and withholds base64 payloads from history. Callers observe it only through those three tool names, that prompt section, and the provider requests the tools emit; a scope with no visible provider sees no tools and no prompt text. The unit owns selection and projection, not transport: each provider's `request()` is supplied by the MCP client.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service method `mcpResources.register` | consuming plugin: `inner.mcpResources.register(server, connection.resources)` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:82` |
| tool `list_mcp_resources` | model tool call `list_mcp_resources({ server, cursor? })` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:34` |
| tool `list_mcp_resource_templates` | model tool call `list_mcp_resource_templates({ server, cursor? })` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:44` |
| tool `read_mcp_resource` | model tool call `read_mcp_resource({ server, uri })` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:54` |
| system-prompt section `mcp-resource-servers` | `systemPrompt.assemble({ scope })` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:62` |
| exported `renderResourceResult(server, value)` | the `output.render` callback of each tool | `vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:16` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | first provider installs tools | all three tool names appear in the scope's schemas and PTC bindings | `const first = layer.servers.isEmpty()` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:90` | `register('docs', provider)` on an empty layer | a tool-registration failure removes the provider entry and rethrows (`index.ts:94`) |
| `B02` | later provider reuses tools | tool schemas unchanged; the new server name resolves in that layer | `const remove = layer.servers.insert(server, provider)` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:91` | second `register('second', provider)` in the same scope | default registration path; duplicate names throw (`B03`) |
| `B03` | duplicate server name | `register()` throws `MCP resource server "<name>" is already registered in this scope`; no tool change | `if (data.has(name)) throw this.duplicateError(name)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:45` | `register('docs', p)` twice in one scope | cross: `dsh-scope` carries the predicate, local call is `index.ts:91`; a conflicting tool name throws from `index.ts:93` and rolls back |
| `B04` | last provider removed | the three tools and the prompt section disappear from that scope; inherited providers stay visible | `if (layer.servers.isEmpty())` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:101` | dispose the first of two providers (tools stay), then the second (tools go) | non-last disposers only remove their entry; tools belong to the service, not the first provider's plugin |
| `B05` | scoped registration | tools are visible only to the owner agent and its descendants; own layer shadows an inherited same-name provider. Global context: every agent sees them | `if (scope !== undefined)` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:114` | `createScope(inner, owner).ctx.mcpResources.register('docs', p)` | merge applies nearest scope last (`core/scope/src/store.ts:214`); scope is read from the calling context at `index.ts:84` |
| `B06` | system-prompt not mounted | tools still register and dispatch, but no `## MCP resource servers` section is ever contributed | `ctx.inject(['systemPrompt'], (inner) => {` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:61` | a consumer without `@deepseek-ai/dsh-system-prompt` | declared optional at `package.json:58` |
| `B07` | server-name list | non-empty registry emits a sorted JSON name list; empty registry contributes `''`, so no section | `names.length === 0` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:68` | one server `docs` renders `server argument: ["docs"]`; none renders nothing | names come from `merge` at `index.ts:67`, so a server with no tools or instructions still appears |
| `B08` | unknown server at dispatch | tool call fails with `MCP resource server "<name>" is unavailable in this agent's scope`; provider is never called | `if (!provider)` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:126` | sibling agent calls `list_mcp_resources({ server: 'docs' })` while `docs` is registered to another agent's scope | resolution precedes every network operation |
| `B09` | resolved provider dispatches | `provider.request(request, exec)` runs; a provider rejection becomes a failed tool call and the tools stay registered | `return provider.request(request, exec)` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:127` | `list_mcp_resources({ server: 'docs' })` against a live provider | default path for a call; cancellation, timeout and recovery belong to the provider |
| `B10` | list route | provider receives `{ method: 'resources/list' }`; with no cursor the MCP client collects the server's pages | `name: 'list_mcp_resources'` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:35` | model calls `list_mcp_resources({ server: 'docs' })` | route entry at `tools.ts:40`; default tool when no other route matches |
| `B11` | templates route | provider receives `{ method: 'resources/templates/list' }` | `name: 'list_mcp_resource_templates'` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:45` | model calls `list_mcp_resource_templates({ server: 'docs' })` | route entry at `tools.ts:50`; cursor ternary repeats at `tools.ts:51` |
| `B12` | read route | provider receives `{ method: 'resources/read', uri }`; `uri` is required by the schema | `name: 'read_mcp_resource'` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:55` | `read_mcp_resource({ server: 'docs', uri: 'docs://guide' })` | route entry at `tools.ts:63`; reads take no cursor |
| `B13` | cursor forwarding | caller's `cursor` is forwarded byte-for-byte and requests one page; omitting it sends no `cursor` key | `args.cursor === undefined ? {} : { cursor: args.cursor }` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:41` | `list_mcp_resources({ server: 'docs', cursor: 'page-2' })` sends `{ method: 'resources/list', cursor: 'page-2' }` | the server's `nextCursor` is passed through untouched; templates ternary at `tools.ts:51` |
| `B14` | blob redacted in model text | a string-valued `blob` at any depth renders as `[binary resource: N base64 characters; available to programmatic callers]`; the canonical `value` keeps the base64 | `if (key === 'blob' && typeof item === 'string')` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:18` | resource with `"blob": "AQIDBA=="` renders 8 base64 characters, not the bytes | replacer runs at every JSON depth; non-string `blob` values fall through to `B15` |
| `B15` | default render | every result is one text block `MCP server: <server>\n<JSON>`, with all non-blob fields verbatim (`uri`, `mimeType`, `text`, cursors) | `return item` | `vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:21` | text resource renders its `uri` and `text` unchanged | default path of the renderer; no size limit is imposed here |

Excluded: the schema pre-dispatch rejection for a missing `server` or `uri` is enforced by `@deepseek-ai/dsh-tools` from `tools.ts:16` and `tools.ts:59`, not decided in this unit (it is still surfaced to the caller as a failed tool call).

## Selection paths

```mermaid
flowchart TD
  E1(["register(server, provider)<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:82"])
  DUP{"if (data.has(name)) throw this.duplicateError(name)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:45"}
  FIRST{"const first = layer.servers.isEmpty()<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:90"}
  OWN{"if (scope !== undefined)<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:114"}
  LAST{"if (layer.servers.isEmpty())<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:101"}
  E2(["systemPrompt.assemble({ scope })<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:62"])
  INJ{"ctx.inject(['systemPrompt'], (inner) => {<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:61"}
  NAMES{"names.length === 0<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:68"}
  B01["B01 first provider installs tools"]
  B02["B02 later provider reuses tools"]
  B03["B03 duplicate server name"]
  B04["B04 last provider removed"]
  B05["B05 scoped registration"]
  B06["B06 system-prompt not mounted"]
  B07["B07 server-name list"]
  E1 --> DUP
  DUP -- "name present" --> B03
  DUP -- "name absent" --> FIRST
  FIRST -- "empty layer" --> B01
  FIRST -- "occupied layer" --> B02
  E1 -- "returned disposer" --> LAST
  LAST -- "last provider" --> B04
  B01 --> OWN
  OWN -- "scoped" --> B05
  OWN -- "no scope" --> B05
  E2 --> INJ
  INJ -- "mounted" --> NAMES
  INJ -- "absent" --> B06
  NAMES -- "no visible names" --> B07
  NAMES -- "names visible" --> B07
```

```mermaid
flowchart TD
  E3(["tool call: list_mcp_resources / list_mcp_resource_templates / read_mcp_resource<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:34"])
  RES{"if (!provider)<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:126"}
  READ{"name: 'read_mcp_resource'<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:55"}
  TPL{"name: 'list_mcp_resource_templates'<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:45"}
  LIST{"name: 'list_mcp_resources'<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:35"}
  CUR{"args.cursor === undefined ? {} : { cursor: args.cursor }<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:41"}
  E4(["renderResourceResult(server, value)<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:16"])
  BLOB{"if (key === 'blob' && typeof item === 'string')<br/>vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:18"}
  B08["B08 unknown server at dispatch"]
  B09["B09 resolved provider dispatches"]
  B10["B10 list route"]
  B11["B11 templates route"]
  B12["B12 read route"]
  B13["B13 cursor forwarding"]
  B14["B14 blob redacted in model text"]
  B15["B15 default render"]
  E3 --> RES
  RES -- "unavailable" --> B08
  RES -- "resolved" --> B09
  RES -- "resolved" --> READ
  READ -- "read" --> B12
  READ -- "not read" --> TPL
  TPL -- "templates" --> B11
  TPL -- "not templates" --> LIST
  LIST -- "list route" --> CUR
  CUR -- "cursor omitted" --> B10
  CUR -- "cursor supplied" --> B13
  E4 --> BLOB
  BLOB -- "string blob" --> B14
  BLOB -- "any other key" --> B15
```

## Invariants and traps

- Tool visibility is owned by the service (`this.registerTools(scope)` at `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:93`, disposal at `index.ts:101`), not by the provider that happened to register first; moving `disposeTools` onto that provider's own effect would delete tools still needed by a second server.
- Placement is decided by the context that calls `register`: `scopeOf(ctx)` at `vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:84`. Registering from a global context makes the server visible to every agent; there is no per-server opt-out.
- The prompt (`vendor/dsh-harness/packages/mcp/mcp-resources/src/index.ts:67`) and dispatch (`index.ts:125`) must read the same merged registry. Reading a different one advertises a server name that then fails as `unavailable in this agent's scope`.
- Schema `required: true` at `vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:16` and `tools.ts:59` is the only guard before dispatch. Removing it does not degrade gracefully: `args.server` becomes `undefined`, and the call fails as an unavailable server (`index.ts:126`) instead of naming the missing argument.
- All three tools declare `isConcurrencySafe: () => true` (`vendor/dsh-harness/packages/mcp/mcp-resources/src/tools.ts:39`, `tools.ts:49`, `tools.ts:62`), so one provider can receive concurrent requests. A provider that keeps per-request mutable state on itself breaks this promise; each request must settle independently (`index.ts:29`).
- The replacer runs at every JSON depth (`vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:17`), so any string field named `blob` — even one the server means as text — is withheld from the model.
- The renderer imposes no text-size limit (`vendor/dsh-harness/packages/mcp/mcp-resources/src/render.ts:23`); large text resources enter history whole.
- A configured server without the MCP `resources` capability still gets the tools and its name in the prompt; the MCP client returns empty lists, unsupported reads fail — not enforced here, owned by the client.

## Verify

```
pnpm vitest run packages/mcp/mcp-resources/tests/resources.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (`src/`, `tests/`, and locale JSON only, no nested package manifest).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/mcp/mcp-resources`
<!-- study:end -->
