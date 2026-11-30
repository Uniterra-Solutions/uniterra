# @deepseek-ai/dsh-mcp-client

<!-- study:begin -->
## Scope

One plugin instance bridges one external MCP server into the harness: it spawns or dials the server, registers that
server's tools on `ctx.tools` under the deterministic names `mcp__<serverName>__<rawName>`, projects their results
into the model's content vocabulary (text blocks, durable image attachments), contributes the server's instructions
and resources to the prompt/resource services when those are mounted, and supervises reconnection with a bounded
per-outage attempt budget. Callers get three things: model-callable tools that appear at plugin activation, a
readable connection status handle per Fiber (`connect` / `connected` / `reconnecting` / `waiting-credentials` /
`failed` / `closed`), and a side-effect-free `probeServer` for "test this server" surfaces that registers nothing and
reserves no name.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | one `cordis.yml` entry per server: `name: '@deepseek-ai/dsh-mcp-client'` with `config.serverName` + `config.transport` | `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:203` |
| `probeServer(ctx, config, options?)` | `probeServer(ctx, cfg, { timeoutMs: 10_000 })`; expected failures return `{ ok: false, stage }` instead of throwing | `vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:61` |
| `createMcpToolDefinition(ctx, options)` | `ctx.tools.register(createMcpToolDefinition(ctx, { name, rawName, description, inputSchema, call }))` | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:251` |
| `publicToolName(serverName, rawName)` | `publicToolName('github', 'create_issue')` | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:91` |
| `assertTemplateSyntax(value, where)` | called by a config-writing manager before it stores a transport string | `vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:40` |
| `connectionStatusOf(fiber)` | `connectionStatusOf(fiber)?.current()` for a status UI | `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:67` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | stdio transport | a child process is spawned with the scrubbed parent env plus configured `env`; the server's tools arrive over its stdio | `case 'stdio':` (`vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:33`); discriminator required as `z.const('stdio')` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:163`) | `vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:33` | `{ serverName: 'github', transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] }` | default arm of the transport switch; env scrub is `{ ...scrubbedParentEnv(), ...extra }` (`vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:22`) |
| `B02` | Streamable HTTP transport | one HTTP(S) endpoint is dialled with the configured `headers` on every request; no local process | `case 'streamable-http':` (`vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:40`); discriminator required as `z.const('streamable-http')` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:178`) | `vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:40` | `{ serverName: 'web', transport: 'streamable-http', url: 'http://localhost:3000/mcp', headers: { Authorization: 'Bearer …' } }` | `headers` ride `requestInit` (`vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:43`); URL is parsed, so a malformed `url` throws at connect |
| `B03` | connected and published | `ctx.tools` holds one `mcp__<serverName>__*` name per listed tool, status becomes `{ state: 'connected', toolCount, connectedAt }`, and `apply` resolves | `readiness.resolve({})` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:328`); status publish at `vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:327` | `vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:328` | a server listing one tool `create_issue` → registry gains `mcp__github__create_issue`, status `{ state: 'connected', toolCount: 1 }` | default path for `apply`; reached only after connect + first `syncTools`; a later `tools/list_changed` re-syncs and republishes the same state (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:300`) |
| `B04` | serverName already reserved | plugin load throws `serverName "…" is already in use by another mcp-client instance`; no tools, no connection | `if (names.has(config.serverName))` | `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:219` | two `cordis.yml` entries both `serverName: github` in one registration scope | reservation is scope-local, `scopeOf(ctx) ?? ctx.root` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:213`), so another Agent may reuse the name; pattern is `[A-Za-z0-9_-]{1,32}` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:52`) |
| `B05` | startup failure fatal only when configured | `failOnStartupError: true` → activation rejects with the startup error as `cause`; default `false` → `apply` resolves, the failure is logged and the supervisor keeps retrying or waits for credentials | `if (outcome.error !== undefined && config.failOnStartupError)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:260`), default `failOnStartupError: z.boolean().default(false)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:173`) | `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:260` | `failOnStartupError: true` with `command: 'no-such-binary'` → the whole plugin activation fails, Cordis rolls it back | `apply` blocks on `const outcome = await connection.ready` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:259`); a non-fatal failure still leaves zero tools registered until a retry succeeds |
| `B06` | server advertises no tools capability | zero tools registered; no `tools/list` request is issued; status still reaches `connected` with `toolCount: 0` | `client.getServerCapabilities()?.tools === undefined` | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:135` | an MCP server whose `initialize` result omits `capabilities.tools` | the present branch lists with `cacheMode: 'refresh'` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:137`), so a stale cache cannot resurrect removed tools |
| `B07` | duplicate public name in one listing | the whole sync rejects and the previously registered generation stays live, so the model keeps the old tool set | `if (definitions.has(publicName))` | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:140` | a server lists `a.b` and `a_b` under one `serverName` → both normalize to `mcp__s__a_b` | throws a plain `Error` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:141`), not `McpToolRegistrationError`, so the supervisor logs and keeps the connection; the fetch phase precedes any dispose (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:173`) |
| `B08` | public-name normalization | clean names are returned as `mcp__<serverName>__<rawName>`; names needing character replacement or >64 chars get a `<prefix>_<12-hex sha256>` form | `if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized` | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:94` | `publicToolName('github', 'create_issue')` → unchanged; `publicToolName('s', 'a.b')` → `mcp__s__a_b_<12 hex>` | hash input is `${serverName}\0${rawName}` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:95`) so distinct identities never collapse; clean limit is 64 chars (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:58`) |
| `B09` | MCP `isError` result | the model-visible call fails with the joined text content instead of returning a value | `if (result.isError === true)` | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:323` | a tool returns `{ isError: true, content: [{ type: 'text', text: 'no such repo' }] }` → tool call errors with `no such repo` | default is the successful `{ content, structuredContent? }` value rendered as one text block (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:287`); with `expandTemplates` the failure text is re-wrapped through `redact` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:159`) |
| `B10` | image result admitted or refused | model sees `{ type: 'image', attachment }` blocks for an image-capable route, otherwise one text placeholder per image; the canonical raw value is unchanged for programmatic callers | `if (info.inputModalities === undefined \|\| !info.inputModalities.includes('image'))`; gate `if (containsImage(content))` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:333`) | `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:394` | a screenshot tool returning `image/png` called by a text-only model → `[image unavailable: image/png; model "x" does not declare image input; raw image data remains available to programmatic callers]` | admission needs `attachments` + `llm` services and a resolvable route (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:379`); a bad media type, non-canonical base64, or store refusal projects the same placeholder form (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:431`, `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:457`) |
| `B11` | reconnect disabled | status becomes terminal `{ state: 'failed', reason: 'reconnect-disabled', lastError }`, no retry is scheduled, and the tools stay unregistered | `if (!policy.enabled)` | `vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:200` | `reconnect: { enabled: false }` and the server process is killed → status `failed`, message says reload or restart the Host | default `enabled: true` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:48`); the `connectedAt === undefined` arm of the message means no tools were ever registered |
| `B12` | attempt budget exhausted | tools are unregistered, status becomes `{ state: 'failed', reason: 'gave-up' }`, retries stop for the rest of the instance's life | `if (failedAttempts > policy.maxAttempts)` | `vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:210` | `reconnect: { maxAttempts: 2 }` with a crash-looping server → two retries, then `gave-up` and an empty tool set | default `maxAttempts: 10` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:51`); uptime ≥ `maxDelayMs` resets the counter (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:208`), so only a crash loop exhausts it |
| `B13` | probe truncated | `probeServer` returns `{ ok: true, toolNames, truncated: true }` and stops at the cap instead of hanging; a failure returns `{ ok: false, stage, message, durationMs }` | `toolNames.length >= spec.maxToolNames` | `vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:88` | `probeServer(ctx, cfg, { maxToolNames: 2 })` against a 3-tool server → `truncated: true`, two names | default `maxToolNames: 512` (`vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:41`), `timeoutMs: 10_000` (`vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:35`); the page cap also ends as truncation (`vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:93`); nothing registers and no `serverName` is reserved |
| `B14` | malformed template token | `assertTemplateSyntax` throws naming the offending occurrence, so the manager refuses to store that config | `if (!TOKEN_EXACT.test(occurrence[0]))` | `vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:45` | `args: ['--token=${x${credential:A}}']` → throws `mcp-client(github): "${x${credential:A}}" is not a template token — use ${credential:REF}` | anchored equality is deliberate, containment is not enough (`vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:43`); default: every `${…}` occurrence is a token → returns silently |
| `B15` | status cell created or reused | the first registration starts a cell at `{ state: 'connecting', attempt: 0 }`; reloading the same Fiber reuses it, so observers and `connectionStatusOf` keep the last status and cleanup result | `if (cell === undefined)` | `vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:119` | an HMR reload of one mcp-client instance: the status UI keeps its previous `connected` value instead of dropping to unknown | `connectionStatusOf` returns `undefined` before any instance registers on that Fiber (`vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:132`); final disposal calls `detach()` (listeners only), leaving the value readable (`vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:51`) |

Excluded, because the caller observes the same outcome through a row above or sees nothing at all:
`if (taskRequired)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:305`, refusal is a tool failure like `B09`); the registration-conflict
rollback `} catch (error) {` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:179`, reaches the model as an empty tool set plus the `B03`/`B11`
supervisor path); `if (!eligible()) return previous` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:172`, the previous generation is unchanged,
so nothing observable moves); `if (error instanceof MissingTemplateValue)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:336`,
only a status value); `if (Buffer.byteLength(instructions) > maxInstructionBytes)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:319`,
surfaces as the startup failure of `B05`); `if (connectedAt !== undefined && Date.now() - connectedAt >=
policy.maxDelayMs)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:208`, internal budget reset, folded into `B12`); `const listable =
generation.getServerCapabilities()?.resources !== undefined` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:361`, an unadvertised
capability returns the same empty page the SDK would); `if (this.refs.size > 0 && ctx.get('credentials') ===
undefined)` (`vendor/dsh-harness/packages/mcp/mcp-client/src/credentials.ts:23`, a load-time throw of the same shape as `B04`); `if (typeof (returned as
PromiseLike<unknown> || undefined)?.then === 'function')` (`vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:97`, listener containment, logging
only).

