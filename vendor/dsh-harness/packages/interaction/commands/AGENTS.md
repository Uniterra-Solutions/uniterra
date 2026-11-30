# @deepseek-ai/dsh-commands

<!-- study:begin -->
## Scope

A plugin-owned registry of human slash commands for interactive UIs. A caller registers a
`{name, description, input?, recordInput?, handler}` definition, and an adapter later submits a
complete line (`/name rawInput`) plus optional composer attachments to one receiving `Agent`; the
registry answers with a settled `CommandExecution` (normalized `CommandResult` + a minted
`CommandId`) or `undefined` for an admission miss, and records every admitted run as a
`command/run` / `command/done` pair in that agent's session log. Nothing here reaches a model
request: the handler runs directly against the agent, and the UI renders the result outside model
history. Scoped registrations shadow globals per agent; the `/builtin` subpath supplies the
first-party identity and English/Chinese token vocabulary that Host and Client adapters share.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `parseCommand()` | `parseCommand('/goal now')` → `ParsedCommand \| undefined` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:125` |
| service method `CommandRuntime.register()` | `ctx.commands.register({ name, description, input?, recordInput?, handler })` → disposer | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:285` |
| service method `CommandRuntime.registerFileReceiptResolver()` | `ctx.commands.registerFileReceiptResolver((agent, receiptId) => ref \| undefined)` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:299` |
| Remote `CommandRuntime.list()` | `ctx.commands.list(agent)` → frozen name-sorted `CommandDescriptor[]` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:315` |
| service method `CommandRuntime.find()` | `ctx.commands.find(agent, 'shared')` → `CommandDefinition \| undefined` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:328` |
| Remote `CommandRuntime.execute()` | `ctx.commands.execute(agent, line, submittedAttachments, signal)` → `Promise<CommandExecution \| undefined>` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:361` |
| Cordis event `commands/change` | `ctx.on('commands/change', cb)` after any register/dispose | `vendor/dsh-harness/packages/interaction/commands/src/types.ts:89` (emitted at `vendor/dsh-harness/packages/interaction/commands/src/index.ts:479`) |
| exported fn `builtinCommandName()` | `builtinCommandName(descriptor)` → `BuiltinCommandName \| undefined` | `vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:27` |
| exported fn `resolveCommand()` | `resolveCommand('目标', descriptors)` → `CommandDescriptor \| undefined` | `vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:43` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | parsed line | returns a frozen `{ name, rawInput }` whose `rawInput` keeps the separator whitespace | `/^\/([a-z][a-z0-9_-]*)(?=$\|[\t\n\r ])/u` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:126` | `parseCommand('/goal now')` → `{ name: 'goal', rawInput: ' now' }` | default of `parseCommand`; the split happens at `vendor/dsh-harness/packages/interaction/commands/src/index.ts:131` |
| `B02` | syntax miss | `parseCommand` returns `undefined`; `execute` also returns `undefined` and appends no session event | `match === null` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:127` | `execute(agent, 'not a command', [], signal)` | admission miss; adapters then reject the line instead of sending it as a prompt |
| `B03` | unknown name | `execute` resolves to `undefined`, appends nothing, runs no handler | `command === undefined` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:370` | `execute(agent, '/missing', [], signal)` on an agent with no `missing` definition | lookup is against the merged per-agent view, so B14 can hide a global |
| `B04` | pre-run abort | execution rejects with the signal's normalized reason; no `command/run`, no handler | `signal.aborted` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:371` | `controller.abort('operator cancelled command')` before calling `execute` | the same check runs after attachment admission (`cancelledDuringAdmission !== undefined`, `vendor/dsh-harness/packages/interaction/commands/src/index.ts:416`), which does log a `command/done` error first |
| `B05` | success settlement | returns a frozen `CommandExecution` and appends `command/done` with `kind: 'success'`; never throws | `result.kind === 'success'` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:233` | `/mid` with `handler: () => ({ kind: 'success', text: 'ok' })` | default of `execute`: plain invocation, handler resolves; `text` and `sourceEventSeq` appear only when the handler supplies them (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:245`) |
| `B06` | input not recorded | `command/run` has no `args` field; the handler still receives the full `rawInput` | `command.definition.recordInput === false` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:376` | a `/plan` definition with `recordInput: false`, invoked as `/plan  keep this once` | used when a domain event owns the payload, so the log does not duplicate it |
| `B07` | expected error result | returns `{ kind: 'error', text }` and appends `command/done` `kind: 'error'`; does not throw | `result.kind === 'error'` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:249` | handler `() => ({ kind: 'error', text: 'not now' })` for `/denied` | a missing or blank error `text` is a `TypeError` instead (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:250`) |
| `B08` | attachments refused | `command/done` error `/<name> does not accept attachments`, returned as an error result; the handler never runs | `command.definition.input?.attachments !== true` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:391` | `/deploy now` with one `image/png` and no `input.attachments` | reached only when `submittedAttachments.length > 0` (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:390`); plain invocations skip admission |
| `B09` | no attachment store | error result `/<name>: attachments are unavailable because no attachment store is composed` | `store === undefined` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:395` | a declaring command invoked with an image in a profile without the `attachments` service | read through `ctx.get('attachments')`, the optional-service path |
| `B10` | admission rejected | error result carrying the `AttachmentError` message (e.g. `Image batch exceeds the configured image-count limit.`); no handler | `error instanceof AttachmentError` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:405` | three images against `maxImagesPerMessage: 2` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:69`) | any other error is logged as a `command/done` error and rethrown (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:408`); an unknown file receipt lands here too (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:503`) |
| `B11` | invalid definition | `register` throws `TypeError`, registers nothing, emits no `commands/change` | `!COMMAND_NAME.test(definition.name)` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:180` | `register({ name: 'Bad Name', ... })` | same block rejects a non-string or blank `description` (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:183`), a non-function `handler` (`:189`), and a non-string or blank `input.hint` (`:195`); default is a valid global definition that becomes visible and notifies `commands/change` |
| `B12` | duplicate name in one layer | `register` throws `Error`; globals get the "already registered (for a per-agent variant, mount a command-injected plugin under that agent's `agent.ctx`)" text, the scoped layer gets "already registered in this scope" | `data.has(name)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:45` | two `register({ name: 'same' })` calls on the same ctx | cross: `dsh-scope` owns the collision test; message selected at `vendor/dsh-harness/packages/interaction/commands/src/index.ts:102`, local call site `vendor/dsh-harness/packages/interaction/commands/src/index.ts:289` |
| `B13` | second receipt resolver | throws `commands: a file receipt resolver is already registered`; the installed resolver keeps serving | `this.fileReceipts.resolver !== undefined` | `vendor/dsh-harness/packages/interaction/commands/src/index.ts:300` | call `registerFileReceiptResolver` twice without disposing the first | default: the first registration installs; disposal uninstalls only the exact resolver it returned (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:305`) |
| `B14` | scoped shadow | `list`, `find` and `execute` see the agent-scoped definition instead of the global of the same name; a shadowed descriptor carries none of the global's `definitionId` | `merged.set(name, value)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:214` | register `shared` globally, then again from a plugin under `agent.ctx`, then `list(otherAgent)` | cross: `dsh-scope`; the merge starts from the globals (`vendor/dsh-harness/packages/core/scope/src/store.ts:212`) and layers ancestors before the nearest scope, so the nearest wins; default is the global definition with no overlay |
| `B15` | builtin exact name first | `resolveCommand` returns the descriptor whose `name` equals the token; only when no name matches does the alias map select by first-party `definitionId` | `exact !== undefined` | `vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:45` | `resolveCommand('plan', descriptors)` when a plugin registered a real `plan` command: that descriptor wins over the `@deepseek-ai/dsh-plan-mode` alias | default: exact-name match; an unmatched token returns `undefined` (`vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:47`); zh tokens `目标/计划/反馈/压缩/权限/导出` at `vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:19` |

Excluded, because the caller cannot select them or they change no outcome: `commands/change`
observer containment (logging only, `vendor/dsh-harness/packages/interaction/commands/src/index.ts:479`);
image-batch admission skipped when the batch has no images (a call, not a decision,
`vendor/dsh-harness/packages/interaction/commands/src/index.ts:516`); receipt de-duplication inside one
batch (same attachment, `vendor/dsh-harness/packages/interaction/commands/src/index.ts:500`). Over the
15-row cap and not rowed: malformed handler results (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:229`
and `:255`) — they reject with `TypeError` on the same execution path as B07/B10, and the
`sourceEventSeq` numeric guard at `:237` shares that rejection.

