# @deepseek-ai/dsh-desktop-host

<!-- study:begin -->
## Scope

This private app is the Node-mode Host process behind the Electron Desktop. It boots the Web application under the `desktop` profile and gives the Electron main process a private control channel: a ready URL with index injections, the account's Platform credential stream, bounded plugin-management diagnostics, Session-scoped file-drag authorization, quit inspection, and update admission control. It also ships the Desktop's `dsh` CLI launcher, which runs ordinary CLI commands against the immutable runtime carried by the installation. There is no public API surface: the package is `private`, has no `exports` map, publishes only `lib/index.js` and `lib/cli.js`, and its callers are the spawned Host, the CLI process, and the Electron main process/tests that import the TypeScript modules directly.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host process (IPC child) | `node --expose-internals <runtimeDir>/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js <runtimeDir> <projectDir> <primaryRuntime> [pnpm] [nodeBin]`, spawned with `stdio: ['ignore', 'pipe', 'pipe', 'ipc']` (`vendor/dsh-harness/apps/desktop/src/host-process.ts:211`, `:223`) | `vendor/dsh-harness/apps/desktop-host/src/index.ts:139` |
| Desktop CLI | `node --expose-internals <runtime>/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js <dsh args>`; e.g. `plugin --profile desktop add <spec>` (`vendor/dsh-harness/apps/desktop/scripts/smoke-runtime.ts:75`) | `vendor/dsh-harness/apps/desktop-host/src/cli.ts:36` |
| `formatFatalDiagnostic` / `MAX_FATAL_DIAGNOSTIC_CHARS` | `import { formatFatalDiagnostic, MAX_FATAL_DIAGNOSTIC_CHARS } from '@deepseek-ai/dsh-desktop-host/lib/types/fatal-diagnostic.js'` | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:7`, `:21` |
| `localDragResource` / `LocalDragResource` | `import { localDragResource } from '@deepseek-ai/dsh-desktop-host/lib/types/file-drag.js'` | `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:25` |
| `installDesktopQuitInspection` / `DesktopQuitInspection` | `import { installDesktopQuitInspection } from '@deepseek-ai/dsh-desktop-host/lib/types/quit-inspection.js'` | `vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:23` |
| `hasDesktopActiveTasks` | `import { hasDesktopActiveTasks } from '@deepseek-ai/dsh-desktop-host/lib/types/update-tasks.js'` | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:16` |
| `installDesktopUpdateTaskControl` | `import { installDesktopUpdateTaskControl } from '@deepseek-ai/dsh-desktop-host/lib/types/update-tasks.js'` (`vendor/dsh-harness/apps/desktop/tests/host-update-tasks.spec.ts:8`) | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:28` |
| `installOperationDiagnostics` | `import { installOperationDiagnostics } from '@deepseek-ai/dsh-desktop-host/lib/types/operation-diagnostics.js'` | `vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:12` |
| `installPlatformSessionPublisher` | `import { installPlatformSessionPublisher } from '@deepseek-ai/dsh-desktop-host/lib/types/platform-session.js'` | `vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:10` |
| `installWindowsCliSignals` | imported by `lib/cli.js` only on `win32` (`vendor/dsh-harness/apps/desktop-host/src/cli.ts:38`) | `vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:9` |
| `runtimeArchivePath` / `runDesktopCli` | `import { runDesktopCli, runtimeArchivePath } from '@deepseek-ai/dsh-desktop-host/lib/types/cli.js'` (`vendor/dsh-harness/apps/desktop/tests/desktop-cli.spec.ts:6`) | `vendor/dsh-harness/apps/desktop-host/src/cli.ts:11`, `:21` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | IPC: primary-runtime fallback | `DSH_PRIMARY_RUNTIME` resolves to `<runtimeDir>/../runtime/primary-runtime`, so the profile finds the runtime payload installed beside the Host | `process.argv[4] \|\| join(runtimeDir, '..', 'runtime', 'primary-runtime')` — arm: `argv[4]` empty | `vendor/dsh-harness/apps/desktop-host/src/index.ts:25` | the shell passes `''` for an unset primary runtime (`vendor/dsh-harness/apps/desktop/src/host-process.ts:218`) | default. A non-empty `argv[4]` is assigned verbatim. Assigned before `loadLayeredEnv`/`loadProfileDirectory` (`:27`), so profile evaluation reads it. |
| `B02` | IPC: bundled package manager | `runProfile` receives `packageManager` = Electron node + `argv[5]` pnpm entry, with `ELECTRON_RUN_AS_NODE=1`, `DSH_DESKTOP_NODE_EXECUTABLE`, and `argv[6]` prepended to `PATH`; package operations run through the Desktop pnpm | `process.argv[5] === undefined` — arm: false (`argv[5]` present) | `vendor/dsh-harness/apps/desktop-host/src/index.ts:35` | the shell passes its `pnpm.mjs` and node bin (`vendor/dsh-harness/apps/desktop/src/host-process.ts:219`) | the no-arm passes no `packageManager`, so `runProfile`'s own default applies. |
| `B03` | IPC: shutdown | Aborts in-flight drag reads, awaits them, shuts the booted application down, replies `shutdown-complete`, disconnects, and exits when the application booted | `message.type === 'shutdown'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:72` | Electron's quit path asks the Host to stop | `stopping ??=` (`:58`) makes a repeated `shutdown` a no-op; `running = await application.catch(() => undefined)` (`:62`) and `if (running !== undefined) process.exit()` (`:68`) keep a startup failure on its own diagnostic exit code. |
| `B04` | IPC: file-drag cancel | Aborts the read for that `requestId`; its eventual reply then carries `resource: null` and the fixed error | `message.type === 'file-drag-cancel'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:73` | the shell cancels a drag (`vendor/dsh-harness/apps/desktop/src/host-process.ts:321`) | a `requestId` that matches no read is ignored (`:74`). |
| `B05` | IPC: file-drag resource | Replies `{type:'file-drag-resource', requestId, resource}` with `{path, sha256, size}`; a throwing read or a stopping Host replies `resource: null` with `error: 'File drag resource unavailable'` | `message.type === 'file-drag-resource'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:77` | a drag of a file inside a loaded Session | malformed `requestId`/`address` returns without a reply (`:78-79`); `if (stopping !== undefined) throw new Error('Host stopping')` (`:85`) joins the catch, which logs only when the read was not cancelled (`:90`); the reply is `:88`/`:91`. |
| `B06` | IPC: quit inspection | Replies `{activeTasks, scheduledTasks}` from the registered inspector | `message.type === 'quit-inspection'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:98` | the shell asks before quitting (`vendor/dsh-harness/apps/desktop/src/main.ts:1257`) | reached when the unavailable guard at `:103` (B08) is false. |
| `B07` | IPC: update-tasks control | Replies `{active}` with the boolean returned by `installDesktopUpdateTaskControl`; `inspect`, `lock`, and `unlock` all answer the same field | `message.type !== 'update-tasks' \|\| !('requestId' in message) \|\| !Number.isSafeInteger(message.requestId) \|\| !('action' in message) \|\| !['inspect', 'lock', 'unlock'].includes(String(message.action))` — arm: false | `vendor/dsh-harness/apps/desktop-host/src/index.ts:114` | the shell calls `updateTasks('lock')` (`vendor/dsh-harness/apps/desktop/src/main.ts:734`) | the accepted action set is `'inspect' \| 'lock' \| 'unlock'` (`:115`); the value is cast at `:119`. |
| `B08` | IPC: quit fails closed | Replies `{activeTasks: true, scheduledTasks: false, error}` so the shell treats the unknown state as interruptible work and asks before quitting | `if (stopping !== undefined \|\| control.quitInspection === undefined)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:103` | a `quit-inspection` arriving after `shutdown` | the same catch (`:106`) answers a throwing inspector; the shell rejects the control promise on `error` (`vendor/dsh-harness/apps/desktop/src/host-process.ts:257`). |
| `B09` | IPC: update fails closed | Replies `{active: true, error}` so an unanswered inspection never authorizes installation | `if (stopping !== undefined \|\| control.updateTasks === undefined)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:118` | an `update-tasks` request arriving after `shutdown` | the same catch (`:121`) answers a lock superseded during drain (B40). |
| `B10` | IPC: untyped/unknown message ignored | No reply is sent; a control request that lands here times out in the shell | `typeof message !== 'object' \|\| message === null \|\| !('type' in message)` (`:71`) or the `update-tasks` guard at `:114` is true — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/index.ts:71` | a `shutdown-complete` message sent to the Host | default path. Malformed `file-drag-resource`/`quit-inspection` requests are dropped by their own shape guards (`:78`, `:99`); the shell calls an invalid event fatal. |
| `B11` | CLI: console handler registration failed | `installWindowsCliSignals` rejects, so the CLI process fails to start instead of running without the signal shim | `if (!install(handler, 1))` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:19` | `SetConsoleCtrlHandler` returns 0 | the koffi handler is unregistered before the throw (`:20`); reached only on `win32` (`vendor/dsh-harness/apps/desktop-host/src/cli.ts:37-40`). |
| `B12` | CLI: console event `0` | `SIGINT` is emitted to the CLI's listeners; the callback's return value is whether a listener handled it | `if (event === 0)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:14` | Ctrl+C in the Windows console | `Number(process.emit('SIGINT'))` is returned (`:14`), so 0 keeps native handling. |
| `B13` | CLI: console event `1` | `SIGBREAK` is emitted to the CLI's listeners | `if (event === 1)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:15` | Ctrl+Break in the Windows console | test: a real console event reaches async JS shutdown (`vendor/dsh-harness/apps/desktop/tests/windows-cli-signals.spec.ts`). |
| `B14` | CLI: other console event | The callback returns `0`, so Windows default handling runs for events the shim does not own | `event === 0` (`vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:14`) and `event === 1` (`vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:15`) both false — arm: default | `vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:16` | a console close/logoff event | default path. |
| `B15` | CLI: non-Windows launch | The CLI runs with no console shim | `process.platform === 'win32'` — arm: no | `vendor/dsh-harness/apps/desktop-host/src/cli.ts:37` | macOS or Linux CLI | default path of the CLI entry point. |
| `B16` | CLI: ASAR-contained runtime | `runtimeArchivePath` returns the `app.asar` directory, and the CLI support directory becomes `<dirname(app.asar)>/runtime` | `basename(parent) === 'app.asar'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/cli.ts:13` | a `resources/app.asar/dsh` runtime root (`vendor/dsh-harness/apps/desktop/tests/desktop-cli.spec.ts:37`) | consumed at `:42` through `runtimeArchivePath(runtimeDir) ?? runtimeDir`. |
| `B17` | CLI: prepared runtime | The CLI support directory becomes `<dirname(runtimeDir)>/runtime` — the `runtime` directory beside the dsh root | `runtimeArchivePath(runtimeDir) ?? runtimeDir` — arm: the `??` fallback | `vendor/dsh-harness/apps/desktop-host/src/cli.ts:42` | a prepared `resources/dsh` directory (`vendor/dsh-harness/apps/desktop/tests/desktop-cli.spec.ts:39`), with `resources/runtime` beside it | default path for a directory runtime; test: `vendor/dsh-harness/apps/desktop/tests/desktop-cli.spec.ts`. |
| `B18` | fatal: composition evidence | The report gains missing-service, plugin-source, and plugin rows (inactive first) | `if (value.composition !== undefined)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:35` | a `StartupError` whose boot captured `composition` | sections at `:38-44`; `StartupError` is defined by `@deepseek-ai/dsh-app-boot`, which owns `composition` (`cross: @deepseek-ai/dsh-app-boot`). |
| `B19` | fatal: composition unknown | The report gains `Startup composition diagnostic unavailable.` | `if (value.composition !== undefined)` — arm: no | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:35` | a `StartupError` whose `composition` is unset | line emitted at `:46`. |
| `B20` | fatal: startup entries truncated | Startup entries are cut to 8 KiB with the marker `… (startup entries truncated at 8192 characters)` | `entries.length <= MAX_STARTUP_ENTRY_CHARS` — arm: false (only evaluated for a `StartupError`, `:28`) | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:33` | 256 pending entries with long module paths (`vendor/dsh-harness/apps/desktop-host/tests/fatal-diagnostic.spec.ts:91-104`) | `MAX_STARTUP_ENTRY_CHARS = 8 * 1024` (`:13`); the trailing high surrogate is removed before slicing. |
| `B21` | fatal: original error truncated | The inspected original is cut to 8 KiB with the marker `… (original error truncated at 8192 characters)` | `sections.length === 0 \|\| original.length <= MAX_ORIGINAL_ERROR_CHARS` — arm: false | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:53` | a `StartupError` whose inspection exceeds 8 KiB | `MAX_ORIGINAL_ERROR_CHARS = 8 * 1024` (`:10`). A plain error has `sections.length === 0`, so its original is never cut at 8 KiB. |
| `B22` | fatal: whole diagnostic truncated | The text is cut to exactly `MAX_FATAL_DIAGNOSTIC_CHARS` and ends with `… (Host diagnostic truncated at 65536 characters)` | `if (text.length <= MAX_FATAL_DIAGNOSTIC_CHARS) return text` — arm: false | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:56` | an error whose inspection is 64 KiB of emoji (`vendor/dsh-harness/apps/desktop-host/tests/fatal-diagnostic.spec.ts:51-57`) | `MAX_FATAL_DIAGNOSTIC_CHARS = 64 * 1024` (`:7`); the notice length is reserved and a split surrogate is removed (`:58`). |
| `B23` | fatal: plain error report | The report is the inspected error plus cause/aggregate evidence only; no startup sections are added | `value instanceof StartupError` — arm: no | `vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:28` | `new Error('Host startup failed')` | default path. `visit` skips non-`Error` values and repeats (`:26`) and follows `value.cause` plus `AggregateError.errors` (`:49-50`). |
| `B24` | drag: non-Session address | The call rejects `File drag requires a Session resource`; the IPC arm answers `resource: null` | `resource?.scope !== 'session'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:27` | a bare filesystem path instead of a Session file address (`vendor/dsh-harness/apps/desktop-host/tests/file-drag.spec.ts:35-40`) | the address format is parsed by `@deepseek-ai/dsh-util-workspace-path` (`cross`). |
| `B25` | drag: not a regular file | Returns `null`; the shell copies the bytes instead of borrowing the Host path | `entry?.type !== 'file'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:40` | a directory, a missing entry, or a symlink (`vendor/dsh-harness/apps/desktop-host/tests/file-drag.spec.ts:54-58`) | `lstat` is used, so a symlink is declined; the same file-type check repeats on the resolved target (`:48`). |
| `B26` | drag: no stable Host path | Returns `null` | `mapped === undefined` or `roundTrip.targetKey !== target.targetKey` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:44` | a filesystem whose `processPathFromHostPath` returns `undefined` (`vendor/dsh-harness/apps/desktop-host/tests/file-drag.spec.ts:42-46`) | the round-trip re-resolves `mapped` and compares `targetKey` (`:46`). |
| `B27` | drag: content changed during read | Returns `null`; no digest or path is handed to the shell | `after?.version !== info.version \|\| after.size !== size` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:62` | a short read (`data.length === 0` at `:54`) or a file rewritten while hashing | the version/size recheck runs after the last byte; the digest is returned only when the read matched the stat. |
| `B28` | drag: authorized local resource | Returns `{path, size, sha256}` with the Host-local path and the digest of bytes read through the composed filesystem | no predicate above fired | `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:63` | a regular file inside the Session cwd | default path. Base dir `header.cwd ?? policy.workspaceRoot` (`:38`); 64 KiB chunks (`:53`); an empty file still issues one read authorization check (`:59`); hard deadline `AbortSignal.timeout(10_000)` (`:36`) combined with caller cancellation; `cross: @deepseek-ai/dsh-fs`, `@deepseek-ai/dsh-session`, `@deepseek-ai/dsh-sandbox-policy` own the services read. |
| `B29` | quit: inspector unavailable | The inspector rejects; the Host answers fail-closed (`activeTasks: true`) | `if (stopped)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:27` | `inspect()` after `ctx.fiber.dispose()` (`vendor/dsh-harness/apps/desktop-host/tests/quit-inspection.spec.ts:98-102`) | `if (agents === undefined \|\| jobs === undefined)` at `:30` throws the sibling error and reaches the same IPC reply (B08); `stopped` is set by the effect disposer (`:25`). |
| `B30` | quit: armed scheduled reminder | `scheduledTasks: true`; the scan stops at the first loaded session whose activity contains a `schedule` entry | `activity.some(entry => entry.kind === 'schedule')` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:36` | one loaded session with a `schedule` activity family (`vendor/dsh-harness/apps/desktop-host/tests/quit-inspection.spec.ts:76-83`) | `cross: @deepseek-ai/dsh-workspace` owns the `workspace/session-activity` waterfall; the default `() => Promise.resolve([])` answers for unclaimed sessions (`:35`). |
| `B31` | quit: quiet inspection | `scheduledTasks: false`; `activeTasks` is `hasDesktopActiveTasks(...)` (B32–B34) | no `schedule` entry found — arm: default | `vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:38` | idle loaded sessions | default path. Reminders in sessions never loaded in this process cannot fire and are not counted (`:20-22`). |
| `B32` | update: active agent work | `true` for a running agent, or for a queued `nextTurn`/`nextStep` inbox message | `agent.status === 'running' \|\| agent.inbox.nextTurn.length > 0 \|\| agent.inbox.nextStep.length > 0` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:17` | a turn waiting for approval, a running subagent, a queued message | the condition continues at `:18`; `cross: @deepseek-ai/dsh-agent` owns agent status and inbox state. |
| `B33` | update: active background job | `true` for a running or stopping job, in the global roster or an agent's own roster | `job.status === 'running' \|\| job.status === 'stopping'` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:20` | a `bash` job still stopping | `[undefined, ...liveAgents]` (`:19`) queries the global roster plus each agent's jobs; `cross: @deepseek-ai/dsh-jobs`. |
| `B34` | update: no active work | `false` | `liveAgents.some(agent => agent.status === 'running' \|\| agent.inbox.nextTurn.length > 0 \|\| agent.inbox.nextStep.length > 0) \|\| [undefined, ...liveAgents].some(agent => jobs.list(agent?.id) .some(job => job.status === 'running' \|\| job.status === 'stopping'))` — arm: default; the expression spans `:17-20`, quoted as one line | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:17` | idle sessions with completed jobs | default path; consumed by both quit inspection (B31) and the control return (B37–B39). |
| `B35` | update: locked, refuse new requests | The Web request gets HTTP `503` with an empty body; `next()` is not called | `if (locked)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:35` | any client request after `lock` (`vendor/dsh-harness/apps/desktop/tests/host-update-tasks.spec.ts:87-99`) | the listener is `ctx.on('connection/request', ...)` (`:34`) and is removed with the context; `cross: @deepseek-ai/dsh-host-webserver` emits the event. |
| `B36` | update: admitted request | The request proceeds through `next()` and is counted until the Web host finishes it | `if (locked)` — arm: no | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:35` | a request already inside `next()` when `lock` starts | default path of the request hook; `finally` releases the count on a rejecting bridge (`:43`). |
| `B37` | update: lock | Sets `locked = true`, bumps the generation, drains admitted requests, then returns the active-task boolean | `if (action === 'lock')` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:51` | the shell's `updateTasks('lock')` (`vendor/dsh-harness/apps/desktop/src/main.ts:734`) | `locked` is set before `await Promise.all(pendingRequests)` (`:52-55`), so requests arriving during the drain get 503. |
| `B38` | update: unlock | Clears `locked` and bumps the generation, reopening admission; returns the active-task boolean | `if (action === 'unlock')` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:47` | the shell's `updateTasks('unlock')` (`vendor/dsh-harness/apps/desktop/src/main.ts:753`) | bumping the generation invalidates a draining lock (`:58`). |
| `B39` | update: inspect | Returns the active-task boolean without touching the lock | neither `action === 'lock'` (`vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:51`) nor `action === 'unlock'` (`vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:47`) — arm: default | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:60` | the shell polls `updateTasks('inspect')` (`vendor/dsh-harness/apps/desktop/src/main.ts:713`) | default path of the control dispatch. |
| `B40` | update: lock superseded | The control call rejects `desktop update: admission lock was superseded`; the Host answers `active: true` (B09) | `if (generation !== lockGeneration)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:58` | `unlock` while a lock is draining (`vendor/dsh-harness/apps/desktop/tests/host-update-tasks.spec.ts:127-142`) | only reachable after the drain; disposal during the drain rejects with the stopping error (`:57`). |
| `B41` | update: control after disposal | The control call rejects `desktop update: Host is stopping`; the Host answers `active: true` (B09) | `if (stopped)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:46` | `control('inspect')` after `ctx.fiber.dispose()` (`vendor/dsh-harness/apps/desktop/tests/host-update-tasks.spec.ts:154-163`) | `if (agents === undefined \|\| jobs === undefined)` at `:50` throws the sibling error; both reach the fail-closed IPC reply. |
| `B42` | diagnostics: budget/closed drop | The event is not sent; its count is folded into the next record's `transportDropped` | `if (closed \|\| pending.size >= maxPending)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:20` | 1000 emits with `maxPending = 1` (`vendor/dsh-harness/apps/desktop-host/tests/operation-diagnostics.spec.ts:13-33`) | the Host passes `32` (`vendor/dsh-harness/apps/desktop-host/src/index.ts:129`); `closed` is set by the disposer (`:31`), so post-disposal emits are counted, not delivered. |
| `B43` | diagnostics: unparseable operation | The event is not sent; counted as dropped | `if (record === undefined)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:22` | an operation `parsePluginOperationRecord` rejects | the record is built with the current `dropped` count (`:21`), so the shell sees how many were lost. |
| `B44` | diagnostics: transport failure | The event is not sent; counted as dropped; the management operation itself is unaffected | `catch (_error) { dropped++` — arm: `send` rejects | `vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:25` | the IPC channel closes mid-delivery | no rejection escapes; the delivery promise always settles. |
| `B45` | diagnostics: record delivered | The record reaches `send` and the shell's diagnostic store | no drop predicate fired — arm: default | `vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:24` | a normal plugin enable operation | default path. |
| `B46` | platform: publish current session | `publish(session)` after each watch update; `null` means signed out | `if (!lifetime.signal.aborted)` — arm: yes (after `account.getPlatformSession()`, `:19`) | `vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:21` | a snapshot after sign-in (`vendor/dsh-harness/apps/desktop-host/tests/platform-session.spec.ts:35-58`) | default path; `watch(lifetime.signal, true)` requests identity changes too (`:17`); `cross: @deepseek-ai/dsh-deepseek-account` owns the account state. |
| `B47` | platform: stale read suppressed | Nothing is published; the shell keeps the previous credential state | `if (!lifetime.signal.aborted)` — arm: no | `vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:21` | a credential read that completes during provider disposal (`vendor/dsh-harness/apps/desktop-host/tests/platform-session.spec.ts:80-103`) | the guard is re-checked after the awaited read, so the stale token never reaches IPC. |
| `B48` | platform: stream ended | `publish(null)` clears the shell's credentials | `if (!lifetime.signal.aborted) publish(null)` — arm: yes | `vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:26` | the watch subscription throws or completes (`vendor/dsh-harness/apps/desktop-host/tests/platform-session.spec.ts:61-78`) | the catch only logs (`:24`); an aborted stream end publishes nothing here because the disposer publishes `null` (B49). |
| `B49` | platform: publisher disposed | Aborts the watch, publishes `null`, and awaits the stream loop | the `accountCtx.effect` disposer runs; `lifetime.abort()` (`:30`) then `publish(null)` (`:31`) | `vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:29` | the `deepseekAccount` provider is removed | credentials are cleared before `await updates` (`:32`), so disposal cannot leave a live token published. |

## Selection paths

```mermaid
flowchart TD
  E1(["Electron spawns lib/index.js with an IPC channel"])
  P1{"process.argv[4] || join(runtimeDir, '..', 'runtime', 'primary-runtime')<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:25"}
  P2{"process.argv[5] === undefined<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:35"}
  P3{"typeof message !== 'object' || message === null || !('type' in message)<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:71"}
  P4{"message.type === 'shutdown'<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:72"}
  P5{"message.type === 'file-drag-cancel'<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:73"}
  P6{"message.type === 'file-drag-resource'<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:77"}
  P7{"message.type === 'quit-inspection'<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:98"}
  P8{"stopping !== undefined || control.quitInspection === undefined<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:103"}
  P9{"message.type !== 'update-tasks'<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:114"}
  P10{"!('requestId' in message) || !Number.isSafeInteger(message.requestId) || !('action' in message) || !['inspect', 'lock', 'unlock'].includes(String(message.action))<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:114"}
  P11{"stopping !== undefined || control.updateTasks === undefined<br/>vendor/dsh-harness/apps/desktop-host/src/index.ts:118"}
  B01["B01 primary-runtime fallback"]
  B02["B02 bundled package manager"]
  B03["B03 shutdown: shutdown-complete + exit"]
  B04["B04 file-drag cancel"]
  B05["B05 file-drag resource reply"]
  B06["B06 quit inspection reply"]
  B07["B07 update-tasks reply"]
  B08["B08 quit fails closed (activeTasks true)"]
  B09["B09 update fails closed (active true)"]
  B10["B10 untyped/unknown message ignored (default)"]
  E1 --> P1
  P1 -- "argv[4] empty" --> B01
  P1 -- "argv[4] set" --> P2
  P2 -- "argv[5] absent" --> P3
  P2 -- "argv[5] set" --> B02
  P3 -- "yes" --> B10
  P3 -- "no" --> P4
  P4 -- "yes" --> B03
  P4 -- "no" --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P6
  P6 -- "yes" --> B05
  P6 -- "no" --> P7
  P7 -- "yes" --> P8
  P7 -- "no" --> P9
  P8 -- "yes" --> B08
  P8 -- "no (inspector available)" --> B06
  P9 -- "yes" --> B10
  P9 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes" --> B09
  P11 -- "no" --> B07
```

```mermaid
flowchart TD
  E2(["node --expose-internals lib/cli.js dsh args"])
  P12{"process.platform === 'win32'<br/>vendor/dsh-harness/apps/desktop-host/src/cli.ts:37"}
  P13{"!install(handler, 1)<br/>vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:19"}
  P14{"event === 0<br/>vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:14"}
  P15{"event === 1<br/>vendor/dsh-harness/apps/desktop-host/src/windows-cli-signals.ts:15"}
  P16{"basename(parent) === 'app.asar'<br/>vendor/dsh-harness/apps/desktop-host/src/cli.ts:13"}
  B11["B11 console handler registration failed"]
  B12["B12 console event 0 to SIGINT"]
  B13["B13 console event 1 to SIGBREAK"]
  B14["B14 other console event to native handling (default)"]
  B15["B15 non-Windows CLI (default)"]
  B16["B16 ASAR runtime layout"]
  B17["B17 prepared runtime layout"]
  E2 --> P12
  P12 -- "yes" --> P13
  P12 -- "no" --> B15
  P13 -- "yes" --> B11
  P13 -- "no" --> P14
  P14 -- "yes" --> B12
  P14 -- "no" --> P15
  P15 -- "yes" --> B13
  P15 -- "no" --> B14
  E2 --> P16
  P16 -- "yes" --> B16
  P16 -- "no" --> B17
```

```mermaid
flowchart TD
  E3a(["formatFatalDiagnostic(error)"])
  E3b(["localDragResource(ctx, address, cancellation?)"])
  E3c(["installDesktopQuitInspection(ctx) returns inspector()"])
  E3d1(["hasDesktopActiveTasks(liveAgents, jobs)"])
  E3d2(["installDesktopUpdateTaskControl(ctx) returns control(action)"])
  E3d3(["connection/request hook"])
  E3e(["plugin-manager/operation event"])
  E3f(["installPlatformSessionPublisher(ctx, publish)"])
  P18{"value instanceof StartupError<br/>vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:28"}
  P19{"value.composition !== undefined<br/>vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:35"}
  P20{"entries.length <= MAX_STARTUP_ENTRY_CHARS<br/>vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:33"}
  P21{"sections.length === 0 || original.length <= MAX_ORIGINAL_ERROR_CHARS<br/>vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:53"}
  P22{"text.length <= MAX_FATAL_DIAGNOSTIC_CHARS<br/>vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:56"}
  P24{"resource?.scope !== 'session'<br/>vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:27"}
  P25{"entry?.type !== 'file'<br/>vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:40"}
  P26{"mapped === undefined<br/>vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:44"}
  P27{"roundTrip.targetKey !== target.targetKey<br/>vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:46"}
  P28{"after?.version !== info.version || after.size !== size<br/>vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:62"}
  P29{"if (stopped)<br/>vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:27"}
  P30{"activity.some(entry => entry.kind === 'schedule')<br/>vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:36"}
  P32{"agent.status === 'running'<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:17"}
  P32b{"agent.inbox.nextTurn.length > 0<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:18"}
  P32c{"agent.inbox.nextStep.length > 0<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:18"}
  P33{"job.status === 'running'<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:20"}
  P33b{"job.status === 'stopping'<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:20"}
  P35{"if (locked)<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:35"}
  P37{"if (action === 'lock')<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:51"}
  P38{"if (action === 'unlock')<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:47"}
  P40{"if (generation !== lockGeneration)<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:58"}
  P41{"if (stopped)<br/>vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:46"}
  P42{"closed || pending.size >= maxPending<br/>vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:20"}
  P43{"record === undefined<br/>vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:22"}
  P46{"if (!lifetime.signal.aborted)<br/>vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:21"}
  P48{"if (!lifetime.signal.aborted) publish(null)<br/>vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:26"}
  B18["B18 composition evidence"]
  B19["B19 composition unavailable line"]
  B20["B20 startup entries truncated"]
  B21["B21 original error truncated"]
  B22["B22 whole diagnostic truncated"]
  B23["B23 plain error report (default)"]
  B24["B24 drag rejects non-Session address"]
  B25["B25 null: not a regular file"]
  B26["B26 null: no stable Host path"]
  B27["B27 null: content changed during read"]
  B28["B28 authorized local resource (default)"]
  B29["B29 quit rejects when unavailable"]
  B30["B30 quit: armed scheduled reminder"]
  B31["B31 quit: quiet inspection (default)"]
  B32["B32 update: active agent work"]
  B33["B33 update: active background job"]
  B34["B34 update: no active work (default)"]
  B35["B35 update: locked, 503"]
  B36["B36 update: admitted request (default)"]
  B37["B37 update: lock"]
  B38["B38 update: unlock"]
  B39["B39 update: inspect (default)"]
  B40["B40 update: lock superseded"]
  B41["B41 update: control after disposal"]
  B42["B42 diagnostics: budget/closed drop"]
  B43["B43 diagnostics: unparseable drop"]
  B44["B44 diagnostics: transport drop"]
  B45["B45 diagnostics: record delivered (default)"]
  B46["B46 platform: publish current session (default)"]
  B47["B47 platform: stale read suppressed"]
  B48["B48 platform: stream ended, publish null"]
  B49["B49 platform: disposal, publish null"]
  E3a --> P18
  P18 -- "no" --> B23
  P18 -- "yes" --> P19
  P19 -- "yes" --> B18
  P19 -- "no" --> B19
  P18 -- "yes (startup entries)" --> P20
  P20 -- "no" --> B20
  E3a --> P21
  P21 -- "no" --> B21
  E3a --> P22
  P22 -- "no" --> B22
  E3b --> P24
  P24 -- "yes" --> B24
  P24 -- "no" --> P25
  P25 -- "yes" --> B25
  P25 -- "no" --> P26
  P26 -- "yes" --> B26
  P26 -- "no" --> P27
  P27 -- "yes" --> B26
  P27 -- "no" --> P28
  P28 -- "yes" --> B27
  P28 -- "no" --> B28
  E3c --> P29
  P29 -- "yes" --> B29
  P29 -- "no" --> P30
  P30 -- "yes" --> B30
  P30 -- "no" --> B31
  E3d1 --> P32
  P32 -- "yes" --> B32
  P32 -- "no" --> P32b
  P32b -- "yes" --> B32
  P32b -- "no" --> P32c
  P32c -- "yes" --> B32
  P32c -- "no" --> P33
  P33 -- "yes" --> B33
  P33 -- "no" --> P33b
  P33b -- "yes" --> B33
  P33b -- "no" --> B34
  E3d2 --> P41
  P41 -- "yes" --> B41
  P41 -- "no" --> P37
  P37 -- "yes" --> P40
  P40 -- "yes" --> B40
  P40 -- "no" --> B37
  P37 -- "no" --> P38
  P38 -- "yes" --> B38
  P38 -- "no" --> B39
  E3d3 --> P35
  P35 -- "yes" --> B35
  P35 -- "no" --> B36
  E3e --> P42
  P42 -- "yes" --> B42
  P42 -- "no" --> P43
  P43 -- "yes" --> B43
  P43 -- "no, send resolves" --> B45
  P43 -- "no, send rejects" --> B44
  E3f --> P46
  P46 -- "yes" --> B46
  P46 -- "no" --> B47
  E3f --> P48
  P48 -- "yes" --> B48
  P48 -- "no" --> B49
  E3f -- "effect disposed" --> B49
```

## Invariants and traps

- `stop()` is idempotent: `stopping ??=` (`vendor/dsh-harness/apps/desktop-host/src/index.ts:58`) means a second `shutdown` message sends no second `shutdown-complete`.
- Shutdown aborts in-flight drag reads and awaits them before the app shutdown (`vendor/dsh-harness/apps/desktop-host/src/index.ts:59-60`), so every pending drag reply settles before `shutdown-complete`.
- `process.exit()` runs only when the application booted (`running !== undefined`, `vendor/dsh-harness/apps/desktop-host/src/index.ts:68`); a startup failure keeps the fatal path and exit code 1 (`vendor/dsh-harness/apps/desktop-host/src/index.ts:140-149`).
- The fatal diagnostic is bounded at 64 KiB including its notice, and every slice removes a trailing high surrogate (`vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:34`, `:54`, `:58`) — truncation must not split a UTF-16 pair.
- The 8 KiB original-error cut is skipped when `sections.length === 0` (`vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:53`): a plain `Error` is never cut at 8 KiB, only at the 64 KiB total.
- Startup metadata is selected, not copied: only `startup.configurationPath`, `entries`, and `composition` are rendered (`vendor/dsh-harness/apps/desktop-host/src/fatal-diagnostic.ts:29-44`); arbitrary startup logger arguments never enter the report (`vendor/dsh-harness/apps/desktop-host/tests/fatal-diagnostic.spec.ts:35-49`).
- Drag authorization goes through the composed filesystem's reads, never a bare `access` check: every byte is read in 64 KiB chunks and the final `stat` must match on `version` and `size` (`vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:51-62`).
- An empty file still issues one read authorization request (`vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:59`); skipping it would authorize a file the policy denies.
- The drag read has a hard 10 s deadline combined with caller cancellation (`AbortSignal.timeout(10_000)`, `vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:36`); `throwIfAborted()` runs before and inside the read loop (`:37`, `:52`, `:61`).
- The drag reply is private to the Electron main process (`vendor/dsh-harness/apps/desktop-host/src/file-drag.ts:11-16`); nothing in it may be forwarded to renderer JavaScript.
- `lock` sets `locked = true` **before** draining (`vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:52-55`): requests arriving during the drain get `503`, and only requests already inside `next()` are awaited. A lock that drains before setting `locked` would admit a request after the inspection.
- `unlock` bumps `lockGeneration` (`vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:47`), which invalidates a draining lock (`:58`); a lock must be re-issued after an unlock. The disposed-context check at `:57` is separate from the superseded check.
- `hasDesktopActiveTasks` counts the global job roster as well as each agent's (`[undefined, ...liveAgents]`, `vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:19`): an ownerless job still blocks quit and update.
- The `503` gate is a context effect and disappears on disposal (`vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:32-34`), while the control function keeps rejecting through `stopped` (`:46`); the two lifetimes are not the same.
- `installOperationDiagnostics` never throws from a delivery (`vendor/dsh-harness/apps/desktop-host/src/operation-diagnostics.ts:25`); on disposal it stops accepting, marks `closed`, and awaits pending deliveries (`:30-33`).
- `installPlatformSessionPublisher` re-checks the abort signal **after** the awaited credential read (`vendor/dsh-harness/apps/desktop-host/src/platform-session.ts:19-21`), so a read that finishes during disposal is dropped instead of published.
- Quit inspection counts only sessions loaded in this process; armed reminders in sessions that were never loaded cannot fire and are not reported (`vendor/dsh-harness/apps/desktop-host/src/quit-inspection.ts:20-22`, `:34`).
- `import.meta.main` (`vendor/dsh-harness/apps/desktop-host/src/index.ts:139`): importing `lib/index.js` has no side effects and exports nothing; only the spawned process boots the Host.
- `DSH_PRIMARY_RUNTIME` is assigned before `loadLayeredEnv('dsh')`/`loadProfileDirectory('dsh', ...)` (`vendor/dsh-harness/apps/desktop-host/src/index.ts:25-30`), so profile evaluation reads the resolved payload path.
- `hasDesktopActiveTasks` treats the `inbox.nextStep` queue as active work (`vendor/dsh-harness/apps/desktop-host/src/update-tasks.ts:18`), which includes a turn waiting for approval; an idle status alone is not enough to authorize installation.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run apps/desktop-host
pnpm vitest run apps/desktop/tests/host-update-tasks.spec.ts apps/desktop/tests/desktop-cli.spec.ts
pnpm run typecheck
```

The Windows console shim has a win32-only real-console suite: `pnpm vitest run apps/desktop/tests/windows-cli-signals.spec.ts` (skipped off Windows). The crash-report renderer consumes `formatFatalDiagnostic` output in `vendor/dsh-harness/apps/desktop/src/crash-report.ts`, exercised by `vendor/dsh-harness/apps/desktop-host/tests/fatal-diagnostic.spec.ts`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` holds the package's specs and `tsdown.config.ts` builds the `index`/`cli` entries; neither is a workspace member.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/desktop-host`
<!-- study:end -->
