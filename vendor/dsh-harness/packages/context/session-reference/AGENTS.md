# @deepseek-ai/dsh-session-reference

<!-- study:begin -->
## Scope

Turns a host's cross-session mentions into model-visible context. For a direct user message that cites other
sessions via canonical `dsh-session:` URIs, the service rewrites the mentions into readable `@label` text and
appends one durable user-role message (`## Referenced sessions`) holding a bounded, read-only snapshot of each
cited session, plus an optional `## Reference omissions` notice when a preview was truncated. It also ranks and
labels other sessions so a host can offer `@` completion. Everything the model receives is untrusted background
carrying a fixed warning, and is captured once per message at `agent/pre-step`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service class / `agent/pre-step` listener | `new SessionReferenceResolver(ctx, config)`; default export | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:88` |
| Cordis service `ctx.sessionReferenceResolver` | constructor `super(ctx, 'sessionReferenceResolver')` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:100` |
| config schema | `SessionReferenceResolver.Config` (`maxReferences`, `candidateLimit`, `maxReferenceBytes`, `referenceContextFraction`) | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:90` |
| exported fn `listCandidates` | `resolver.listCandidates(agent, query?, limit?, signal?)` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:185` |
| remote method `candidates` | `ctx.remote.sessionReferenceResolver.candidates(agent, query, signal)` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:282` |
| exported fn `prepare` | `resolver.prepare(agent, content, references, route, signal?)` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:310` |
| exported URI codec | `encodeSessionReferenceUri` / `decodeSessionReferenceUri` / `formatSessionReferenceMention` | `vendor/dsh-harness/packages/context/session-reference/src/uri.ts:16` |
| exported parser | `parseSessionReferenceText(text)` → `{ text, references }` | `vendor/dsh-harness/packages/context/session-reference/src/uri.ts:69` |
| exported `prepareReferenceOmission` | called by `prepare` for each truncated source | `vendor/dsh-harness/packages/context/session-reference/src/spill.ts:23` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | rejected step passthrough | the step stays rejected; no mention is parsed and no snapshot is added | `if (decision.kind === 'reject') return decision` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:130` | a guard listener downstream rejects the step | the waterfall calls `next()` first (`index.ts:129`), so rejection is decided downstream |
| `B02` | non-user message never scanned | message kept byte-identical; a mention inside an injected or tool-source message stays literal text | `if (message.source.kind !== 'user') return [message]` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:154` | a `session-reference` context message already in `decision.messages` | also a non-text block inside a user message is copied unchanged (`index.ts:157`) |
| `B03` | mention rewritten, snapshot appended | two user-role messages: the direct one with `@label` text, then `## Referenced sessions`; `source.kind = "session-reference"` on the second | `/@\[((?:\\.\|[^\\\]])*)\]\((dsh-session:[^\s)]*)\)\|(dsh-session:[A-Za-z0-9_-]+)/gu` | `vendor/dsh-harness/packages/context/session-reference/src/uri.ts:71` | `look at @[prev](dsh-session:eyJhIjoxfQ)` | context is inserted immediately after the citing message, in citation order (`index.ts:169`) |
| `B04` | no mention, message untouched | exactly the original message; no second message, no `additionalContext` | `if (references.length === 0) return [message]` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:162` | plain `hello` | default of the pre-step entry point |
| `B05` | no structured references | `{ content }` only, `additionalContext` undefined; content is a detached clone | `if (inputs.length === 0) return { content: acceptedContent }` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:319` | `prepare(agent, blocks, [])` | default of the `prepare` entry point |
| `B06` | self-reference rejected | `prepare` throws `SessionReferenceError` code `SESSION_REFERENCE_SELF_REFERENCE` | `if (reference.sessionId === targetId) {` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:424` | message in session S citing `dsh-session:` URI of S | shape rejection at `index.ts:417`/`421` shares `SESSION_REFERENCE_INVALID_REFERENCE` |
| `B07` | duplicate reference collapsed | one snapshot and one `references[]` entry; later duplicates of the same id are dropped | `if (seen.has(reference.sessionId)) continue` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:427` | the same session cited three times in one message | first-appearance order is what `inputIndex` records (`index.ts:362`) |
| `B08` | too many references | `prepare` throws `SESSION_REFERENCE_TOO_MANY`; no snapshot is produced | `if (normalized.length > maxReferences) {` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:431` | four distinct sessions with default `maxReferences=3` | count is applied after deduplication |
| `B09` | read failure vs cancellation | aborted turn → `SESSION_REFERENCE_CANCELLED`; otherwise `SESSION_REFERENCE_READ_FAILED` wrapping the cause | `if (signal?.aborted === true) throw cancelled(signal)` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:333` | host aborts while `sessionQuery.readSurface` is in flight | a failed `readSurface` is never retried |
| `B10` | explicit byte cap wins | preview budgeting uses exactly `maxReferenceBytes`; model metadata is not consulted | `if (this.config.maxReferenceBytes !== undefined) return this.config.maxReferenceBytes` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:373` | `maxReferenceBytes: 4096` | precedence: beats B11, including its 64 KiB floor |
| `B11` | automatic / floor budget | 64 KiB floor when no `llm` service (`index.ts:376`) or no capacity metadata; else `max(65536, floor(contextWindow * 4 * referenceContextFraction))` | `if (info.context === undefined) return DEFAULT_MAX_REFERENCE_BYTES` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:385` | a route whose model info has no `context` | an unregistered adapter is also the floor (`NO_ADAPTER`, `index.ts:382`); other metadata errors fail `prepare` |
| `B12` | snapshot cannot fit | `prepare` throws `SESSION_REFERENCE_BUDGET_EXCEEDED`; the whole message gets no context, not a partial one | `if (retained === undefined) {` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:394` | `maxReferenceBytes: 1` | retention returns undefined when nothing is droppable/truncatable (`projection.ts:117`) |
| `B13` | truncated preview notice | intact preview → no `## Reference omissions` section; truncated → notice with `omittedMessages`/`omittedBytes` and `fullSnapshot` `saved` locator or `unavailable` (`storage-not-configured` / `save-failed`) | `if (!source.stats.truncated) return undefined` | `vendor/dsh-harness/packages/context/session-reference/src/spill.ts:29` | a source whose oldest message was dropped | spill owner is the target session (`spill.ts:35`); save never turns cancellation into published context (`index.ts:346`) |
| `B14` | own session never listed | `listCandidates` excludes the requesting agent; a host cannot offer a self-mention | `record => record.header.id !== agent.id` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:198` | agent S listing candidates for S | filtering happens before query and limit |
| `B15` | empty query, ranked list | every other session returned, up to `limit`, same-cwd first, then sessions without a recorded cwd, then the rest; ties keep listing order | `if (needle === '') return true` | `vendor/dsh-harness/packages/context/session-reference/src/index.ts:202` | `listCandidates(agent)` with default `candidateLimit=50` | default of the `listCandidates` entry point; a non-empty query matches id, cwd, label, and display title (`index.ts:203`), rank at `index.ts:450` |

Excluded, because no caller-observable outcome differs: the per-session projection read (`index.ts:257`), the
`attached` map build (`index.ts:250`), the `v8 ignore` defensive throws (`index.ts:167`, `projection.ts:100`,
`spill.ts:79`), and the `assertNotCancelled` calls other than B09; they gate work already covered by B09/B13.
Excluded as subsumed: `limit` validation at `index.ts:191` (throws `SESSION_REFERENCE_INVALID_REFERENCE`, same
observable failure class as B06) and label fallback to the session id at `index.ts:260` (a label, not a branch
outcome; subagent label precedence at `index.ts:265`).

## Selection paths

```mermaid
flowchart TD
  E1(["agent/pre-step listener<br/>src/index.ts:128"])
  E2(["ctx.sessionReferenceResolver.prepare(...)<br/>src/index.ts:310"])
  E3(["listCandidates(agent, query, limit, signal)<br/>src/index.ts:185"])
  P1{"decision.kind === 'reject'<br/>src/index.ts:130"}
  P2{"message.source.kind !== 'user'<br/>src/index.ts:154"}
  P3{"references.length === 0<br/>src/index.ts:162"}
  P4{"inputs.length === 0<br/>src/index.ts:319"}
  P5{"reference.sessionId === targetId<br/>src/index.ts:424"}
  P6{"seen.has(reference.sessionId)<br/>src/index.ts:427"}
  P7{"normalized.length > maxReferences<br/>src/index.ts:431"}
  P8{"signal?.aborted === true<br/>src/index.ts:333"}
  P9{"this.config.maxReferenceBytes !== undefined<br/>src/index.ts:373"}
  P10{"info.context === undefined<br/>src/index.ts:385"}
  P11{"retained === undefined<br/>src/index.ts:394"}
  P12{"!source.stats.truncated<br/>src/spill.ts:29"}
  P13{"record.header.id !== agent.id<br/>src/index.ts:198"}
  P14{"needle === ''<br/>src/index.ts:202"}
  Q1["query filter + cwd rank + slice(0, limit)<br/>src/index.ts:203-209"]
  B01["B01 rejected step passthrough"]
  B02["B02 non-user message never scanned"]
  B03["B03 mention rewritten, snapshot appended"]
  B04["B04 no mention, message untouched"]
  B05["B05 no structured references"]
  B06["B06 self-reference rejected"]
  B07["B07 duplicate reference collapsed"]
  B08["B08 too many references"]
  B09["B09 read failure vs cancellation"]
  B10["B10 explicit byte cap wins"]
  B11["B11 automatic / floor budget"]
  B12["B12 snapshot cannot fit"]
  B13["B13 truncated preview notice"]
  B14["B14 own session never listed"]
  B15["B15 empty query, ranked list"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "no" --> B03
  P3 -- "yes" --> B04
  E2 --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "yes" --> B10
  P9 -- "no" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> Q1
  E3 --> P13
  P13 -- "no" --> B14
  P13 -- "yes" --> P14
  P14 -- "yes" --> B15
  P14 -- "no" --> Q1
```

## Invariants and traps

- Snapshot bytes are captured once per message, at the step boundary: `prepare` reads each surface in parallel
  and both preview and spill use that same capture, so a later source mutation cannot change target replay —
  `vendor/dsh-harness/packages/context/session-reference/src/index.ts:326`.
- The listener is registered `{ prepend: true }` and still calls `next()` first; removing either reorders the
  waterfall and changes which messages this service sees — `vendor/dsh-harness/packages/context/session-reference/src/index.ts:128`.
- The decision object must be spread, not rebuilt: `{ ...decision, messages }` preserves every field a
  downstream listener contributed — `vendor/dsh-harness/packages/context/session-reference/src/index.ts:131`.
- Retention never drops the newest message and never drops a compaction checkpoint; it drops older non-checkpoint
  messages first, then shortens the longest text — `vendor/dsh-harness/packages/context/session-reference/src/projection.ts:96`.
- Every `<` in model-visible JSON is emitted as `\u003c`, so source text cannot spell `</referenced-sessions>` or
  any other framing tag — `vendor/dsh-harness/packages/context/session-reference/src/serialization.ts:11`.
- A spill write that completes after cancellation publishes nothing; the artifact may still exist in the backend —
  `vendor/dsh-harness/packages/context/session-reference/src/index.ts:346`.
- `maxReferences` is clamped to 3 at load, and `referenceContextFraction` to `[0, 1]`; both fail with
  `SESSION_REFERENCE_INVALID_CONFIG` before any step runs — `vendor/dsh-harness/packages/context/session-reference/src/index.ts:116`.
- The rendered context is a logged `UserMessage` with `source.kind = "session-reference"`, so replay reconstructs
  the exact snapshot without re-reading the source — `vendor/dsh-harness/packages/context/session-reference/src/index.ts:365`.
- `cwd` is serialized as `null` when unrecorded (`projection.ts:85`), while the candidate object omits the key and
  exposes `sameWorkspace` instead (`index.ts:214`); a host that compares `cwd` strings against `undefined` is wrong.
- Budget selection uses the `modelSelection` route passed to `agent/pre-step`, not Agent options, prompt variables,
  or stored headers — `vendor/dsh-harness/packages/context/session-reference/src/index.ts:133`.
- The service trusts its host to be authorized for every session `ctx.sessionQuery` exposes — not enforced.

## Verify

```
pnpm vitest run packages/context/session-reference/tests/session-reference.spec.ts    # behavior suite
pnpm vitest run packages/context/session-reference/tests/loader-composition.spec.ts  # Loader-composed real path
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/`, `tests/`, and `locale/` carry no `package.json` and own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/context/session-reference`
<!-- study:end -->
