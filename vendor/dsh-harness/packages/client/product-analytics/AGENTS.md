# @deepseek-ai/dsh-client-product-analytics

<!-- study:begin -->
## Scope

This directory is the Desktop product-analytics seam: a Host Cordis service that accepts typed interaction events and forwards them to the OTel product exporter, and the browser sender that Desktop renderer code calls. Callers get two things — a Host-side policy (`enabled` plus a live `watchPolicy` stream) that decides whether collection happens at all, and `report(event)`, which attaches one cached static environment snapshot, the current account identity, and the configured app version to the event before `productTelemetry.emit()` hands it to the exporter. Ordinary Web mounts neither behaviour: without the Desktop preload marker the client sender never submits. The package owns the event-name and attribute vocabulary (`vendor/dsh-harness/packages/client/product-analytics/src/events.ts`), the fixed set of approved environment fields, and the fixed failure reasons that replace raw command output.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host RPC `productAnalytics.enabled` | `productAnalytics/enabled` over the Typert Gateway; the Desktop welcome backend calls it with a 1 s timeout (`vendor/dsh-harness/apps/desktop/src/welcome-backend.ts:136`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:66` |
| Host RPC stream `productAnalytics.watchPolicy` | `productAnalytics/watchPolicy`, opened by the Desktop account backend as a remote stream (`vendor/dsh-harness/apps/desktop/src/account-backend.ts:105`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:74` |
| Host RPC `productAnalytics.report` | `productAnalytics/report` with `{ event }`; called by the Client sender and the Desktop welcome backend (`vendor/dsh-harness/apps/desktop/src/welcome-backend.ts:140`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:99` |
| Host event hook `session/event` | `ctx.emit('session/event', session, { type: 'compaction/start', data: { turn } })` | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:55` |
| Exported function `collectEnvironment` | `import { collectEnvironment } from '@deepseek-ai/dsh-client-product-analytics/src/environment.ts'` (published by the `./src/*` export, `vendor/dsh-harness/packages/client/product-analytics/package.json:25`) | `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:56` |
| Client plugin `apply` | `ctx.plugin(<client entry>)`; the shell mounts it when `dshDesktop` exists | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:63` |
| Client service `track` | `ctx.productAnalytics.track('sidebar_menu_click', { menu_name: 'plugin' })` | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:52` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | policy enabled | `enabled()` resolves `true`; `report` proceeds and `watchPolicy` yields `true` | `this.active && this.config.enabled.get()` — yes arm; config `enabled` default `true` (`z.boolean().default(true).volatile()`, `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:36`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:67` | Desktop Host mounted with `enabled: true` | default; the field is a `Volatile<boolean>` written through Loader config — `cross: cordis-plugin-loader` |
| `B02` | policy disabled | `enabled()` resolves `false`; intake returns before any environment or identity read | `this.active && this.config.enabled.get()` — no arm: config `enabled=false`, or `active=false` after the dispose effect (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:48`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:67` | `enabled: false` in the bundle patch, or after `fiber.dispose()` | `cross: cordis-plugin-loader`; the settings presentation is registered hidden (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:54`) |
| `B03` | policy stream keeps yielding | first frame carries the current policy, then one frame per wake; the stream stays open | `while (this.active && !signal.aborted)` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:81` | `watchPolicy(signal)` on a fresh enabled Host → `{ value: true, done: false }` | wakes are `loader/volatile-update` (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:53`) and `abort` (`:79`); `cross: cordis-plugin-loader` |
| `B04` | policy stream ends | the iterator returns `{ done: true }` with no further value | `while (this.active && !signal.aborted)` — no arm | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:81` | `controller.abort()` after one frame; disposal does the same | `cross: dsh-api-gateway` (the stream carrier closes) |
| `B05` | non-compaction Session event ignored | no telemetry record, and no identity or environment read | `if (event.type !== 'compaction/start') return` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:56` | `session/event` with `{ type: 'turn/start' }` | default arm for every other Session event; `cross: dsh-session` (fan-out), `dsh-compaction` (event type) |
| `B06` | compaction reported as manual | one `context_compression` record with `trigger_type=manual` | `event.data.turn === null ? 'manual' : 'auto'` — first arm | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:58` | `compaction/start` with `data.turn = null` | `cross: dsh-compaction` |
| `B07` | compaction reported as automatic | one `context_compression` record with `trigger_type=auto` | `event.data.turn === null ? 'manual' : 'auto'` — default arm, so `turn !== null` | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:58` | `compaction/start` with `data.turn = 1` | `cross: dsh-compaction` |
| `B08` | intake disabled | the RPC resolves `void`; no record; no environment spawn and no identity read | `if (!this.enabled()) return` — yes arm at `:101`, re-checked at `:111`; config `enabled` default `true` (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:36`), set false here | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:101` | `report(...)` on a Host with `enabled: false` | the second gate is the "disabled during identity lookup" arm; both gates share this terminal because the caller cannot tell them apart |
| `B09` | record emitted | one OTLP log record: `eventName` also in `body`, event attributes plus the environment snapshot, identity and `app_version` | `if (!this.enabled()) return` — no arm at `:101` and again at `:111`, then no predicate of `B10`–`B12` holds; config `enabled=true` (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:36`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:101` | `report({ eventName: 'auth_page_click', timestamp: 100, attributes: { button_name: 'sign_in' } })` with a signed-in account | default; the record is assembled and emitted at `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:115`; `cross: dsh-host-product-telemetry-otel` (emit), `dsh-deepseek-account` (identity) |
| `B10` | identity attributes omitted | the record is still emitted, without `device_id` / `user_id` | `identity?.deviceId === undefined` — yes arm; the sibling `identity?.userId === undefined` (`:122`) omits `user_id` the same way, and a rejected lookup becomes `undefined` at `:109` | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:121` | account service rejects with "credential store unavailable" | `cross: dsh-deepseek-account`; a missing identity never discards the event |
| `B11` | `app_version` only when configured | the attribute is present when `appVersion` is set and absent otherwise | `this.config.appVersion === undefined` — no arm; config `appVersion` has no default (`z.string()`, `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:36`) | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:123` | bundle patch sets `appVersion: DSH_CLIENT_VERSION`; a bare plugin config omits it | `cross: bundle/web-app` supplies the value (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:54`) |
| `B12` | failed fields encoded as one scalar | `attributes.missing_fields` is a sorted `field=reason` comma list; the attribute is absent when nothing failed | `missing === '' ? {} : { missing_fields: missing }` — no arm | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:120` | `missing_fields: { cpu_physical_core_count: 'timeout', os_version_full: 'query-failed' }` → `cpu_physical_core_count=query-failed,os_version_full=timeout` | sort at `:113`; no map or raw output reaches the exporter |
| `B13` | submission failure isolated | `report` resolves `void`, logs a warning, and emits nothing | `} catch (error) {` — catches a rejected environment/identity lookup and a throwing `emit` | `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:126` | the exporter's `emit` throws "exporter unavailable" | `cross: dsh-host-product-telemetry-otel` |
| `B14` | Windows environment collected | `os_version_full`, `os_build`, `os_arch`, `cpu_physical_core_count` come from fixed PowerShell registry/CIM queries | `if (hostPlatform === 'win32') {` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:85` | `platform() === 'win32'` with `SystemRoot=C:\Windows` → `10.0.26300.9457`, `26300`, `x64`, `14` | `os_version`, `memory_total_bytes`, `cpu_model`, `cpu_logical_count` are read from `node:os` on every platform (`:76`) |
| `B15` | macOS environment collected | the same four fields come from `sw_vers` and `sysctl` | `} else if (hostPlatform === 'darwin') {` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:120` | `ProductVersion: 27.0.1`, `BuildVersion: 26A434`, `hw.optional.arm64: 1` | a security-response suffix is kept (`:130`–`:137`) |
| `B16` | unsupported platform | the four fields are `unsupported` in `missing_fields`; no subprocess spawns | `} else {` — the default arm | `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:153` | `platform() === 'linux'` | default for every platform except `win32` / `darwin`; `os_name` keeps the raw Node name (`:59`) |
| `B17` | query failure becomes a fixed reason | dependent fields carry `output-limit`, `timeout`, or `query-failed`; no output or error text is retained | `error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'output-limit' : error.killed && !options.signal.aborted ? 'timeout' : 'query-failed'`; config `environmentQueryTimeoutMillis=5000` (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:37`), `environmentQueryMaxOutputBytes=16384` (`:38`) | `vendor/dsh-harness/packages/client/product-analytics/src/environment-query.ts:36` | a PowerShell that outlives 5000 ms → `os_version_full=timeout`, `os_build=timeout` | precedence `output-limit` → `timeout` → `query-failed`; a synchronous spawn throw reports `query-failed` (`:42`), and an aborted child reports `query-failed` because `options.signal.aborted` is true (`:37`) |
| `B18` | unparseable output rejected | dependent fields are `invalid-value` | `if (parsed === undefined)` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:98` | registry JSON `{"build":"26300.9457"}` fails the zod schema | macOS counterparts `:131`, `:137`, `:144`, `:151` |
| `B19` | missing value never invented | the field is absent from the record and named `unavailable` in `missing_fields` | `if (value === undefined \|\| value === '' \|\| (typeof value === 'number' && (!Number.isSafeInteger(value) \|\| value <= 0)))` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:71` | `totalmem()` returns `0`; or Windows `UBR` is `null`, so no `.0` revision is invented | platform arms `:100`, `:102`, `:113`, `:116`, `:140`; a throwing `node:os` source takes the same arm (`:67`) |
| `B20` | Web collects nothing | `enabled` stays `false`; `track` never reaches the RPC | `if (!('dshDesktop' in globalThis)) return` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:29` | ordinary `dsh web` page with no Desktop preload | default for Web; the plugin still mounts (`:63`) |
| `B21` | Desktop mirrors the Host policy | `enabled` becomes `frame.value`, and each accepted frame is acknowledged | `for await (const frame of stream) { this.collecting = frame.value; frame.accept() }` | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:37` | Desktop Host streams `true` → `enabled` is `true` and `track` submits | default for Desktop; `cross: dsh-api-gateway` |
| `B22` | stream loss fails closed | `enabled` drops to `false` until a fresh frame arrives; nothing is queued or replayed | `})().catch(() => { this.collecting = false })` | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:38` | a carrier failure (`carrierFailed`, `:33`) or a stream that ends (`:32`) | `cross: dsh-api-gateway` |
| `B23` | event dropped while disabled | no RPC, no queue, and no replay when the policy later turns on | `if (!this.enabled) return` — yes arm | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:53` | `track('auth_page_view', {})` while the policy is `false` | the client keeps no buffer at all |
| `B24` | event submitted | one `productAnalytics/report` call with `{ eventName, attributes, timestamp }`; an RPC failure is swallowed | `if (!this.enabled) return` — no arm: the event is submitted at `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:55`; `timestamp = Date.now()` when the caller omits it (`:52`) | `vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:53` | `track('sidebar_menu_click', { menu_name: 'plugin' })` with the policy `true` | default; the RPC and its catch are at `:25`; `cross: dsh-api-gateway` |

Excluded, with reason: the `this.environment ??=` cache (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:103`) is an internal one-shot cache — it changes latency and reuse, not which record is emitted, and its attribute evidence is `B14`–`B19`; the disposal/effect teardown (`:47`–`:52`) is lifecycle plumbing already visible through `B02`; the listener set add/delete and the `abort` listener (`:78`–`:88`) are wake plumbing already visible through `B03`/`B04`; `decode`'s `try { JSON.parse } catch` (`vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:168`) produces the same `invalid-value` outcome as `B18`; `lines`' colon split (`:159`–`:163`) and `Object.entries(...).sort(...)` (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:113`) are deterministic encoding with no branch; `carrierFailed`'s assignment (`vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:33`) repeats `B22`'s fail-closed outcome; the `ctx.inject(['settings'], ...)` hidden-settings registration (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:54`) is unconditional and recorded as an invariant instead; `frame.accept()` and the `Remote` decorator modes are transport plumbing owned by `dsh-api-gateway`.

## Selection paths

Block 1 covers the Host service's four entries: two policy readers, the intake RPC, and the compaction hook. `B08`–`B13` hang in parallel off the two intake gates because attribute presence is per-field, not exclusive: each terminal's path is exactly its row's trigger, and `B09` is the fall-through of all of them.

```mermaid
flowchart TD
  E1(["productAnalytics/enabled"])
  E2(["productAnalytics/watchPolicy"])
  E4(["session/event compaction/start"])
  E3(["productAnalytics/report"])
  P1{"this.active && this.config.enabled.get()<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:67"}
  P2{"while (this.active && !signal.aborted)<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:81"}
  P3{"if (event.type !== 'compaction/start') return<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:56"}
  P4{"event.data.turn === null ? 'manual' : 'auto'<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:58"}
  P5{"if (!this.enabled()) return<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:101"}
  P6{"if (!this.enabled()) return<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:111"}
  P7{"identity?.deviceId === undefined<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:121"}
  P8{"this.config.appVersion === undefined<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:123"}
  P9{"missing === ''<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:120"}
  P10{"catch (error)<br/>vendor/dsh-harness/packages/client/product-analytics/src/index.ts:126"}
  B01["B01 policy enabled"]
  B02["B02 policy disabled"]
  B03["B03 policy stream keeps yielding"]
  B04["B04 policy stream ends"]
  B05["B05 non-compaction event ignored"]
  B06["B06 compaction manual"]
  B07["B07 compaction auto"]
  B08["B08 intake disabled, no record"]
  B09["B09 record emitted (default)"]
  B10["B10 identity attributes omitted"]
  B11["B11 app_version only when configured"]
  B12["B12 failed fields as one scalar"]
  B13["B13 failure isolated, no record"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no: enabled=false or disposed" --> B02
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no: aborted or disposed" --> B04
  E4 --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P4
  P4 -- "yes: turn === null" --> B06
  P4 -- "no: turn !== null" --> B07
  E3 --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes: disabled while awaiting lookup" --> B08
  P6 -- "no" --> P7
  P6 -- "no" --> P8
  P6 -- "no" --> P9
  P6 -- "no" --> P10
  P7 -- "yes: no identity" --> B10
  P7 -- "no: identity present" --> B09
  P8 -- "yes: appVersion unset" --> B11
  P8 -- "no: app_version attached" --> B09
  P9 -- "yes: no failed fields" --> B09
  P9 -- "no: missing_fields attached" --> B12
  P10 -- "yes: any awaited call or emit threw" --> B13
  P10 -- "no: no exception" --> B09
```

Block 2 covers `collectEnvironment`, reached from `report` at `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:103`. Sampling is per field rather than one exclusive chain, so the four selectors hang from the entry: `B14`–`B16` choose the platform, and `B17`–`B19` each name one field outcome that can coexist with either platform terminal. `B17` is reached only after a query reported `kind === 'missing'` (`vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:95`).

```mermaid
flowchart TD
  E5(["collectEnvironment(options)"])
  P11{"if (hostPlatform === 'win32')<br/>vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:85"}
  P12{"} else if (hostPlatform === 'darwin')<br/>vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:120"}
  P13{"if (version.kind === 'missing')<br/>vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:95"}
  P14{"error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'output-limit' : error.killed && !options.signal.aborted ? 'timeout' : 'query-failed'<br/>vendor/dsh-harness/packages/client/product-analytics/src/environment-query.ts:36"}
  P15{"if (parsed === undefined)<br/>vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:98"}
  P16{"if (value === undefined || value === '' || (typeof value === 'number' && (!Number.isSafeInteger(value) || value <= 0)))<br/>vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:71"}
  B14["B14 Windows fields from fixed PowerShell queries"]
  B15["B15 macOS fields from sw_vers and sysctl"]
  B16["B16 unsupported platform (default)"]
  B17["B17 dependent fields carry one fixed reason"]
  B18["B18 field is invalid-value"]
  B19["B19 field is unavailable"]

  E5 --> P11
  P11 -- "yes" --> B14
  P11 -- "no" --> P12
  P12 -- "yes" --> B15
  P12 -- "no" --> B16
  E5 --> P13
  P13 -- "yes: a fixed command failed" --> P14
  P14 -- "output-limit, timeout or query-failed" --> B17
  E5 --> P15
  P15 -- "yes: output does not validate" --> B18
  E5 --> P16
  P16 -- "yes: value missing or non-positive" --> B19
```

Block 3 covers the browser sender. `apply` decides Web versus Desktop, and `track` decides whether an event reaches the Host at all.

```mermaid
flowchart TD
  E6(["apply() as the client plugin"])
  E7(["ctx.productAnalytics.track(name, attributes, timestamp?)"])
  P17{"if (!('dshDesktop' in globalThis)) return<br/>vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:29"}
  P18{"for await (const frame of stream)<br/>vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:37"}
  P19{"})().catch(() => { this.collecting = false })<br/>vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:38"}
  P20{"if (!this.enabled) return<br/>vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:53"}
  B20["B20 Web: enabled stays false (default for Web)"]
  B21["B21 Desktop: enabled mirrors the Host (default for Desktop)"]
  B22["B22 stream loss fails closed"]
  B23["B23 event dropped, nothing queued"]
  B24["B24 one report RPC per event (default)"]

  E6 --> P17
  P17 -- "yes: no Desktop preload" --> B20
  P17 -- "no: Desktop preload present" --> P18
  P18 -- "yes: frame.value accepted" --> B21
  P18 -- "no: iteration rejects" --> P19
  P19 -- "rejects" --> B22
  E7 --> P20
  P20 -- "yes: policy false" --> B23
  P20 -- "no" --> B24
```

## Invariants and traps

- The Host service never mounts without both injected services; `enabled: false` does not lift this, because the exporter is required even for a disabled collector — `static inject = ['deepseekAccount', 'productTelemetry']` at `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:34`, asserted in `vendor/dsh-harness/packages/client/product-analytics/tests/collection.host.spec.ts:141`.
- Environment sampling is one-shot per instance: `this.environment ??=` at `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:103` caches both successes and failures until remount, so a later event never retries a timed-out query and a permanently failed field stays `missing_fields` for the process lifetime.
- Disposal beats an in-flight report: the dispose effect sets `active = false`, wakes policy readers and aborts the sampling signal before awaiting the sample (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:47`–`:52`); the second gate at `:111` then drops the record. Do not move that gate above the awaits or remove it — a late environment result would emit after the fiber is gone.
- No raw command output, error text, or unapproved identity field reaches the record: failures are reduced to the fixed reasons at `vendor/dsh-harness/packages/client/product-analytics/src/environment-query.ts:36`–`:42`, and identity is read field by field at `vendor/dsh-harness/packages/client/product-analytics/src/index.ts:121`–`:122`.
- A missing number is omitted, never zero: the guard at `vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:71` and the null checks at `:100`–`:102`; a missing Windows `UBR` never becomes revision `.0`.
- Only Windows and macOS spawn commands (`vendor/dsh-harness/packages/client/product-analytics/src/environment.ts:85`, `:120`); every other platform reports the four fields as `unsupported` (`:153`–`:154`) and keeps the raw Node platform name in `os_name` (`:59`).
- The browser sender is fire-and-forget: `track` drops when the policy is false with no buffer (`vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:53`), and an RPC rejection is swallowed (`:25`) — no retry, no backfill, no user-visible error.
- `enabled` has no user-facing control: the settings presentation is registered hidden with `{ auto: false }` (`vendor/dsh-harness/packages/client/product-analytics/src/index.ts:54`). The value is a `Volatile<boolean>` read through `this.config.enabled.get()` (`:67`), so a live edit is observed only when it arrives as a `loader/volatile-update` (`:53`) — not enforced, but `watchPolicy` depends on it.
- The client half declares `inject = ['remote', 'remote.productAnalytics']` (`vendor/dsh-harness/packages/client/product-analytics/src/client/index.ts:60`); without the Gateway the sender stays pending and `track` is unreachable — not enforced, a composition contract.

## Verify

Run from the vendored tree, `vendor/dsh-harness`:

```
pnpm vitest run packages/client/product-analytics/tests
pnpm vitest run --config vitest.e2e.config.ts packages/client/product-analytics/tests/environment-composition.host.e2e.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/product-analytics`
<!-- study:end -->
