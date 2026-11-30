# browser-use-runtime

<!-- study:begin -->
## Scope

This experimental library gives browser providers two things per live Agent activation: one provider-owned browser (or MCP stdio client) acquired lazily at most once, with every operation on it serialized, and a quiescent teardown that closes the resource before waiting for its operations. Callers get a resource handle plus cancellation/failure semantics: a caller abort stops that caller's wait without killing Session-owned acquisition, an exclusive attachment blocks a second live Agent's browser tools instead of hanging it, and disposal either resolves after every close or rejects with an `AggregateError` while retaining ownership. The MCP half mounts a provider-named client on `agent/created`, rejects cross-Session tool calls, and removes the provider's prompt section for blocked activations.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `SessionResources` class (package root export) | `new SessionResources(ctx, { label, exclusive, open })`, then `available` / `get` / `run` / `dispose` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:60` |
| `BrowserMcpConfig` schema (`@deepseek-ai/dsh-experimental-browser-use-runtime/mcp`) | config parse: `mode` = `'launch'` or `'attach'` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:42` |
| `validateBrowserMcpConfig(config)` | `validateBrowserMcpConfig(config)` after schema parse | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:60` |
| `mountSessionMcp(ctx, options)` | `mountSessionMcp(ctx, { name, exclusive, command, args, env?, toolCallTimeoutMs? })` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:102` |
| events registered by `mountSessionMcp` | `agent/created`, `tools/execute`, `tools/change`, `system-prompt/assemble` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:181` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | owner not live | `available()` returns `false`; the activation is recorded `blocked`, so no browser is acquired and its browser tools are denied | `this.ctx.get('agents')?.get(agent.id) === agent` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:79` | a resumed Session whose previous Agent was disposed — the new `Agent` object is a different owner | same return also requires `this.disposing === undefined && !this.disposedOwners.has(agent)` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:78`); `get`/`run` for that owner throw `Session is not a live browser owner` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:149`) |
| `B02` | exclusive attachment reserved | `available()` returns `false` → activation `blocked`; a direct `get`/`run` throws `attached browser is already reserved by another Session` | `this.options.exclusive && this.entries.size > 0` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:154` | `mode: 'attach'` with a second live Agent | the availability conjunct is `(this.entries.has(agent) \|\| !this.options.exclusive \|\| this.entries.size === 0)` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:80`); an owning Agent is always admitted; `exclusive` is provider-supplied (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:78`) |
| `B03` | available (default) | returns `true` and reserves nothing; the first `get`/`run` acquires lazily | none of the above — every conjunct of `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:78`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:80` holds | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:80` | fresh live Agent with `exclusive: false` | default path of the class; `available()` never acquires and never throws |
| `B04` | canceled acquisition wait | rejects with the signal's `Error` reason, or `browser operation canceled` when the reason is not an `Error`; the Session's acquisition keeps running for later callers | `signal === undefined ? entry.ready : awaitOperation(entry.ready, signal)` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:92` | the turn is canceled while a cold browser launch is in flight | cross: caller-owned `AbortSignal`; the signal is re-checked after acquisition (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:93`) and a closed entry rejects (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:94`) |
| `B05` | unbounded wait (default) | `get` resolves with the resource after acquisition with no cancellation path | `signal === undefined` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:92` | provider calls `get(agent)` with no signal | default of `get`; callers that omit the signal cannot be interrupted |
| `B06` | pre-aborted run | `run` rejects immediately; no entry is created, so nothing is queued and acquisition is not started | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:108` | a canceled turn dispatches a browser tool with an already-aborted signal | `entry()` is called after the check (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:109`), so the reservation set is untouched |
| `B07` | serialized execution (default) | the operation starts only after earlier operations for the same Agent settle, runs under `AbortSignal.any([signal, entry.controller.signal])`, and other Agents proceed independently | `entry.tail.then(async () => {` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:121` | two browser tool calls in one turn — second waits for the first | default path of `run`; `entry.tail = task.then(() => {}, () => {})` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:130`) tracks settlement even when the caller drops the error; abort re-checked at `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:122`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:124`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:126` |
| `B08` | failed cleanup | `dispose()` rejects with `AggregateError`; the failed entry keeps its slot so an exclusive attachment stays reserved; when every close succeeds `dispose()` resolves and entries are dropped | `errors.length > 0` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:143` | browser process already gone, `close()` rejects | `entries.delete` runs only after a successful close (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:194`); `closing` and `disposing` are memoised (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:186`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:140`) |
| `B09` | launch mode skips endpoint checks (default) | returns `void`; neither URL parsing nor protocol validation runs | `config.mode !== 'attach'` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:61` | `{ mode: 'launch', headless: true }` | default of the validator; the launch arm allows an omitted `headless` defaulting to `true` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:45`) |
| `B10` | invalid attach endpoint | throws `browser endpoint must be a valid HTTP(S) or WS(S) URL without whitespace`; a valid `http:`/`https:`/`ws:`/`wss:` URL without whitespace returns `void` | `!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol) \|\| /\s/u.test(config.endpoint)` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:68` | `endpoint: 'ftp://127.0.0.1:9222'` | unparseable strings throw earlier at `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:66`; schema also requires `mode` const and a matching endpoint pattern (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:50`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:51`) |
| `B11` | no working-directory provider | `mountSessionMcp` throws synchronously, before registering the browser provider or wiring any event | `workingDirectory === undefined` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:104` | host context without the `workingDirectory` service | provider registration begins only later (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:129`) |
| `B12` | blocked activation | Agent creation completes without an MCP client: its browser tools are denied via a scope mask and the `mcp:<name>` prompt section is removed; other turns continue | `resources.available(agent) ? 'ready' : 'blocked'` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:182` | second live Agent while an `exclusive: true` attachment is held | mask created at `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:120`, denied on `tools/change` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:121`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:195`); prompt filter at `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:217`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:218`; not retried for that activation |
| `B13` | ready activation (default) | `agent/created` awaits one MCP stdio client and its tool discovery before creation completes; a startup failure or cancellation rejects creation and rolls it back | none of the above — `state.status` is `'ready'` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:182`) | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:192` | first live Agent under launch mode | default of `mountSessionMcp`; `failOnStartupError: true`, `reconnect: { enabled: false }` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:156`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:157`), so a dead server fails creation rather than retrying |
| `B14` | non-browser tool pass-through (default) | `next()` runs the tool unchanged: no ownership check, no queue, no signal swap | `!exec.name.startsWith(toolPrefix) && !ownResource` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:200` | `bash`, or a tool of another MCP server | default of `tools/execute`; `ownResource` matches `list_mcp_resources`/`read_mcp_resource` with `arguments.server === name` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:108`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:197`) |
| `B15` | foreign or blocked Session | throws `<name>: browser tool belongs to another Session`; a blocked activation cannot call the tool even though the schema was discovered | `agent === undefined \|\| clients.get(agent)?.status !== 'ready'` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:202` | Agent A's browser tool dispatched with Agent B as `exec.agent` | inside `open`, the scoped handler re-checks identity and passes through only when both lookups resolve to the same implementation (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:142`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:143`); a permitted call then swaps `exec.signal` for the combined signal (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:207`) |

