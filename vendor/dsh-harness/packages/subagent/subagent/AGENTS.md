# @deepseek-ai/dsh-subagent (Service Definition)

<!-- study:begin -->
## Scope

This directory owns the `ctx.subagents` capability seam's **Service Definition**: a named provider registry plus one activation manager that turns a delegation request into a managed child. Callers get (a) `startActivation` returning a published child identity — a resumable Agent with a `messageId` for local providers, or a single execution handle for out-of-process ones; (b) `prompt` / `sendMessage` that admit a message into that child's inbox (cold-resuming it when absent) and return the accepted inbox id; (c) discovery — `listDescendants`, `resolveName`, `namesOf`, `rootOf` — read from durable parent catalogs without loading Agents; (d) lifecycle facts `subagent/start` and `subagent/end`, plus `subagent/provider-added` / `subagent/provider-removed`. Provider packages (`dsh-subagent-spawn-in-process`, `-fork-in-process`, `-acp`, …) and the model-facing tools (`dsh-tool-subagent`, `-control`) are separate workspaces; this package owns only the decisions below.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `startActivation` | `ctx.subagents.startActivation(spec)`; `spec.provider` names a registered provider | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:267` |
| `registerProvider` | `ctx.subagents.registerProvider(provider)`; returns the Cordis effect disposer | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:522` |
| `prompt` (Remote) | Host/Client RPC `subagent.prompt` → `ctx.subagents.prompt(request, signal)` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:451` |
| `sendMessage` | `ctx.subagents.sendMessage(sender, targetId, content, options)`; backs the model-facing `send_message` | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:567` |
| `interrupt` / `interruptByUser` | `ctx.subagents.interrupt(targetSessionId, {kind:'user'\|'ancestor'})`; Remote `subagent.interruptByUser` | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:194`, `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:504` |
| `resolveName` | `ctx.subagents.resolveName(caller, name, signal)` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:331` |
| `listDescendants` | `ctx.subagents.listDescendants(rootSessionId, signal?)`; backs `list_agents` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:427` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | local continuable child | returns `{childId, name, messageId, result, dispose}`; the child is a resumable Agent that accepts later input and is cataloged under its name | `if (prepare !== undefined)` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:280`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:280` | `spawn_subagent` provider (`prepareContinuable` registered) with a prompt | default for in-process providers; `messageId` is the accepted initial prompt |
| `B02` | external run handle | activation without a `messageId`; one execution, later input rejected `NOT_CONTINUABLE`; catalog row only when `delivery === 'parent'` | `if (inputs.kind === 'external')` (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:808`) | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:808` | an ACP/out-of-process provider started with `start` | reached from `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:287`; follow-up rejection at `vendor/dsh-harness/packages/subagent/subagent/src/activation.ts:117` |
| `B03` | start refused before any child exists | `SubagentError` `UNSUPPORTED_CAPABILITY`; no Agent, no capacity slot, no lifecycle edge | `if (spec.childId !== undefined && provider.prepareContinuable === undefined)` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:269`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:269` | external provider asked to honour a reserved `childId` | sibling refusals on the same call: `if (when && !provider.capabilities[cap])` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593`, cap ∈ `agentOptions`/`outputSchema`/`depthLimit`), preset arm at `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581`, `NO_PROVIDER` at `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:562`, `DUPLICATE_CHILD` at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:663`, depth cap at `vendor/dsh-harness/packages/subagent/subagent/src/child-agent.ts:54` |
| `B04` | active-child limit | `SubagentError` `ACTIVATION_LIMIT_REACHED` with the current limit in the message; existing children untouched | `if (this.slots.size >= capacity)` (`vendor/dsh-harness/packages/subagent/subagent/src/activation.ts:24`) | `vendor/dsh-harness/packages/subagent/subagent/src/activation.ts:24` | ninth live child under one tree with `maxActiveSubagents` default `8` | config `maxActiveSubagents` default `8` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:197`); pool is per subagent tree (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:791`), slot reserved before create and released after handle disposal |
| `B05` | provider registration | provider without either execution method throws `UNSUPPORTED_CAPABILITY` and is never registered; otherwise `subagent/provider-added` fires and the disposer removes it, emitting `subagent/provider-removed` | `if (provider.start === undefined && provider.prepareContinuable === undefined)` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:524`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:524` | registering a provider object with neither `start` nor `prepareContinuable` | `if (this.providers.has(name))` throws `DUPLICATE_PROVIDER` inside the effect (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:529`); accepted runs survive removal (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:144`) |
| `B06` | text-only prompt fast path | prompt content passes through unchanged; no attachment store is consulted | `if (request.content.every((part): part is { readonly type: 'text'; readonly text: string } => part.type === 'text'))` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:475`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:475` | `prompt` with two `{type:'text'}` parts | default; any non-text part takes `attachments.admitPromptContent` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:480`) and the target model must accept images (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1326`) |
| `B07` | cold target restore | target with no resident Activation is resumed under the tree root, then the message is accepted; a missing/non-`continuable` child rejects `NOT_RESUMABLE` | `if (activation === undefined)` (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1184`) | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1184` | `sendMessage` to a child that settled and was disposed | shares the per-child lock with delivery (`vendor/dsh-harness/packages/subagent/subagent/src/activation.ts:172`); descriptor gate at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1220`; self-target rejected at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:570` |
| `B08` | interrupt absent target | accepted no-op: no throw, no signal, no lifecycle edge; an unauthorized ancestor throws `UNAUTHORIZED` first | `if (activation === undefined) return` (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:214`) | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:214` | `interruptByUser` on a child that already finished | fire-and-return, not quiescence (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:379`); self-interrupt and non-descendant ancestor rejected at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:206` and `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:216`; `keepInbox: true` keeps parked work |
| `B09` | name resolution fallback | a slash path that matches no catalog throws `AGENT_NAME_NOT_FOUND`; a bare token that is not a name is returned as a Session id; `lead` returns the root id | `if (name.includes('/'))` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:336`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:336` | `resolveName(caller, 'agent-2/agent-1', signal)` with no such path | default (`no slash`) is the Session-id interpretation at `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:342`; only `mode === 'continuable'`/`'one-shot'` children can be an intermediate segment (`vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:157`) |
| `B10` | descendant listing reach | an `external` catalog entry is emitted as a child row without reading its (nonexistent) catalog; `unknown` mode yields a `unsupported` diagnostic; an unreadable catalog stops only that branch as `corrupt`/`unavailable` | `children = entry.mode === 'external' ? [] : await readChildren(entry.id)` (`vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:105`) | `vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:105` | `listDescendants(root)` where one child is an ACP run | diagnostics at `vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:116` (unknown) and `vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:111` (corrupt/unavailable); cancellation rejects the whole listing (`vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:165`); each catalog observed once and released (`vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:46`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.subagents.startActivation(spec)"])
  P1{"if (spec.childId !== undefined && provider.prepareContinuable === undefined)<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:269"}
  P2{"if (prepare !== undefined)<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:280"}
  P4{"if (this.slots.size >= capacity)<br/>vendor/dsh-harness/packages/subagent/subagent/src/activation.ts:24"}
  B03["B03 start refused: UNSUPPORTED_CAPABILITY"]
  B01["B01 local continuable child"]
  B02["B02 external run handle: if (inputs.kind === 'external')<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:808"]
  B04["B04 ACTIVATION_LIMIT_REACHED"]
  E1 --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "no" --> B02
  P2 -- "yes" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B01
```

