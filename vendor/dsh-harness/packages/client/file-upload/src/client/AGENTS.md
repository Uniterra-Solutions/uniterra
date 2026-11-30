# @deepseek-ai/dsh-client-file-upload — `src/client`

<!-- study:begin -->
## Scope

This directory is the browser half of the package: the plugin body behind the `./client` export
(`apply`, `inject`) and the `ctx.fileUpload` service it provides. A client plugin hands it a `Blob`, a
one-shot `ReadableStream<Uint8Array>`, or exact bytes for one Session and gets back
`RemoteResult<FileUploadValue>` / `RemoteResult<ImageUploadValue>` — a receipt id plus the durable
attachment reference, byte progress for background bodies, cancellation, or a coded `RemoteError`.
Everything after the handoff is decided here: which body protocol the background Worker runs (Blob over
XHR, stream over `fetch` with the caller's stream transferred), exactly what the page-owned
`FileUploadFetch` receives, and how the Host's JSON is validated and rebuilt into a receipt. The carrier
choice (page hook vs Worker) and the route split (Remote vs raw) are the handoff decisions, and their rows
stay in the parent file.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin body of the `./client` export | loader imports `@deepseek-ai/dsh-client-file-upload/client`, which exports `inject = ['remote']` and `apply` | `vendor/dsh-harness/packages/client/file-upload/src/client/index.ts:24` |
| Service `ctx.fileUpload.upload` | `ctx.fileUpload.upload(sessionId, data, name?, signal?, onProgress?)` → `Promise<RemoteResult<FileUploadValue>>` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:192` |
| Service `ctx.fileUpload.uploadImage` | `ctx.fileUpload.uploadImage(sessionId, blob, mediaType, name?, signal?, onProgress?)` → `Promise<RemoteResult<ImageUploadValue>>` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:224` |
| Transport seam `post` (internal) | `(ctx.fileUpload as FileUploadRuntime).post({ path, body, headers?, signal?, onProgress? })` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:179` |
| Worker body `fileUploadWorker` (internal) | `fileUploadWorker(scope?, createXhr?, doFetch?)`; the real Worker calls it with no arguments | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:80` |

`post` and `fileUploadWorker` are exported from `runtime.ts`, but neither is a member of
`FileUploadService` (`vendor/dsh-harness/packages/client/file-upload/src/client/contract.ts:16`), which is
the type `ctx.fileUpload` is declared with (`vendor/dsh-harness/packages/client/file-upload/src/client/index.ts:13`).
`ctx.fileUpload.post(...)` therefore does not typecheck; the tests reach both internals by importing
`../src/client/runtime.ts` and casting
(`vendor/dsh-harness/packages/client/file-upload/tests/file-upload.client.spec.ts:224`).

## Branches

The handoff rows for this directory are the parent's `B33`–`B51`
(`vendor/dsh-harness/packages/client/file-upload/AGENTS.md`): carrier (`B33`/`B34`), route (`B35`/`B36`),
transport status (`B37`), no-Worker (`B38`), cancellation (`B39`), worker messages (`B40`–`B43`), the wire
parse (`B44`–`B48`, `B51`), and the two worker body protocols (`B49`/`B50`). They are not restated here, and
they own the defaults: `upload` reaches the raw route unless `data` is a `Uint8Array` (parent `B36`), and
both parsers end in parent `B51`. What follows is what this directory decides on top of them — the two
post-handoff predicates the parent table does not carry, each with its own trigger and site.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | worker progress without a byte total | the relayed message omits `total`, so `onProgress` receives `{ loaded }` only; when the browser reports a known length the message carries `total` and `onProgress` receives `{ loaded, total }` | `progress.lengthComputable ? { total: progress.total } : {}` — no arm (`lengthComputable` false); the yes arm spreads `total` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:96` | a Blob upload whose second progress event is `{ loaded: 3, total: 0, lengthComputable: false }` posts `{ kind: 'progress', loaded: 3 }`, relayed as `onProgress({ loaded: 3 })` (`vendor/dsh-harness/packages/client/file-upload/tests/file-upload.client.spec.ts:52`) | the parent records this fact inside `B40`'s notes; the relay that drops an absent `total` is `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:302`; the stream protocol never sends a total at all (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:127`) |
| `B02` | page carrier adds a stream duplex option | the `init` handed to the page's `FileUploadFetch` carries `duplex: 'half'` for a `ReadableStream` body and omits the member for a `Blob`, so a hook that forwards `init` to `fetch` can stream and a Blob hook sees a plain init | `request.body instanceof ReadableStream ? { duplex: 'half' as const } : {}` — yes arm (stream body); the no arm (Blob body) spreads nothing | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:265` | a page with `__DSH_FILE_UPLOAD__` installed uploads a `ReadableStream` and its `fetch` receives `init.duplex === 'half'` | only the page carrier runs this (`customTransport`, `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:258`); the in-tree hook ignores the member, reading only `signal`, `method`, `body`, and `headers` (`vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/client.ts:218`); the Worker carrier sets the same option on its own fetch (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:139`) |

