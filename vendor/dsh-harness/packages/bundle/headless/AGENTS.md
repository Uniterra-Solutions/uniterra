# @deepseek-ai/dsh-headless

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-headless` is the one-shot profile bundle: what a caller gets from `dsh --profile headless "<task>"` is one Agent turn driven to quiescence, the final assistant text on stdout, and a process exit — no Host, no HTTP server, no browser, and no follow-up turn. The bundle patch rides over `dsh-base` and inserts two function plugins: `headless-startup`, which parses the invocation (task positional, `--session-id`, `--json`, `--permission-mode`, `--approval-policy`, `--add-dir`, `--help`) and publishes the `headlessStartup` service, and `headless-runner`, which resolves or adopts one Agent, owns one durable interval, and maps it to an exit code. `--json` replaces the final-text contract with a bounded newline-delimited event stream owned by `src/json-stream.ts`. The package is not a bin: its caller surface is the two plugin rows plus the `./startup` and `./src/*` entries in `vendor/dsh-harness/packages/bundle/headless/package.json:16-29`, and the profile layer at `vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:1-46`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin row `headless-startup` (function plugin `apply`) | `dsh --profile headless [options] [task...]` — inserted by this bundle's patch (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:15-16`), mounted by the Loader | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:100` |
| Cordis plugin row `headless-runner` (function plugin `apply`) | the same invocation, once `headlessStartup` exists; the patch injects that service and forwards `task`/`sessionId`/`json` (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:19-25`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:456` |
| `--json` projection (exported `projectJsonRun` / `boundJsonLine`) | `--json` on the invocation; also importable as `@deepseek-ai/dsh-headless/src/json-stream.ts` through the `./src/*` export | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:244` |
| Exported bounded-line helper `boundJsonLine` | any writer of one projected event line (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:109`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:132` |

The bundle patch itself is configuration, not an invocation: the launcher applies it over `dsh-base` row by row (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:1-46`), so its values have no branch row of their own; the arms they fix are recorded under Invariants and traps.

## Branches

Every trigger below quotes the deciding line verbatim and names the arm. `cross:` marks a predicate that reads state owned by another member; that member owns the row for the shared machinery, and this file records only the boundary.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | help | `Usage: dsh --profile headless [options] [task...]`, the description, and the Examples block go to stdout; the launcher is asked to exit 0; no `headlessStartup` is published, so the runner row never activates and no task runs | `helpOption('-h, --help', 'show this help')` matches `-h` or `--help` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:57`); no config key participates | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:57` | `dsh --profile headless --help` | cross: `dsh-cmdline` owns the exit and stream routing (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:215-219`, `:183-184`); commander's help path bypasses `program.error`, so `--json` does not turn help into an `error` event |
| `B02` | unsupported `--approval-policy` value | commander's `argument '<value>' is invalid` message and exit 1 (stderr text, or an `error` event on stdout in `--json` mode); nothing runs | the value is not in `.choices([...APPROVAL_POLICIES]))` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:62`), with `APPROVAL_POLICIES = ['ask', 'never']` (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:71`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:62` | `dsh --profile headless --approval-policy always "run the tests"` | cross: `dsh-user-approval` owns the enum; `--json` rendering is the override at `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:106` (see Invariants) |
| `B03` | `-` mixed with other task words | usage error `-` must be the only task argument; nothing runs | `if (program.args.length > 1 && program.args.includes('-'))` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:118`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:118` | `dsh --profile headless - "run the tests"` | `-` is the stdin marker only when it is the sole argument (`B17`) |
| `B04` | blank positional task | usage error `a task is required` even when stdin is not a terminal, so a blank argument never consumes a pipe | `if (program.args.length > 0 && joined.trim() === '')` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:122`), `joined` from `const joined = program.args.join(' ')` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:121`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:122` | `dsh --profile headless "   "` | |
| `B05` | no task and a terminal stdin | usage error `a task is required` instead of blocking on a terminal read | `if (task === undefined && internals.stdinIsTty())` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:126`), `task` from `const task = program.args.length === 0 ? undefined : joined` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:125`), `stdinIsTty: () => process.stdin.isTTY` (`vendor/dsh-harness/packages/bundle/headless/src/startup-internals.ts:12`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:126` | `dsh --profile headless` typed at an interactive shell | the non-TTY arm defers to the pipe (`B17`) |
| `B06` | explicitly empty `--session-id` | usage error `--session-id requires a non-empty session id` | `if (sessionId !== undefined && sessionId.trim() === '')` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:139`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:139` | `dsh --profile headless --session-id "  " "go"` | the trimmed value is validated but the exact string is provided (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:138`, `:150`) |
| `B07` | explicitly empty `--permission-mode` | usage error `--permission-mode requires a non-empty preset name` | `if (options.permissionMode !== undefined && options.permissionMode.trim() === '')` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:142`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:142` | `dsh --profile headless --permission-mode "" "go"` | |
| `B08` | unusable `--add-dir` value | usage error `--add-dir requires an absolute directory path in the execution environment`; otherwise the grants are deduplicated (`new Set`) and handed on | `if (options.addDir?.some(path => !isAbsolute(path) \|\| path.includes('\0')) === true)` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:145`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:145` | `--add-dir ./relative` | absolute means absolute in the execution environment, not on the host; cross: `dsh-sandbox-policy` consumes the list (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:33`) |
| `B09` | accepted invocation (default) | `headlessStartup` is published with the task (words joined by one space, or `-` verbatim), the exact `sessionId`, `json`, the trimmed `permissionMode`, `approvalPolicy`, and the deduplicated `additionalWritableRoots`; the runner row's lazy config resolves and runs | default: none of `B01`-`B08` matches, so the action at `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:117` reaches `ctx.provide(HEADLESS_STARTUP_SERVICE, {` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:148`); config defaults: `json` false (`:151`), `permissionMode`/`approvalPolicy`/`additionalWritableRoots` absent (`:152-154`) | `vendor/dsh-harness/packages/bundle/headless/src/startup.ts:148` | `dsh --profile headless "run the tests"` | default; the task is provided verbatim, never trimmed |
| `B10` | launcher provides no `appExit` | the plugin mount fails with `headless-runner: the launcher must provide ctx.appExit before the tree mounts`; no run, no output, no exit request | `if (exit === undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:460`), `const exit = ctx.get('appExit')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:459`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:460` | mounting the row under a host that provides only `cmdlineArgs` | cross: `dsh-cmdline` provides `appExit`; only the `dsh` launcher runs this profile |
| `B11` | blank `sessionId` from configuration | direct failure `headless-runner: sessionId must not be blank`, reported as `dsh: <message>` and exit 1 (`error` event first in `--json` mode) | `if (config.sessionId !== undefined && config.sessionId.trim() === '')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:334`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:334` | an overlay setting `sessionId: " "` | the CLI check is `B06`; this arm covers a Cordis overlay that bypasses the CLI |
| `B12` | `--permission-mode` on a profile without the preset service | direct failure `headless --permission-mode requires the permissionPresets service`, before the task is read | `if (permissions === undefined) throw new Error('headless --permission-mode requires the permissionPresets service')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:344`), guarded by `if (permissionMode !== undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:343`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:344` | `--permission-mode workspace-write` on a profile without `@deepseek-ai/dsh-permission-presets` | cross: `dsh-permission-presets` owns the service |
| `B13` | permission policy of the run | the run executes under the named preset (resolved at `:345`, set on the Session before the task at `:403`, so it also applies on resume); when the flag is absent the session's saved or default policy applies | `if (permissionMode !== undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:343`) with `const permissionMode = startup?.permissionMode ?? config.permissionMode` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:339`) — the CLI value wins over `config.permissionMode`, whose default is unset | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:343` | `dsh --profile headless --permission-mode workspace-write "fix it"` | cross: `dsh-permission-presets` — `resolve(name)` throws `permission: unknown preset "<name>" (known: …)` (`vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:369-372`) for an unconfigured name |
| `B14` | `--approval-policy` without the approval service | direct failure `headless --approval-policy requires the approval service` | `if (approvalPolicy !== undefined && approval === undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:347`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:347` | `--approval-policy never` on a profile without `@deepseek-ai/dsh-user-approval` | cross: `dsh-user-approval` owns the service |
| `B15` | approval policy recorded only when it differs | a new approval policy is recorded on the Session; when the requested policy already equals the session's, no policy event is appended | `if (approvalPolicy !== undefined && approval?.overrideOf(agent.session) !== approvalPolicy)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:404`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:404` | `--approval-policy never` on a Session already at `never` | cross: `dsh-user-approval` owns `overrideOf` and `setApprovalPolicy` |
| `B16` | CLI directory grants the policy row does not cover | direct failure `headless --add-dir requires the sandbox-policy row to include headlessStartup.additionalWritableRoots; check the profile overlays`, before model work | `if (policy === undefined \|\| requestedRoots.some(root => !policy.additionalWritableRoots?.includes(root)))` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:353`), guarded by `if (requestedRoots !== undefined && requestedRoots.length > 0)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:351`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:353` | an overlay that replaces `sandbox-policy` without forwarding `ctx.headlessStartup.additionalWritableRoots` | cross: `dsh-sandbox-policy` owns the row; the shipped patch forwards the list (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:33`) |
| `B17` | task read from stdin | the whole pipe, trailing newline included, is the task | `config.task === undefined \|\| config.task === '-'` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:358`), read by `internals.readStdin()` (`:359`, `vendor/dsh-harness/packages/bundle/headless/src/runner-internals.ts:16-20`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:358` | `echo "run the tests" \| dsh --profile headless` | read after the guards `B12`-`B16`, so a bad flag never consumes a pipe |
| `B18` | positional task used verbatim | the configured task string is submitted as one user message, unchanged | the false arm of `config.task === undefined \|\| config.task === '-'` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:358`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:358` | `dsh --profile headless "run the tests"` | words are joined by one space in `B09` |
| `B19` | blank task rejected | direct failure `a task is required, for example: dsh --profile headless "run the tests"` | `if (task.trim() === '')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:361`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:361` | `printf '' \| dsh --profile headless` | checked after `B17`/`B18`, so both task sources are covered |
| `B20` | working directory the run records and compares | a fresh Session records the provider-resolved directory, or `process.cwd()` when no `fs` service is mounted; the `--json` opening `session` event reports the same value | `const cwd = fs === undefined ? process.cwd() : fs.processPath(await fs.resolve('.'))` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:387`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:387` | launched from `/repo` with the fs provider mounted → the Session records `/repo` | cross: `dsh-fs`; the same value is compared on adoption (`B32`) |
| `B21` | fresh Session (default identity) | a new Session with identity `session-${randomUUID()}` (`:385`); `--json` reports it in the opening `session` event | `config.sessionId === undefined` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:388`) → `agents.create({ sessionId, meta: { cwd }, agentOptions, setup })` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:389-394`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:388` | `dsh --profile headless "run the tests"` | cross: `dsh-agent` owns `agents.create` |
| `B22` | persisted Session adopted | the Session with the exact id is resumed and driven; this run appends to its history | the false arm of `config.sessionId === undefined` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:388`) → `resolveAgent(...)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:395`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:388` | `--session-id <id printed by an earlier run>` | cross: `dsh-agent` (`agents.resume`), `dsh-session-query` (`observeSession`); re-checked at `:295` and `:401` so a preset appended after a snapshot still refuses (`B29`) |
| `B23` | adoption without `sessionPersistence` | direct failure `headless --session-id requires the sessionPersistence service; the Session would not survive this process` | `if (ctx.get('sessionPersistence') === undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:268`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:268` | adopting on a profile without a persistence row | cross: `dsh-session` owns the service; checked before the query |
| `B24` | adoption without `sessionQuery` | direct failure `headless --session-id requires the sessionQuery service; dsh-base provides it` | `if (query === undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:274`), `const query = ctx.get('sessionQuery')` (`:273`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:274` | adopting on a profile without `@deepseek-ai/dsh-session-query` | cross: `dsh-session-query` |
| `B25` | id already live in this process | refusal `session "<id>" is live in this process, so the one-shot runner cannot own an exclusive run interval`; an adoptability rule that fires first (`:285`) is reported instead | `if (live !== undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:278`), `const live = agents.get(sessionId)` (`:277`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:278` | mounting a second runner in-process for an id this process already holds | cross: `dsh-agent` owns `agents.get`; `whenIdle` is not a single-message signal, so the interval cannot be owned (`:279-284`) |
| `B26` | Session query failure other than a missing log | the underlying query failure propagates as the direct failure, with its own message and code | `if (!(error instanceof SessionQueryError) \|\| error.code !== 'SESSION_QUERY_SESSION_NOT_FOUND') throw error` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:298`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:298` | an unreadable or corrupt Session log | cross: `dsh-session-query` owns `SessionQueryError` and its codes |
| `B27` | unknown Session id | direct failure `session "<id>" does not exist; omit --session-id to start a new Session`; the requested id is never created | the false arm of `!(error instanceof SessionQueryError) \|\| error.code !== 'SESSION_QUERY_SESSION_NOT_FOUND'` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:298`), message at `:303` | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:298` | `--session-id sesssion-typo` | cross: `dsh-session-query` |
| `B28` | malformed `agent-preset/selected` record | refusal `session "<id>" records a malformed agent-preset/selected event and cannot be adopted` | `if (typeof selected !== 'string' \|\| selected === '')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:214`), reading `candidate.data?.agentPreset` of an `agent-preset/selected` event (`:209-211`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:214` | a Session log whose preset-selection event names no preset | cross: `dsh-agent-preset-registry` owns the event; this bundle composes no preset roster and reads the event structurally (`:206-209`) |
| `B29` | Session recorded under an agent preset | refusal `session "<id>" runs under agent preset "<preset>", which the one-shot runner does not compose` | `if (preset !== undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:225`), `preset` from `currentPreset` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:204`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:225` | adopting a Session the GUI created under a named preset | cross: `dsh-agent-preset-registry`; evaluated at `:285`, `:290`, `:295` and `:401` — the last after the resume took the write lease |
| `B30` | subagent Session | refusal `session "<id>" is a subagent session and cannot be driven directly` | `if (header.origin === 'subagent')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:233`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:233` | adopting an id copied from a subagent log | cross: `dsh-subagent` records the `origin` |
| `B31` | Session recorded no working directory | refusal `session "<id>" recorded no working directory, so it cannot be adopted` | `if (header.cwd === undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:236`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:236` | a Session whose header predates cwd recording | |
| `B32` | Session recorded in another directory | refusal `session "<id>" was recorded in "<recorded>", not "<cwd>"` | `if (header.cwd !== cwd)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:239`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:239` | resuming from a different worktree than the one recorded | `cwd` is the provider-resolved value from `B20`, not the launcher's directory |
| `B33` | resume keeps the saved reasoning effort | the resumed run reuses the Session's saved `reasoningEffort` when the route matches and this invocation names none; a different provider/model drops it | `if (configured.reasoningEffort === undefined && previous !== undefined && previous.provider === configured.provider && previous.model === configured.model && previous.reasoningEffort !== undefined)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:376-378`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:376` | `--session-id <id>` with a config that sets provider and model but no effort | cross: `dsh-agent` (`agent.model`), `dsh-agent-default-model` (`currentSelection`); the selection is applied at `:381` |
| `B34` | `--json` output mode | stdout carries the newline-delimited event stream (`session`, `status`, `text`, `thinking`, `tool_call`, `tool_result`, `final`) instead of the final text line; reasoning is not streamed to stderr | `config.json === true` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:408`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:408` | `dsh --profile headless --json "run the tests"` | the projection is created before the task is submitted (`:408` precedes `agent.followup` at `:420`) |
| `B35` | text output mode (default) | non-empty provider reasoning deltas go to stderr under `dsh: reasoning:`, and the final answer is written to stdout followed by one newline | the false arm of `config.json === true` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:408`); reasoning at `:146-153`, answer at `:438` | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:408` | `dsh --profile headless "run the tests"` | default; the reasoning section is closed before any later output (`:128-133`) |
| `B36` | live Agent failure with no later terminal turn | the run fails even if an earlier turn completed: no answer is printed, `dsh: <message>` goes to stderr and the exit is 1 | `if (failure !== undefined) throw failure.error` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:436`), `failure` set at `:411-413` and cleared by a later committed `turn/end` (`:415-416`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:436` | an Agent that errors after its last successful turn | cross: `dsh-agent` emits `agent/error`; the throw is after `sessions.flush` (`:435`) |
| `B37` | turn ended in error | one extra stderr line `dsh: <code>: <message>` before exit 1 | `if (outcome.reason?.kind === 'error')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:440`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:440` | an in-turn model failure | cross: `dsh-agent` owns the `turn/end` reason |
| `B38` | exit 0 | the launcher is asked to exit 0; the answer (or `final` event) has already been written | `outcome.reason?.kind === 'completed'` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:443`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:443` | a task the agent finished normally | `summarize` keeps only the last turn's reason (`:95-108`), so an unterminated final turn cannot inherit an earlier completion |
| `B39` | exit 1 | the launcher is asked to exit 1 for an aborted, errored, or turn-less interval | the false arm of `outcome.reason?.kind === 'completed'` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:443`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:443` | a resumed Session with no new turn | a run with no assistant message prints an empty stdout line and exits 1 |
| `B40` | direct driver failure | `dsh: <message>` on stderr and exit 1; in `--json` mode an `error` event line precedes it and no `final` is written | `if (json) io.stdout.write(…boundJsonLine({ type: 'error', message })…)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:310`), reached from `void run(ctx, config, io).catch((error: unknown) => { fail(io, error, config.json === true) })` (`:464`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:310` | `--session-id` naming a Session that does not exist (`B27`) | cross: the exit request is `dsh-cmdline`'s `appExit`; the event line is bounded by `boundJsonLine` |
| `B41` | child work keeps the run alive | the run does not finish while any child in the tree still has work, or while the parent woke and moved; it finishes only on a fully idle tree with an unchanged sequence | `if (!await subagents?.waitForTreeWork(agent) && agent.status === 'idle' && agent.session.seq === idleSeq)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:429-430`) | `vendor/dsh-harness/packages/bundle/headless/src/index.ts:429` | a task that delegated to a subagent | cross: `dsh-subagent` owns `waitForTreeWork`; the service is optional (`ctx.get('subagents')`, `:424`) |
| `B42` | `tool_result` projected | one `tool_result` line with `callId`, `status`, the joined text result, and the durable `error` object when present | the false arm of `if (event.surfaceOp !== 'append') return` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:304`), status mapping `status: message.isError === true ? 'error' : 'completed'` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:309`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:304` | a shell tool that exited non-zero → `"status":"error"` | cross: `dsh-session` owns `tool/result` and `surfaceOp`; `status` is the tool's, not the shell command's exit code |
| `B43` | replaced `tool_result` dropped | nothing is written; a compaction replacement of an older result never duplicates a `callId` | the true arm of `if (event.surfaceOp !== 'append') return` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:304`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:304` | a compaction that rewrote an old tool result | |
| `B44` | step usage gate | `status`/`step_end` carries `usage` only when every attempt in the step reported a sample; otherwise the field is absent rather than a partial sum | `...complete && usage !== undefined ? { usage } : {}` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:286`), `complete` cleared by `if (next === undefined) return { usage: state.usage, complete: false }` (`:207`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:286` | a retried attempt whose stream carried no usage sample | cross: `dsh-llm` (`lastAssistantStreamChunk`); retried attempts contribute through `assistant/attempt` (`:267-270`) |
| `B45` | whole projected line over the cap | a line that fits is written whole; an over-long line keeps only scalar fields plus `truncated: true`; if even that is too long, only `type` and `truncated` remain | `if (Buffer.byteLength(line, 'utf8') <= limit) return line` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:140`), `limit = maxEventBytes - LINE_TERMINATOR_BYTES` (`:137`) with `MAX_EVENT_BYTES = 32 * 1024` (`:19`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:140` | a `tool_result` carrying a 40 KiB result | the newline is inside the cap; `final` is exempt (`:327`); degradation tiers at `:141-148` |
| `B46` | string and object-key cap | over-long strings and keys are truncated (a split trailing multibyte character is dropped) and the payload gains `truncated: true` | `if (Buffer.byteLength(value, 'utf8') <= maxBytes) return value` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:71`), `MAX_STRING_BYTES = 8 * 1024` (`:16`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:71` | a tool result text longer than 8 KiB | keys are capped the same way at `:60`; the flag is set at `:116`, the split character dropped at `:52-56` |
| `B47` | nesting deeper than 64 | the tail is replaced with the string `[truncated: depth]` and the payload is flagged, instead of recursing until the stack overflows | `if (depth >= MAX_DEPTH)` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:79`), `MAX_DEPTH = 64` (`:66`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:79` | a tool argument nested 64 levels deep | the object arm re-checks the same predicate at `:86` |
| `B48` | empty tool arguments | an empty argument string projects as `{}`, matching what the executor runs | `if (raw === '') return {}` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:156`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:156` | a tool called with no arguments | |
| `B49` | tool arguments JSON cannot round-trip | the raw argument string is projected as text, rather than the `null` that `JSON.stringify` would report for an overflowing number | `return seen.nonFinite ? raw : parsed` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:165`), or `} catch {` (`:166`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:165` | `{"n": 1e400}`, or a non-JSON argument string | |
| `B50` | committed content blocks | each committed block emits one `thinking` (reasoning) or `text` line, in content order; tool-call blocks emit nothing from this arm | `if (block.type === 'reasoning') write({ type: 'thinking', text: block.text })` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:275`), `else if (block.type === 'text') write({ type: 'text', text: block.text })` (`:276`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:275` | a message with a reasoning block followed by a text block | cross: `dsh-session` owns `assistant/message`; only committed messages are projected, never a live attempt |
| `B51` | finishing a disposed projection | no `final` event is written; the stream ends without a terminal event | `if (disposed) return` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:326`) | `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:326` | `dispose()` then `finish()` on a held projection handle | the runner disposes in its `finally` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:447`) after `finish` (`:439`) |

Excluded, or merged into the row that owns the outcome, so the table never carries two rows for one decision:

- the `--json` raw-argv scan `jsonRequested(argv)` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:84-92`, read at `:105`) — merged into the rejection rows `B02`-`B08`: it changes only *where* the same rejection is printed (`error` event on stdout with commander's `error: ` prefix stripped, `:106-115`), and its `--` terminator (`:87`) and option-operand skip (`:89`) sub-arms only decide whether that override is installed for that rejection.
- the `--json` rendering of every direct failure (`if (json)` at `vendor/dsh-harness/packages/bundle/headless/src/index.ts:310`) — merged into `B40`, which owns the failure outcome.
- `await ctx.get('loader')?.await()` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:325`) — a mount-order wait, no alternative outcome.
- `if (agents === undefined || defaultModel === undefined || sessions === undefined) return` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:330`) — a disposal-race guard: it writes nothing and requests no exit, so the launcher owns whatever the caller observes.
- `if (subject !== agent) return` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:135`) and `if (session !== agent.session) return` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:259`) — event-source filters; every event of another Agent is simply not this run's.
- the `event === undefined` throws in `summarize`/`liveEvents` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:92-94`, `:192-194`) — internal consistency checks on a Session the process owns, not a selectable arm.
- `if (!open) return` and `if (!endsWithNewline)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:129-130`) and `if (chunk.text === '') return` (`:147`) — formatting minutiae of the reasoning channel; the caller sees the same text either way.
- `assertNever(chunk, 'headless reasoning stream')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:170`) — closed-union exhaustiveness guard.
- the switch arms whose only trigger is the event or chunk type (`turn/start`, `step/start`, `assistant/attempt`, `tool/call`, `turn/end` at `vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:261-291`) — vocabulary, listed in Scope; only the arms with a predicate beyond the type got rows.
- `options.maxStringBytes ?? MAX_STRING_BYTES` (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:250`) and `options.cwd ?? process.cwd()` (`:320`) — defaults of a tunable, recorded in `B46` and `B20`.
- the `tool_result` field plumbing (`callId`, `status`, the optional `error`) and `resultText`'s text filter (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:301-313`, `:172-178`) — the join that `B42` describes.
- `locale/*.json` and `README*.md` — plugin-market display strings and documentation; no runtime branch in this unit.

## Selection paths

Three blocks, one per entry-point group: the command line (`E1`), the runner's setup and identity decisions (`E2`), and the run interval plus the `--json` projection (`E3`, `E4`). Block 2 ends at the setup outcome each arm produces and hands the resolved Agent to block 3; the guards of blocks 2 and 3 run in the order the table lists them, which the graph does not repeat as edges.

```mermaid
flowchart TD
  E1(["dsh --profile headless [options] [task...]"])
  P1{"-h or --help matches helpOption<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:57"}
  P2{"value is one of APPROVAL_POLICIES<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:62"}
  P3{"program.args.length > 1 && program.args.includes('-')<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:118"}
  P4{"program.args.length > 0 && joined.trim() === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:122"}
  P5{"task === undefined && internals.stdinIsTty()<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:126"}
  P6{"sessionId !== undefined && sessionId.trim() === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:139"}
  P7{"options.permissionMode !== undefined && options.permissionMode.trim() === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:142"}
  P8{"options.addDir?.some(path => !isAbsolute(path) || path.includes('\0')) === true<br/>vendor/dsh-harness/packages/bundle/headless/src/startup.ts:145"}
  B01["B01 help on stdout, exit 0, no headlessStartup"]
  B02["B02 rejected: unsupported --approval-policy"]
  B03["B03 rejected: `-` mixed with other task words"]
  B04["B04 rejected: blank positional task"]
  B05["B05 rejected: no task and stdin is a terminal"]
  B06["B06 rejected: empty --session-id"]
  B07["B07 rejected: empty --permission-mode"]
  B08["B08 rejected: relative or NUL --add-dir"]
  B09["B09 default: headlessStartup published"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "no" --> B02
  P2 -- "yes" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> B09
```

```mermaid
flowchart TD
  E2(["headless-runner mounts with the config the CLI published"])
  P9{"exit === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:460"}
  P10{"config.sessionId !== undefined && config.sessionId.trim() === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:334"}
  P11{"permissionMode !== undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:343"}
  P12{"permissions === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:344"}
  P13{"approvalPolicy !== undefined && approval === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:347"}
  P14{"approval?.overrideOf(agent.session) !== approvalPolicy<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:404"}
  P15{"requestedRoots !== undefined && requestedRoots.length > 0<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:351"}
  P16{"policy === undefined || requestedRoots.some(root => !policy.additionalWritableRoots?.includes(root))<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:353"}
  P17{"config.task === undefined || config.task === '-'<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:358"}
  P18{"task.trim() === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:361"}
  P19{"task.trim() === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:361"}
  P20{"fs === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:387"}
  P21{"config.sessionId === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:388"}
  P22{"ctx.get('sessionPersistence') === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:268"}
  P23{"query === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:274"}
  P24{"live !== undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:278"}
  P25{"typeof selected !== 'string' || selected === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:214"}
  P26{"preset !== undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:225"}
  P27{"header.origin === 'subagent'<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:233"}
  P28{"header.cwd === undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:236"}
  P29{"header.cwd !== cwd<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:239"}
  P30{"!(error instanceof SessionQueryError) || error.code !== 'SESSION_QUERY_SESSION_NOT_FOUND'<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:298"}
  P31{"configured.reasoningEffort === undefined && previous !== undefined && previous.provider === configured.provider && previous.model === configured.model && previous.reasoningEffort !== undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:376"}
  B10["B10 direct failure: no appExit from the launcher"]
  B11["B11 direct failure: blank sessionId from configuration"]
  B12["B12 direct failure: --permission-mode without the preset service"]
  B13["B13 run uses the requested preset, else the saved policy"]
  B14["B14 direct failure: --approval-policy without the approval service"]
  B15["B15 approval policy recorded only when it differs"]
  B16["B16 direct failure: --add-dir grant not covered by the policy row"]
  B17["B17 task read from stdin"]
  B18["B18 positional task used verbatim"]
  B19["B19 direct failure: blank task"]
  B20["B20 working directory recorded and compared"]
  B21["B21 fresh Session: session-uuid"]
  B22["B22 persisted Session adopted"]
  B23["B23 direct failure: no sessionPersistence"]
  B24["B24 direct failure: no sessionQuery"]
  B25["B25 refusal: id already live in this process"]
  B26["B26 query failure propagated unchanged"]
  B27["B27 refusal: unknown Session id"]
  B28["B28 refusal: malformed agent-preset record"]
  B29["B29 refusal: Session runs under an agent preset"]
  B30["B30 refusal: subagent Session"]
  B31["B31 refusal: Session recorded no cwd"]
  B32["B32 refusal: Session recorded in another directory"]
  B33["B33 resume keeps the saved reasoningEffort"]
  E2 --> P9
  P9 -- "yes" --> B10
  E2 --> P10
  P10 -- "yes" --> B11
  E2 --> P11
  P11 -- "yes, preset requested" --> P12
  P12 -- "yes: service absent" --> B12
  P12 -- "no: resolved and set before the task" --> B13
  E2 --> P13
  P13 -- "yes" --> B14
  E2 --> P14
  P14 -- "yes: differs from the session policy" --> B15
  E2 --> P15
  P15 -- "yes: grants requested" --> P16
  P16 -- "yes: not covered by the policy row" --> B16
  E2 --> P17
  P17 -- "yes: omitted or `-`" --> P18
  P18 -- "no: the pipe is the task" --> B17
  P18 -- "yes" --> B19
  P17 -- "no: positional words" --> P19
  P19 -- "no: used verbatim" --> B18
  P19 -- "yes" --> B19
  E2 --> P20
  P20 -- "either arm: fs.processPath(fs.resolve('.')) when mounted, process.cwd() otherwise" --> B20
  E2 --> P21
  P21 -- "yes" --> B21
  P21 -- "no: adopt the id" --> P22
  P22 -- "yes" --> B23
  P22 -- "no" --> P23
  P23 -- "yes" --> B24
  P23 -- "no" --> P24
  P24 -- "yes: an owner may still drive it" --> B25
  P24 -- "no" --> P25
  P25 -- "yes: preset record is not a name" --> B28
  P25 -- "no" --> P26
  P26 -- "yes" --> B29
  P26 -- "no" --> P27
  P27 -- "yes" --> B30
  P27 -- "no" --> P28
  P28 -- "yes" --> B31
  P28 -- "no" --> P29
  P29 -- "yes: different directory" --> B32
  P29 -- "no" --> P30
  P30 -- "the query threw: another code" --> B26
  P30 -- "the query threw: SESSION_QUERY_SESSION_NOT_FOUND" --> B27
  P30 -- "the resume returned a Session" --> B22
  E2 --> P31
  P31 -- "yes: same route and no requested effort" --> B33
```

```mermaid
flowchart TD
  E3(["resolved Agent and its owned interval (firstSeq..seq)"])
  E4(["one committed Session event of the projected Agent"])
  P32{"config.json === true<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:408"}
  P33{"failure !== undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:436"}
  P34{"outcome.reason?.kind === 'error'<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:440"}
  P35{"outcome.reason?.kind === 'completed'<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:443"}
  P36{"if (json)<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:310"}
  P37{"!await subagents?.waitForTreeWork(agent) && agent.status === 'idle' && agent.session.seq === idleSeq<br/>vendor/dsh-harness/packages/bundle/headless/src/index.ts:429"}
  P38{"event.surfaceOp !== 'append'<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:304"}
  P39{"...complete && usage !== undefined<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:286"}
  P40{"Buffer.byteLength(line, 'utf8') <= limit<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:140"}
  P41{"Buffer.byteLength(value, 'utf8') <= maxBytes<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:71"}
  P42{"depth >= MAX_DEPTH<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:79"}
  P43{"raw === ''<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:156"}
  P44{"seen.nonFinite ? raw : parsed<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:165"}
  P45{"block.type === 'reasoning' then block.type === 'text'<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:275"}
  P46{"disposed<br/>vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:326"}
  B34["B34 --json: bounded event stream on stdout"]
  B35["B35 default text mode: answer on stdout, reasoning on stderr"]
  B36["B36 live Agent error with no later terminal turn fails the run"]
  B37["B37 turn ended in error: dsh code and message on stderr"]
  B38["B38 exit 0"]
  B39["B39 exit 1"]
  B40["B40 direct failure: dsh line, plus an error event in --json"]
  B41["B41 child work keeps the run alive"]
  B42["B42 tool_result line, status error or completed"]
  B43["B43 replaced tool_result not projected"]
  B44["B44 step_end usage only when every attempt sampled"]
  B45["B45 line over 32 KiB degraded to scalars, then type and truncated"]
  B46["B46 string or key over 8 KiB truncated and flagged"]
  B47["B47 nesting at 64 levels cut to truncated: depth"]
  B48["B48 empty tool arguments projected as {}"]
  B49["B49 unparseable tool arguments kept as raw text"]
  B50["B50 thinking and text lines in content order"]
  B51["B51 finish after dispose writes no final"]
  E3 --> P32
  P32 -- "yes" --> B34
  P32 -- "no" --> B35
  E3 --> P33
  P33 -- "yes: no committed terminal after it" --> B36
  E3 --> P34
  P34 -- "yes" --> B37
  E3 --> P35
  P35 -- "yes" --> B38
  P35 -- "no" --> B39
  E3 --> P36
  P36 -- "either arm: dsh line on stderr; --json writes the error event first" --> B40
  E3 --> P37
  P37 -- "no: child work or a moved sequence" --> B41
  E4 --> P38
  P38 -- "no: append" --> B42
  P38 -- "yes: compaction replacement" --> B43
  E4 --> P39
  P39 -- "either arm: usage present only when complete" --> B44
  E4 --> P40
  P40 -- "either arm: unchanged, or scalars, or type and truncated" --> B45
  E4 --> P41
  P41 -- "either arm: unchanged, or truncated with the flag" --> B46
  E4 --> P42
  P42 -- "yes: cut at the depth with truncated: depth" --> B47
  E4 --> P43
  P43 -- "yes" --> B48
  E4 --> P44
  P44 -- "non-finite, or JSON.parse threw" --> B49
  E4 --> P45
  P45 -- "reasoning then text, in content order" --> B50
  E4 --> P46
  P46 -- "yes: already disposed" --> B51
```

## Invariants and traps

- The setup guards run before stdin is read: permission, approval, and directory-grant validation (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:343-356`) precede `internals.readStdin()` (`:358-360`). Moving the read earlier would make a bad flag consume a supervisor's pipe, and the ordering is not asserted by a type.
- A `SessionId` is opaque, so whitespace is part of the identity: emptiness is validated on the trimmed value (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:139`, `vendor/dsh-harness/packages/bundle/headless/src/index.ts:334`) but the exact string is provided (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:138`, `:150`) and used verbatim (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:385`). Trimming it in the provider would silently rename sessions.
- Adoption is re-checked, not checked once: `assertAdoptable` runs before the live-Agent refusal (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:285`), on the observation snapshot (`:290`), on the log the resume actually attached (`:295`), and again before the task is submitted (`:401`). A preset selection appended after any snapshot therefore still refuses, and a Session adopted while blank cannot be driven under a different composition.
- Only the owned interval is summarized: `const firstSeq = agent.session.seq` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:407`) bounds `summarize` (`:89`); events before the interval's first `turn/start` are ignored (`:100`), and `turn/start` resets `reason = undefined` (`:97`) so an earlier completed turn can never make a later unterminated turn read as complete. The test at `vendor/dsh-harness/packages/bundle/headless/tests/headless.spec.ts:257` and `:545` pins both halves.
- The answer and the turn reason are read after `await sessions.flush(agent.session)` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:435`), from the durable log, not from live state. Printing the live answer before the flush would let a persisted run lose the text it reported.
- The `finally` disposes the projection, the reasoning listener, and both error listeners (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:444-448`); the `--json` `final` is written before that (`:439`) and is deliberately *not* bounded (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:327`), because it is the lossless answer. Every other projected string is capped at 8 KiB (`:16`), every line at 32 KiB including its newline (`:19`, `:137`), and nesting at 64 levels (`:66`).
- `--json` owns stdout: the error override replaces `program.error` (`vendor/dsh-harness/packages/bundle/headless/src/startup.ts:105-115`) so a usage rejection still yields a parseable stream, and the projection opens with `session` before the subscription (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:320-321`) — a caller must create the projection before submitting the task. Commander's help path bypasses `program.error`, so `--help` stays plain text on stdout even with `--json`.
- Exit status and `final.reason` are separate facts: a well-formed stream can end with `"reason":{"kind":"error"}` or `null` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:443`), and a direct failure writes `error` with no `final` (`:310`). A supervisor must require both exit 0 and `reason.kind === "completed"`.
- The exit request is the launcher's `appExit`, read through `ctx.get('appExit')` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:459`); without it the plugin mount throws (`:460`). Starting the profile through anything but the `dsh` launcher therefore fails at startup — not enforced by any check in this package.
- The patch is the composition: `sandbox-policy` is replaced with `mode: process.env.DSH_PERMISSION_MODE ?? 'workspace-write'`, `workspaceRoot: process.cwd()`, and `additionalWritableRoots: ctx.headlessStartup.additionalWritableRoots` (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:28-33`), while `hmr`, `credentials`, `authorization`, and `deepseek-account` are disabled (`:35-46`). An overlay that replaces the policy row must forward the same roots or the run fails with `B16` before model work.
- The runner row's injected service and its own requirements both apply: the patch's `inject: [headlessStartup]` (`vendor/dsh-harness/packages/bundle/headless/cordis.patch.yml:21`) merges with `export const inject = ['agentDefaultModel', 'agents', 'sessions']` (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:45`); a profile that omits either set leaves the row inactive, and the CLI's `dsh:` output stays empty.
- Reasoning on stderr is live, the JSON stream is not: default mode forwards non-empty provider reasoning deltas as they stream (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:146-153`), while `--json` projects only committed blocks (`vendor/dsh-harness/packages/bundle/headless/src/json-stream.ts:272-277`). A retried or discarded attempt therefore never reaches the stream, and the two channels can differ.
- One-shot means no follow-up: the loop stops when the tree is idle with an unchanged sequence (`vendor/dsh-harness/packages/bundle/headless/src/index.ts:429-430`), then flushes and exits. There is no path that waits for a second user message.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/bundle/headless/tests/startup.spec.ts packages/bundle/headless/tests/headless.spec.ts packages/bundle/headless/tests/json-stream.spec.ts packages/bundle/headless/tests/terminal-failures.spec.ts
pnpm run typecheck
```

Composition smoke, no API key needed (prints the command's own help and exits 0, starting nothing):

```
cd vendor/dsh-harness
pnpm dsh --profile headless --help
```

One real run (needs `DEEPSEEK_API_KEY`), cheapest shape: `pnpm dsh --profile headless --json "reply with the word ok"` — the stream must open with `session`, close with `final`, and the process must exit 0 with `final.reason.kind === "completed"`.

## Nested package roots

None — this directory is a leaf. `src/` holds five files and no subdirectory owns an entry point; `tests/fixtures/provider-cwd.ts` is a fixture and `locale/*.json` are plugin-market display strings.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/bundle/headless`
<!-- study:end -->
