# computer-use-cua-driver-native

<!-- study:begin -->
## Scope

Mounting this package reserves the single computer-use provider slot for `cua-driver-native`, loads the pinned `@trycua/cua-driver` npm SDK into the host process, and republishes the SDK's own JSON catalog as model-facing tools named `cua_driver_native__<upstream>`. Callers get: one exclusive provider name, the discovered tool schemas (with upstream descriptions and input/output schemas), a fixed computer-use guidance section in the system prompt, and tool results projected through the shared MCP result adapter (text, structured content, durable screenshot attachments, upstream refusals as tool errors). The package has no configuration fields; mounting it is the whole interface. Native input reaches the real desktop and is not rolled back by cancellation.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `ctx.plugin(NativeProvider)`, or a `cordis.yml` entry naming `@deepseek-ai/dsh-experimental-computer-use-cua-driver-native` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:50` |
| Model tools `cua_driver_native__<upstream>` | a tool call named `cua_driver_native__click` (any discovered upstream name) | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:97` |
| System prompt section `computer-use:cua-driver-native` | every model request while the provider is mounted | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:132` |
| `tools/execute` waterfall | every tool execution in the host, owned or not | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:119` |
| Dependency fiber restart | a Loader/HMR restart of the `tools` or `systemPrompt` fiber | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:73` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | provider slot occupied | plugin promise rejects with `computer use provider "..." is already registered`; no native import, no `CuaDriver.create`, no tools, and the existing `computerUse.providerName` is untouched | `yield ctx.computerUse.register(ComputerUseProviderName('cua-driver-native'))` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:60` | another provider registered first, then `ctx.plugin(NativeProvider)` | cross: `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:36` throws; rejects before the driver exists (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:57`) |
| `B02` | default mount | activation resolves: `computerUse.providerName` is `cua-driver-native`, every catalog tool appears in `tools.schemas()` with its upstream description, and the guidance section is mounted | `inner.tools.register(definition)` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:117` | empty provider entry in `cordis.yml` with no other computer-use provider | default; reachable only when `B01`, `B03`–`B06` do not fire |
| `B03` | native constructor failure | plugin promise rejects with the SDK's error; `providerName` stays undefined, `tools.schemas()` stays empty, and neither `shutdown()` nor `uniffiDestroy()` runs because `driver` was never assigned | `const activeDriver = driver = CuaDriver.create(undefined) as NativeDriver` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:92` | `CuaDriver.create` throws `native library initialization failed` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:65`) | the only failure path without a native teardown |
| `B04` | invalid catalog | plugin promise rejects (JSON or zod error); tools stay empty; the driver was already created, so `shutdown()` and `uniffiDestroy()` each run once | `const catalog = ToolCatalog.parse(JSON.parse(await activeDriver.listToolsJson({ signal: lifetime.signal })))` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:93` | `listToolsJson()` returns `'{'`, `'{}'`, or a tool object without `inputSchema` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:79`) | catalog envelope is `{ tools: [...] }`, `name`/`inputSchema` required |
| `B05` | illegal function name | rejects with `Cua Driver tool "..." exceeds the supported function-name format`; that tool and every later one are absent from `tools.schemas()` | `if (!TOOL_NAME.test(publicName)) {` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:98` | upstream name `'x'.repeat(70)` pushed through the `cua_driver_native__` prefix | limit is the protocol constant `TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/u` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:35`), not configurable |
| `B06` | duplicate upstream name | rejects with `Cua Driver listed tool "..." more than once`; no partially registered catalog survives | `if (names.has(publicName)) throw new Error(`Cua Driver listed tool "${tool.name}" more than once`)` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:101` | catalog lists `get_window_state` twice (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:82`) | the duplicate check runs before `inner.tools.register`, so registration is all-or-nothing |
| `B07` | absent description | the tool still registers, with `description: ''` in its schema | `description: tool.description ?? '',` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:106` | upstream tool `{ name: 'check_permissions', inputSchema: {...} }` with no description (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:73`) | removal of `?? ''` turns an optional upstream field into an activation failure |
| `B08` | owned tool call forwarded | `args` are sent as JSON to the upstream tool; `result.rawJson` is parsed into the canonical MCP value, so the model sees result text plus structured content, screenshots as durable image attachments, and an upstream `isError` as a tool error | `const result = await activeDriver.callTool(tool.name, JSON.stringify(args), { signal: combined })` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:112` | `cua_driver_native__get_window_state` with `{"pid":9,"window_id":7}` yields text and an `image/png` attachment (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/loader-composition.spec.ts:60`) | cross: result validation, image admission, and error projection belong to `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:251` |
| `B09` | unrelated tool in the waterfall | the provider's listener returns `next()` unchanged, leaving the caller's own `exec.signal` in place; an unrelated in-flight tool is neither aborted nor delayed by provider unload | `if (!names.has(exec.name)) return next()` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:120` | tool `unrelated` running while `fiber.dispose()` is awaited; its executed signal is still `controller.signal` and not aborted (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:101`) | waterfall listeners must delegate; returning without `next()` would swallow every other tool |
| `B10` | owned tool linked to provider lifetime | the execution signal becomes the union of the caller's signal and the provider lifetime for the whole call, including image admission; unload aborts it, the caller's `controller.signal` stays unaborted, and the original signal is restored afterwards | `exec.signal = AbortSignal.any([upstream, lifetime.signal])` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:122` | `get_window_state` blocked in model image admission when the provider is disposed (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/cancellation.spec.ts:39`) | operation is tracked in `pending` so teardown can await it (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:124`); restoration happens in `finally` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:129`) |
| `B11` | unload during startup | discovery is aborted, the plugin promise rejects, and the already-created native handle is still shut down and destroyed once; `providerName` is undefined and no tools remain | `if (fiber === ctx.fiber && fiber.uid === null) lifetime.abort()` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:56` | `fiber.dispose()` while `listToolsJson` is pending (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:202`) | abort is observed by `lifetime.signal.throwIfAborted()` before and after discovery (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:89`, `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:94`) |
| `B12` | dependency restart re-mount | the child plugin re-runs: the old native runtime is shut down (not destroyed yet) before a second `CuaDriver.create`, and the provider slot is never released, so `computerUse.providerName` stays `cua-driver-native` throughout | `inject: ['tools', 'systemPrompt'],` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:73` | restarting the `tools` fiber with the provider mounted (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:172`) | counts: creates 2, shutdowns 1 before the second create, then 2 shuts and 2 destroys after dispose |
| `B13` | guidance section mounted | the fixed `GUIDANCE` text appears in the system prompt at the `TOOL_COMPUTER_USE` order and disappears when the provider is disposed | `order: inner.systemPrompt.getSectionOrder('TOOL_COMPUTER_USE'),` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:134` | first model request after mounting; the request contains `Cua Driver native computer-use tools operate the host desktop.` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/loader-composition.spec.ts:110`) | cross: order value 3000 at `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:164` |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(NativeProvider) / cordis.yml mount"])
  P6{"fiber === ctx.fiber and fiber.uid === null<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:56"}
  B11["B11 unload during startup"]
  P1{"ComputerUseProviderName('cua-driver-native') slot free<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:60"}
  B01["B01 provider slot occupied"]
  P2{"CuaDriver.create(undefined)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:92"}
  B03["B03 native constructor failure"]
  P3{"ToolCatalog.parse(JSON.parse(listToolsJson))<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:93"}
  B04["B04 invalid catalog"]
  P4{"!TOOL_NAME.test(publicName)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:98"}
  B05["B05 illegal function name"]
  P5{"names.has(publicName)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:101"}
  B06["B06 duplicate upstream name"]
  P7{"tool.description is undefined<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:106"}
  B07["B07 absent description"]
  B02["B02 default: tools registered, provider name set"]
  E2(["model tool call cua_driver_native__NAME"])
  P9{"names.has(exec.name)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:120"}
  B09["B09 unrelated tool passes through"]
  P10{"AbortSignal.any([upstream, lifetime.signal])<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:122"}
  B10["B10 owned call linked to provider lifetime"]
  B08["B08 arguments forwarded, raw JSON parsed"]
  E3(["systemPrompt.section computer-use:cua-driver-native"])
  B13["B13 fixed GUIDANCE in system prompt"]
  E4(["tools / systemPrompt fiber restart"])
  P12{"inject: ['tools', 'systemPrompt']<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:73"}
  B12["B12 old runtime closed, then re-created"]
  E1 --> P6
  P6 -- "yes" --> B11
  P6 -- "no" --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> P2
  P2 -- "throws" --> B03
  P2 -- "returns" --> P3
  P3 -- "throws" --> B04
  P3 -- "parses" --> P4
  P4 -- "no" --> B05
  P4 -- "yes" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P7
  P7 -- "undefined" --> B07
  P7 -- "present" --> B02
  E2 --> P9
  P9 -- "no" --> B09
  P9 -- "yes" --> P10
  P10 -- "lifetime aborted" --> B10
  P10 -- "lifetime live" --> B08
  E3 --> B13
  E4 --> P12
  P12 -- "restart" --> B12
```

## Invariants and traps

- The provider slot is held until pending calls and native shutdown settle: the registration is yielded before the teardown disposer, so `computerUse.providerName` still reads `cua-driver-native` mid-teardown and a replacement `register()` throws. A throwing `driver.shutdown()` skips `uniffiDestroy()` and leaves the slot occupied for the life of the process; the host must restart before another computer-use provider mounts (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts:219`). Enforced by the effect order at `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:60` and `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:66`.
- `exec.signal` is mutated in place on the shared `ToolExecution` and must be restored to the caller's `upstream` in `finally`; otherwise a later consumer of the same execution inherits a signal it does not own (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:129`). Enforced at `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:122`.
- The `tools/execute` listener must call `next()` for names it does not own; returning early would swallow every other tool in the host (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:120`). Enforced at `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:120`.
- Registration is all-or-nothing: catalog validation, name-format, and duplicate checks all run before `inner.tools.register` inside the same loop, so a rejected tool cannot leave a partial catalog behind (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:117`).
- `driver` is assigned before discovery, so teardown destroys the native handle even when catalog validation fails; moving the assignment after discovery leaks it (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:92`, `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:66`).
- With `Config = Schema.object({})` there are no tunables: the SDK uses its same-process defaults and the only composition decision is whether the plugin is mounted (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:23`).
- Cancellation does not roll back delivered input, and the model is told so; the provider promises no native action rollback (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:39`).
- The `cua_driver_native__` prefix is a fixed public name, not configuration; renaming it changes every tool name a profile's saved prompts and snapshots refer to (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/src/index.ts:97`).
- Screenshot base64 must not be copied into model history; the MCP adapter keeps raw bytes in execution-local canonical values and admits only durable attachments — not enforced here, owned by `vendor/dsh-harness/packages/mcp/mcp-client/src/tools.ts:251`.

## Verify

```
pnpm vitest run packages/experimental/computer-use-cua-driver-native/tests/provider.spec.ts packages/experimental/computer-use-cua-driver-native/tests/cancellation.spec.ts
pnpm vitest run packages/experimental/computer-use-cua-driver-native/tests/loader-composition.spec.ts
env -u NODE_USE_ENV_PROXY DSH_COMPUTER_USE_NATIVE_E2E=1 node node_modules/vitest/vitest.mjs run --config vitest.e2e.config.ts packages/experimental/computer-use-cua-driver-native/tests/native.e2e.ts
```

The last command is opt-in against the installed native SDK, takes no screenshots and requests no OS permissions ([README](vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native/README.md:50)).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its two outward dependencies are the pinned external npm SDK `@trycua/cua-driver` (not vendored in this repository) and the sibling unit `vendor/dsh-harness/packages/mcp/mcp-client/`, which owns result validation and image admission.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/computer-use-cua-driver-native`
<!-- study:end -->