## Selection paths

```mermaid
flowchart TD
  subgraph dispatch["execute(agent, line, attachments, signal)"]
    E1(["ctx.commands.execute(agent, '/goal now', submittedAttachments, signal)"])
    P1{"match === null<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:127"}
    P2{"command === undefined<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:370"}
    P3{"signal.aborted<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:371"}
    P4{"command.definition.recordInput === false<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:376"}
    P5{"submittedAttachments.length > 0<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:390"}
    P6{"command.definition.input?.attachments !== true<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:391"}
    P7{"store === undefined<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:395"}
    P8{"error instanceof AttachmentError<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:405"}
    P9{"result.kind === 'success'<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:233"}
    P10{"result.kind === 'error'<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:249"}
    A0["admitCommandAttachments(store, submittedAttachments, resolveFileReceipt)<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:399"]
    C1{"cancelledDuringAdmission !== undefined<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:416"}
    A1["cancelled during admission: command/done error, then reject<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:417"]
    N1["other admission error: command/done error, then rethrow<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:408"]
    N2["TypeError: malformed handler result<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:255"]
    B01["B01 parsed line: frozen name + verbatim rawInput"]
    B02["B02 syntax miss: undefined, no log"]
    B03["B03 unknown name: undefined, no log"]
    B04["B04 pre-run abort: reject, no log"]
    B05["B05 success settlement: execution returned"]
    B06["B06 input not recorded: command/run without args"]
    B07["B07 expected error result: error result, logged"]
    B08["B08 attachments refused: logged error"]
    B09["B09 no attachment store: logged error"]
    B10["B10 admission rejected: AttachmentError message"]
    E1 --> P1
    P1 -- "yes" --> B02
    P1 -- "no" --> B01
    B01 --> P2
    P2 -- "yes" --> B03
    P2 -- "no" --> P3
    P3 -- "yes" --> B04
    P3 -- "no" --> P4
    P4 -- "yes" --> B06
    P4 -- "no" --> P5
    P5 -- "yes" --> P6
    P5 -- "no" --> N3["handler invoked with NO_ATTACHMENTS<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:421"]
    P6 -- "yes" --> B08
    P6 -- "no" --> P7
    P7 -- "yes" --> B09
    P7 -- "no" --> A0
    A0 -. "throws" .-> P8
    A0 -. "resolves, order restored" .-> C1
    P8 -- "yes" --> B10
    P8 -- "no" --> N1
    C1 -- "yes" --> A1
    C1 -- "no" --> P9
    N3 --> P9
    P9 -- "yes" --> B05
    P9 -- "no" --> P10
    P10 -- "yes" --> B07
    P10 -- "no" --> N2
  end
  subgraph registration["register / list / find / builtin"]
    E2(["ctx.commands.register(definition)"])
    P11{"!COMMAND_NAME.test(definition.name)<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:180"}
    P12{"data.has(name)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:45"}
    B11["B11 invalid definition: TypeError, nothing registered"]
    B12["B12 duplicate name in one layer: Error"]
    E3(["ctx.commands.registerFileReceiptResolver(resolver)"])
    P13{"this.fileReceipts.resolver !== undefined<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:300"}
    B13["B13 second receipt resolver: throws"]
    E4(["ctx.commands.list(agent) / find(agent, name) / execute"])
    P14{"merged.set(name, value)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:214"}
    B14["B14 scoped shadow: scoped definition wins"]
    E5(["resolveCommand(token, descriptors)"])
    P15{"exact !== undefined<br/>vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:45"}
    B15["B15 builtin exact name first: exact descriptor returned"]
    E2 --> P11
    P11 -- "yes" --> B11
    P11 -- "no" --> P12
    P12 -- "yes" --> B12
    P12 -- "no" --> N4["registered in the calling ctx's layer, commands/change emitted<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:287"]
    E3 --> P13
    P13 -- "yes" --> B13
    P13 -- "no" --> N5["resolver installed<br/>vendor/dsh-harness/packages/interaction/commands/src/index.ts:303"]
    E4 --> P14
    P14 -- "overlay holds the name" --> B14
    P14 -- "no overlay" --> N6["global definition only<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:212"]
    E5 --> P15
    P15 -- "yes" --> B15
    P15 -- "no" --> N7["alias map by definitionId, else undefined<br/>vendor/dsh-harness/packages/interaction/commands/src/builtin.ts:47"]
  end
```