## Selection paths

```mermaid
flowchart TD
  A(["apply(ctx, config)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:203"]) --> T1{"case 'stdio':<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:33"}
  T1 -- "yes" --> B01["B01 stdio transport"]
  T1 -- "no" --> T2{"case 'streamable-http':<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/transport.ts:40"}
  T2 -- "yes" --> B02["B02 Streamable HTTP transport"]
  T2 -- "no" --> N1{"if (names.has(config.serverName))<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:219"}
  N1 -- "yes" --> B04["B04 serverName already reserved"]
  N1 -- "no" --> N2{"if (outcome.error !== undefined && config.failOnStartupError)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:260"}
  N2 -- "yes" --> B05["B05 startup failure fatal only when configured"]
  N2 -- "no" --> N3{"client.getServerCapabilities()?.tools === undefined<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:135"}
  N3 -- "yes" --> B06["B06 no tools capability"]
  N3 -- "no" --> N4{"if (definitions.has(publicName))<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:140"}
  N4 -- "yes" --> B07["B07 duplicate public name"]
  N4 -- "no" --> N5{"if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:94"}
  N5 -- "returns here" --> B08["B08 public-name normalization"]
  N5 -- "continues" --> N6{"readiness.resolve({})<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:328"}
  N6 -- "success" --> B03["B03 connected and published"]
  N6 -- "connection lost or failed" --> M1{"if (!policy.enabled)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:200"}
  M1 -- "yes" --> B11["B11 reconnect disabled"]
  M1 -- "no" --> M2{"if (failedAttempts > policy.maxAttempts)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:210"}
  M2 -- "yes" --> B12["B12 attempt budget exhausted"]
  M2 -- "no" --> X1["status.reconnecting with nextRetryAtMs, retry scheduled"]
  K1(["createMcpToolDefinition(...).execute<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:304"]) --> K2{"if (result.isError === true)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:323"}
  K2 -- "yes" --> B09["B09 MCP isError result"]
  K2 -- "no" --> K3{"if (containsImage(content))<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:333"}
  K3 -- "no" --> X2["canonical value, text-only projection"]
  K3 -- "yes" --> K4{"if (info.inputModalities === undefined || !info.inputModalities.includes('image'))<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:394"}
  K4 -- "refused" --> B10["B10 image result admitted or refused"]
  K4 -- "admitted" --> B10
  P1(["probeServer(ctx, config, options)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:61"]) --> L1{"toolNames.length >= spec.maxToolNames<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/probe.ts:88"}
  L1 -- "yes" --> B13["B13 probe truncated"]
  L1 -- "no" --> X3["ok: true, truncated: false"]
  S1(["assertTemplateSyntax(value, where)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:40"]) --> Q1{"if (!TOKEN_EXACT.test(occurrence[0]))<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:45"}
  Q1 -- "throws" --> B14["B14 malformed template token"]
  Q1 -- "passes" --> X4["accepted, manager may store the config"]
  R1(["connectionStatusOf(fiber)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:67"]) --> W1{"if (cell === undefined)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:119"}
  W1 -- "new Fiber" --> B15["B15 status cell created or reused"]
  W1 -- "reload" --> B15
```

