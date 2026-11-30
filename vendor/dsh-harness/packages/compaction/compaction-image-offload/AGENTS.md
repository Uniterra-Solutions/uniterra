# compaction-image-offload

<!-- study:begin -->
## Scope

The recovery executor for image-capable model routes: when a route rejects a request or a compaction summary with `IMAGE_OFFLOAD_REQUIRED` and a count, this package durably marks the oldest retained input images as offloaded and lets the failed request be retried. Callers get one `image/offload` session event per recovery (or none), placeholder text in place of those images for every later request, replay, resume and token count, and a retry that spends no provider retry budget. Message events, message identities and surface nodes are left unchanged.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `- name: '@deepseek-ai/dsh-compaction-image-offload'` in a `cordis.yml` patch (shipped at `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:445`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:25` |
| `agent/request-error` waterfall listener | registered by the mount; fired by the agent loop when a model request fails, must return a `RequestErrorAction` | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:27` |
| `compaction/summary-error` waterfall listener | registered by the mount; fired by the compaction backend around a failed summary region, returns `boolean` | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:33` |
| `imageOffloadProjection` (subpath `./projection`) | `import { imageOffloadProjection } from '@deepseek-ai/dsh-compaction-image-offload/projection'`; also registered by the mount at `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:26` | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:40` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount gated on services | nothing is registered — no projection, no listeners — so an `IMAGE_OFFLOAD_REQUIRED` failure reaches ordinary recovery | `inject = ['agents', 'sessions']` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:19`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:19` | a context that provides `sessions` but not `agents` | the model's default is both services present: the mount then registers one projection (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:26`) and both listeners; cross: `cordis` injects, and `agents` is never dereferenced — only `ctx.sessions` is used |
| `B02` | agent retry after recording | one `image/offload` event is appended and the listener resolves `{ kind: 'retry' }`; the message log is not rewritten, no `llm/retry` is logged, and the next request sends placeholder text | `failure.code !== IMAGE_OFFLOAD_REQUIRED_CODE \|\| failure.offloadImages === undefined \|\| signal.aborted` is false (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:28`) and `!offloadOldestImages(agent.session, agent.session.surface.nodes, failure.offloadImages)` is false (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:30`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:30` | a 3-image request rejected with `offloadImages: 2` → `{ targets: [{ seq: <user/message>, imageIndexes: [0, 1] }] }` | cross: `dsh-agent` owns `RequestErrorAction`, `dsh-llm` owns the code and the count |
| `B03` | agent delegates (default) | returns `next()`: no event, no retry by this plugin; downstream recovery or the ordinary turn error applies | `failure.code !== IMAGE_OFFLOAD_REQUIRED_CODE \|\| failure.offloadImages === undefined \|\| signal.aborted` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:28`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:28` | `LlmError` with code `SERVER`, or a cancel landing on `assistant/attempt` (`signal.aborted`) | default of this entry point; an abort also lands here, so a cancelled turn leaves images intact |
| `B04` | nothing retained to select | `offloadOldestImages` returns `false` with no event appended and the calling listener delegates via `next()` | `targets.length === 0` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:43`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:43` | `offloadImages: 1` against a text-only request, or a repeat failure after every image is already offloaded | the empty guard both listeners see: `!offloadOldestImages(...)` at `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:30` and `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:38`; when nothing downstream handles it the turn ends as an error |
| `B05` | summary retried in bracket | the listener returns `true`; the compaction backend re-derives and re-prices the same region and retries the summary | `!(error instanceof LlmError)` false and `error.code !== IMAGE_OFFLOAD_REQUIRED_CODE` false and `error.failure.offloadImages === undefined` false (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:34`) and `!offloadOldestImages(session, sourceEventSeqs, error.failure.offloadImages)` false (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:38`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:39` | a summary region holding one image fails with `offloadImages: 1` | cross: `dsh-compaction` consumes the boolean at `vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:405` |
| `B06` | summary delegates (default) | returns `next()` → `false`; the region rethrows the original error and the compaction fails | `!(error instanceof LlmError) \|\| error.code !== IMAGE_OFFLOAD_REQUIRED_CODE \|\| error.failure.offloadImages === undefined` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:34`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:34` | a plain `Error('summary failed')`, or an `LlmError` carrying no `offloadImages` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/tests/image-offload.spec.ts:130`) | default of this entry point |
| `B07` | summary aborted | `signal?.throwIfAborted()` throws instead of delegating; no selection is recorded | `signal?.throwIfAborted()` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:37`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:37` | cancel during a failed summary that already matched the image code | reachable only after the code match; an aborted unrelated summary error takes `B06` |
| `B08` | selection stops at the requested count | only the first `count` retained occurrences in request order are marked; later images stay images | `count === 0` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:19`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:19` | two input messages holding three images, `offloadImages: 2` → one target with `imageIndexes: [0, 1]` | the same guard ends the block walk at `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:30`; `count` is mutated, so the next failure continues past the prefix |
| `B09` | non-input node skipped | that node contributes no target, so images produced by the model are never replaced by placeholders | `event.type !== 'user/message' && event.type !== 'tool/result'` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:23`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:23` | an `assistant/message` whose content carries an image | inputs are `user/message` and `tool/result` only |
| `B10` | already-marked occurrence skipped | the marked occurrence keeps its depth-first index and consumes no count; a repeat failure selects the next unmarked images | `if (block.offloaded !== true)` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:32`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:32` | a second `IMAGE_OFFLOAD_REQUIRED` over a message whose index `0` is already marked | `imageIndex` still increments at `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:36`; that is what keeps replay indexes stable |
| `B11` | projection applies the marks (default) | a `Map<seq, Message>` of deep-frozen messages is returned; those occurrences render as placeholder text in every later request, replay, resume, fork and token count | `!isRecord(data) \|\| Object.keys(data).length !== 1 \|\| !Array.isArray(data['targets']) \|\| data['targets'].length === 0` is false and `!isRecord(target) \|\| Object.keys(target).length !== 2 \|\| !isIndex(target['seq']) \|\| !Array.isArray(target['imageIndexes']) \|\| target['imageIndexes'].length === 0` is false and `!isIndex(index) \|\| index <= previous` is false (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:44`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:50`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:63`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:70` | restoring a log that contains `{ targets: [{ seq: 0, imageIndexes: [1] }] }` | default of the `./projection` entry point; unselected blocks keep their identity (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/project-message.ts:28`) |
| `B12` | malformed event rejected | throws; append, restore and `foldSurface` fail before the event commits, so the session keeps its previous derivation | `!isRecord(data) \|\| Object.keys(data).length !== 1 \|\| !Array.isArray(data['targets']) \|\| data['targets'].length === 0` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:44`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:44` | `{ targets: [] }`, `{ targets: 'bad' }`, or `{ targets: [{…}], extra: true }` | no partial application: the map is operation-local (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:47`) |
| `B13` | malformed target rejected | throws with the same no-commit effect | `!isRecord(target) \|\| Object.keys(target).length !== 2 \|\| !isIndex(target['seq']) \|\| !Array.isArray(target['imageIndexes']) \|\| target['imageIndexes'].length === 0` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:50`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:50` | `{ seq: -1, imageIndexes: [0] }`, `{ seq: 0, imageIndexes: [] }`, or a third key | |
| `B14` | impossible reference rejected | throws; a hand-written or replayed target whose seq left the surface, whose node is not an input node, or whose index is unordered or out of range is rejected | `!isIndex(index) \|\| index <= previous` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:63`) | `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:63` | `imageIndexes: [1, 0]`; the seq of a node replaced by compaction; `imageIndexes: [5]` on a 2-image message | also `messages.has(seq)` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:55`), `!nodes.has(seq)` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:56`), `source?.type !== 'user/message' && source?.type !== 'tool/result'` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:58`), and `selected !== indexes.length` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/project-message.ts:34`) |