## Invariants and traps

- `command/run` is appended **before** the handler is invoked and `command/done` at settlement, so a
  crash leaves an unpaired run and a pairing consumer must tolerate it — enforced at
  `vendor/dsh-harness/packages/interaction/commands/src/index.ts:373` and `:380`.
- Both lifecycle events are direct log-only appends: no turn is opened for them, and appending
  mid-turn joins the open turn — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:457`
  (test: `vendor/dsh-harness/packages/interaction/commands/tests/commands.spec.ts:438`).
- A `command/done` append failure on the failure path is contained so the handler's own error stays the
  reported failure — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:440`. A failed
  `command/run` append instead fails the execution loud (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:373`).
- Cancellation is re-checked after attachment admission and before the handler: admission may await
  storage, and a handler entered after the caller cancelled would mutate state the retrying caller
  duplicates — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:415`. A handler that
  ignores `signal` may keep running after the caller stops waiting — not enforced.
- The handler's result is validated and detached at the registry boundary, so a returned object cannot
  change after settlement — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:228` and `:243`.
- `invocation.attachments` is frozen and preserves the submission's mixed image/file order, with each
  file receipt resolved once — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:519`,
  `vendor/dsh-harness/packages/interaction/commands/src/index.ts:500`.
- Registration is a Cordis effect keyed to the calling `ctx`, so disposing that plugin fiber removes the
  command and notifies observers — local call site
  `vendor/dsh-harness/packages/interaction/commands/src/index.ts:287`.
- `commands/change` listeners are contained individually: one throwing or rejecting observer cannot veto
  the mutation or starve later listeners — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:479`.
- A scoped shadow never inherits the shadowed registration's `definitionId`; a descriptor's identity is
  the effective definition's own — `vendor/dsh-harness/packages/interaction/commands/src/index.ts:219`.

## Verify

```
pnpm install
pnpm vitest run packages/interaction/commands/tests/commands.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` is data and
`tests/` is this package's own suite.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/interaction/commands`
<!-- study:end -->
