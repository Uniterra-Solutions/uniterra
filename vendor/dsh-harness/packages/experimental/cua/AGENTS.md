# dsh-cua

<!-- study:begin -->
## Scope

`dsh-cua` is the shared Computer Use runtime: a platform provider (macOS/Windows) hands it a helper executable and a connection factory, and this package turns that into one thing — a model-callable `cua` tool plus a browser permission page — where every native read, capture, or input is gated by human consent recorded per application and per session. Callers get three observable surfaces: the `cua` tool and its JSON/screenshot results, the `CuaAccess` Remote methods a permission UI drives, and failure codes (`APP_ACCESS_DENIED`, `APP_ACCESS_REVOKED`, `SCREENSHOT_REQUIRED`, `MOUSE_CONTROL_DENIED`, …) that tell the model which fresh observation or human decision it needs next. It also ships a durable consent store, a facade that lets PTC programs hold application/window objects across calls, and a managed native-build helper; it implements no native behaviour itself.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `installCua(ctx, config, backend)` host plugin | platform provider's plugin entry (`apply`) | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:153` |
| tool `cua` | model tool call `{"method":"getApp","params":{"selector":"Safari"}}` | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:308` |
| `CuaAccess` Remote methods | browser `ctx.remote.cuaAccess.revoke(id)` / `.requestPermission(permission, locale)` | `vendor/dsh-harness/packages/experimental/cua/src/access.ts:39` |
| `installCuaAccess(ctx, options)` | provider assembly; returns `{ select, run, forget, dispose }` | `vendor/dsh-harness/packages/experimental/cua/src/access.ts:150` |
| `connectCua(getTool, onText)` / `createCuaApi(dispatch, sink)` | PTC program: `var cua = connectCua(() => tools.cua, …)` | `vendor/dsh-harness/packages/experimental/cua/src/bridge.ts:15` |
| `buildNativeExecutable(spec)` / `sourceNativePackage(packageRoot, directory)` | provider build step inside its own plugin | `vendor/dsh-harness/packages/experimental/cua/src/native-build.ts:52` |
| client plugin `apply(ctx)` (`@deepseek-ai/dsh-cua/client`) | browser bundle mount | `vendor/dsh-harness/packages/experimental/cua/src/client/index.ts:13` |
| host `apply()` marker | Loader host entry (`lib/index.js`) | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:415` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | system-pointer tool schema | tool parameter schema becomes `SystemPointerRequest`, so `useSystemPointer` is accepted on every `mouseMove`/`click` target and a physical pointer move is reachable | `backend.capabilities.systemPointer === true` | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:155` | macOS provider whose `getCapabilities` reports `systemPointer: true` | cross: the capability is the backend's (`vendor/dsh-harness/packages/experimental/cua/src/index.ts:129`); `vendor/dsh-harness/packages/experimental/cua/src/protocol.ts:159` defaults it to `false` |
| `B02` | portable tool schema (default) | schema stays `Request`: a `useSystemPointer` argument is rejected by the strict params, and hover only takes the accessibility route | `systemPointer ? SystemPointerRequest : Request` | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:157` | provider with no `systemPointer` capability | default |
| `B03` | global tool registration | `cua` and its prompt section are registered on the provider context, so every agent in the profile sees the tool | `config.agentPreset === false` | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:382` | `agentPreset: false` in cordis.yml | config default is `'ptc'` (`vendor/dsh-harness/packages/experimental/cua/src/config.ts:7`) |
| `B04` | preset-scoped tool registration (default) | an agent gets its own scoped `cua` tool only while its composed preset equals `config.agentPreset`; a differing or re-selected preset disposes the scope and the tool disappears | `presetCtx.agentPresets.composedPreset(agent.ctx) !== config.agentPreset` | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:388` | default `agentPreset: 'ptc'` with a `ptc` agent: tool present; a `headless` agent: no `cua` tool | default; scope removal at `vendor/dsh-harness/packages/experimental/cua/src/index.ts:389` |
| `B05` | subagent pointer refusal | call fails `MOUSE_CONTROL_UNAVAILABLE`; no input is sent and no question is asked | `agent.session.header.origin === 'subagent'` | `vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:23` | delegated agent calls `win.mouseMove([100,200], {useSystemPointer: true})` | cross: origin is `dsh-session` state (`dsh-session`, not this unit) |
| `B06` | pointer approval skipped | `useSystemPointer: true` is dispatched immediately, with no question card | `!this.requireApproval \|\| this.decisions.get(agent) === true` | `vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:26` | `requireSystemPointerApproval: false` (`vendor/dsh-harness/packages/experimental/cua/src/config.ts:6`, default `true`), or the second explicit move in one live Session | approval cached per Agent in a `WeakMap` (`vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:11`) |
| `B07` | pointer approval denied | call fails `MOUSE_CONTROL_DENIED` and no pointer input is dispatched | `if (!granted)` | `vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:61` | human picks "Deny" on the mouse-control card | dismissing the card yields `MOUSE_APPROVAL_CANCELLED` instead (`vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:56`) |
| `B08` | saved grant skips consent | `getApp` returns a handle with no question at all | `identity.persistable && observed.always !== undefined` | `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:146` | application granted "Always allow" in an earlier Session | selection scope becomes `persistent` (`vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:148`) |
| `B09` | prior refusal blocks | fails `APP_ACCESS_DENIED` before launch, AX read, screenshot, or input | `!saved && decision?.decision === 'deny'` | `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:149` | same Session denied this application once, then calls `getApp` again | cleared only through `retryApproval` (`vendor/dsh-harness/packages/experimental/cua/src/access.ts:141`) |
| `B10` | consent question offered | a blocking question card appears; the handle returns only after an answer, and any other answer records a deny and fails `APP_ACCESS_DENIED` | `!saved && decision?.decision !== 'allow'` | `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:151` | first `getApp("Safari")` in a Session | free text never grants (`vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:180`) |
| `B11` | no answerer | fails `APP_APPROVAL_UNAVAILABLE` instead of hanging; delegated callers get the "ask the main task" message | `if (!questions)` | `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:153` | headless profile with no `userQuestions` service | delegated case at `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:173` |
| `B12` | access revoked mid-operation | in-flight and later calls fail `APP_ACCESS_REVOKED` and the client is invalidated; the old handles are unusable | `if (!permitted)` | `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:247` | `remote.cuaAccess.revoke(id)` between `getApp` and `click` | rechecked under the application lease (`vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:258`) |
| `B13` | two-option consent card (no `Always allow`) | card offers only "Allow for this session" / "Deny", and every decision is process-local | `identity.persistable && this.options.store.persistent` | `vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:155` | agent run without a `profileContext` — the store then keeps state in memory only (`vendor/dsh-harness/packages/experimental/cua/src/permission-store.ts:99`) | the hidden control is the observable; the third option appears only when the store persists |
| `B14` | absolute coordinates need a screenshot | fails `SCREENSHOT_REQUIRED`; with `relative: true` the same input is clamped into the window instead | `!relative && !frame.image` | `vendor/dsh-harness/packages/experimental/cua/src/coordinates.ts:62` | `window.click([10,10])` with no prior `getScreenshot` | siblings: `STALE_SNAPSHOT` (`vendor/dsh-harness/packages/experimental/cua/src/coordinates.ts:60`), `INVALID_ARGUMENT` (`vendor/dsh-harness/packages/experimental/cua/src/coordinates.ts:66`) |
| `B15` | screenshot content blocks | for `screenshot` the model receives one text metadata block plus one image block (encoded bytes stripped); every other method returns a single JSON text block | `(args as CuaOperation).method !== 'screenshot'` | `vendor/dsh-harness/packages/experimental/cua/src/index.ts:107` | `{"method":"screenshot","params":{"appHandle":"…","windowId":42}}` | the returned value keeps full bytes for programs (`vendor/dsh-harness/packages/experimental/cua/src/index.ts:264`) |