Excluded as not caller-visible: the `session.eventAt(seq)!` and `session.deriveEventMessage(event)!` non-null assertions (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:22`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:25`) trust caller-supplied seqs; the `for` loop exits and the `messages` map ordering only select internal control flow; `apply`'s `name`/`inject` declarations have no runtime effect beyond `B01`.

## Selection paths

```mermaid
flowchart TD
  M(["mount: - name: '@deepseek-ai/dsh-compaction-image-offload'"])
  I{"inject = ['agents', 'sessions']<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:19"}
  M --> I
  I -- "missing" --> B01["B01 mount gated on services"]
  I -- "both present" --> A1{"failure.code !== IMAGE_OFFLOAD_REQUIRED_CODE || failure.offloadImages === undefined || signal.aborted<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:28"}
  A1 -- "true" --> B03["B03 agent delegates (default)"]
  A1 -- "false" --> A2{"!offloadOldestImages(agent.session, agent.session.surface.nodes, failure.offloadImages)<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:30"}
  A2 -- "true" --> B04["B04 nothing retained to select"]
  A2 -- "false" --> B02["B02 agent retry after recording"]
  I --> S1{"!(error instanceof LlmError) || error.code !== IMAGE_OFFLOAD_REQUIRED_CODE || error.failure.offloadImages === undefined<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:34"}
  S1 -- "true" --> B06["B06 summary delegates (default)"]
  S1 -- "false" --> S2{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:37"}
  S2 -- "throws" --> B07["B07 summary aborted"]
  S2 -- "returns" --> S3{"!offloadOldestImages(session, sourceEventSeqs, error.failure.offloadImages)<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:38"}
  S3 -- "true" --> B04
  S3 -- "false" --> B05["B05 summary retried in bracket"]
  W(["offloadOldestImages(session, seqs, count)"])
  W --> C1{"count === 0<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:19"}
  C1 -- "true" --> B08["B08 selection stops at the requested count"]
  C1 -- "false" --> C2{"event.type !== 'user/message' && event.type !== 'tool/result'<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:23"}
  C2 -- "true" --> B09["B09 non-input node skipped"]
  C2 -- "false" --> C3{"block.offloaded !== true<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:32"}
  C3 -- "false" --> B10["B10 already-marked occurrence skipped"]
  C3 -- "true" --> C4{"targets.length === 0<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:43"}
  C4 -- "true" --> B04
  C4 -- "false" --> APP(["session.append('image/offload', targets)<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:44"])
  APP -- "agent entry" --> B02
  APP -- "summary entry" --> B05
  P(["image/offload event: append, restore, foldSurface"])
  P --> D1{"!isRecord(data) || Object.keys(data).length !== 1 || !Array.isArray(data['targets']) || data['targets'].length === 0<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:44"}
  D1 -- "true" --> B12["B12 malformed event rejected"]
  D1 -- "false" --> D2{"!isRecord(target) || Object.keys(target).length !== 2 || !isIndex(target['seq']) || !Array.isArray(target['imageIndexes']) || target['imageIndexes'].length === 0<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:50"}
  D2 -- "true" --> B13["B13 malformed target rejected"]
  D2 -- "false" --> D3{"!isIndex(index) || index <= previous<br/>vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:63"}
  D3 -- "true" --> B14["B14 impossible reference rejected"]
  D3 -- "false" --> B11["B11 projection applies the marks (default)"]
```

