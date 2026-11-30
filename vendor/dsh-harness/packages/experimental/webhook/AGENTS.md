# @deepseek-ai/dsh-webhook

<!-- study:begin -->
## Scope

`ctx.webhookRuntime` is the Host-side registry that turns a *trusted* programmatic rule plus one authenticated webhook delivery into a new root Session, fire-and-forget. Callers get three things: a rule registration with an awaitable disposer, a `dispatch(delivery)` entry that returns before any callback settles, and, when a rule returns a `WebhookSessionRequest`, one Workspace-backed Agent with a permission preset, a title, and one user message whose `source.kind` is `"webhook"`. Provider authentication, HTTP ingress, deduplication, retries and completion reporting are deliberately outside this unit (`vendor/dsh-harness/packages/experimental/webhook/README.md:30`, `vendor/dsh-harness/packages/experimental/webhook/README.md:71-75`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host service `WebhookRuntime` (default export) | `cordis.yml` plugin entry `@deepseek-ai/dsh-webhook`; injects `agents`, `agentDefaultModel`, `agentPresets`, `permissionPresets`, `sessionTitle`, `workspaceRegistry` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:58` |
| Register a rule | `ctx.webhookRuntime.register({ id, kind, run })` → awaitable disposer | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:89` |
| Dispatch a delivery | `ctx.webhookRuntime.dispatch(verifiedDelivery)` → `void`, returns before the rule settles | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:126` |
| Rule disposer | `await dispose()` — hides the rule, aborts, drains its active callbacks | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:118` |
| Plugin metadata (GUI plugin page) | `locale/*.json` `meta.title` / `meta.description` | `vendor/dsh-harness/packages/experimental/webhook/locale/en.json:2` |
| Id brands | `WebhookRuleId('x')`, `WebhookSourceId('x')`, `WebhookDeliveryId('x')` — same string, compile-time brand only; `deliveryId` carries no dedup semantics | `vendor/dsh-harness/packages/experimental/webhook/src/brand.ts:19` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | register while closing | synchronous `Error: webhook runtime is closing`; no rule registered, no disposer returned | `this.closing` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:90` | a rule plugin loads after its host profile started unloading; re-checked inside the effect at `:107` | |
| `B02` | malformed rule rejected | `TypeError` naming the offending field; nothing registered | `typeof rule.id !== 'string' \|\| rule.id.trim() === ''` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:91` | `register({ id: '  ', kind: 'github', run })` | `kind` at `:94` and `run` at `:97` throw the same way |
| `B03` | duplicate id rejected | throws `webhook rule "x" is already registered`; the first registration and its disposer stay live | `this.rules.has(rule.id)` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:108` | two rule plugins both register `WebhookRuleId('github-review')` | |
| `B04` | register accepted (default) | the rule becomes dispatchable and an awaitable disposer is returned; effect named `webhookRuntime.register(<id>)` | no refusal guard fires (`:90`, `:91`, `:108` all pass) | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:115` | `register({ id: WebhookRuleId('r1'), kind: 'fixture', run: () => null })` | **default** for `register`; the effect is on the runtime's ctx, not the caller's fiber, so an un-yielded disposer outlives the registering plugin (`:105`, `vendor/dsh-harness/packages/experimental/webhook/README.md:46`) |
| `B05` | dispatch while closing | synchronous `Error: webhook runtime is closing`; no rule runs, no Session | `this.closing` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:127` | an ingress adapter forwards a signed delivery while the host unloads | |
| `B06` | malformed delivery rejected | `TypeError`, no rule invoked and no snapshot shared | `typeof delivery.kind !== 'string' \|\| delivery.kind.trim() === ''` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:40` | `dispatch({ ...delivery, receivedAt: 1.5 })` → "receivedAt must be a non-negative safe integer" | `source` `:43`, `deliveryId` `:46`, `receivedAt` `:49`, lossless JSON `:53` |
| `B07` | no open rule of the kind (default) | `dispatch` returns `void`; no callback, no Session, no event; the adapter's acceptance still happens in its own package | `registration.closing \|\| registration.rule.kind !== snapshot.kind` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:130` | adapter forwards `ping` while only a `pull_request` rule is registered; also a rule mid-disposal | **default** for `dispatch`; `[...this.rules.values()]` at `:129` iterates a copy so a rule disposed during the loop is still skipped by this guard |
| `B08` | rule declines | rule returns `null` → no Workspace, no Agent, no message; `dispatch` already returned | `request !== null` | `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:141` | `run()` returns `null` for an event no policy matches | true side hands off at `:142`; `undefined` is not a decline — see traps |
| `B09` | result is not a request object | `TypeError: webhook rule result must be null or a Session request object`; nothing created | `candidate === null \|\| typeof candidate !== 'object' \|\| Array.isArray(candidate)` | `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:40` | a plain-JS rule returns `undefined` or an array | reaches here only because `undefined !== null` passed `B08` |
| `B10` | request field unusable | `TypeError` naming the field (`workspacePath`, `title`, `prompt`, `agentPreset`, `permissionPreset`, `model.provider`, `model.model`); no Workspace, no Agent | `!isAbsolute(workspacePath)` | `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:45` | `{ workspacePath: './repos/x' }` | blank/absent fields by `requiredString` at `:31`; non-object `model` at `:53`; bad `maxTokens` at `:65` |
| `B11` | default route captured (default) | the Session's Agent options are the complete current `ctx.agentDefaultModel.currentSelection()`, reasoning effort included | `model === undefined` | `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:57` | a rule omits `model` | **default**: this is what every rule that does not name a route gets; the snapshot is taken before any await, so later Web model changes do not retro-apply |
| `B12` | explicit route | the Session runs the named provider/model, plus `maxTokens` when supplied; the deployment default is not consulted | `model !== undefined` | `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:53` | `{ model: { provider: 'deepseek', model: 'deepseek-chat', maxTokens: 4096 } }` | the full predicate also rejects `null`, arrays and non-objects |
| `B13` | cancelled before publication | abort error, contained as a warn by `:150`; no Agent and no message; a Workspace already created at `:107` is retained | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:105` | dispose the registration while `agentPresets.resolve` (`:102`) is in flight | further checks at `:108`, `:122`, `:125`; the abort text is `webhook rule "<id>" was disposed` (`:169`) |
| `B14` | failed after attach | Workspace detached, Agent disposed, the original error rethrown (then contained by `:150`) | `if (attached)` | `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:141` | `ctx.sessionTitle.rename` (`:127`) throws after `attachSession` (`:123`) | rollback failures only warn (`:79`); when attachment itself throws, `attached` stays false, the detach is skipped and the Agent is still disposed (`:149`) |

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml plugin '@deepseek-ai/dsh-webhook'"])
  R0(["ctx.webhookRuntime.register(rule)"])
  P1{"this.closing<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:90"}
  P2{"typeof rule.id !== 'string' || rule.id.trim() === ''<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:91"}
  P3{"this.rules.has(rule.id)<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:108"}
  D0(["ctx.webhookRuntime.dispatch(delivery)"])
  P5{"this.closing<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:127"}
  P6{"typeof delivery.kind !== 'string' || delivery.kind.trim() === ''<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:40"}
  P7{"registration.closing || registration.rule.kind !== snapshot.kind<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:130"}
  P8{"request !== null<br/>vendor/dsh-harness/packages/experimental/webhook/src/index.ts:141"}
  X1["delegates to createWebhookSession<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:93"]
  B01["B01 register while closing"]
  B02["B02 malformed rule"]
  B03["B03 duplicate id"]
  B04["B04 register accepted (default)"]
  B05["B05 dispatch while closing"]
  B06["B06 malformed delivery"]
  B07["B07 no open rule of the kind (default)"]
  B08["B08 rule declines"]
  E1 --> R0
  R0 --> P1
  P1 -- "true" --> B01
  P1 -- "false" --> P2
  P2 -- "true" --> B02
  P2 -- "false" --> P3
  P3 -- "true" --> B03
  P3 -- "false" --> B04
  E1 --> D0
  D0 --> P5
  P5 -- "true" --> B05
  P5 -- "false" --> P6
  P6 -- "true" --> B06
  P6 -- "false" --> P7
  P7 -- "true" --> B07
  P7 -- "false" --> P8
  P8 -- "false" --> B08
  P8 -- "true" --> X1
```

```mermaid
flowchart TD
  S0(["createWebhookSession(ctx, delivery, ruleId, request, signal)<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:93"])
  S1{"candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:40"}
  S2{"!isAbsolute(workspacePath)<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:45"}
  S3{"model === undefined<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:57"}
  T0(["preflight: permissionPresets.resolve, agentPresets.resolve + acquireScope<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:101"])
  T1{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:105"}
  T2["create Workspace, create Agent, attachSession, set permissions, rename, followup<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:107"]
  T3{"if (attached)<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:141"}
  T4["rethrow: Agent disposed, no detach<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:149"]
  OK(["Session published: one user message, source.kind 'webhook'<br/>vendor/dsh-harness/packages/experimental/webhook/src/session.ts:130"])
  B09["B09 result is not a request object"]
  B10["B10 request field unusable"]
  B11["B11 default route captured (default)"]
  B12["B12 explicit route"]
  B13["B13 cancelled before publication"]
  B14["B14 failed after attach"]
  S0 --> S1
  S1 -- "true" --> B09
  S1 -- "false" --> S2
  S2 -- "true" --> B10
  S2 -- "false" --> S3
  S3 -- "true" --> B11
  S3 -- "false" --> B12
  S0 --> T0
  T0 --> T1
  T1 -- "aborted" --> B13
  T1 -- "proceeds" --> T2
  T2 -- "success" --> OK
  T2 -- "failure" --> T3
  T3 -- "true" --> B14
  T3 -- "false" --> T4
```

## Invariants and traps

- **Fire-and-forget is the contract, not an omission.** `dispatch` starts each invocation as a detached promise (`Promise.resolve().then(...)`, `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:137`) and returns; the promise is tracked only so disposal can drain it (`:161`, `:170`). Callers must not wait for a reply — the adapter answers before settlement.
- **Deliveries are snapshotted and deep-frozen before any rule sees them.** `snapshotJsonValue`/`deepFreeze` at `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:52-54`; a rule that wants to transform the payload must copy it, and siblings can never affect each other through the shared value.
- **`deliveryId` is message metadata, never dedup state.** `vendor/dsh-harness/packages/experimental/webhook/src/brand.ts:11` and `vendor/dsh-harness/packages/experimental/webhook/src/types.ts:19`; a repeated delivery re-runs every matching rule and may create a second Session — idempotency belongs to the rule.
- **Dispose order is hide → abort → drain, and it is memoized.** `closing = true` and `rules.delete` precede `controller.abort(...)` at `vendor/dsh-harness/packages/experimental/webhook/src/index.ts:167-169`; `registration.disposal ??=` at `:166` makes a second dispose share the first promise. Reordering the delete after the await reopens a window in which a delivery starts against a closing rule.
- **Session creation order: validate → mutate → publish.** Presets are resolved before any mutation (`vendor/dsh-harness/packages/experimental/webhook/src/session.ts:101-103`), the Agent is created with `cwd` = Workspace path and the preset mounted in `setup` before publication (`:110-118`), and the attach precedes `permissionPresets.set`, `rename` and `followup` (`:123-139`). Successful `followup` is the commit point; nothing after it is owned by the webhook runtime (`vendor/dsh-harness/packages/experimental/webhook/README.md:41`).
- **Every created Session's first message carries the webhook source.** `source.kind: 'webhook'` with `provider`, `source`, `deliveryId`, `ruleId`, `form: 'notice'` and a bounded summary at `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:130-138` — the message is reconstructable from the session log, so the identifiers must be the frozen delivery's, not re-read caller state.
- **Failure never replaces the original error.** The catch at `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:140` rethrows `error` at `:153` after best-effort detach/dispose; rollback failures only `warn` (`:79`, `:145`, `:151`). A caller reading the contained warn sees the first failure, not the rollback one.
- **A workspace may outlive a failed attempt.** `workspaceRegistry.create` at `vendor/dsh-harness/packages/experimental/webhook/src/session.ts:107` has no compensating delete on the failure path — an empty Workspace is retained on the premise that a concurrent caller may already use it (`vendor/dsh-harness/packages/experimental/webhook/README.md:75`). Not enforced.
- **Trap: `undefined` is not a decline.** `request !== null` (`vendor/dsh-harness/packages/experimental/webhook/src/index.ts:141`) is a strict `null` check, so a rule that returns `undefined` (plain JS, or a cast) enters `createWebhookSession` and fails as `B09`. "Do nothing" must be literal `null`.
- **Trap: an un-yielded disposer keeps the rule alive past its own fiber.** `register` installs the effect on `this.ctx` (`vendor/dsh-harness/packages/experimental/webhook/src/index.ts:105`), so only the runtime's unload removes the rule; a rule plugin must return the disposer through its own effect (`vendor/dsh-harness/packages/experimental/webhook/README.md:46`). Not enforced by the runtime.
- **Trap: cancellation only works if `run()` cooperates.** Teardown aborts and awaits the tracked promises (`vendor/dsh-harness/packages/experimental/webhook/src/index.ts:169-172`); same-process code that ignores `signal` is drained, not stopped.

## Verify

```
pnpm vitest run packages/experimental/webhook/tests
pnpm vitest run packages/experimental/webhook/tests/loader-composition.spec.ts   # real Loader composition
pnpm run typecheck
```

`tests/runtime.spec.ts` covers detached dispatch, sibling containment, duplicate-id rejection and dispose-drain; `tests/session.spec.ts` covers model default vs explicit, preflight ordering, and rollback error preservation (`vendor/dsh-harness/packages/experimental/webhook/tests/session.spec.ts:258`).

## Nested package roots

None — this directory is a leaf; `src/` holds four files and no deeper unit owns an entry point. The neighbouring `packages/experimental/webhook-github/` is a separate unit (HTTP ingress and signature verification), not a child of this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/webhook`
<!-- study:end -->