Excluded, because unobservable: the `ctx.logger.debug` diagnostic sink (`vendor/dsh-harness/packages/experimental/cua/src/index.ts:337`), the 8 KiB screenshot-diagnostic buffer trim (`vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:226`), and the `assert` on retained diagnostic bytes (`vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:228`). Also excluded: `NATIVE_BUSY`, `NATIVE_REQUEST_LIMIT` and `NATIVE_RESPONSE_LIMIT` are real failures but belong to Invariants — they are transport limits of one connection, not selection among behaviours of this unit.

## Selection paths

```mermaid
flowchart TD
  E1(["installCua(ctx, config, backend)"])
  P1{"backend.capabilities.systemPointer === true<br/>vendor/dsh-harness/packages/experimental/cua/src/index.ts:155"}
  P2{"config.agentPreset === false<br/>vendor/dsh-harness/packages/experimental/cua/src/index.ts:382"}
  E1 --> P1
  E1 --> P2
  P1 -- "true" --> B01["B01 system-pointer schema"]
  P1 -- "false" --> B02["B02 portable schema (default)"]
  P2 -- "true" --> B03["B03 global tool registration"]
  P2 -- "false" --> B04["B04 preset-scoped registration (default)"]

  E2(["tools.cua mouseMove with useSystemPointer"])
  P3{"agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:23"}
  P4{"!this.requireApproval || this.decisions.get(agent) === true<br/>vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:26"}
  E2 --> P3
  P3 -- "true" --> B05["B05 subagent pointer refusal"]
  P3 -- "false" --> P4
  P4 -- "true" --> B06["B06 pointer approval skipped"]
  P4 -- "false" --> B07["B07 pointer approval denied"]

  E3(["tools.cua getApp"])
  P5{"identity.persistable && observed.always !== undefined<br/>vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:146"}
  P6{"!saved && decision?.decision === 'deny'<br/>vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:149"}
  P7{"if (!questions)<br/>vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:153"}
  P8{"identity.persistable && this.options.store.persistent<br/>vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:155"}
  E3 --> P5
  P5 -- "true" --> B08["B08 saved grant skips consent"]
  P5 -- "false" --> P6
  P6 -- "true" --> B09["B09 prior refusal blocks"]
  P6 -- "false" --> P7
  P7 -- "true" --> B11["B11 no answerer"]
  P7 -- "false" --> P8
  P8 -- "true" --> B10["B10 consent question offered"]
  P8 -- "false" --> B13["B13 two-option card (no Always allow)"]

  E4(["remote.cuaAccess.revoke(id) then next dispatch"])
  P9{"if (!permitted)<br/>vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:247"}
  E4 --> P9
  P9 -- "true" --> B12["B12 access revoked mid-operation"]

  E5(["tools.cua click / drag / scroll"])
  P10{"!relative && !frame.image<br/>vendor/dsh-harness/packages/experimental/cua/src/coordinates.ts:62"}
  E5 --> P10
  P10 -- "true" --> B14["B14 screenshot required"]

  E6(["tool result rendering"])
  P11{"(args as CuaOperation).method !== 'screenshot'<br/>vendor/dsh-harness/packages/experimental/cua/src/index.ts:107"}
  E6 --> P11
  P11 -- "false" --> B15["B15 image block plus metadata"]
```