Excluded because not caller-observable: the `refreshingMasks` re-entrancy guard (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:113`), the `inherited.length === 0` skip (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:119`), the cleanup-failure `logger.warn` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:117`), and `void entry.ready.catch(() => {})` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:180`), which only prevents an unhandled rejection.

## Selection paths

```mermaid
flowchart TD
  E1(["new SessionResources(ctx, options)"]) --> A1{"this.ctx.get('agents')?.get(agent.id) === agent<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:79"}
  A1 -- "false" --> B01["B01 owner not live"]
  A1 -- "true" --> A2{"this.options.exclusive && this.entries.size > 0<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:154"}
  A2 -- "true, other owner" --> B02["B02 exclusive attachment reserved"]
  A2 -- "false" --> B03["B03 available (default)"]
  E2(["get(agent, signal)"]) --> G1{"signal === undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:92"}
  G1 -- "false" --> B04["B04 canceled acquisition wait"]
  G1 -- "true" --> B05["B05 unbounded wait (default)"]
  E3(["run(agent, signal, operation)"]) --> R1{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:108"}
  R1 -- "throws" --> B06["B06 pre-aborted run"]
  R1 -- "passes" --> B07["B07 serialized execution (default)"]
  E4(["dispose()"]) --> D1{"errors.length > 0<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:143"}
  D1 -- "yes" --> B08["B08 failed cleanup"]
  D1 -- "no, every close resolved" --> B08
  E5(["validateBrowserMcpConfig(config)"]) --> V1{"config.mode !== 'attach'<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:61"}
  V1 -- "true" --> B09["B09 launch mode skips endpoint checks (default)"]
  V1 -- "false" --> V2{"!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol)<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:68"}
  V2 -- "true (or whitespace)" --> B10["B10 invalid attach endpoint"]
  V2 -- "false" --> B10
  E6(["mountSessionMcp(ctx, options)"]) --> N1{"workingDirectory === undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:104"}
  N1 -- "true" --> B11["B11 no working-directory provider"]
  N1 -- "false" --> N2{"resources.available(agent) ? 'ready' : 'blocked'<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:182"}
  N2 -- "blocked" --> B12["B12 blocked activation"]
  N2 -- "ready" --> B13["B13 ready activation (default)"]
  E7(["tools/execute"]) --> X1{"!exec.name.startsWith(toolPrefix) && !ownResource<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:200"}
  X1 -- "true" --> B14["B14 non-browser tool pass-through (default)"]
  X1 -- "false" --> X2{"clients.get(agent)?.status !== 'ready'<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:202"}
  X2 -- "true" --> B15["B15 foreign or blocked Session"]
  X2 -- "false" --> B07
```

