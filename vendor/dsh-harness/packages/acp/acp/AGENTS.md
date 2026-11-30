# @deepseek-ai/dsh-acp

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-acp` is the automation-only ACP (Agent Client Protocol) v1 JSON-RPC server: it mounts as the Cordis plugin `acp`, speaks ACP over stdio (or an injected `Stream`), and turns client calls into operations on persistent DeepSeek Harness agents. A programmatic caller gets a session lifecycle (`session/new`, `session/resume`, `session/list`, `session/close`) backed by `sessionPersistence`; one prompt at a time per session with ordered committed updates; model and reasoning-effort selection exposed as ACP config options; stdio or Streamable HTTP MCP servers mounted into the new Agent before it is published; and one-shot permission prompts. The wire carries only standard ACP v1 semantics: no DSH presentation data, no `session/load`, deletion, fork, additional directories, modes, plans, terminals, client filesystem operations, or elicitation.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `- name: '@deepseek-ai/dsh-acp'` in a profile; shipped launch is `pnpm dsh --profile acp` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:96` |
| ACP `initialize` | JSON-RPC request `initialize` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:179` |
| ACP `authenticate` | JSON-RPC request `authenticate` (intentionally a no-op) | `vendor/dsh-harness/packages/acp/acp/src/index.ts:195` |
| ACP `session/new` | JSON-RPC request `session/new` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:199` |
| ACP `session/resume` | JSON-RPC request `session/resume` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:241` |
| ACP `session/list` | JSON-RPC request `session/list` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:293` |
| ACP `session/set_config_option` | JSON-RPC request `session/set_config_option` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:333` |
| ACP `session/close` | JSON-RPC request `session/close` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:347` |
| ACP `session/prompt` | JSON-RPC request `session/prompt` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:361` |
| ACP `session/cancel` | JSON-RPC notification `session/cancel` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:367` |
| ACP `session/update` (server to client) | notification sent by `notify` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:124` |
| ACP `session/request_permission` (server to client) | request issued inside the approval waterfall | `vendor/dsh-harness/packages/acp/acp/src/index.ts:171` |
| Cordis hook `session/event` | committed durable session events for an owned Session | `vendor/dsh-harness/packages/acp/acp/src/index.ts:134` |
| Cordis hooks `agent/inbox/claimed`, `agent/error`, `agent/status` | agent lifecycle events for an owned Agent | `vendor/dsh-harness/packages/acp/acp/src/index.ts:139` |
| Cordis waterfall `approval/request` | tool permission requests | `vendor/dsh-harness/packages/acp/acp/src/index.ts:158` |
| Cordis event `llm/adapters-updated` | adapter topology changes | `vendor/dsh-harness/packages/acp/acp/src/index.ts:151` |

The package root export is the function plugin only: `name`, `inject`, `Config`, `apply`, and the `AcpConfig` type (`vendor/dsh-harness/packages/acp/acp/src/index.ts:59-96`). `./src/*` in `exports` is a source-path escape used by this package's tests, not a client API.

## Branches

Row rule: one row is one decision a caller can observe — a JSON-RPC error class, a returned `stopReason`, a present-or-absent notification field, a permission outcome, or a chosen transport. Where several validation checks reject the same request field with the same error code, the row is the rejection and every grouped check is enumerated in `notes` with its site, so the table stays at the granularity a client can branch on. `default` marks the arm reached when no rejection predicate fires. `cross:` names state owned by another workspace member; that member's study owns the deeper rows.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | transport | protocol bytes go to the injected `Stream` when one is configured, otherwise to process stdio | `const stream: Stream = config.stream ?? ndJsonStream(` — config `stream` (no default; production stdio) | `vendor/dsh-harness/packages/acp/acp/src/index.ts:374` | test harness passes `config.stream`; `pnpm dsh --profile acp` leaves it unset | both arms end in the same wire transport, so one row; stdout must stay protocol-only |
| `B02` | image capability advertised | `initialize` returns `promptCapabilities.image: true` and image prompt blocks are admitted | `return info.inputModalities?.includes('image') === true` — needs `attachments`, `llm`, and configured `provider`/`model` | `vendor/dsh-harness/packages/acp/acp/src/content.ts:100` | plugin config `provider: deepseek-official`, `model: deepseek-v4-pro` whose info declares `image`, attachment store mounted | cross: `@deepseek-ai/dsh-attachment` and `@deepseek-ai/dsh-llm` own the media limits and modality facts |
| `B03` | image capability withheld (default) | `initialize` returns `promptCapabilities.image: false`; an image block later fails `B21` | `if (attachments === undefined \|\| llm === undefined \|\| provider === undefined \|\| model === undefined) return false` — config `provider`/`model` default absent | `vendor/dsh-harness/packages/acp/acp/src/content.ts:96` | plugin config with no `provider`/`model` | default; also false when no raster media type (`vendor/dsh-harness/packages/acp/acp/src/content.ts:97`) or `resolveModelInfo` throws (`vendor/dsh-harness/packages/acp/acp/src/content.ts:101`) |
| `B04` | bridge disposed | every session-scoped request rejects with `-32603` `the ACP bridge has been disposed`; no Agent is created | `if (closed) throw internalError('the ACP bridge has been disposed')` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:114` | dispose the plugin fiber, then call `session/new` | applies to `session/new`, `list`, `resume`, `close`, `set_config_option`, `prompt` |
| `B05` | workspace rejected | `session/new` and `session/resume` reject with `-32602` naming the unsupported workspace field | `if (!isAbsolute(params.cwd))` and `params.additionalDirectories !== undefined && params.additionalDirectories !== null && params.additionalDirectories.length > 0` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:510` | `{cwd: 'relative'}` or `{additionalDirectories: ['/tmp/other']}`; `additionalDirectories: []` is accepted | shared validator `validateWorkspaceParams` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:509`) is called from `vendor/dsh-harness/packages/acp/acp/src/index.ts:201` and `vendor/dsh-harness/packages/acp/acp/src/index.ts:243` |
| `B06` | MCP declaration rejected | `session/new` and `session/resume` reject with `-32602` carrying the declaration detail; no Agent is published | `if (error instanceof AcpMcpConfigError) throw invalidParams(error.message)` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:218` | two servers both named `dup` | checks mapped here: duplicate normalized name `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:40`, relative stdio command `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:45`, malformed header `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:87`, malformed env entry `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:94`, duplicate env/header key `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:103`, blank or control-char server name `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:112`, non-HTTP(S) URL `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:128`, unsupported transport `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:72`; resume maps at `vendor/dsh-harness/packages/acp/acp/src/index.ts:268` |
| `B07` | session created (default) | `session/new` returns `{sessionId, configOptions}` and flushes an empty durable log | no rejection predicate above fired; returns at `vendor/dsh-harness/packages/acp/acp/src/index.ts:233` after `await ctx.sessions.flush(record.agent.session)` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:231`) | `vendor/dsh-harness/packages/acp/acp/src/index.ts:233` | `{cwd: '/Users/me/project', mcpServers: []}` with a resolvable model route | default; the flush is what makes the session appear in `session/list` and `session/resume` |
| `B08` | session not published | the request rejects with the composition error, the record is unmapped, and the Agent scope is disposed | `} catch (error: unknown) {` around `create`/`configOptions`/`flush` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:234` | LLM catalog throws while `record.configOptions(signal)` runs | same outcome for resume at `vendor/dsh-harness/packages/acp/acp/src/index.ts:285`; a non-`AcpMcpConfigError` factory failure rethrows unchanged (`vendor/dsh-harness/packages/acp/acp/src/index.ts:219`) |
| `B09` | resume already active | `session/resume` rejects with `-32602` `session is already active` | `if (sessions.has(sessionId) \|\| activating.has(sessionId) \|\| ctx.sessions.get(sessionId) !== undefined)` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:245` | resume the id of a session this bridge already has open | the `activating` set reserves the id across concurrent admission (`vendor/dsh-harness/packages/acp/acp/src/index.ts:248`) |
| `B10` | resume not resumable | `session/resume` rejects with `-32602` `session is not resumable` | `if (persisted === undefined \|\| persisted.origin === 'subagent')` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:251` | resume an id with no persisted header, or a header with `origin: 'subagent'` | cross: `@deepseek-ai/dsh-session-persistence` owns the header |
| `B11` | resume cwd mismatch | `session/resume` rejects with `-32602` `session cwd does not match` | `if (!await sameDirectory(persisted.cwd, params.cwd))` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:254` | persisted cwd `/a`, request `cwd: '/b'` | `sameDirectory` compares realpaths and falls back to lexical compare when either path cannot be resolved (`vendor/dsh-harness/packages/acp/acp/src/index.ts:521-529`) |
| `B12` | session resumed (default) | `session/resume` returns `{configOptions}` and the restored log is not replayed | no rejection predicate above fired; returns at `vendor/dsh-harness/packages/acp/acp/src/index.ts:284` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:284` | resume a closed persisted session with the same cwd | default; the recorded model selection is restored, request `agentOptions` only fill gaps |
| `B13` | close failed | `session/close` rejects with `-32603` `session close failed: ...` but the record is still unmapped | `} catch (error: unknown) {` around `record.close('ACP session closed')` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:353` | persistence flush rejects during teardown | `finally` deletes the map entry even on failure (`vendor/dsh-harness/packages/acp/acp/src/index.ts:355-357`) |
| `B14` | session closed (default) | `session/close` returns `{}`; Agent scope disposed, log flushed, session remains listable | no failure predicate fired; returns at `vendor/dsh-harness/packages/acp/acp/src/index.ts:358` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:358` | close an owned session, then `session/list` still shows it | default; close is memoized in `AcpSession.close` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:414-415`) |
| `B15` | unknown session | `session/close`, `session/prompt`, `session/set_config_option` reject with `-32602` `unknown session: ...` | `if (record === undefined) throw invalidParams(`unknown session: ${sessionId}`)` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:119` | `{sessionId: 'missing'}` | shared by the three handlers through `requireSession`; `session/cancel` is the exception (`B29`) |
| `B16` | authenticate accepted | `authenticate` resolves immediately with `{}`; no credential is checked | `return Promise.resolve()` — no deciding predicate | `vendor/dsh-harness/packages/acp/acp/src/index.ts:196` | `authenticate` with any params | the bridge is only reachable by a trusted process; `authMethods` is `[]` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:191`) |
| `B17` | prompt rejected: one already in flight | `session/prompt` rejects with `-32602` `a prompt is already in flight for this session` | `if (this.inflight !== undefined)` | `vendor/dsh-harness/packages/acp/acp/src/session.ts:225` | second `session/prompt` while the first turn is running | the slot is per session, not per bridge |
| `B18` | prompt rejected: session closing | `session/prompt` (and `configOptions`/`setConfig`) reject with `-32602` `session is closing: ...` | `if (this.closing !== undefined)` | `vendor/dsh-harness/packages/acp/acp/src/session.ts:456` | prompt after `session/close` starts, while teardown is still draining | `close` sets `closing` synchronously before its first await (`vendor/dsh-harness/packages/acp/acp/src/session.ts:415-416`) |
| `B19` | prompt resolves cancelled | `session/prompt` returns `{stopReason: 'cancelled'}` | `if (inflight.admissionController.signal.aborted)` — arm taken | `vendor/dsh-harness/packages/acp/acp/src/session.ts:503` | `session/cancel` during a turn, or a request signal aborted before admission | also `vendor/dsh-harness/packages/acp/acp/src/session.ts:286` (aborted before admission), `vendor/dsh-harness/packages/acp/acp/src/session.ts:516` (no committed `turn/end`), and `vendor/dsh-harness/packages/acp/acp/src/codec.ts:25-26` (turn ended `interrupted`); cancellation wins over a concurrent content error (`vendor/dsh-harness/packages/acp/acp/src/session.ts:286-299`) |
| `B20` | prompt not queued | `session/prompt` rejects with `-32603` `prompt was not queued: ...`; the prompt slot is freed | `if (this.ctx.agents.get(this.agent.id) !== this.agent)` | `vendor/dsh-harness/packages/acp/acp/src/session.ts:254` | dispose the agent loop under the bridge, then prompt | the same identity check is repeated after admission (`vendor/dsh-harness/packages/acp/acp/src/session.ts:265`); a synchronous `followup` throw is wrapped at `vendor/dsh-harness/packages/acp/acp/src/session.ts:298` |
| `B21` | prompt content rejected | `session/prompt` rejects with `-32602` naming the inadmissible content, before any turn starts | `if (!imageEnabled) throw new AcpContentError('inline image prompts were not advertised by this connection', 'invalid')` | `vendor/dsh-harness/packages/acp/acp/src/content.ts:137` | `[{type:'text',text:'  '}]` gives `empty prompt`; `[{type:'audio',...}]` gives `audio prompt content is not supported` | grouped checks: image not advertised `vendor/dsh-harness/packages/acp/acp/src/content.ts:137`, audio `vendor/dsh-harness/packages/acp/acp/src/content.ts:141`, embedded resource `vendor/dsh-harness/packages/acp/acp/src/content.ts:143`, unsupported mime `vendor/dsh-harness/packages/acp/acp/src/content.ts:49`, non-canonical base64 `vendor/dsh-harness/packages/acp/acp/src/content.ts:52` and `vendor/dsh-harness/packages/acp/acp/src/content.ts:56`, no attachment store `vendor/dsh-harness/packages/acp/acp/src/content.ts:153`, unresolved route `vendor/dsh-harness/packages/acp/acp/src/content.ts:67`, model without image modality `vendor/dsh-harness/packages/acp/acp/src/content.ts:76`, store `ImageAdmissionError` `vendor/dsh-harness/packages/acp/acp/src/content.ts:159`, empty prompt `vendor/dsh-harness/packages/acp/acp/src/content.ts:200` |
| `B22` | prompt admission failed internally | `session/prompt` rejects with `-32603`; no user message is queued | `} catch (error: unknown) {` around `resolveModelInfo` | `vendor/dsh-harness/packages/acp/acp/src/content.ts:73` | `llm.resolveModelInfo` rejects for an image prompt | grouped checks: route verification failure `vendor/dsh-harness/packages/acp/acp/src/content.ts:73`, unexpected image-batch persistence failure `vendor/dsh-harness/packages/acp/acp/src/content.ts:162`; both map through `AcpContentError.kind === 'internal'` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:292-295`) |
| `B23` | prompt rejected: output delivery failure | `session/prompt` rejects with `-32603` `assistant output delivery failed: ...`; queued chunks are withheld | `if (inflight.outputError !== undefined)` | `vendor/dsh-harness/packages/acp/acp/src/session.ts:507` | committed assistant image whose attachment is missing | conversion failure is recorded on the correlated prompt at `vendor/dsh-harness/packages/acp/acp/src/session.ts:334-338`; `vendor/dsh-harness/packages/acp/acp/src/content.ts:230` is the usual source |
| `B24` | prompt rejected: turn failed | `session/prompt` rejects with `-32603` `turn failed: ...` | `} else if (end.kind === 'error')` | `vendor/dsh-harness/packages/acp/acp/src/session.ts:518` | adapter finishes with `{kind: 'error'}`; a `agent/pre-step` plugin throws | same outcome from an agent interval failure (`vendor/dsh-harness/packages/acp/acp/src/session.ts:511`, recorded at `vendor/dsh-harness/packages/acp/acp/src/session.ts:388`) and from a turn-start append failure; a later committed `turn/end` supersedes the live error (`vendor/dsh-harness/packages/acp/acp/src/session.ts:362-366`) |
| `B25` | prompt end_turn (default) | `session/prompt` returns `{stopReason: 'end_turn'}` | `case 'completed':` / `return 'end_turn'` — this switch arm | `vendor/dsh-harness/packages/acp/acp/src/codec.ts:16` | an ordinary text answer | default stop reason; `aborted` (`vendor/dsh-harness/packages/acp/acp/src/codec.ts:23`), `blocked` (`vendor/dsh-harness/packages/acp/acp/src/codec.ts:27`) and the merge-extensible `default` (`vendor/dsh-harness/packages/acp/acp/src/codec.ts:32`) also map to `end_turn`, so a hook-cancelled turn is not reported as cancellation |
| `B26` | prompt max_tokens | `session/prompt` returns `{stopReason: 'max_tokens'}` | `case 'max-tokens':` | `vendor/dsh-harness/packages/acp/acp/src/codec.ts:18` | turn ends with `{kind: 'max-tokens'}`; committed text still drains first | the committed text is delivered even though the turn is truncated |
| `B27` | cancel prompt | the in-flight prompt settles `cancelled` after its queued output drains; the notification still resolves | `if (inflight === undefined) this.agent.cancel({ kind: 'user' })` — arm not taken | `vendor/dsh-harness/packages/acp/acp/src/session.ts:312` | `session/cancel` while a prompt is running | `cancelPrompt` aborts admission, resolves any unqueued cancellation, and calls `agent.cancel({kind:'user'})` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:459-476`) |
| `B28` | cancel autonomous work | no ACP prompt to settle; running autonomous work is cancelled and the notification resolves | `if (inflight === undefined) this.agent.cancel({ kind: 'user' })` | `vendor/dsh-harness/packages/acp/acp/src/session.ts:312` | `session/cancel` while only child or maintenance work runs | an idle cancel leaves the next prompt unaffected |
| `B29` | cancel unknown session | the notification resolves and nothing is cancelled | `sessions.get(brandString<SessionId>(params.sessionId))?.cancel()` — optional chain short-circuits | `vendor/dsh-harness/packages/acp/acp/src/index.ts:368` | `session/cancel {sessionId: 'missing'}` | default for `session/cancel`; notifications have no error response |
| `B30` | permission delegated (default for unowned requests) | the waterfall returns `next()` and the approval service applies its own default (observed as `unavailable`) | `if (record === undefined \|\| request.callId === undefined) return next()` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:160` | approval for an agent the bridge does not own, or a request without `callId` | cross: `@deepseek-ai/dsh-user-approval` owns the fallback answer and the waterfall contract |
| `B31` | permission allowed once | waterfall resolves `'allowed-once'`; the tool proceeds for this call only | `outcome.optionId === 'allow-once' ? 'allowed-once' : 'rejected'` — true arm | `vendor/dsh-harness/packages/acp/acp/src/index.ts:174` | client answers `{outcome:{outcome:'selected', optionId:'allow-once'}}` | only the two advertised one-shot options are offered (`vendor/dsh-harness/packages/acp/acp/src/index.ts:166-169`); no durable grant is inferred |
| `B32` | permission rejected | waterfall resolves `'rejected'` | `outcome.optionId === 'allow-once' ? 'allowed-once' : 'rejected'` — false arm | `vendor/dsh-harness/packages/acp/acp/src/index.ts:174` | client answers `reject-once`, or an unknown option id such as `unknown-grant` | an unknown client answer can never grant access |
| `B33` | permission cancelled | waterfall resolves `'cancelled'` | `if (outcome.outcome === 'cancelled') return 'cancelled'` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:173` | client answers `{outcome:{outcome:'cancelled'}}` | queued updates are drained before the permission request is sent (`vendor/dsh-harness/packages/acp/acp/src/index.ts:162`) |
| `B34` | list cwd parameter rejected | `session/list` rejects with `-32602` `cwd must be an absolute path` | `params.cwd !== undefined && params.cwd !== null && !isAbsolute(params.cwd)` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:295` | `session/list {cwd: 'relative'}` | `cwd: undefined` and `cwd: null` both mean "no filter" |
| `B35` | list cursor rejected | `session/list` rejects with `-32602` `session/list cursor is invalid` | `cursor = decodeSessionListCursor(params.cursor)` throws | `vendor/dsh-harness/packages/acp/acp/src/index.ts:300` | `cursor: '*'`, `cursor: 'not-a-cursor'`, or a non-canonical base64url spelling | every decode failure collapses to that one message (`vendor/dsh-harness/packages/acp/acp/src/index.ts:470-489`: alphabet check, JSON shape, safe integer, empty id, canonical re-encode) |
| `B36` | list entry omitted: not resumable | the entry is absent from the page | `sessions.has(header.id) \|\| activating.has(header.id) \|\| ctx.sessions.get(header.id) !== undefined \|\| header.origin === 'subagent' \|\| header.cwd === undefined \|\| !isAbsolute(header.cwd)` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:306` | a subagent-origin header, a header with no `cwd`, or a session this process already has live | cross: `@deepseek-ai/dsh-session-persistence` owns the headers; the caller cannot tell which clause matched |
| `B37` | list entry omitted: cwd filter | the entry is absent from the filtered page | `params.cwd !== undefined && params.cwd !== null && !await sameDirectory(header.cwd, params.cwd)` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:314` | `{cwd: '/missing/filter'}` omits a header whose cwd is `/missing/other` | physical identity when both paths resolve, lexical otherwise (`vendor/dsh-harness/packages/acp/acp/src/index.ts:521-529`) |
| `B38` | list page has a continuation | the response carries a `nextCursor` opaque token after the last returned entry | `remaining.length > page.length` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:326` | config `sessionListPageSize: 1` with two persisted sessions | page size comes from config `sessionListPageSize` default `100` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:88`, resolved at `vendor/dsh-harness/packages/acp/acp/src/index.ts:101`); cursor is `[createdAt, sessionId]` base64url (`vendor/dsh-harness/packages/acp/acp/src/index.ts:493-495`) |
| `B39` | list final page (default) | the response has no `nextCursor`; the page is the whole remaining set | no overflow predicate fired; the spread omits `nextCursor` at `vendor/dsh-harness/packages/acp/acp/src/index.ts:329` | `vendor/dsh-harness/packages/acp/acp/src/index.ts:327` | two sessions with the default page size | default; ordering is `createdAt` descending then session id bytes (`vendor/dsh-harness/packages/acp/acp/src/index.ts:321`, `vendor/dsh-harness/packages/acp/acp/src/index.ts:504-505`) |
| `B40` | config value rejected | `session/set_config_option` rejects with `-32602` `<configId> requires a select value` | `if (typeof value !== 'string')` | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:62` | `{configId: 'model', value: 1}` | the value must be one returned by a previous option state |
| `B41` | config rejected: no selection | `session/set_config_option` rejects with `-32602` `this session has no model selection` | `if (current === undefined)` | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:64` | a session whose agent never received a provider/model | options for such a session are empty (`vendor/dsh-harness/packages/acp/acp/src/model-control.ts:103`) |
| `B42` | config rejected: unknown option | `session/set_config_option` rejects with `-32602` naming the unknown model value, reasoning effort, or option id | `if (selected === undefined)` | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:68` | `{configId:'model', value:'["nope","nope"]'}`; `{configId:'reasoning_effort', value:'ultra'}`; `{configId:'temperature'}` | grouped checks: unknown model option `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:68`, unknown reasoning effort `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:75-79`, unknown config id `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:87` |
| `B43` | config applied: model (default option) | returns the complete option state with the new model `currentValue`; takes effect at the next model step | `if (configId === MODEL_CONFIG_ID)` — arm taken and value known | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:65` | select an advertised model value from `options` | default option: the `model` selector is always present, while `reasoning_effort` appears only when the exact model declares reasoning (`vendor/dsh-harness/packages/acp/acp/src/model-control.ts:156`); the route is re-resolved with `resolveCallConfig` before `model.select` (`vendor/dsh-harness/packages/acp/acp/src/model-control.ts:69-70, 181-188`); cross: `@deepseek-ai/dsh-agent` owns the selection and `@deepseek-ai/dsh-llm` the route |
| `B44` | config applied: reasoning | returns the complete option state with the new reasoning `currentValue`; `''` means provider default | `const providerDefault = value === PROVIDER_DEFAULT_REASONING_VALUE && info.reasoning?.defaultEffort === undefined` | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:73` | select `''` on a model with no `defaultEffort`, or `'low'` on one that advertises it | provider default is only offered when no `defaultEffort` exists (`vendor/dsh-harness/packages/acp/acp/src/model-control.ts:166-168`); `''` is a disjoint value because DSH effort ids are non-empty |
| `B45` | config state degraded | the mutation survives; returned options omit the reasoning selector instead of failing | `if (!this.hasResolvedState) throw error` — arm not taken, `resolved = selected`, `routeAvailable = false` | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:110` | the selected adapter disappears after a successful `options()` call | a degraded state still publishes the model selector from the last known selection (`vendor/dsh-harness/packages/acp/acp/src/model-control.ts:111-113, 135-152`) |
| `B46` | config state failed first resolution | the request rejects with the underlying route error (and `session/new` rolls back via `B08`) | `if (!this.hasResolvedState) throw error` — arm taken | `vendor/dsh-harness/packages/acp/acp/src/model-control.ts:110` | first `session/set_config_option` or `session/new` when `resolveSelection` rejects | cross: `@deepseek-ai/dsh-llm` owns catalog and route resolution |
| `B47` | update: assistant text | one `agent_message_chunk` with `messageId` | `if (block.type === 'text')` — arm taken and text non-empty | `vendor/dsh-harness/packages/acp/acp/src/content.ts:218` | committed text block `done` | empty text is omitted (`vendor/dsh-harness/packages/acp/acp/src/content.ts:219`), see `B50` |
| `B48` | update: assistant thought | one `agent_thought_chunk` with `messageId` | `if (block.text.length > 0)` | `vendor/dsh-harness/packages/acp/acp/src/updates.ts:24` | committed `reasoning` block `inspect first` | empty reasoning emits nothing (`vendor/dsh-harness/packages/acp/acp/src/updates.ts:24` false arm) |
| `B49` | update: assistant image | one `agent_message_chunk` with inline base64 and the stored media type | `if (block.type !== 'image') return undefined` — arm not taken | `vendor/dsh-harness/packages/acp/acp/src/content.ts:221` | committed image block with a readable attachment | the attachment is re-read and integrity-verified before delivery (`vendor/dsh-harness/packages/acp/acp/src/content.ts:226-236`); a read failure rejects the correlated prompt via `B23` |
| `B50` | update: block omitted | no notification is emitted for that block | `return block.text.length === 0 ? undefined : { type: 'text', text: block.text }` — undefined arm | `vendor/dsh-harness/packages/acp/acp/src/content.ts:219` | an empty text block, an empty reasoning block, or a tool-call block in assistant content | grouped omissions: empty text `vendor/dsh-harness/packages/acp/acp/src/content.ts:219`, empty reasoning `vendor/dsh-harness/packages/acp/acp/src/updates.ts:24`, non-text non-image `vendor/dsh-harness/packages/acp/acp/src/content.ts:221`; the projection is a closed set, other committed event types produce no update at all |
| `B51` | update: usage | one `usage_update {used, size}` only when usage, context capacity, and the token meter all exist | `if (size === undefined \|\| meter === undefined) return undefined` — arm not taken | `vendor/dsh-harness/packages/acp/acp/src/updates.ts:96` | assistant message carrying usage, with `session.requestContext()?.contextWindow` and `tokenMeter` mounted | when any fact is missing (`vendor/dsh-harness/packages/acp/acp/src/updates.ts:93`, `vendor/dsh-harness/packages/acp/acp/src/updates.ts:96`) no usage update is sent; `tokenMeter` is an optional dependency |
| `B52` | update: tool call input | `rawInput` is the parsed JSON object, or the raw string when the model emitted malformed JSON | `return JSON.parse(value) as unknown` / `return value` | `vendor/dsh-harness/packages/acp/acp/src/updates.ts:107` | `arguments: '{"q":1}'` gives `rawInput: {q:1}`; `arguments: 'not json'` gives the string | `tool_call` always carries `kind: 'other'`, `status: 'in_progress'` (`vendor/dsh-harness/packages/acp/acp/src/updates.ts:52-60`) |
| `B53` | update: tool result status | `tool_call_update` with `status: 'failed'` or `'completed'` | `status: message.isError === true ? 'failed' : 'completed'` | `vendor/dsh-harness/packages/acp/acp/src/updates.ts:82` | a tool result whose `.isError` is true | only converted text/image blocks become `content` (`vendor/dsh-harness/packages/acp/acp/src/updates.ts:75-78`); the same projection as `B47`-`B50` |
| `B54` | update: config options republished | every live session receives `config_option_update` with the complete option state | `if (this.closing !== undefined) return` — arm not taken | `vendor/dsh-harness/packages/acp/acp/src/session.ts:189` | an adapter is added or removed at runtime | suppressed while the session is closing (arm taken); discovery runs off-chain and never blocks execution updates |

Excluded, because a caller cannot observe a different outcome:

- `notify` catch (`vendor/dsh-harness/packages/acp/acp/src/index.ts:128-130`) and the topology-update catch (`vendor/dsh-harness/packages/acp/acp/src/session.ts:200-208`): transport or discovery failure is logged, and the client observes the same missing update either way.
- `quiesce`'s aggregate error and connection-close catch (`vendor/dsh-harness/packages/acp/acp/src/index.ts:411-433`): teardown failures are logged on the plugin side, never returned to a session client.
- `resolveSessionListPageSize` guard (`vendor/dsh-harness/packages/acp/acp/src/index.ts:460-462`): the `Config` schema already enforces a positive integer; the guard is v8-ignored for direct `apply` callers.
- `decodeSessionListCursor` internal arms (`vendor/dsh-harness/packages/acp/acp/src/index.ts:470-489`): all collapse into `B35`'s single message.
- `newSession`'s closed-vs-create race (`vendor/dsh-harness/packages/acp/acp/src/index.ts:222-225`) and `resumeSession`'s post-restore cwd re-check (`vendor/dsh-harness/packages/acp/acp/src/index.ts:272-276`): v8-ignored races that can only fire once the transport is already gone.
- `settleAfterQuiescence`'s `children || !idleAt(idleSeq)` continue (`vendor/dsh-harness/packages/acp/acp/src/session.ts:494`): it changes only how long the prompt stays in flight, not the stop reason; the waiting behaviour is documented in the README.
- `onAgentStatus` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:396-402`) and `cancelPrompt`'s `firstCancellation` bookkeeping (`vendor/dsh-harness/packages/acp/acp/src/session.ts:462-475`): cancellation latency and ordering, not a value the client reads.
- Turn correlation in `onInboxClaimed` / `onSessionEvent` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:321-324, 363-366, 375-377`): internal bookkeeping; a missed correlation surfaces as `B19`.
- `serialize`'s tail reset (`vendor/dsh-harness/packages/acp/acp/src/model-control.ts:94-97`): receive-order serialization of mutations, not a returned value.
- MCP `validateClientConfig` (`vendor/dsh-harness/packages/acp/acp/src/mcp.ts:135-142`): parses a config this package just built, so its failure is a defensive branch, not a client-correctable input.
- `parseToolArguments`' catch (`vendor/dsh-harness/packages/acp/acp/src/updates.ts:108`): folded into `B52`.
- `agentOptions`' field omission (`vendor/dsh-harness/packages/acp/acp/src/index.ts:444-449`): absent provider/model fields are simply not assigned.
- `codec.ts`'s merge-extensible `default` (`vendor/dsh-harness/packages/acp/acp/src/codec.ts:32`) for seed-only variants such as `forked`: they never end an ACP prompt turn.
- ACP version negotiation: `initialize` ignores its params and returns `PROTOCOL_VERSION` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:179-184`); the SDK's `agent()` decides version compatibility, so the unit has no branch there.
- `toolResultUpdate` conversion failure (`vendor/dsh-harness/packages/acp/acp/src/session.ts:355-359`): contained and logged; the client observes the same missing `tool_call_update` as an omitted block (`B50`).

## Selection paths

### Session lifecycle: mount, initialize, new, resume, close

```mermaid
flowchart TD
  E1(["mount plugin acp in a cordis profile"])
  P1{"config.stream ?? ndJsonStream(...)<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:374"}
  B01["B01 transport: injected stream or stdio"]
  E1 --> P1
  P1 -- "config.stream set" --> B01
  P1 -- "unset: stdio (default)" --> B01

  E2(["ACP initialize"])
  P2{"attachments, llm, provider and model all defined?<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:96"}
  P3{"imageLimits.mediaTypes include a raster type?<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:97"}
  P4{"info.inputModalities?.includes('image') === true<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:100"}
  B02["B02 image prompts advertised"]
  B03["B03 image capability withheld (default)"]
  E2 --> P2
  P2 -- "no" --> B03
  P2 -- "yes" --> P3
  P3 -- "no" --> B03
  P3 -- "yes" --> P4
  P4 -- "yes" --> B02
  P4 -- "no or resolveModelInfo throws" --> B03

  E3(["ACP session/new"])
  P5{"if (closed)<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:114"}
  P6{"if (!isAbsolute(params.cwd))<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:510"}
  P7{"additionalDirectories !== undefined and !== null and length &gt; 0<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:511"}
  P8{"create, configOptions or flush rejects?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:234"}
  P9{"error instanceof AcpMcpConfigError<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:218"}
  B04["B04 bridge disposed"]
  B05["B05 workspace rejected"]
  B06["B06 MCP declaration rejected"]
  B07["B07 session created (default)"]
  B08["B08 session not published"]
  E3 --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P6
  P6 -- "no" --> B05
  P6 -- "yes" --> P7
  P7 -- "yes" --> B05
  P7 -- "no" --> P8
  P8 -- "no" --> B07
  P8 -- "yes, config error" --> P9
  P9 -- "yes" --> B06
  P9 -- "no, other failure" --> B08

  E4(["ACP session/resume"])
  P10{"sessions.has or activating.has or ctx.sessions.get defined?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:245"}
  P11{"persisted === undefined or origin === 'subagent'<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:251"}
  P12{"!await sameDirectory(persisted.cwd, params.cwd)<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:254"}
  P13{"resume or configOptions rejects?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:285"}
  P14{"error instanceof AcpMcpConfigError<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:268"}
  B09["B09 session already active"]
  B10["B10 session not resumable"]
  B11["B11 resume cwd mismatch"]
  B12["B12 session resumed (default)"]
  E4 --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P6
  P6 -- "no" --> B05
  P6 -- "yes" --> P7
  P7 -- "yes" --> B05
  P7 -- "no" --> P10
  P10 -- "yes" --> B09
  P10 -- "no" --> P11
  P11 -- "yes" --> B10
  P11 -- "no" --> P12
  P12 -- "yes" --> B11
  P12 -- "no" --> P13
  P13 -- "no" --> B12
  P13 -- "yes, config error" --> P14
  P14 -- "yes" --> B06
  P14 -- "no, other failure" --> B08

  E5(["ACP session/close"])
  P15{"record === undefined<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:119"}
  P16{"record.close rejects?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:353"}
  B13["B13 close failed"]
  B14["B14 session closed (default)"]
  B15["B15 unknown session"]
  E5 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> P16
  P16 -- "yes" --> B13
  P16 -- "no" --> B14

  E6(["ACP authenticate"])
  B16["B16 authenticate accepted"]
  E6 -- "unconditional" --> B16
```

### Prompt, cancel, and permission

```mermaid
flowchart TD
  E1(["ACP session/prompt (known session, open bridge)"])
  P1{"if (this.inflight !== undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:225"}
  P2{"if (this.closing !== undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:456"}
  P3{"this.ctx.agents.get(this.agent.id) !== this.agent<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:254"}
  P4{"block.type === 'image'<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:136"}
  P5{"if (!imageEnabled)<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:137"}
  P6{"imageMediaType defined and CANONICAL_BASE64.test(data)<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:49"}
  P7{"if (attachments === undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:153"}
  P8{"provider, model, llm defined and inputModalities includes 'image'<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:67"}
  P9{"resolveModelInfo or saveImages rejects?<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:73"}
  P10{"AcpContentError kind === 'internal'?<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:159"}
  P11{"case 'audio' or case 'resource'<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:141"}
  P12{"content has an image or non-blank text?<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:200"}
  P13{"if (inflight.admissionController.signal.aborted)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:286"}
  P14{"if (inflight.admissionController.signal.aborted)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:503"}
  P15{"if (inflight.outputError !== undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:507"}
  P16{"if (inflight.agentError !== undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:511"}
  P17{"if (end === undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:516"}
  P18{"else if (end.kind === 'error')<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:518"}
  P19{"case 'max-tokens'<br/>vendor/dsh-harness/packages/acp/acp/src/codec.ts:18"}
  P20{"case 'interrupted'<br/>vendor/dsh-harness/packages/acp/acp/src/codec.ts:25"}
  B17["B17 prompt already in flight"]
  B18["B18 session is closing"]
  B19["B19 prompt settles cancelled"]
  B20["B20 prompt not queued"]
  B21["B21 prompt content rejected (-32602)"]
  B22["B22 prompt admission failed internally"]
  B23["B23 output delivery failure"]
  B24["B24 turn failed"]
  B25["B25 end_turn (default)"]
  B26["B26 max_tokens"]
  E1 --> P1
  P1 -- "yes" --> B17
  P1 -- "no" --> P2
  P2 -- "yes" --> B18
  P2 -- "no" --> P3
  P3 -- "yes" --> B20
  P3 -- "no" --> P4
  P4 -- "yes" --> P5
  P4 -- "no" --> P11
  P5 -- "yes" --> B21
  P5 -- "no" --> P6
  P6 -- "no" --> B21
  P6 -- "yes" --> P7
  P7 -- "yes" --> B21
  P7 -- "no" --> P8
  P8 -- "no" --> B21
  P8 -- "yes" --> P9
  P9 -- "yes" --> P10
  P9 -- "no" --> P12
  P10 -- "yes" --> B22
  P10 -- "no" --> B21
  P11 -- "yes" --> B21
  P11 -- "no" --> P12
  P12 -- "no" --> B21
  P12 -- "yes" --> P13
  P13 -- "yes" --> B19
  P13 -- "no" --> P14
  P14 -- "yes" --> B19
  P14 -- "no" --> P15
  P15 -- "yes" --> B23
  P15 -- "no" --> P16
  P16 -- "yes" --> B24
  P16 -- "no" --> P17
  P17 -- "yes" --> B19
  P17 -- "no" --> P18
  P18 -- "yes" --> B24
  P18 -- "no" --> P19
  P19 -- "yes" --> B26
  P19 -- "no" --> P20
  P20 -- "yes" --> B19
  P20 -- "no" --> B25

  E2(["ACP session/cancel"])
  P21{"sessions.get(params.sessionId) returns a record?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:368"}
  P22{"if (inflight === undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:312"}
  B27["B27 cancel the in-flight prompt"]
  B28["B28 cancel autonomous work"]
  B29["B29 unknown session: no-op (default)"]
  E2 --> P21
  P21 -- "no" --> B29
  P21 -- "yes" --> P22
  P22 -- "yes" --> B28
  P22 -- "no" --> B27

  E3(["approval/request waterfall"])
  P23{"if (record === undefined or request.callId === undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:160"}
  P24{"if (outcome.outcome === 'cancelled')<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:173"}
  P25{"outcome.optionId === 'allow-once'<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:174"}
  B30["B30 permission delegated"]
  B31["B31 allowed once"]
  B32["B32 rejected"]
  B33["B33 cancelled"]
  E3 --> P23
  P23 -- "yes" --> B30
  P23 -- "no" --> P24
  P24 -- "yes" --> B33
  P24 -- "no" --> P25
  P25 -- "yes" --> B31
  P25 -- "no" --> B32
```

### List, configuration, and updates

```mermaid
flowchart TD
  E1(["ACP session/list"])
  P1{"params.cwd defined and not absolute?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:295"}
  P2{"decodeSessionListCursor throws?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:300"}
  P3{"live, activating, owned elsewhere, subagent origin, missing or relative cwd?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:306"}
  P4{"params.cwd defined and sameDirectory(header.cwd, params.cwd) is false?<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:314"}
  P5{"const remaining = cursor === undefined<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:322"}
  P6{"remaining.length &gt; page.length<br/>vendor/dsh-harness/packages/acp/acp/src/index.ts:326"}
  B34["B34 list cwd parameter rejected"]
  B35["B35 list cursor rejected"]
  B36["B36 entry omitted: not resumable"]
  B37["B37 entry omitted: cwd filter"]
  B38["B38 page with nextCursor"]
  B39["B39 final page (default)"]
  E1 --> P1
  P1 -- "yes" --> B34
  P1 -- "no" --> P2
  P2 -- "yes" --> B35
  P2 -- "no" --> P3
  P3 -- "yes" --> B36
  P3 -- "no" --> P4
  P4 -- "yes" --> B37
  P4 -- "no" --> P5
  P5 -- "no cursor (default)" --> P6
  P5 -- "cursor given" --> P6
  P6 -- "yes" --> B38
  P6 -- "no" --> B39

  E2(["ACP session/set_config_option (known session, open bridge)"])
  P7{"if (typeof value !== 'string')<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:62"}
  P8{"if (current === undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:64"}
  P9{"if (configId === MODEL_CONFIG_ID)<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:65"}
  P10{"if (selected === undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:68"}
  P11{"else if (configId === REASONING_CONFIG_ID)<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:71"}
  P12{"info.reasoning === undefined or unknown effort and not provider default<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:75"}
  P13{"state rejects after the model change?<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:109"}
  P14{"state rejects after the reasoning change?<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:109"}
  P15{"if (!this.hasResolvedState)<br/>vendor/dsh-harness/packages/acp/acp/src/model-control.ts:110"}
  B40["B40 value is not a select string"]
  B41["B41 session has no model selection"]
  B42["B42 unknown option, effort, or id"]
  B43["B43 model selection applied"]
  B44["B44 reasoning selection applied"]
  B45["B45 degraded options without reasoning"]
  B46["B46 first state resolution failed"]
  E2 --> P7
  P7 -- "yes" --> B40
  P7 -- "no" --> P8
  P8 -- "yes" --> B41
  P8 -- "no" --> P9
  P9 -- "yes" --> P10
  P9 -- "no" --> P11
  P10 -- "yes" --> B42
  P10 -- "no" --> P13
  P11 -- "no" --> B42
  P11 -- "yes" --> P12
  P12 -- "yes" --> B42
  P12 -- "no" --> P14
  P13 -- "yes" --> P15
  P13 -- "no" --> B43
  P14 -- "yes" --> P15
  P14 -- "no" --> B44
  P15 -- "yes" --> B46
  P15 -- "no, prior state resolved" --> B45

  E3(["session/event: assistant/message"])
  P16{"block.type === 'reasoning'<br/>vendor/dsh-harness/packages/acp/acp/src/updates.ts:23"}
  P17{"block.text.length &gt; 0<br/>vendor/dsh-harness/packages/acp/acp/src/updates.ts:24"}
  P18{"block.type === 'text'<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:218"}
  P19{"block.text.length === 0<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:219"}
  P20{"block.type !== 'image'<br/>vendor/dsh-harness/packages/acp/acp/src/content.ts:221"}
  P21{"usage, contextWindow and tokenMeter all present?<br/>vendor/dsh-harness/packages/acp/acp/src/updates.ts:93"}
  B47["B47 assistant text chunk"]
  B48["B48 assistant thought chunk"]
  B49["B49 assistant image chunk"]
  B50["B50 no block update"]
  B51["B51 usage update"]
  E3 --> P16
  E3 -- "message committed" --> P21
  P16 -- "yes" --> P17
  P16 -- "no" --> P18
  P17 -- "yes" --> B48
  P17 -- "no" --> B50
  P18 -- "yes" --> P19
  P18 -- "no" --> P20
  P19 -- "yes" --> B50
  P19 -- "no" --> B47
  P20 -- "yes" --> B50
  P20 -- "no" --> B49
  P21 -- "yes" --> B51
  P21 -- "no" --> B51

  E4(["session/event: tool/call"])
  P22{"JSON.parse(value) succeeds?<br/>vendor/dsh-harness/packages/acp/acp/src/updates.ts:107"}
  B52["B52 rawInput parsed JSON or raw string"]
  E4 --> P22
  P22 -- "yes" --> B52
  P22 -- "no" --> B52

  E5(["session/event: tool/result"])
  P23{"message.isError === true<br/>vendor/dsh-harness/packages/acp/acp/src/updates.ts:82"}
  B53["B53 tool result failed or completed"]
  E5 --> P23
  P23 -- "yes" --> B53
  P23 -- "no" --> B53

  E6(["llm/adapters-updated"])
  P24{"if (this.closing !== undefined)<br/>vendor/dsh-harness/packages/acp/acp/src/session.ts:189"}
  B54["B54 config_option_update per live session"]
  E6 --> P24
  P24 -- "closing: suppressed" --> B54
  P24 -- "open: published" --> B54
```

## Invariants and traps

- In production stdio carries the protocol and nothing else; `config.stream` is the only override (`vendor/dsh-harness/packages/acp/acp/src/index.ts:374-377`). Any stray write corrupts the JSON-RPC stream.
- One `AcpSession` admits one prompt at a time, and only `settleAfterQuiescence` clears the slot (`vendor/dsh-harness/packages/acp/acp/src/session.ts:225`, `vendor/dsh-harness/packages/acp/acp/src/session.ts:500-502`); every admission-failure arm must reach that clear or the session wedges.
- Per-session update delivery is serialized by `outputTail` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:96`, `vendor/dsh-harness/packages/acp/acp/src/session.ts:329-338`). `notify` contains transport failures (`vendor/dsh-harness/packages/acp/acp/src/index.ts:124-132`), so a prompt still settles normally when the client rejects a `session/update`.
- Settlement precedence is fixed: cancellation, then output failure, then interval agent failure, then the correlated `turn/end` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:503-521`). A later committed `turn/end` clears the live agent error only for its own turn (`vendor/dsh-harness/packages/acp/acp/src/session.ts:362-366`).
- Image capability is captured once, at `initialize` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:182`), and gates every later image block (`vendor/dsh-harness/packages/acp/acp/src/content.ts:137`). A client that never calls `initialize` cannot send images.
- Ownership is exact object identity: `owns`/`ownsSession` compare references and `ownedRecord` rejects same-id impostors (`vendor/dsh-harness/packages/acp/acp/src/session.ts:152-163`, `vendor/dsh-harness/packages/acp/acp/src/index.ts:108-111`). A replaced Agent with the same session id must not receive ACP events.
- The prompt pins the model selection captured at admission (`vendor/dsh-harness/packages/acp/acp/src/session.ts:252`); image admission re-checks that exact route (`vendor/dsh-harness/packages/acp/acp/src/content.ts:63-79`). A mid-turn config change applies to the next model step only.
- MCP clients are mounted in the unpublished Agent scope (`vendor/dsh-harness/packages/acp/acp/src/session.ts:82-85`, `vendor/dsh-harness/packages/acp/acp/src/mcp.ts:32`) so a bad declaration or failed connection rolls back before publication (`vendor/dsh-harness/packages/acp/acp/src/index.ts:208-220`).
- Session listing is keyset paginated, newest first, with a UTF-8 byte tiebreak and a canonical base64url cursor (`vendor/dsh-harness/packages/acp/acp/src/index.ts:321`, `vendor/dsh-harness/packages/acp/acp/src/index.ts:484-505`). The cursor carries only `[createdAt, sessionId]` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:493-495`).
- `session/new` flushes the attached log writer to materialize an empty durable session (`vendor/dsh-harness/packages/acp/acp/src/index.ts:231`); without it the new session would be neither listable nor resumable.
- `session/close`, client disconnect, and plugin disposal share one memoized teardown (`vendor/dsh-harness/packages/acp/acp/src/session.ts:414-415`, `vendor/dsh-harness/packages/acp/acp/src/index.ts:394-436`); a second close returns the same promise.
- Permissions are one-shot only: the bridge offers two options and maps any other client answer to `'rejected'` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:166-174`).
- The package must stay a function plugin (`name`/`inject`/`Config`/`apply`, no default export) — `vendor/dsh-harness/packages/acp/acp/src/index.ts:59-96`; a default export makes the Loader drop `inject` (see `vendor/dsh-harness/packages/AGENTS.md`).
- Trap: `sameDirectory` falls back to a lexical comparison when either path cannot be realpath'd (`vendor/dsh-harness/packages/acp/acp/src/index.ts:526-528`), so list and resume matching can accept a path whose physical identity was never verified.
- Trap: a content error that loses to cancellation is not reported; the prompt returns `cancelled` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:286-299`).
- Trap: the `ctx.agents.get(this.agent.id) !== this.agent` checks (`vendor/dsh-harness/packages/acp/acp/src/session.ts:254`, `vendor/dsh-harness/packages/acp/acp/src/session.ts:265`) are identity guards, not existence checks; replacing the Agent under the same id must fail the prompt.
- `subagents` is an optional service read through `ctx.get` (`vendor/dsh-harness/packages/acp/acp/src/session.ts:428-434`); when it is absent, teardown still flushes and disposes.

## Verify

From `vendor/dsh-harness/` after a workspace install (the vendored snapshot carries no `node_modules`):

```sh
pnpm vitest run packages/acp/acp/tests        # unit suites: codec, content, mcp, model control, updates, bridge, turns, dispose, approval
pnpm run typecheck                            # strict project compile
pnpm dsh --profile acp                        # stdio server smoke; a real turn needs DEEPSEEK_API_KEY
```

The suites are the cheapest evidence per row: `tests/codec.spec.ts` (B25-B26), `tests/content.spec.ts` (B21-B22, B47-B50), `tests/mcp.spec.ts` (B06), `tests/model-control.spec.ts` (B40-B46), `tests/updates.spec.ts` (B51-B53), `tests/approval.spec.ts` (B30-B33), `tests/bridge.spec.ts` (B02-B15, B34-B39), `tests/turns.spec.ts` (B17-B29), `tests/dispose.spec.ts` (B04, B08, B13).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/acp/acp`
<!-- study:end -->
