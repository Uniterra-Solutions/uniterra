# subagent-acp

<!-- study:begin -->
## Scope

An out-of-process subagent backend: it registers itself on `ctx.subagents` under `providerName` (default `acp`), and each run spawns one child process, opens one ACP session over ndjson on the child's stdio, sends the task prompt, and returns the child's folded assistant text plus a harness stop reason and a fixed-text diagnostic. Nothing else crosses: no parent conversation, no parent capabilities, no parent stderr capture. Permission requests from the child are answered by config policy, never by a human. Callers get isolation and a safe failure line, in exchange for losing `agentPreset`/`agentOptions`/`outputSchema`/depth caps (the seam rejects those requests before a process exists).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin (`name`/`inject`/`Config`/`apply`) | cordis.yml plugin entry with `command` required | `vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:123` |
| `AcpProvider` on `ctx.subagents` | `ctx.subagents.start({ provider: 'acp', cwd, prompt, signal })` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:92` |
| `startAcpRun` (exported) | `startAcpRun(request, spec)` — direct callers bypass `AcpProvider` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:336` |
| `disposeAcpChild` (exported) | `await disposeAcpChild(child, eofGraceMs)` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:192` |
| `acpStopReason` (exported) | `acpStopReason(stopReason)` — pure mapping | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:220` |
| `toAcpPrompt` (exported) | `toAcpPrompt(ContentBlock[])` — pure mapping | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:258` |
| `acpContentText` (exported) | `acpContentText(block)` — pure mapping | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:249` |
| `acpConfigurationFailure` (exported) | `acpConfigurationFailure(cause)` — message-safe wrapper | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:160` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no optional start capabilities | service throws `SubagentError(... does not support the "agentOptions" capability, 'UNSUPPORTED_CAPABILITY)`; no child is spawned | `if (when && !provider.capabilities[cap]) {` (and the `agentPreset` arm at `:581`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593` | `ctx.subagents.start({ provider: 'acp', agentPreset: 'fast' })` | cross: `dsh-subagent` owns the rejection; the local site is the advertisement `agentOptions: false,` at `.../subagent-acp/src/index.ts:82` (siblings `:83-85`), with `inheritsParentContext = false` at `.../src/index.ts:88` |
| `B02` | unusable child cwd | `start` throws `subagent-acp: Subagent failure (provider: ACP; stage: initialize; category: configuration)`; original error stays on `cause`, no process spawned | `if (!isAbsolute(cwd)) {` (and `if (!isEnterableDirectory(cwd)) {` at `:108`) | `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:105` | `cwd: 'relative/dir'` | cross: `dsh-subagent`; local call site `.../subagent-acp/src/index.ts:98`, wrapped by `acpConfigurationFailure` |
| `B03` | aborted before start | `start` throws `subagent request was aborted before the ACP child started`; nothing spawned, no handle | `if (request.signal.aborted) {` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:93` | the subagent service calls `start` after the caller's `signal` already aborted | same guard for direct callers at `.../src/run.ts:337`; default path of the abort channel |
| `B04` | invalid dispose grace | plugin load throws `subagent-acp: disposeEofGraceMs must be a positive finite number no greater than <MAX_TIMER_DELAY_MS>`; provider never registers | `if (!Number.isFinite(value) \|\| value <= 0 \|\| value > MAX_TIMER_DELAY_MS) {` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:68` | `disposeGraceMs: 0` in cordis.yml | checked for both fields at `.../src/index.ts:126-127`; otherwise `apply` registers the provider under `providerName` (default `acp`) at `.../src/index.ts:128` |
| `B05` | spawn failure | `start` rejects `subagent-acp: Subagent failure (provider: ACP; stage: process; category: process-start)`; `onError` receives the cause | `throw new AcpRunFailure({ stage: 'process', category: 'process-start' }, error)` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:357` | `command: 'does-not-exist'` | catch at `.../src/run.ts:355-358`; only `reportFailure` runs before the throw |
| `B06` | permission allowed | the child's tool call proceeds: ACP answer `{ outcome: 'selected', optionId }` on the first allow option | `if (spec.permission === 'allow') {` and `o.kind === 'allow_once' \|\| o.kind === 'allow_always'` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:435` | `permission: allow`, child offers one `allow_once` option | outer policy arm at `.../src/run.ts:434`; records `decision: 'allowed'` for the diagnostic |
| `B07` | permission denied (default) | child is told `{ outcome: 'cancelled' }`, so it cannot proceed; no human is prompted | `permission: z.union(['allow', 'reject'] as const).default('reject')` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:60` | shipped default config, child asks to run a shell command | default; applied at `.../src/run.ts:434` (not `allow`) answering `{ outcome: 'cancelled' }` at `.../src/run.ts:450`; the same answer when `allow` finds no allow option; unknown tool kinds report `request: unknown` (`.../src/run.ts:166-169`) |
| `B08` | streamed text folded into output | `agent_message_chunk` text becomes the run's `output`; thought/tool/plan updates contribute nothing | `if (update.sessionUpdate === 'agent_message_chunk') {` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:423` | child streams one text chunk then a tool call | non-text chunks add `''` (`.../src/run.ts:250`); everything else is consumed silently (`.../src/run.ts:426-427`) |
| `B09` | normal completion | `stopReason: 'completed'`, `output` = folded text, and no `diagnostic` field on the result | `case 'end_turn':` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:222` | child answers the task and ends its turn | `terminalFailure` returns `undefined` for the same reason at `.../src/run.ts:305` |
| `B10` | truncated or refused | `stopReason: 'max-tokens'` (or `'refusal'`); `diagnostic` carries only the permission line, if any | `case 'max_tokens':` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:224` | child hits its token cap mid-answer | `case 'refusal':` at `.../src/run.ts:226` returns `refusal`; diagnostic arm `.../src/run.ts:313-318` |
| `B11` | cancelled | `stopReason: 'aborted'`, partial `output` preserved, no failure diagnostic | `case 'cancelled':` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:228` | parent aborts while the prompt is running | `cancelSettled` wins the prompt race at `.../src/run.ts:569`; permission line only, `.../src/run.ts:315-318` |
| `B12` | child hit its turn-request budget | `stopReason: 'error'` plus `diagnostic` = `Subagent failure (provider: ACP; stage: prompt; category: remote-limit; stop reason: max_turn_requests)` | `case 'max_turn_requests':` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:234` | child exhausts its own turn-request budget with work still pending | diagnostic built at `.../src/run.ts:307-312`; never reported as `completed` |
| `B13` | unknown terminal reason | `stopReason: 'error'` plus `category: unknown` / `stop reason: unknown` diagnostic | `default:` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:239` | a future ACP SDK adds a stop reason | default arm; diagnostic at `.../src/run.ts:320` |
| `B14` | dispose escalation | stdin EOF first, then `terminate()` (SIGTERM → `disposeGraceMs` → SIGKILL) and an unbounded range-exit wait; failures rethrow as one `Error` or `AggregateError('ACP subprocess teardown failed')` | `if (exited) return` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:201` | child ignores stdin EOF and outlives `disposeEofGraceMs` (6000 ms default) | bounded wait `.../src/run.ts:173-181`; aggregate `.../src/run.ts:210-211`; the escalation is this guard's false arm — its true arm is the default, a silent resolve after the EOF grace |
| `B15` | non-text prompt blocks dropped | child receives text blocks only; image/other prompt blocks are silently absent from its prompt | `if (block.type === 'text') blocks.push({ type: 'text', text: block.text })` | `vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:261` | prompt `[{ type: 'text', … }, { type: 'image', … }]` | `acpContentText` mirrors the other direction at `.../src/run.ts:250` |

Not rowed, because they are unpublished failure plumbing with no distinct caller-visible field: the returned-session-id type check (`vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:494`, only reachable on a wire-boundary violation) and the startup-cleanup `AggregateError` composition (`.../src/run.ts:534-548`, message reuse of B05/B14 facts).

## Selection paths

```mermaid
flowchart TD
  E0(["apply(ctx, config)<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:123"])
  P1{"!Number.isFinite(value) || value <= 0 || value > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:68"}
  B04["B04 invalid dispose grace — plugin load throws"]
  R1["AcpProvider registered as providerName (default acp)"]
  P0{"if (when && !provider.capabilities[cap]) {<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593"}
  B01["B01 no optional start capabilities — seam rejects"]
  E1(["AcpProvider.start(request)<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:92"])
  P2{"request.signal.aborted<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/index.ts:93"}
  B03["B03 aborted before start — throws, no spawn"]
  P3{"!isAbsolute(cwd)<br/>vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:105"}
  B02["B02 unusable child cwd — configuration failure"]
  P5{"spec.spawn throws<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:355"}
  B05["B05 spawn failure — process-start"]
  OK(["run handle published — see second graph"])
  E0 --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> R1
  R1 --> P0
  P0 -- "yes: request needs a capability the provider advertises false" --> B01
  P0 -- "no: none advertised false is requested" --> E1
  E1 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B02
  P3 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> OK
```

```mermaid
flowchart TD
  E2(["startAcpRun(request, spec)<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:336"])
  P14{"block.type === 'text'<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:261"}
  B15["B15 non-text prompt block dropped"]
  S1(["agent.session.prompt over ACP"])
  P6{"spec.permission === 'allow'<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:434"}
  B06["B06 permission allowed"]
  B07["B07 permission denied — child gets cancelled"]
  P7{"update.sessionUpdate === 'agent_message_chunk'<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:423"}
  B08["B08 chunk text folded into output"]
  P8{"case 'end_turn':<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:222"}
  B09["B09 normal completion"]
  P9{"case 'max_tokens':<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:224"}
  B10["B10 truncated or refused"]
  P10{"case 'cancelled':<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:228"}
  B11["B11 cancelled — aborted"]
  P11{"case 'max_turn_requests':<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:234"}
  B12["B12 remote turn budget — error"]
  B13["B13 unknown terminal reason — error<br/>default: vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:239"]
  E3(["run.dispose() / teardown<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:603"])
  P13{"if (exited) return<br/>vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:201"}
  B14["B14 teardown escalation"]
  Q(["whole range quiescent — dispose resolves"])
  E2 --> P14
  P14 -- "yes" --> S1
  P14 -- "no" --> B15
  S1 --> P6
  P6 -- "yes" --> B06
  P6 -- "no: default reject" --> B07
  S1 --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "yes" --> B10
  P9 -- "no" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> B13
  E3 --> P13
  P13 -- "yes" --> Q
  P13 -- "no" --> B14
```

## Invariants and traps

- **The handle is published only after `session/new` returns a string id.** Any startup failure reaps the still-private process before rejecting (`vendor/dsh-harness/packages/subagent/subagent-acp/src/run.ts:482-533`); a published run therefore never leaks an unowned child.
- **Child stderr is `inherit`, not captured.** Diagnostics never enter the result from stderr — that is why `failureDiagnostic` may only cite `stage`, `category`, `stop reason`, `exit code` and `signal` (`.../src/run.ts:351`, `.../src/run.ts:124-130`).
- **`spec.env` merges after the subprocess seam's credential scrub.** An explicit key (e.g. the child's own `DEEPSEEK_API_KEY`, `DSH_PERMISSION_MODE`) is forwarded even when its name matches the scrub pattern; ambient secrets are not (`.../src/run.ts:344-345`, `.../src/run.ts:353`). Enforced by `dsh-subprocess`, not here.
- **One process teardown per run.** `disposeProcess` is memoized, so startup rollback and published `dispose`/`teardown` share a single stdin-EOF-then-terminate ladder (`.../src/run.ts:411`).
- **`fold.collect() ?? []` is read at every return**, so a partial answer survives a later cancel or error (`.../src/run.ts:478`).
- **`latestPermission` is a single mutable slot**: only the last permission decision reaches the diagnostic, and only for non-`end_turn` reasons (`.../src/run.ts:418`, `.../src/run.ts:300-321`).
- **`processRejected` never settles on a clean exit** (the success arm parks forever), so the startup race cannot be won by a normal exit; the ACP stream close bounds a child that dies silently (`.../src/run.ts:381-386`).
- **Diagnostic text is provider-fixed.** ACP tool titles, option text, task content, paths and env values never reach it (`.../src/run.ts:134-137`); the 4096-byte cap on the result diagnostic is applied by `dsh-subagent`, not enforced here.

## Verify

Read-only study — none of these were run here.

```
pnpm vitest run packages/subagent/subagent-acp/tests/subagent-acp.spec.ts
pnpm run test:e2e -- packages/subagent/subagent-acp/tests/subagent-acp.e2e.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/`, `tests/` and `locale/` are the whole package and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/subagent/subagent-acp`
<!-- study:end -->