## Invariants and traps

- Ownership is keyed by the exact live `Agent` object, never by durable Session id; a resumed Session gets a new `Agent` and cannot inherit the previous browser — `this.ctx.get('agents')?.get(agent.id) === agent` at `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:79`.
- Acquisition is single-flight per Agent: one `ready` promise and one `tail` per entry, shared by every concurrent `get`/`run` — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:169` and `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:181`.
- A failed acquisition deletes the entry, so the same live owner may retry without duplicating cleanup; `open` owns rollback of partial acquisition — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:174`.
- `closeEntry` aborts the entry controller first, then closes the resource, then awaits `entry.tail`; that order is what lets connection teardown interrupt upstream calls with no abort support — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:187`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:192`.
- `entries.delete` runs only after a successful close, so a failed close retains the entry and exclusive ownership — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:194`.
- `dispose()` memoises one promise (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:140`) and closes every entry concurrently via `Promise.allSettled` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:141`) before awaiting owner cleanups (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:144`).
- A `disposed`-kind abort starts `closeEntry` before `AgentHandle` waits for idle — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:112`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:118`; cross: `@deepseek-ai/dsh-agent` owns the idle ordering.
- A blocked activation's browser tools are *denied*, not unregistered (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:121`), and its `mcp:<name>` prompt section is filtered out (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:218`); releasing the attachment does not retry that activation.
- `exec.signal` is swapped for the combined signal for the duration of `next()` and restored in `finally` — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:207`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:211`; downstream tools observe the merged abort, the caller's `exec` object is left unchanged.
- The mounting provider keeps its `browserUse.register` until resource disposal finishes — `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:129`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:175`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:178`.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/experimental/browser-use-runtime/tests/resources.spec.ts packages/experimental/browser-use-runtime/tests/agent-disposal.spec.ts packages/experimental/browser-use-runtime/tests/mcp.spec.ts
pnpm run build:native-system && pnpm exec vitest run packages/experimental/browser-use-runtime/tests
```

## Nested package roots

None — this directory is a leaf; `tests/` holds fixtures, not an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/browser-use-runtime`
<!-- study:end -->