```mermaid
flowchart TD
  E2([".registerProvider(provider)"])
  P5{"if (provider.start === undefined && provider.prepareContinuable === undefined)<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:524"}
  B05["B05 registration refused: UNSUPPORTED_CAPABILITY"]
  R5["registered: emits subagent/provider-added<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:539"]
  E3([".prompt(request, signal)"])
  P6{"if (request.content.every((part): part is { readonly type: 'text'; readonly text: string } => part.type === 'text'))<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:475"}
  B06["B06 text fast path (default)"]
  R6["attachments.admitPromptContent<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:480"]
  E4([".sendMessage(sender, targetId, content, options)"])
  P7{"if (activation === undefined)<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1184"}
  B07["B07 cold target restored"]
  R7["inbox admission on the resident child<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1194"]
  E5([".interrupt(targetSessionId, authority)"])
  P8{"if (activation === undefined) return<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:214"}
  B08["B08 accepted no-op"]
  R8["cancel delivered to the live activation<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:225"]
  E6([".resolveName(caller, name, signal)"])
  P9{"if (name.includes('/'))<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:336"}
  B09["B09 AGENT_NAME_NOT_FOUND"]
  R9["resolved path, or the token returned as a Session id<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:342"]
  E7([".listDescendants(rootSessionId, signal)"])
  P10{"children = entry.mode === 'external' ? [] : await readChildren(entry.id)<br/>vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:105"}
  B10["B10 external entry is a leaf"]
  R10["child catalog read; unknown mode emits a diagnostic<br/>vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:116"]
  E2 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> R5
  E3 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> R6
  E4 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> R7
  E5 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> R8
  E6 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> R9
  E7 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> R10
```

