# terminal-controller

<!-- study:begin -->
## Scope

Session-owned interactive terminals for the Web sidebar and Agent tools. The Host half (`@deepseek-ai/dsh-api-terminal-controller`, default export `TerminalController`) allocates PTY-backed shells in the Session's execution environment under deployment limits, discovers shells, streams whole terminal rosters, attaches a duplex screen/input Remote stream, renders bounded screen pages, and closes complete provider-owned process ranges with retryable cleanup and unattended reclamation. The Client half (`./client`, service `webTerminals`) is the React-free browser model: one reconnecting view per sidebar occurrence, saved content-to-terminal bindings, shared per-Session discovery, a per-window retention hold, and browser-local close requests. Host and Client have separate compiler faces (`tsconfig.host.json`, `tsconfig.client.json`) and never share runtime state beyond the generated Remote namespace.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `TerminalController` (default export) | `ctx.plugin(TerminalController, config)`; service `ctx.terminalController` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:108` |
| Remote `environment` | `remote.terminal.environment(agent, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:153` |
| Remote `shells` | `remote.terminal.shells(agent, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:168` |
| Remote `list` | `remote.terminal.list(sessionId)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:179` |
| Remote `create` | `remote.terminal.create(agent, { id, cols, rows, shellPath? }, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:193` |
| Remote `watch` (stream) | `remote.terminal.watch(sessionId, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:278` |
| Remote `retain` (stream) | `remote.terminal.retain(sessionId, id, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:312` |
| Remote `attach` (duplex stream) | `remote.terminal.attach(agent, id, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:329` |
| Remote `rename` | `remote.terminal.rename(agent, id, title)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:342` |
| Remote `close` | `remote.terminal.close(agent, id)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:354` |
| In-process `openForAgent` | `ctx.terminalController.openForAgent(agent, request, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:222` |
| In-process `readScreen` | `ctx.terminalController.readScreen(agent, id, request)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:253` |
| In-process `inspectActivity` | `ctx.terminalController.inspectActivity(agent, id)` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:267` |
| `AgentTerminal` handle | result of `openForAgent`: `write`, `signal`, `read`, `mark`, `close` | `vendor/dsh-harness/packages/api/terminal-controller/src/agent.ts:45` |
| Client plugin `apply` / `inject` | `ctx.plugin(client)`; service `ctx.webTerminals` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:321` |
| Client `view` | `ctx.webTerminals.view(sessionId, key, contentId, terminalId?, shellPath?)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:104` |
| Client `watch` | `ctx.webTerminals.watch(sessionId, listener)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:127` |
| Client `boundTerminal` / `bind` | `ctx.webTerminals.boundTerminal(...)` / `.bind(...)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:137` |
| Client `isRepresented` | `ctx.webTerminals.isRepresented(sessionId, id)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:159` |
| Client `launchShells` / `selectShell` | `ctx.webTerminals.launchShells(sessionId, signal)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:180` |
| Client `close` / `retryClose` | `ctx.webTerminals.close(sessionId, key, contentId, terminalId?)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:200` |
| Client `retainTabs` / `recover` | `ctx.webTerminals.retainTabs(tabs)`, `.recover(sessionId, refresh?)` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:219` |
| `TerminalView` (exported by `./client`) | `view(...).mount()`, `.write()`, `.resize()`, `.close()` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:69` |
| Generated `./typert`, `./remote` descriptors | `import '@deepseek-ai/dsh-api-terminal-controller/remote'` | `vendor/dsh-harness/packages/api/terminal-controller/package.json:29` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | existing terminal reused | `create` returns the committed terminal's info; no second process starts | `if (existing !== undefined) return existing.info` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:201`); the pending arm waits for the same id at `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:203` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:201` | a second `create` with a running terminal's `id` | idempotency; a repeated identity never allocates twice |
| `B02` | Session terminal quota | rejects with `RemoteError('terminal/limit-reached')`; no process starts | `new Set([...owner.terminals.keys(), ...owner.pending.keys(), ...owner.allocations.keys()]).size >= this.config.maxTerminals` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:410`), config `maxTerminals=8` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:115`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:410` | the 9th `create` for one Session | counts running, pending and failed-allocation records; reached from `create` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:208`) and `openForAgent` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:228`) |
| `B03` | invalid terminal identity | rejects with `Invalid terminal identity` before any owner state changes | `if (!/^[\w-]{1,128}$/u.test(request.id)) throw new Error('Invalid terminal identity')` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:195`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:195` | `id: '../x'` | the id must match `[\w-]{1,128}` |
| `B04` | dimensions outside limits | rejects with `Terminal dimensions exceed the configured limits`; no PTY opens | `!Number.isSafeInteger(cols) \|\| cols < 2 \|\| cols > this.config.maxCols \|\| !Number.isSafeInteger(rows) \|\| rows < 1 \|\| rows > this.config.maxRows` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:522`), config `maxCols=500` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:117`), `maxRows=200` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:118`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:522` | `cols: 501` | shared by `create` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:196`) and `openForAgent` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:225`) |
| `B05` | closed identity refused | rejects with `terminal/unavailable`; the closed id is never recreated | `if (owner.closedIds.has(id)) throw new RemoteError('terminal/unavailable', 'Terminal was closed in this Session', {})` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:518`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:518` | `create` with the id `close` just removed | reached through `requireOpen` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:199`); `close` records the id at `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:356` |
| `B06` | execution-environment default shell | the terminal starts under the provider's declared default shell, else `/bin/sh` on POSIX or `cmd.exe` on Windows; args `['-i']`, or `['-NoLogo']` for PowerShell and `[]` for cmd | `request.shellPath === undefined` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:438`), config `shell` omitted (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:111`), `environment.defaultShell ?? (environment.platform === 'windows' ? 'cmd.exe' : '/bin/sh')` (`vendor/dsh-harness/packages/api/terminal-controller/src/shells.ts:18`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:438` | `create` with no `shellPath` | cross: `@deepseek-ai/dsh-subprocess` owns `terminalEnvironment` and executable resolution |
| `B07` | requested shell not discovered | rejects with `Selected shell is not available in this execution environment`; no substitute shell is launched | `if (shell === undefined) throw new Error('Selected shell is not available in this execution environment')` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:441`), config `shellCandidates=['zsh', 'bash', 'fish', 'pwsh', 'powershell', 'cmd']` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:114`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:441` | `shellPath: '/opt/nope/zsh'` | cross: `@deepseek-ai/dsh-subprocess` verifies each candidate |
| `B08` | invalid display title | `openForAgent` and `rename` reject with `Terminal title must contain 1–120 characters` | `if (title.trim().length === 0 \|\| title.length > 120) throw new Error('Terminal title must contain 1–120 characters')` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:103`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:103` | `title: '   '` | length is checked before trimming; the default arm returns the trimmed title (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:104`) |
| `B09` | Agent terminal quota | rejects with `terminal/limit-reached`; no Agent terminal starts | `if (controlled.size >= this.config.maxAgentTerminals) throw new RemoteError('terminal/limit-reached', 'Session Agent terminal limit reached', { limit: this.config.maxAgentTerminals })` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:233`), config `maxAgentTerminals=4` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:116`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:233` | a 5th running agent-controlled terminal | `controlled` counts `origin === 'agent' && control === 'agent' && state === 'running'` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:231`) plus pending Agent allocations (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:229`) |
| `B10` | unrestricted Agent shell | the shell argv is launched without a sandbox wrapper | `if (policy.mode === 'danger-full-access') return argv` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:503`), request field `policy.mode` | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:503` | policy `danger-full-access` | cross: `@deepseek-ai/dsh-sandbox` owns the `SandboxExecutionPolicy` value |
| `B11` | confined launch without sandbox provider | rejects before allocation | `if (sandbox === undefined) throw new Error(\`Agent terminals in sandbox mode "${policy.mode}" require a sandbox provider in the execution environment\`)` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:505`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:505` | `workspace-write` policy with no `sandbox` service | cross: `@deepseek-ai/dsh-sandbox` provides `ctx.sandbox` |
| `B12` | confined POSIX history | the shell env gets `HISTFILE=/tmp/dsh-agent-history-<id>` under `workspace-write` (removed after exit), and `HISTFILE=''` for other confined modes | `const confined = platform === 'posix' && request.policy.mode !== 'danger-full-access'` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:458`), with `const keepsHistory = platform === 'posix' && request.policy.mode === 'workspace-write'` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:457`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:458` | a POSIX `workspace-write` Agent terminal | `release` deletes the file (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:466`); cross: `@deepseek-ai/dsh-subprocess` owns `terminalEnvironment().platform` |
| `B13` | new user terminal with the requested shell | a process is spawned and `origin: 'user'`, `control: 'user'` is published | the absence of `B01`–`B05` and `B07`; `return (await this.allocate(agent, owner, request.id, launchSignal => this.userLaunch(agent, request, launchSignal), signal)).info` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:209`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:209` | first `create` with a valid id and a discovered `shellPath` | default; config `scrollback=1000` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:119`), `disposeGraceMs=1000` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:122`) and `maxBufferedBytes=2097152` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:120`) reach the PTY at `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:548` |
| `B14` | new Agent terminal without POSIX history handling | a confined non-POSIX terminal is committed with `origin: 'agent'`, `control: 'agent'` and its `sandboxMode` | the absence of `B08`–`B12`; `const terminal = await this.allocate(agent, owner, id, launchSignal => this.agentLaunch(agent, id, launch, launchSignal), signal)` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:238`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:238` | a `workspace-write` Agent terminal on Windows | default; the title is trimmed at `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:224` and the handle closes through `this.close` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:239`) |
| `B15` | list of an unknown Session | returns `[]`; no Agent is activated | `if (owner === undefined) return []` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:181`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:181` | `list` for a Session that never created a terminal | `watch` yields the same empty set (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:291`) |
| `B16` | list of retained terminals | returns `WebTerminalInfo` for every retained terminal and pending allocation | the absence of `B15`; `return [...owner.terminals.values(), ...owner.allocations.values()].map(terminal => terminal.info)` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:182`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:182` | a Session with one running terminal and one failed allocation | default; failed allocations appear with `state: 'failed'` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:558`) |
| `B17` | terminal identity missing | `readScreen`, `attach`, `rename` and `inspectActivity` reject with `RemoteError('terminal/unavailable')` | `if (terminal === undefined) throw new RemoteError('terminal/unavailable', 'Terminal no longer exists in this Session', {})` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:512`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:512` | an id belonging to another Session | `terminal()` also calls `requireOpen` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:513`); `close` does not use this path |
| `B18` | attach: write command | the text is written to the PTY and an `ack` frame carries the command's sequence | `case 'write':` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:136`) | `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:136` | `{ type: 'write', sequence: 1, data: 'ls\r' }` | the ack is pushed at `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:158`; a sequence gap fails first at `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:130` |
| `B19` | input command exceeds `maxInputBytes` | the attachment fails; the rejected command is not replayed | `if (Buffer.byteLength(command.data, 'utf8') > limits.maxInputBytes) throw new Error('Terminal input exceeds the configured limit')` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:137`), config `maxInputBytes=65536` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:121`) | `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:137` | a 70 KiB paste | the failure reaches `follower.fail` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:106`) |
| `B20` | typed input takes control | `control` becomes `'user'`, a `state` frame is broadcast, and the write is still applied | `if (command.typed === true && this.info.control === 'agent')` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:139`) | `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:139` | the person types one key into an Agent terminal | control never returns (`vendor/dsh-harness/packages/api/terminal-controller/src/types.ts:66`); later Agent writes fail with `user-control` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:307`) |
| `B21` | attach: resize command | the PTY and emulator are resized and a `state` frame is broadcast | `case 'resize':` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:146`), bounds `command.cols < 2 \|\| command.cols > limits.maxCols` / `command.rows < 1 \|\| command.rows > limits.maxRows` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:147`), config `maxCols=500` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:117`), `maxRows=200` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:118`) | `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:146` | `{ type: 'resize', sequence: 2, cols: 120, rows: 40 }` | out-of-range dimensions fail the attachment at `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:148` |
| `B22` | input refused without detaching | the command gets `ack.refusal` `read-only` or `not-running`, and the attachment stays open with `writable: false` | `if (this.controller !== follower \|\| !follower.active) throw new RemoteError('terminal/control-unavailable', 'Terminal input is controlled by another attachment', { reason: 'read-only' })` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:356`); not-running arm `this.exited \|\| this.closing !== undefined \|\| this.info.state !== 'running'` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:355`); the `writable` flag at `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:171` | `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:356` | a second window types into a terminal another attachment controls | the refusal ack is built at `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:161` |
| `B23` | screen read after release | rejects with `terminal/unavailable` | `if (terminal.screenReleased) throw new RemoteError('terminal/unavailable', 'Terminal was closed in this Session', {})` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:256`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:256` | `readScreen` after `close` settled | `screenReleased` is set after process cleanup (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:348`) |
| `B24` | screen page returned | the newest-relative page of rendered text is returned | the absence of `B17` and `B23`; `return terminal.readScreen(request)` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:257`) and `pageLines(renderLines(buffer, 0, lastContentRow(buffer) + 1), request)` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:279`) | `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:279` | `{ offset: 0, count: 20, maxBytes: 4096 }` | default; `drain()` runs first (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:255`); the byte bound is applied in `vendor/dsh-harness/packages/api/terminal-controller/src/screen.ts:57` |
| `B25` | retention hold on an unavailable terminal | the hold stream throws `terminal/unavailable` | `if (terminal === undefined \|\| owner?.closedIds.has(id) === true \|\| owner?.lifetime.signal.aborted === true)` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:315`), second guard `if (this.closing \|\| this.disposed)` (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:45`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:315` | `retain` after the Session owner was disposed | a hold never creates a process |
| `B26` | hold acknowledged | yields `{ type: 'retained' }` and holds the process until the stream is cancelled | the absence of `B25`; `try { yield { type: 'retained' }; await ended.promise }` (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:60`) | `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:60` | a sidebar tab opened for an existing terminal | default; each hold cancels the unattended timer (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:58`) |
| `B27` | close a committed terminal | the provider process range is terminated and the terminal record removed; the id stays closed | `if (terminal !== undefined)` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:360`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:360` | `close` of a running terminal | `owner.closedIds.add(id)` runs first (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:356`) and a pending create is awaited (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:358`); a cleanup failure keeps `closing` retryable (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:350`) |
| `B28` | close with no committed terminal | a pending/failed allocation is cleaned, or nothing happens; repeated closes succeed | the absence of `B27`; `if (allocation === undefined) return` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:365`) with the allocation arm `await allocation.cleanup.close()` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:366`) | `vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:365` | `close` of an id whose spawn failed | default |
| `B29` | unattended reclamation | the terminal is closed after continuous confirmed idle time with no holds | `if (now - this.idle.since >= this.policy.unattendedTimeoutMs) await this.close()` (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:126`), config `unattendedTimeoutMs=7200000` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:123`), `activityPollIntervalMs=30000` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:124`) | `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:126` | a shell idle for two hours with no window hold | cross: `@deepseek-ai/dsh-subprocess` owns `inspectActivity()`; busy or unknown activity clears the deadline (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:122`) |
| `B30` | terminal retained | the process stays alive and the observation repeats | `if (!this.closing && (this.holders.size > 0 \|\| this.policy.unattendedTimeoutMs === 0)) return` (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:101`), config `unattendedTimeoutMs=7200000`; `0` disables reclamation | `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:101` | `unattendedTimeoutMs: 0` in `cordis.yml` | default; ownership is re-checked at `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:120` and the twice-interval gap at `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:123`; `cleanupRetryMs=60000` retries a failed close (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:79`) |
| `B31` | view model reused | the same sidebar occurrence returns the same `TerminalView` and state | `if (view === undefined)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:108`) is not taken | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:108` | two components ask for the same `key` | no second stream or allocation |
| `B32` | view restores a saved identity | the saved Host id is reused and `createWhenMissing` is false | `const saved = terminalId ?? this.bindings.get(sessionId, contentId)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:109`), `saved === undefined` false at `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:112` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:109` | reload restores a tab bound to a running terminal | binding key prefix `dsh.terminal.binding.v1.` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/bindings.ts:5`); unavailable storage falls back to this window's memory (`vendor/dsh-harness/packages/api/terminal-controller/src/client/bindings.ts:21`) |
| `B33` | view mints a fresh identity | a new `WebTerminalId` is generated and the view may create | the absence of `B32`; `const id = saved ?? randomUUID() as WebTerminalId` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:110`), `saved === undefined` true at `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:112` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:110` | a new tab with no saved binding | default |
| `B34` | restored terminal adopted | the listed terminal's metadata is adopted; no `create` is sent | `if (info !== undefined) this.adopt(info)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:138`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:138` | a restored tab whose terminal is still listed | `info = available?.get(this.id)` from shared discovery |
| `B35` | new terminal with an explicit shell | a create request carries the caller's `shellPath` | `else if (this.createWhenMissing) {` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:139`) with `path` defined; `await this.create(valueOf(environment), path)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:148`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:139` | the guide passes `/opt/homebrew/bin/fish` | default arm of the shell dispatch; the PTY starts at `Math.min(80, maxCols) × Math.min(24, maxRows)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:162`) |
| `B36` | recovered terminal is gone | fails with `TerminalViewError('missingTerminal')` instead of creating a replacement | `else throw new TerminalViewError('missingTerminal')` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:150`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:150` | a restored tab whose process ended elsewhere | maps to issue `missingTerminal` and removes the inventory entry (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:408`) |
| `B37` | shell chosen from the browser preference | the remembered shell is used when discovered, else the first discovered shell, else the Host default | `if (path === undefined)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:141`), `path = shells.find(shell => shell.path === previous)?.path ?? shells[0]?.path` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:144`), preference key `dsh.terminal.shell` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/shell-preference.ts:2`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:141` | the last selected `/bin/bash` is still installed | the choice is recorded at `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:147`; no shell at all leaves `path` undefined and the Host resolves its default |
| `B38` | raw input exceeds `maxInputBytes` | fails the view with issue `inputFull` and detaches | `if (attachment.bytes + bytes > (state.environment?.maxInputBytes ?? 0)) { this.failInput(new TerminalViewError('inputFull')); return }` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:235`), config `maxInputBytes=65536` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:121`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:235` | typing far past 64 KiB without acknowledgements | unacknowledged bytes are counted until `ack` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:369`) |
| `B39` | encoded input frame exceeds its budget | same `inputFull` failure and detach | `attachment.bufferedBytes + frameBytes > (this.state.getSnapshot().environment?.maxBufferedBytes ?? 0) \|\| (attachment.window !== undefined && frameBytes > attachment.window.maxBytes)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:256`), config `maxBufferedBytes=2097152` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:120`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:256` | one command whose encoded frame exceeds the carrier window | counts JSON escaping and carrier overhead (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:255`) |
| `B40` | input command queued and sent | the command gets the next attachment sequence and is sent within both budgets | the absence of `B38` and `B39`; `attachment.queued.pushBack({ command, inputBytes: bytes, frameBytes })` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:261`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:261` | `write('ls\r')` on a writable attachment | default; unacknowledged input is never replayed (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:269`), and `ack` releases the budget (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:369`) |
| `B41` | resize skipped or clamped | unchanged dimensions send nothing; larger ones are clamped to the environment maxima | `if (state.info.cols === cols && state.info.rows === rows) return` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:248`), then `cols = Math.min(cols, state.environment?.maxCols ?? cols)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:249`), `rows = Math.min(rows, state.environment?.maxRows ?? rows)` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:250`), config `maxCols=500` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:117`), `maxRows=200` (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:118`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:248` | a 2000-column browser window | the clamped resize is queued normally (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:251`) |
| `B42` | invalid output attachment | the view fails with issue `invalidOutput` | `if (frame.type !== 'snapshot') throw new TerminalViewError('invalidOutput', 'Terminal output generation is missing its screen snapshot')` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:354`); siblings at `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:359` and `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:367` | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:354` | a new generation that starts with an `output` frame | the three checks share the `invalidOutput` outcome |
| `B43` | shell exit closes the view | the view moves to `closed`, not `failed` | `if (this.state.getSnapshot().info?.state === 'exited') this.patch({ phase: 'closed', writable: false })` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:395`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:395` | the shell exits while attached | the exit state is published at `vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:381` |
| `B44` | failure issue mapping | `issue` becomes `terminal/view`, `terminalLimit` or `missingTerminal`; a missing terminal leaves the inventory | `const issue = failure?.code === 'terminal/view' ? failure.details.issue : failure?.code === 'terminal/limit-reached' ? 'terminalLimit' : failure?.code === 'terminal/unavailable' ? 'missingTerminal' : undefined` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:408`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:408` | a create rejected by the Session quota | `inventory.remove` follows at `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:409` |
| `B45` | remount reconnects | an existing non-failed, non-closed terminal reattaches instead of reloading | `else if (state.info !== undefined && state.phase !== 'failed' && state.phase !== 'closed') this.connect()` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:112`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:112` | remounting a connected view | the idle arm refreshes (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:111`); the remaining `failed`/`closed` arm is a no-op at the same line |
| `B46` | close request dropped after `session/not-found` | the saved request is removed without a retry notification | `if (remoteErrorOf(error)?.code === 'session/not-found')` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:298`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:298` | the Session is deleted while its cleanup retries | the request is removed at `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:299`; startup retries saved requests (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:92`) |
| `B47` | close failure surfaced for retry | a `TerminalCloseFailure` appears in `closeFailures` | the absence of `B46`; `if (!this.disposed) this.closeFailures.set([...this.closeFailures.getSnapshot(), {` (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:302`) | `vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:302` | the Host rejects `close` with a transport error | default; `retryClose` retries the saved request (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:281`); in-progress and successful closes show nothing (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:287`) |

Excluded, because the caller cannot select them: `environment` is one unconditional return of the logged directory plus five config values (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:153`); `watch` republishes `list(sessionId)` on every roster change (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:291`); `inspectActivity` returns the provider's `idle`/`busy`/`unknown` unchanged (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:191`), so the subprocess provider owns that mapping; `shells` is candidate enumeration, and a `SubprocessExecutableNotFoundError` is skipped (`vendor/dsh-harness/packages/api/terminal-controller/src/shells.ts:66`) while other discovery errors reject — dependency classification, not a mode; `launchShells` rethrows a discovery failure to the menu (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:182`); `recover` is a projection of the cached list minus views, closing and closed ids (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:274`); `isRepresented` only suppresses a duplicate tab (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:159`); `connect`, `acknowledge`, `rename`, `dispose`, `boundTerminal`, `bind`, `selectShell` and `retainTabs` are lifecycle plumbing with no branch a caller can select (the retention consequence is the last invariant); the slow-follower overflow (`vendor/dsh-harness/packages/api/terminal-controller/src/stream.ts:27`) is a transport failure whose policy is recorded by `B39`; inventory caching (`vendor/dsh-harness/packages/api/terminal-controller/src/client/inventory.ts:31`) and roster refcounting (`vendor/dsh-harness/packages/api/terminal-controller/src/client/roster.ts:45`) change latency, not the terminal.

## Selection paths

Host allocation: `create`, `openForAgent`, `list`.

```mermaid
flowchart TD
  E1(["remote.terminal.create(agent, request, signal)"])
  E2(["ctx.terminalController.openForAgent(agent, request, signal)"])
  E3(["remote.terminal.list(sessionId)"])
  P1{"!/^[\w-]#123;1,128#125;$/u.test(request.id)<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:195"}
  P2{"!Number.isSafeInteger(cols) || cols &lt; 2 || cols &gt; this.config.maxCols || !Number.isSafeInteger(rows) || rows &lt; 1 || rows &gt; this.config.maxRows<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:522"}
  P3{"owner.closedIds.has(id)<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:518"}
  P4{"existing !== undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:201"}
  P5{"pending !== undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:203"}
  P6{"terminals + pending + allocations &gt;= this.config.maxTerminals<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:410"}
  P7{"request.shellPath === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:438"}
  P8{"shell === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:441"}
  P9{"title.trim().length === 0 || title.length &gt; 120<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:103"}
  P10{"controlled.size &gt;= this.config.maxAgentTerminals<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:233"}
  P11{"policy.mode === 'danger-full-access'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:503"}
  P12{"sandbox === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:505"}
  P13{"platform === 'posix' && request.policy.mode !== 'danger-full-access'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:458"}
  P14{"owner === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:181"}
  B01["B01 existing terminal reused"]
  B02["B02 Session terminal quota"]
  B03["B03 invalid terminal identity"]
  B04["B04 dimensions outside limits"]
  B05["B05 closed identity refused"]
  B06["B06 default shell"]
  B07["B07 requested shell not discovered"]
  B08["B08 invalid display title"]
  B09["B09 Agent terminal quota"]
  B10["B10 unrestricted Agent shell"]
  B11["B11 no sandbox provider"]
  B12["B12 confined POSIX history"]
  B13["B13 new user terminal with requested shell"]
  B14["B14 new Agent terminal without POSIX history"]
  B15["B15 list of an unknown Session"]
  B16["B16 list of retained terminals"]
  E1 --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "yes" --> B04
  P2 -- "no (create)" --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P4
  P4 -- "yes" --> B01
  P4 -- "no" --> P5
  P5 -- "yes (joins the allocation)" --> B01
  P5 -- "no" --> P6
  P6 -- "yes" --> B02
  P6 -- "no (create)" --> P7
  P7 -- "yes" --> B06
  P7 -- "no" --> P8
  P8 -- "yes" --> B07
  P8 -- "no" --> B13
  E2 --> P9
  P9 -- "yes" --> B08
  P9 -- "no (openForAgent)" --> P2
  P2 -- "no (openForAgent)" --> P6
  P6 -- "no (openForAgent)" --> P10
  P10 -- "yes" --> B09
  P10 -- "no" --> P11
  P11 -- "yes" --> B10
  P11 -- "no" --> P12
  P12 -- "yes" --> B11
  P12 -- "no" --> P13
  P13 -- "yes" --> B12
  P13 -- "no (non-POSIX)" --> B14
  E3 --> P14
  P14 -- "yes" --> B15
  P14 -- "no" --> B16
```

Host attachment and teardown: `attach`, `readScreen`, `retain`, `close`, retention timer.

```mermaid
flowchart TD
  E4(["remote.terminal.attach(agent, id, signal)"])
  E5(["remote.terminal.readScreen(agent, id, request)"])
  E6(["remote.terminal.retain(sessionId, id, signal)"])
  E7(["remote.terminal.close(agent, id)"])
  E8(["retention observation on a committed terminal"])
  P15{"terminal === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:512"}
  P16{"case 'write':<br/>vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:136"}
  P17{"Buffer.byteLength(command.data, 'utf8') &gt; limits.maxInputBytes<br/>vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:137"}
  P18{"command.typed === true && this.info.control === 'agent'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:139"}
  P19{"case 'resize':<br/>vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:146"}
  P20{"this.exited || this.closing !== undefined || this.info.state !== 'running'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:355"}
  P21{"this.controller !== follower || !follower.active<br/>vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:356"}
  P22{"terminal.screenReleased<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:256"}
  P23{"terminal === undefined || owner?.closedIds.has(id) === true || owner?.lifetime.signal.aborted === true<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:315"}
  P24{"terminal !== undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:360"}
  P25{"now - this.idle.since &gt;= this.policy.unattendedTimeoutMs<br/>vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:126"}
  P26{"!this.closing && (this.holders.size &gt; 0 || this.policy.unattendedTimeoutMs === 0)<br/>vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:101"}
  B17["B17 terminal identity missing"]
  B18["B18 write command applied"]
  B19["B19 input exceeds maxInputBytes"]
  B20["B20 typed input takes control"]
  B21["B21 resize applied"]
  B22["B22 input refused without detaching"]
  B23["B23 screen read after release"]
  B24["B24 screen page returned"]
  B25["B25 hold on an unavailable terminal"]
  B26["B26 hold acknowledged"]
  B27["B27 close a committed terminal"]
  B28["B28 close with no committed terminal"]
  B29["B29 unattended reclamation"]
  B30["B30 terminal retained"]
  E4 --> P15
  P15 -- "yes" --> B17
  P15 -- "no (attach)" --> P16
  P16 -- "write" --> P20
  P16 -- "resize" --> P19
  P19 --> P20
  P20 -- "yes (not running)" --> B22
  P20 -- "no" --> P21
  P21 -- "yes (read-only)" --> B22
  P21 -- "no (write)" --> P17
  P17 -- "yes" --> B19
  P17 -- "no" --> P18
  P18 -- "yes" --> B20
  P18 -- "no" --> B18
  P21 -- "no (resize)" --> B21
  E5 --> P15
  P15 -- "no (readScreen)" --> P22
  P22 -- "yes" --> B23
  P22 -- "no" --> B24
  E6 --> P23
  P23 -- "yes" --> B25
  P23 -- "no" --> B26
  E7 --> P24
  P24 -- "yes" --> B27
  P24 -- "no (allocation or nothing)" --> B28
  E8 --> P26
  P26 -- "yes" --> B30
  P26 -- "no" --> P25
  P25 -- "yes" --> B29
  P25 -- "no" --> B30
```

Client views: `webTerminals.view`, `TerminalView.mount`, input, attachment failure, `webTerminals.close`.

```mermaid
flowchart TD
  E9(["ctx.webTerminals.view(sessionId, key, contentId, terminalId?, shellPath?)"])
  E10(["TerminalView.mount()"])
  E11(["TerminalView.write(data, typed?)"])
  E12(["TerminalView.resize(cols, rows)"])
  E13(["attachment failure during TerminalView.consume()"])
  E14(["ctx.webTerminals.close(sessionId, key, contentId, terminalId?)"])
  P27{"view === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:108"}
  P28{"saved === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:112"}
  P29{"info !== undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:138"}
  P30{"this.createWhenMissing<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:139"}
  P31{"path === undefined<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:141"}
  P32{"state.phase === 'idle'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:111"}
  P34{"attachment.bytes + bytes &gt; (state.environment?.maxInputBytes ?? 0)<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:235"}
  P35{"attachment.bufferedBytes + frameBytes &gt; (environment?.maxBufferedBytes ?? 0) || frameBytes &gt; attachment.window.maxBytes<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:256"}
  P36{"state.info.cols === cols && state.info.rows === rows<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:248"}
  P37{"frame.type !== 'snapshot' on a new generation<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:354"}
  P38{"this.state.getSnapshot().info?.state === 'exited'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:395"}
  P39{"remoteErrorOf(error)?.code === 'session/not-found'<br/>vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:298"}
  B31["B31 view model reused"]
  B32["B32 view restores a saved identity"]
  B33["B33 view mints a fresh identity"]
  B34["B34 restored terminal adopted"]
  B35["B35 new terminal with an explicit shell"]
  B36["B36 recovered terminal is gone"]
  B37["B37 shell from the browser preference"]
  B38["B38 raw input exceeds maxInputBytes"]
  B39["B39 encoded input frame exceeds its budget"]
  B40["B40 input command queued and sent"]
  B41["B41 resize skipped or clamped"]
  B42["B42 invalid output attachment"]
  B43["B43 shell exit closes the view"]
  B44["B44 failure issue mapping"]
  B45["B45 remount reconnects"]
  B46["B46 close request dropped after session/not-found"]
  B47["B47 close failure surfaced for retry"]
  E9 --> P27
  P27 -- "no" --> B31
  P27 -- "yes" --> P28
  P28 -- "yes" --> B33
  P28 -- "no" --> B32
  E10 --> P32
  P32 -- "yes" --> P29
  P32 -- "no, info defined and phase not failed/closed" --> B45
  P29 -- "yes" --> B34
  P29 -- "no" --> P30
  P30 -- "yes" --> P31
  P30 -- "no" --> B36
  P31 -- "yes" --> B37
  P31 -- "no" --> B35
  E11 --> P34
  P34 -- "yes" --> B38
  P34 -- "no" --> P35
  P35 -- "yes" --> B39
  P35 -- "no" --> B40
  E12 --> P36
  P36 -- "yes" --> B41
  P36 -- "no (clamped resize queued)" --> B40
  E13 --> P37
  P37 -- "yes" --> B42
  P37 -- "no (other failure)" --> P38
  P38 -- "yes" --> B43
  P38 -- "no" --> B44
  E14 --> P39
  P39 -- "yes" --> B46
  P39 -- "no" --> B47
```

## Invariants and traps

- `close` adds the id to `closedIds` before awaiting a pending allocation, so a close that arrives while `create` is still allocating still owns the process (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:356`); `requireOpen` then rejects the late create (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:518`).
- Closed identities are never reused: `terminal()` re-checks `closedIds` on every read (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:513`), and `create` returns only a terminal that was committed, never a new one for the same id (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:201`).
- Terminal termination precedes screen release and follower finish, so a returned `close()` never leaves a live process behind (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:343`); a failed terminate keeps `closing` retryable rather than publishing a closed screen (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:350`).
- Input control moves one way: a `typed` write flips `control` to `'user'` **before** the write reaches the PTY (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:139`), and every later Agent write or signal fails with `user-control` (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:307`). Reads and screens keep working.
- Every PTY write, resize, screen write and process cleanup runs through the same `enqueue` chain (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:363`), so a queued Agent write cannot overtake the person's keystrokes and cleanup still runs after an operation failure (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:365`).
- Input sequences are attachment-local and consecutive; a gap fails the attachment instead of dropping a command (`vendor/dsh-harness/packages/api/terminal-controller/src/terminal.ts:130`), and the Client rejects a non-snapshot generation start and an out-of-order ack the same way (`vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:354`, `vendor/dsh-harness/packages/api/terminal-controller/src/client/model.ts:367`).
- A terminal is held while any open tab wants it, and release of the last hold restarts the unattended timer (`vendor/dsh-harness/packages/api/terminal-controller/src/client/index.ts:252`, `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:58`). `invalidate()` must run before accepting input, otherwise idle evidence predates the input (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:65`).
- The unattended timer never fires for a held terminal, a busy/unknown shell, or `unattendedTimeoutMs: 0`; ownership and the evidence epoch are re-checked after each observation (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:101`, `vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:120`). A failed close is retried after `cleanupRetryMs` (`vendor/dsh-harness/packages/api/terminal-controller/src/retention.ts:79`).
- `TerminalSandboxMode` is kept member-identical to `SandboxMode` in `@deepseek-ai/dsh-sandbox` without a wire dependency; both must change together — not enforced by any check (`vendor/dsh-harness/packages/api/terminal-controller/src/types.ts:47`).
- Partial `create` rollback publishes the failed allocation as `state: 'failed'` before rethrowing, and a cleanup failure is an `AggregateError` naming both causes (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:558`); callers must not assume a rejected `create` left no record.
- The Host validates limits from `Config` at load (`vendor/dsh-harness/packages/api/terminal-controller/src/index.ts:110`); a downstream consumer that passes `maxInputBytes`, `maxCols` or `maxRows` by hand can bypass the schemastery bounds only by bypassing the plugin.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/api/terminal-controller/tests/controller.spec.ts
pnpm exec vitest run packages/api/terminal-controller/tests
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The `src/client/` directory has its own compiler face (`tsconfig.client.json`) but no package root, so it is not a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/terminal-controller`
<!-- study:end -->