## Invariants and traps

- `apply` must stay `async` for its own sake: Cordis treats a prototype-bearing ordinary function as a constructor and discards the returned promise, so a non-`async` rewrite silently stops startup from being awaited — enforced by the `async` keyword plus its comment at `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:197` and `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:203`.
- The raw tool name never leaves through the public name: `callTool` sends `tool.name` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:155`) while `ctx.tools.register` gets the derived public name (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:177`). Parsing `mcp__<server>__<raw>` back to recover `raw` is always wrong — normalization is lossy (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:96`).
- Tool sync is serialized on one promise chain (`syncChain`, `vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:182`): a second `tools/list_changed` cannot interleave dispose and register, so do not call `syncTools` outside `enqueueSync`.
- Cleanup is recorded even when transport closure times out: `closeConfirmed: false` with a `cleanupError` is a valid result (`vendor/dsh-harness/packages/mcp/mcp-client/src/generation.ts:110`), and a later instance on the same Fiber refuses to start until the Host restarts (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:238`) — that failure state is `failed`/`unclosed-generation` (`vendor/dsh-harness/packages/mcp/mcp-client/src/types.ts:55`).
- Secret redaction exists only under `expandTemplates: true`: `redact` is passed to the bridge only in that mode (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:190`) and `diagnostic` returns the raw `describeError` otherwise (`vendor/dsh-harness/packages/mcp/mcp-client/src/credentials.ts:45`). Values in `command`/`args`/`env`/`url`/`headers` are not resolved at all when the flag is off, so they also cannot be redacted.
- Every upstream result is validated against the MCP schema before projection (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:313`); a malformed server payload becomes a tool error, not a partial model-visible value. Non-object model arguments are replaced with `{}` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:312`) so the server produces its own missing-parameter error.
- Registration rollback is all-or-nothing per generation: the fetch phase builds every definition without touching the registry (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:133`), the previous disposers only run after `eligible()` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:173`), and a registry conflict disposes the partial set and throws `McpToolRegistrationError` (`vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:185`).
- Status observers are contained — a throwing or rejecting `onChange` callback is caught and logged, never wedging a transition (`vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:97`). The cell itself is per Fiber and survives reload (`vendor/dsh-harness/packages/mcp/mcp-client/src/status.ts:109`), so a status reader must not assume a fresh `connecting`.
- Function-scoped name reservation: `activeServerNames` is a `WeakMap` keyed by `scopeOf(ctx) ?? ctx.root` (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:213`). Replacing it with a module-global `Set<string>` would break agent-scoped servers that legitimately share a `serverName`.
- Deadline timers are `unref`'d (`vendor/dsh-harness/packages/mcp/mcp-client/src/deadline.ts:19`), so a hung startup or probe never keeps the process alive; the deadline rejects the caller but does not cancel the tracked work — `McpGeneration.run` keeps the task in `pending` until settlement (`vendor/dsh-harness/packages/mcp/mcp-client/src/generation.ts:69`).
- `client.onclose` only reports a loss when `record.connectedAt !== undefined` (`vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:292`); a transport that closes during negotiation fails the attempt through the catch path instead, so a close handler cannot double-schedule a reconnect.

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/mcp/mcp-client/tests/tool-definition.spec.ts
pnpm exec vitest run packages/mcp/mcp-client/tests
pnpm run typecheck
```

The package's suites under `tests/` include `mcp-client.spec.ts`, `reconnect.spec.ts`, `status.spec.ts`,
`probe.spec.ts`, `credentials.spec.ts`, `generation.spec.ts`, `server-context.spec.ts`, `protocol.spec.ts`; they
need no network. `tests/mcp-client.e2e.ts` launches real servers (`@modelcontextprotocol/server-everything`,
`server-filesystem`) and is the expensive check; treat it as opt-in.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/fixtures/` holds helper servers, not a
package root, and the peer units that consume this one (`packages/mcp/mcp-resources`, a manager package composing
`mcp-client` instances) live outside this unit and own their own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/mcp/mcp-client`
<!-- study:end -->