Excluded, because the outcome is not caller-visible:

- `if (item.done) {` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:119`) — closing
  the synthesized stream is the same fetch outcome as a body that simply ended.
- `if (request.body instanceof ReadableStream) worker.postMessage(message, [request.body])`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:327`) — transfer vs clone is the
  mechanism behind the parent's one-shot trap; the body reaches the Worker either way.
- `headers: request.headers ?? {}` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:325`),
  `...(progress.total === undefined ? {} : { total: progress.total })`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:305`),
  `...(image.name === undefined ? {} : { name: image.name })`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:386`), and the
  `originalDimensions` spread (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:387`) —
  optional-field passthroughs of the class the parent excludes at
  `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:201` and `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:233`; they carry data, they
  select nothing.
- `message: error instanceof Error ? error.message : String(error)`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:149`) — one rejection channel; the
  flattening consequence is an invariant below, not a second outcome.
- `if (!(request.body instanceof ReadableStream))`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:108`) and
  `if (!(item.value instanceof Uint8Array))`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:123`) — re-checked against
  `FileUploadBody` (`vendor/dsh-harness/packages/client/file-upload/src/client/contract.ts:7`) and the
  parent's exclusion still holds for a typed caller; it is not repeated here.

## Selection paths

The two numbered terminals are this file's rows; `H*` nodes are the parent's handoff decisions, drawn only
so both rows are reachable, and `D*` nodes are the parent-owned continuations.

```mermaid
flowchart TD
  E1(["ctx.fileUpload.upload(sessionId, blob or stream, ...)"])
  E2(["ctx.fileUpload.uploadImage(sessionId, blob, mediaType, ...)"])
  H1{"hook === undefined  (parent B33/B34)<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:171"}
  H2{"data instanceof Uint8Array  (parent B35/B36)<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:199"}
  P1{"progress.lengthComputable<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:96"}
  P2{"request.body instanceof ReadableStream<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:265"}
  B01["B01 progress without total"]
  B02["B02 page carrier adds duplex half"]
  D1(["progress carries total - parent B40"])
  D2(["Blob body over XHR - parent B49"])
  E1 --> H1
  H1 -- "page carrier" --> P2
  H1 -- "Worker carrier" --> H2
  H2 -- "Blob or stream" --> P1
  P1 -- "no: lengthComputable false" --> B01
  P1 -- "yes: total known" --> D1
  E2 --> P2
  P2 -- "no: Blob body" --> D2
  P2 -- "yes: stream body" --> B02
```

## Invariants and traps

- **The published browser face is `apply`, `inject`, and the two service methods.** `FileUploadRuntime.post`
  is a class method outside `FileUploadService`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/contract.ts:16`), and its request type
  `FileUploadRequest` is not exported (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:15`);
  a new method on the class does not widen `ctx.fileUpload`.
- **The service name is bound at construction**: `super(ctx, 'fileUpload')`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:169`) must keep matching the
  declaration merge at `vendor/dsh-harness/packages/client/file-upload/src/client/index.ts:13`, or
  `ctx.fileUpload` stops resolving while the class still compiles.