## Invariants and traps

- The selection walk never picks a marked occurrence (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:32`) while the projection throws if a target lands on one (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/project-message.ts:22`); a duplicate event therefore fails append instead of double-marking. Cancelling after the event commits does not undo the omission (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:30`).
- Depth-first image indexes count every image, including already-offloaded ones (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:36` and `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/project-message.ts:26`). The two walkers must keep that identical ordering or replay of existing logs misindexes.
- An `image/offload` event is appended only for a nonempty `targets` array (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/image-offload.ts:43`); the projection rejects an empty array (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:44`), so removing that guard turns a no-op into a failed append.
- Message identity and untouched block references survive projection: copy-on-first-change plus `{ ...message, content }` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/project-message.ts:28`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/project-message.ts:35`), then `deepFreeze`. Cloning every message would break the reference equality later derivations rely on.
- Projections compose in log order: each event starts from `context.messages.get(seq)` (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/projection.ts:68`), so dropping or reordering an `image/offload` event changes every later derivation.
- Both waterfall listeners must call `next()` on every unhandled path (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:28`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:30`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:34`, `vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:38`); returning without it short-circuits the chain and hides the failure from downstream recovery.
- The summary abort check runs after the error-code match (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:37`), so abort is surfaced only for `IMAGE_OFFLOAD_REQUIRED` summary failures.
- `offloadImages` is trusted as a positive safe integer; its validation lives in the adapter failure parser (`vendor/dsh-harness/packages/llm/llm/src/adapter-failure.ts:80`) — not enforced here.

## Verify

From `vendor/dsh-harness`:

```
pnpm vitest run packages/compaction/compaction-image-offload
pnpm run typecheck
```

The two suites are `tests/image-offload.spec.ts` (real agent-loop recovery, cancellation, and summary brackets) and `tests/projection.spec.ts` (append, replay, fork, and rejection tables).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` is display data and `tests/` holds the two suites.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/compaction/compaction-image-offload`
<!-- study:end -->