## Invariants and traps

- **A native refusal is not a transport failure.** An `error` frame keeps the connection and its handles alive; only `NATIVE_RESPONSE_LIMIT`, a protocol parse failure, or stream/process death call `fail()` and dispose the client — branches at `vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:303` and `vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:305`, dispose in the `finally` at `vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:189`.
- **Cancellation is sent to the helper before the client is torn down.** Abort writes a `cancel` frame and starts a `graceMs` timer; if the helper never acknowledges, the whole connection fails as `NATIVE_CLEANUP` (`vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:150`). Shortening `graceMs` in a test also shortens the window in which handles survive.
- **Screenshot calls run under the smaller deadline.** Capture requests use `Math.min(timeoutMs, screenshotTimeoutMs)`, so raising `timeoutMs` alone never extends a screenshot (`vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:162`; defaults 30 s and 5 s at `vendor/dsh-harness/packages/experimental/cua/src/config.ts:14` and `vendor/dsh-harness/packages/experimental/cua/src/config.ts:16`).
- **Consent recheck is the dispatch, not the tool wrapper.** `run()` re-reads stored state under the application lease immediately before `dispatch`, so a revocation between selection and input wins over the earlier selection (`vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:258`).
- **A repeated identical 'allow' does not bump the revision.** The returning-consent fast path returns the stored revision without saving, so callers cannot treat revision numbers as a change counter (`vendor/dsh-harness/packages/experimental/cua/src/application-access.ts:201`).
- **Screenshot geometry must match the decoded image.** A native capture whose window or pixel dimensions disagree with the attachment is rejected as `NATIVE_PROTOCOL` rather than admitted (`vendor/dsh-harness/packages/experimental/cua/src/index.ts:258`).
- **A cached coordinate frame survives only while the window keeps its size.** A size change drops the image binding, forcing `SCREENSHOT_REQUIRED` on the next absolute input (`vendor/dsh-harness/packages/experimental/cua/src/coordinates.ts:30`).
- **Legacy `allowedApps` are imported once per profile.** After the first open, later config edits are ignored (`vendor/dsh-harness/packages/experimental/cua/src/permission-store.ts:118`); editing config is not a way to grant access afterwards.
- **Browser permission calls are serialized through one queue and one lazily created client.** A rejected control call does not break the queue, and a disposed client is replaced before reuse (`vendor/dsh-harness/packages/experimental/cua/src/access.ts:167`, `vendor/dsh-harness/packages/experimental/cua/src/access.ts:164`).
- **System-pointer hover is opt-in.** `if (!requested) return { useSystemPointer: false }` means the default `mouseMove` never prompts and never touches the physical pointer (`vendor/dsh-harness/packages/experimental/cua/src/mouse-control.ts:22`) — not enforced anywhere else; only the schema plus this check keep the pointer still.
- **The tool executes under a three-way abort scope.** `AbortSignal.any([execution.signal, lifetime.signal, owner.signal])` means provider disposal and agent disposal both cancel a running native operation (`vendor/dsh-harness/packages/experimental/cua/src/index.ts:314`).
- **Paste is serialized on one temp-directory lock.** `withFileLock(join(tmpdir(), 'dsh-cua-system-clipboard'), …)` makes concurrent pastes from different agents queue (`vendor/dsh-harness/packages/experimental/cua/src/index.ts:268`), so a host with an unwritable `tmpdir()` fails every paste.
- **Every native request frame is byte-bounded before it is written.** `NATIVE_REQUEST_LIMIT` fires before any bytes reach the helper (`vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:137`; `maxRequestBytes` default 1 MiB at `vendor/dsh-harness/packages/experimental/cua/src/config.ts:21`), and one connection serves one operation at a time (`NATIVE_BUSY`, `vendor/dsh-harness/packages/experimental/cua/src/native-client.ts:126`).

## Verify

```
pnpm exec vitest run packages/experimental/cua/tests/protocol.spec.ts
pnpm exec vitest run packages/experimental/cua/tests
pnpm run typecheck
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/cua/src/client/` | own browser plugin entry (`./client` export, `tsconfig.client.json` face), own slots/Remote mount and permission UI; has no own `package.json` | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/cua`
<!-- study:end -->