- **Cancellation is only guaranteed on the Worker carrier.** The page carrier forwards the caller's signal
  into the hook's init (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:266`) and
  reports whatever the hook's fetch does; the Worker carrier builds its own rejection
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:291`) after terminating the Worker
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:289`). The in-tree hook implements
  its own abort check
  (`vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/client.ts:222`), so a hook that
  ignores `init.signal` can resolve a cancelled `upload`.
- **`uploadImage` has no exact-bytes path.** It always composes the raw route
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:232`) and always sets `mediaType` in
  the query, which is the Host's only image-arm selector
  (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:48`); an image never reaches the Remote
  method.
- **The client sends exactly one content type**: `content-type: application/octet-stream`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:247`), so the Host's 415 arm
  (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:28`) is unreachable from this client.
- **The parsers rebuild the value instead of passing it through**
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:359`,
  `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:378`): unknown Host fields never
  reach the caller, and the numeric checks are non-negative *safe integers*
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:392`), so `bytes: 1.5` and
  `width: 2 ** 53` are rejected as invalid receipts.
- **Cookie credentials are explicit only on the Worker carrier**: the Blob protocol's XHR sets
  `withCredentials = true` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:90`) and
  the stream protocol's `doFetch` init sets `credentials: 'include'`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:137`). The page carrier's init
  (`customTransport`, `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:261`) carries
  `method`, `headers`, `body`, an optional `duplex`, and an optional `signal`, with no `credentials`
  member, so the page hook's fetch applies its own default credentials mode.
- **The page carrier propagates the hook's error unchanged**
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:268`), while a Worker-side failure
  is flattened to message text
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:146`–`:151`, same file) and
  re-raised as `new Error(output.message)`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:310`), and `xhr.onerror` supplies a
  fixed message (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:103`). The original
  error class and any `RemoteError` therefore never survive the Worker carrier's `complete`/`error`
  messages; only the frame survives
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:48`–`:50`).
- **The Worker source is the function's own text, called with no arguments**
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:281`): its defaults `self`,
  `new XMLHttpRequest()`, and `fetch`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:81`–`:83`) run in the Worker scope,
  so the function must stay self-contained and Worker-legal. The three parameters exist as the test seam
  (`vendor/dsh-harness/packages/client/file-upload/tests/file-upload.client.spec.ts:41`).
- **The Worker URL is revoked immediately after construction**
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:284`), and the request URL must be
  absolute because the Worker's own base is `blob:`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:323`).
- **The carrier is fixed once per service instance**
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:170`–`:171`), and the page hook is
  installed outside this unit — by `@deepseek-ai/dsh-experimental-webworker-runtime`
  (`vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/index.ts:168`) or by the assembled
  test boot (`vendor/dsh-harness/apps/web/tests/assembled-boot.ts:300`); assigning the global after Cordis
  boots changes nothing.
- **Two different `inject` declarations** govern this unit: `inject = ['remote']`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/index.ts:18`) is the Cordis service dependency
  that keeps the fiber pending, while `dsh.client.inject: ['@deepseek-ai/dsh-api-remotes']`
  (`vendor/dsh-harness/packages/client/file-upload/package.json:43`) is the informational module-graph edge.
- **The Client compile face is five files**
  (`vendor/dsh-harness/packages/client/file-upload/tsconfig.client.json:8`–`:14`): this directory's three
  plus the shared `src/protocol.ts`
  (`vendor/dsh-harness/packages/client/file-upload/src/protocol.ts:8`, the document-relative
  `FILE_UPLOAD_PATH.slice(1)` this unit posts to at
  `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:245`) and `src/types.ts`
  (`vendor/dsh-harness/packages/client/file-upload/src/types.ts:48`). A leading-slash change to
  `FILE_UPLOAD_ROUTE` silently changes what every carrier requests.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/file-upload/tests/file-upload.client.spec.ts
pnpm run test:gui
pnpm --filter @deepseek-ai/dsh-client-file-upload bundle   # a live `dsh web` serves lib/client.js, not src
```

## Nested package roots

None — no package root below this directory; `contract.ts`, `index.ts`, and `runtime.ts` are its only
sources, and the parent already names this directory as its nested root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/client/file-upload`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/file-upload/src/client`
<!-- study:end -->