## Invariants and traps

- `subagent/start` is published last, after residency registration and every child inbox listener, so a listener may read or drain the child during the notification — `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:917`. `subagent/end` is the mirror: after slot release and the parent settlement notice, before result delivery — `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1108`.
- A capacity slot is reserved before the Agent is created and released only after its handle is disposed — `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:718`, released at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:1103`. Reusing the slot earlier over-admits.
- Every delivery, release, and disposal for one durable child is serialized by one lock — `vendor/dsh-harness/packages/subagent/subagent/src/activation.ts:172`; the startup path rechecks the child id inside that lock (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:372`) after the persistence probe (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:378`).
- Prompt admission precedes delivery: image parts become durable attachment references before the inbox sees them — `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:472`. Every prompt failure leaves through one ladder — cancellation → `gateway/cancelled`, `AttachmentError` → `subagent/attachment-invalid`, `NOT_RESUMABLE`/`UNAUTHORIZED`/admission codes → their documented Remote codes, anything else `gateway/internal` — `vendor/dsh-harness/packages/subagent/subagent/src/control.ts:53` … `vendor/dsh-harness/packages/subagent/subagent/src/control.ts:98`.
- Delegation depth is monotone: the persisted header value wins and runtime options may only deepen it — `Math.max(agent.session.header.delegationDepth ?? 0, runtime ?? 0)` at `vendor/dsh-harness/packages/subagent/subagent/src/depth.ts:35`. Resolving a resumed child from zero would let it delegate as if top-level.
- `maxDepth` default is `1` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:196`); `'provider-managed'` returns `undefined` so an external backend owns enforcement — `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:240`.
- Registration is effect-scoped: the disposer deletes the name and emits `subagent/provider-removed`; runs already returned to holders stay valid — `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:534`.
- Admission is closed synchronously before teardown: a draining manager or closing tree rejects with `DRAINING` — `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:701`; a closing activation rejects with `ACTIVATION_CLOSING` — `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:645`.
- Traps. `interrupt` returns before the target is quiescent and does not requeue claimed work (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:379`); an absent target is indistinguishable from an already-finished one (B08). `lead` is reserved and no UUID-shaped token can be a name, which is why a bare token falls through to the Session-id interpretation (B09) — `vendor/dsh-harness/packages/subagent/subagent/src/names.ts:16`. A child whose path link is unnamed loses its whole address, not just one segment — `vendor/dsh-harness/packages/subagent/subagent/src/names.ts:33`.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/subagent/subagent/tests/service.spec.ts   # registry + startActivation surface
pnpm exec vitest run packages/subagent/subagent/tests                 # continuation, control, listing, lifecycle
pnpm run typecheck                                                    # package compiles under strict
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling workspaces that implement the provider and consumer roles (`packages/subagent/subagent-spawn-in-process`, `subagent-acp`, `tool-subagent`, …) sit beside this one and own their own entry points.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/subagent/subagent`
<!-- study:end -->
