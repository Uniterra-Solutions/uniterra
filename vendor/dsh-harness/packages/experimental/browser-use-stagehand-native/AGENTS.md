# @deepseek-ai/dsh-experimental-browser-use-stagehand-native

<!-- study:begin -->
## Scope

A Cordis function plugin that turns a profile-owned browser connection into six model tools (`stagehand_navigate`, `stagehand_tabs`, `stagehand_screenshot`, `stagehand_act`, `stagehand_observe`, `stagehand_extract`) and one system-prompt section. Callers get either a launched, Session-owned Chromium or an exclusively reserved external browser reached over CDP, plus Stagehand's native-model inference for `act`/`observe`/`extract`. The package owns the browser process, the temporary profile, the isolated Worker that holds the CDP connection, and the teardown order; it does not own the Session, the tool registry, or the model runtime.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin `apply` (named export, no default export) | `cordis.yml` entry `{'@deepseek-ai/dsh-experimental-browser-use-stagehand-native': {mode: launch, model: {modelName, apiKey}}}` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:81` |
| Six model tools `stagehand_<method>` | tool call, e.g. `stagehand_tabs {"action":"new","url":"https://example.com"}` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:172` |
| `tools/execute` waterfall listener | every tool execution in the Session; non-Stagehand names are filtered out | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:188` |
| Runtime effect registration / disposal | `ctx.effect(...)` body; dispose runs `resources.dispose()` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:95` |
| Worker subpath `@deepseek-ai/dsh-experimental-browser-use-stagehand-native/worker` | `new Worker(entry, { workerData: config, execArgv: [], env })` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:26` |
| Exported runtime seam `openNativeBrowser` | `NativeBrowserRuntime.execute(method, args, signal)` inside the Worker | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:93` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | attach without endpoint | plugin mount fails; no tools, no prompt section, no provider registration | `config.mode === 'attach' && !config.cdpEndpoint?.trim()` + `mode` default `'launch'` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:54`) | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:83` | `{mode: attach}` | `Error('Stagehand attach mode requires cdpEndpoint')`; whitespace-only endpoint takes this arm |
| `B02` | endpoint without attach mode | plugin mount fails with a mode-mismatch error | `config.mode === 'launch' && config.cdpEndpoint !== undefined` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:86` | `{mode: launch, cdpEndpoint: 'http://127.0.0.1:9222'}` | `Error('Stagehand cdpEndpoint requires attach mode')`; profile may not set endpoints per Session |
| `B03` | executable path on an attach mount | plugin mount fails; the external browser is never contacted | `config.mode === 'attach' && config.executablePath !== undefined` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:89` | `{mode: attach, cdpEndpoint: 'ws://127.0.0.1:9222/devtools/browser/x', executablePath: '/usr/bin/chromium'}` | `Error('Stagehand executablePath requires launch mode')`; default discovery is `computeSystemExecutablePath({ browser: Browser.CHROME, channel: ChromeReleaseChannel.STABLE })` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/launch.ts:26-27`) |
| `B04` | endpoint scheme rejected | plugin mount fails with a `ZodError`, not the plugin's own message | `/^(?:https?\|wss?):/u.test(value)` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:93` | `{mode: attach, cdpEndpoint: 'file:///tmp/devtools'}` | only checked on the attach path; `z.url()` alone would accept other schemes |
| `B05` | attached browser is exclusive | a second live Agent's Stagehand tool call fails with a reservation error until the first owner's runtime is disposed; the external browser is left running after dispose | `config.mode === 'attach'` + `exclusive` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:99`) | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:99` | two Sessions in one profile, both calling `stagehand_tabs` with `mode: attach` | `delegates to @deepseek-ai/dsh-experimental-browser-use-runtime` (`SessionResources.entry`, `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/index.ts:154-156` there); `cross: browser-use-runtime` owns the reservation and its error text |
| `B06` | launched Chromium owned per Session | a fresh Chromium starts on the Session's first tool call; dispose kills the process and removes `dsh-stagehand-chrome-*`; nothing is left for the next Session | `config.mode === 'launch'` + `mode` default `Schema.union(['launch', 'attach']).default('launch')` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:54`) | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:102` | `{mode: launch, headless: true, model: {…}}` then `stagehand_navigate {url}` | default `mode`; startup is lazy — no browser exists before the first tool call |
| `B07` | active tab is the default page | with no `pageId` the call acts on the browser's current active page; a `pageId` that matches no open tab throws instead | `pageId === undefined` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:159` | `stagehand_navigate {"url":"https://example.com"}` | default page selection for `navigate`/`screenshot`/`act`/`observe`/`extract`; miss → `Error('Stagehand browser tab is unavailable; list tabs to select a current pageId')` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:162`) |
| `B08` | tab action dispatch | `list` returns the tab list only; `new` opens `url` (or `about:blank`); `select` changes which page later calls target; `close` closes the tab; every action answers with all tabs and their `active` flag | `args.action === 'new'` (union arms `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:56-60`) | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:112` | `stagehand_tabs {"action":"select","pageId":"3"}` | `select`/`close` require `pageId` by schema (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:59`); `pageId` is opaque and invalidated by `close` |
| `B09` | screenshot is an image content block | result carries a `text` block plus a base64 `image/png` block instead of JSON text; the MCP adapter turns it into a durable attachment | `case 'screenshot':` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:120` | `stagehand_screenshot {"fullPage":true}` | `fullPage` defaults to `false` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:61`); downstream attachment admission is owned by `@deepseek-ai/dsh-mcp-client` |
| `B10` | failed act throws | a natural-language action the SDK reports as unsuccessful rejects the tool call with the SDK's message instead of returning a result | `!result.data.success` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:134` | `stagehand_act {"instruction":"Click a button that does not exist"}` | `Error(result.data.message)`; the successful arm returns the SDK result as JSON text (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:135`) |
| `B11` | extract with a JSON Schema | the SDK receives a parsed Zod schema via `z.fromJSONSchema` and returns structured data; without `schema` the result is the SDK's natural-language extraction | `args.schema === undefined` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:146` | `stagehand_extract {"instruction":"the heading","schema":{"type":"object"}}` | the schema is untrusted tool JSON; a JSON Schema the pinned Zod cannot represent fails the call |
| `B12` | non-Stagehand tool passes through | other tools' executions are unaffected: the listener calls `next()` and the other executor's result is returned | `!names.has(exec.name)` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:189` | any `read`/`bash` tool call in the same Session | default path of the listener |
| `B13` | exact live Agent required | the call is rejected with `Error('Stagehand browser tools require an exact live Agent')`; no browser work starts | `agent === undefined \|\| ctx.agents.get(agent.id) !== agent` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:191` | a tool result replayed for a Session whose Agent was replaced | also what `requireInitiator()` guards on the direct-call path (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:181`) |
| `B14` | cancelled call drops the SDK connection | the connection Worker is closed and forgotten, so the next tool call reconnects; an owned Chromium keeps running, an attached browser keeps its reservation | `operationSignal.aborted` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:122` | aborting `stagehand_act` mid-inference, then calling `stagehand_tabs` | the abort listener in `openBrowserWorker` closes on the same signal (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:75-76`); browser input already delivered is not rolled back |
| `B15` | cleanup failure decides reuse | dispose rejects with `AggregateError('Stagehand browser cleanup failed')` and the reservation is retained; when the connection failed to drain but an owned Chromium did close, the drain is forgiven and dispose succeeds | `connectionResult.status === 'rejected' && !(connectionResult.reason instanceof StagehandDrainError && chromium !== undefined && chromiumResult.status === 'fulfilled')` | `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:133` | `shutdownGraceMs: 50` with an SDK close that never settles, in `mode: launch` vs `mode: attach` | the drain timeout raises `StagehandDrainError` after `shutdownGraceMs` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:44-49`); the Worker is terminated either way (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:52`) |

Excluded, because no caller-visible decision: the `case 'navigate':` and `case 'observe':` arms have no inner predicate (they always return page facts or the observe list — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:103-108`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:137-142`); `default: return assertNever(method, 'Stagehand browser operation')` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:152`) is `unreachable` — the registry only creates tools for `Object.keys(browserInputs)` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:172`) and the Worker rejects unknown methods through `methodSchema.parse` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker.ts:19`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker.ts:34`); the Worker control messages `ready`/`close` (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker.ts:32-33`) are the drain handshake already covered by `B15`; per-argument Zod validation errors (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:104`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:110`) are the declared schema, not an independent decision; the redundant `signal.throwIfAborted()` calls before and after the Worker handshake (`vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:18`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:60`) only shorten an already-failing path.

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml mount: apply(ctx, config)<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:81"])
  P1{"config.mode === 'attach' && !config.cdpEndpoint?.trim()<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:83"}
  P2{"config.mode === 'launch' && config.cdpEndpoint !== undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:86"}
  P3{"config.mode === 'attach' && config.executablePath !== undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:89"}
  P4{"/^(?:https?|wss?):/u.test(value)<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:93"}
  P5{"config.mode === 'attach'<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:99"}
  B01["B01 mount rejected: attach needs endpoint"]
  B02["B02 mount rejected: endpoint without attach"]
  B03["B03 mount rejected: attach owns no executable"]
  B04["B04 mount rejected: endpoint scheme"]
  B05["B05 attached browser reserved exclusively"]
  B06["B06 launched Chromium owned per Session (default mode='launch')"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "no" --> B04
  P4 -- "yes" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> B06
```

```mermaid
flowchart TD
  E2(["tool call stagehand_<method>"])
  P6{"!names.has(exec.name)<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:189"}
  P7{"agent === undefined || ctx.agents.get(agent.id) !== agent<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:191"}
  D{"switch (method)<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:102"}
  PG{"pageId === undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:159"}
  PB{"!result.data.success<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:134"}
  PX{"args.schema === undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:146"}
  PC{"operationSignal.aborted<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:122"}
  E3(["runtime dispose: resources.dispose()"])
  P8{"connectionResult.status === 'rejected' && !(connectionResult.reason instanceof StagehandDrainError && chromium !== undefined && chromiumResult.status === 'fulfilled')<br/>vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:133"}
  B15["B15 cleanup failure decides reuse"]
  R5["dispose settles; reservation released"]
  B12["B12 non-Stagehand tool passes through"]
  B13["B13 exact live Agent required"]
  B08["B08 tab action dispatch"]
  B09["B09 screenshot is an image block"]
  B10["B10 failed act throws"]
  B11["B11 extract with a JSON Schema"]
  B07["B07 active tab is the default page"]
  R1["explicit pageId used"]
  R2["act returns SDK result text"]
  R3["natural-language extract"]
  R4["result returned to the model"]
  E2 --> P6
  P6 -- "yes" --> B12
  P6 -- "no" --> P7
  P7 -- "yes" --> B13
  P7 -- "no" --> D
  D -- "case 'tabs':" --> B08
  D -- "case 'screenshot':" --> B09
  D -- "case 'act':" --> PB
  D -- "case 'extract':" --> PX
  D -- "case 'navigate': / case 'observe':" --> PG
  D -- "after any stagehand_* call settles" --> PC
  PG -- "yes" --> B07
  PG -- "no" --> R1
  PB -- "yes" --> B10
  PB -- "no" --> R2
  PX -- "yes" --> R3
  PX -- "no" --> B11
  PC -- "yes" --> B14["B14 cancelled call drops the SDK connection"]
  PC -- "no" --> R4
  E3 --> P8
  P8 -- "yes" --> B15
  P8 -- "no" --> R5
```

## Invariants and traps

- The browser-use provider reservation outlives the runtime: it is registered with `yield ctx.browserUse.register(...)` and released only by `resources.dispose()`; `apply` yields both `resources.dispose()` and the inner tools plugin's disposer in that order — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:96`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:152-158`.
- No browser exists until the first tool call: `SessionResources.open` is the only place that calls `launchChromium`/`openBrowserWorker`, so a mount that only registers tools never starts a process — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:100-108`.
- The Operation signal is a replaced sentinel, not a fresh signal: outside a `tools/execute` window `resource.operationSignal` is an already-aborted `AbortSignal`, so a direct `native.execute(...)` on the resource throws before touching the browser — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:143`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:197-202`.
- The Worker receives no ambient environment except `TSX_TSCONFIG_PATH`; host proxy settings and credential-shaped variables must not leak into the CDP connection — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:21-22`.
- Owned Chromium must be killed and awaited before its profile directory is removed; `closed` resolves on the child's `close` event, never on `exit`, because a failed spawn emits `error` + `close` without `exit` — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/launch.ts:51-52`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/launch.ts:32-36`.
- `operationTimeoutMs` is capped at `2 ** 31 - 1 - 10_000` because Stagehand adds ten seconds to the action RPC timeout before arming its own timer; raising the cap makes the SDK timer overflow — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:58-59`.
- Worker shutdown is idempotent through memoized `closing`/`termination` promises; a second `close()` reuses the first, and every request still posts over a fresh `MessageChannel` — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-client.ts:32-38`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/worker-rpc.ts:29`.
- Session replay restores conversation data, not browser state; the guidance tells the model to re-inspect pages after resume, and nothing enforces it — not enforced, stated at `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/index.ts:71`.
- Zod is pinned to `4.6.6` because extraction passes a Zod schema into the Stagehand SDK; upgrading Zod alone changes what `z.fromJSONSchema` accepts — `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/package.json:52`, `vendor/dsh-harness/packages/experimental/browser-use-stagehand-native/src/native.ts:148`.

## Verify

```sh
pnpm exec vitest run packages/experimental/browser-use-stagehand-native/tests
# opt-in installed-Chromium (and optionally real native model) smoke:
pnpm run build
env -u NODE_USE_ENV_PROXY DSH_STAGEHAND_E2E=1 DSH_BROWSER_EXECUTABLE=/path/to/chromium \
  pnpm exec vitest run --config vitest.e2e.config.ts \
  packages/experimental/browser-use-stagehand-native/tests/native.e2e.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. (`SessionResources`, which owns lazy acquisition, the exclusive reservation, and disposal semantics used by `B05`, lives in the sibling package `vendor/dsh-harness/packages/experimental/browser-use-runtime/`, not below this directory.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/browser-use-stagehand-native`
<!-- study:end -->
