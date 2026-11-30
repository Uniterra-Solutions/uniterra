# @deepseek-ai/dsh-client-file-upload

<!-- study:begin -->
## Scope

This package is how raw bytes become a Session-owned asset in DeepSeek Harness. A caller hands it a `Blob`, a
`ReadableStream<Uint8Array>`, exact bytes, or base64 and gets back an opaque `FileUploadReceiptId` plus a durable
attachment reference; a later prompt, queue occurrence, or command cites that receipt instead of re-sending
bytes. It ships two Cordis services — `ctx.fileUploads` on the Host and `ctx.fileUpload` in the browser — one
authenticated streaming HTTP route (`POST /api/session/uploadFileBinary`), one generated Typert Remote method
(`upload`), and the staged-receipt lifecycle that binds receipts to a prompt, rolls the binding back when
admission fails, and retires it when the prompt is observed in the session log. Callers observe: the receipt and
attachment, byte progress, cancellation, and a small set of coded failures (`session/attachment-invalid`,
`session/not-found`, `subagent/attachment-invalid`, `gateway/internal`). Which carrier moves the bytes —
dedicated Web Worker, page-owned Fetch, or Typert Remote — is a caller-visible choice, because it decides
whether progress and cancellation exist at all.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host service `FileUploads` (default export) | `inject = ['agents', 'attachments', 'commands', 'connection']` then `ctx.fileUploads` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:58` |
| Host Remote method `upload` | `remote.fileUploads.upload(sessionId, { data, name? }, signal)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:112` |
| Host `uploadStream` | `ctx.fileUploads.uploadStream({ sessionId, data, signal?, name? })` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:127` |
| Host `uploadImageStream` | `ctx.fileUploads.uploadImageStream({ sessionId, data, mediaType, signal?, name? })` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:154` |
| Host `resolve` | `ctx.fileUploads.resolve(agent, receiptId)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:194` |
| Host `bindPrompt` | `ctx.fileUploads.bindPrompt(agent, receiptIds, requestId)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:206` |
| `PromptFileBinding` disposal | `binding.commit()` then `binding[Symbol.dispose]()` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:50` |
| Host `retirePrompt` | `ctx.fileUploads.retirePrompt(agent, requestId)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:231` |
| Host `registerAgentResolver` | `ctx.fileUploads.registerAgentResolver(resolve)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:97` |
| HTTP route | `POST /api/session/uploadFileBinary?sessionId=…&name=…&mediaType=…` | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:23` |
| Connection fetch registration | `ctx.connection.fetch.register({ path, methods: ['POST'], requestBody: 'streaming' })` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:80` |
| Command file-receipt resolver | `ctx.commands.registerFileReceiptResolver(resolve)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:71` |
| Session event hook `session/event` | `ctx.on('session/event', …)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:88` |
| Session disposed hook | `ctx.on('session/disposed', …)` | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:89` |
| Client plugin `apply` (export `./client`) | `ctx.plugin({ apply })`, `inject = ['remote']` | `vendor/dsh-harness/packages/client/file-upload/src/client/index.ts:24` |
| Client `upload` | `ctx.fileUpload.upload(sessionId, data, name?, signal?, onProgress?)` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:192` |
| Client `uploadImage` | `ctx.fileUpload.uploadImage(sessionId, blob, mediaType, name?, signal?, onProgress?)` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:224` |
| Client `post` (transport seam) | `(ctx.fileUpload as FileUploadRuntime).post({ path, body, headers?, signal?, onProgress? })` — `post` is not a `FileUploadService` member, so the cast is required; verified by round 2: vendor/dsh-harness/packages/client/file-upload/src/client/AGENTS.md | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:179` |

The `./typert` and `./remote` exports resolve to generated `lib/typert.host.js` / `lib/typert.remote-client.js`,
produced from the `@Remote('upload')` decorator at `vendor/dsh-harness/packages/client/file-upload/src/index.ts:112`
by `scripts/generate-typert.ts`; no source file in this unit carries their branches. The generated method
registers generation's `upload` handler, so the Remote method's own branch set is the Host `upload` path
(B09–B14) plus the `stage()` guard (B13/B14), and its caller in this unit is the browser `B35` fallback.

## Branches

Table-wide conventions: `site` is the project-root-relative path of the predicate line; a row whose arm is not a
`yes` says which arm it is in the trigger cell; pipes inside a quoted predicate are escaped as `\|`.
"Default" means the arm reached when the row's predicate (and every earlier guard on the same path) does not
take its reject arm.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | HTTP method guard | `405`, empty body, `allow: POST`; nothing is stored | `if (request.method !== 'POST') {` — yes arm (`request.method !== 'POST'`) | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:24` | `GET /api/session/uploadFileBinary?sessionId=s1` | the route is registered for `POST` only (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:82`), so a non-`POST` usually never reaches here; cross: `dsh-client-connection` owns the fetch registry and may reject first |
| `B02` | content-type guard | `415`, body `content type must be application/octet-stream` | `if (mediaType !== 'application/octet-stream') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:28` | `POST …` with `content-type: application/json` | `mediaType` is the header lower-cased and cut at `;` (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:27`), so `application/octet-stream; charset=binary` passes |
| `B03` | session identity guard | `400`, body `sessionId is required` | `if (sessionId === null \|\| sessionId === '') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:33` | `POST /api/session/uploadFileBinary` with no query | an empty string is rejected exactly like an absent parameter |
| `B04` | image staging arm | `200` with `{"ok":true,"value":{"receiptId","image"}}` produced by `uploadImageStream` | `value: imageMediaType === undefined` — no arm (`mediaType` query present) | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:48` | `POST …?sessionId=s1&mediaType=image/png` | the query parameter is the only selector; the body is read by the same `requestBodyChunks` |
| `B05` | file staging arm (**default**) | `200` with `{"ok":true,"value":{"receiptId","file"}}` produced by `uploadStream` | `value: imageMediaType === undefined` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:48` | `POST …?sessionId=s1&name=report.pdf` | default path: no `mediaType` query. An absent request body yields zero chunks (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:75`) and stages a 0-byte file |
| `B06` | Remote failure envelope | still `200`; body `{"ok":false,"error":{"code","message","details"}}` echoing the `RemoteError` | `error: failure !== undefined` — yes arm (`remoteErrorOf(error)` returned a failure) | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:56` | `uploadStream` rejects with `RemoteError('session/attachment-invalid', 'denied', { reason: 'NOPE' })` | a client that only checks the HTTP status sees success; the envelope is the failure signal |
| `B07` | internal failure envelope | `200`; body `{"ok":false,"error":{"code":"gateway/internal","message",…,"details":{}}}` | `error: failure !== undefined` — no arm (the `: gateway/internal` arm at `:59`) | `vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:56` | `uploadStream` rejects with `new Error('disk offline')` → `message: "disk offline"` | the message comes from `error instanceof Error ? error.message : String(error)` (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:60`), so a cross-realm Error serialises as `Error: disk exception` |
| `B08` | subagent refusal | `subagent/attachment-invalid`, `details.reason = SUBAGENT_FILE_UNSUPPORTED`; nothing is stored | `if (agent.session.header.origin === 'subagent') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:284` | a raw upload addressed to a subagent Session | reached from `store()` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:237`) for all three intake methods; cross: `dsh-agent` owns `session.header.origin` |
| `B09` | cancellation before storage | `AbortError` from `throwIfAborted()`; no receipt, nothing staged | `signal.throwIfAborted()` — throws | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:114` | abort the signal, then `upload(agent, request, aborted.signal)` | also checked at `vendor/dsh-harness/packages/client/file-upload/src/index.ts:175` and `:181` for `uploadImageStream`; `uploadStream` forwards `signal` to `saveFileStream` instead |
| `B10` | dependency Remote failure preserved | the dependency's own `RemoteError` code/message/details surface unchanged | `if (remoteErrorOf(error) !== undefined) throw error` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:241` | `ctx.attachments.saveFileStream` rejects with a `RemoteError` | precedence: this arm wins over `B11`; the caller sees the attachment layer's code, not a re-wrap |
| `B11` | attachment error mapped | `session/attachment-invalid` with `details.reason = error.code` | `if (this.ctx.attachments.isAttachmentError(error)) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:242` | `admitEncodedFile` rejects with an attachment error whose `code` is a limit code | cross: `dsh-attachment` owns `isAttachmentError` and every `error.code` value |
| `B12` | storage failure wrapped | `gateway/internal`, message `failed to store file upload: …` | `remoteErrorOf(error) !== undefined` no arm **and** `this.ctx.attachments.isAttachmentError(error)` no arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:242` | the attachment store throws `new Error('ENOSPC')` | the default failure path for any throwable that is neither Remote nor attachment-typed |
| `B13` | disposed-Session refusal | `session/not-found`, message `session "<id>" was disposed before its file upload completed` | `if (this.ctx.agents.get(agent.id) !== agent) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:256` | dispose the Agent while `saveFileStream` is in flight | checked **after** storage, so the bytes may already be in the content-addressed store; cross: `dsh-agent` owns `agents.get` |
| `B14` | file receipt staged (**default**) | `{ receiptId, file }`; the receipt later resolves for the Agent's exact `Session` | `if (this.ctx.agents.get(agent.id) !== agent) {` — no arm, after `agent.session.header.origin === 'subagent'` no arm (`:284`) and no abort (`:114`) | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:256` | `uploadStream({ sessionId, data, name: 'report.pdf' })` on a live ordinary Agent | default path of `upload`/`uploadStream`; the receipt is a fresh `randomUUID()` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:268`) |
| `B15` | image receipt staged | `{ receiptId, image }`; the staged record also carries `encodedBytes` = uploaded byte length | `const mediaType = limits.mediaTypes.find(type => type === request.mediaType)` returns a type — so `if (mediaType === undefined) {` at `:164` is false | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:163` | `uploadImageStream({ mediaType: 'image/png', … })` with bytes under both limits | default path of `uploadImageStream`; `encodedBytes` is written at `vendor/dsh-harness/packages/client/file-upload/src/index.ts:183` and counts toward the per-message image limit at prompt admission |
| `B16` | unsupported image type | `session/attachment-invalid`, message `Image type <type> is not accepted by this deployment.`, `reason: UNSUPPORTED_IMAGE_TYPE` | `if (mediaType === undefined) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:164` | `uploadImageStream({ mediaType: 'image/bmp' })` | cross: `dsh-attachment` owns `imageLimits.mediaTypes`; `B15` is its no arm |
| `B17` | image over the byte cap | `session/attachment-invalid`, message `Image exceeds the configured byte limit.`, `reason: IMAGE_TOO_LARGE` | `if (length > limit) {` — yes arm, `limit` = `Math.min(limits.maxImageBytes, limits.maxMessageImageBytes)` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:173`) | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:316` | stream 6 MiB with `maxImageBytes=4 MiB` and `maxMessageImageBytes=8 MiB` | refuses as soon as the running total passes the smaller bound and never buffers past it (`:315` accumulates per chunk); cross: `dsh-attachment` owns both limits |
| `B18` | cold Session not resumable | `session/not-found`, message `session "<id>" is not attached` | `if (resolver === undefined) {` — yes arm, after `if (live !== undefined) return live` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:275`) is false | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:277` | `uploadStream` for a Session id absent from `ctx.agents`, with no resolver registered | cross: the resolver itself is registered by the session controller (`dsh-api`), not here |
| `B19` | prompt receipt unknown | `session/attachment-invalid`, message `File was not uploaded for this session.`, `reason: FILE_NOT_STAGED`; `bindPrompt` throws and installs no binding | `if (upload === undefined) throw fileNotStaged()` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:214` | `bindPrompt(agent, [randomReceiptId], 'req-1')` | the map over `receiptIds` completes before any write (`:212`–`:217`), so one unknown id fails the whole call without partial bindings |
| `B20` | prompt receipts bound (**default**) | every named receipt carries `requestId`; the returned guard is disposable | `if (upload === undefined) throw fileNotStaged()` — no arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:214` | `bindPrompt(agent, [stagedReceiptId], 'req-1')` | default path of `bindPrompt`; the write happens at `vendor/dsh-harness/packages/client/file-upload/src/index.ts:217` |
| `B21` | committed binding survives disposal | receipts keep `requestId` after the guard is disposed; a later observation (B27/B31) retires them | `if (this.settled) return` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:51` | `const b = bindPrompt(…); b.commit(); b[Symbol.dispose]()` | `commit()` sets `settled` at `vendor/dsh-harness/packages/client/file-upload/src/index.ts:47` |
| `B22` | uncommitted disposal rolls back | each receipt returns to its previous `requestId`, or becomes unbound | `if (this.settled) return` — no arm **and** `if (previous === undefined) delete upload.requestId` — either arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:220` | a prompt whose admission failed after `bindPrompt`, disposed without `commit()` | the other arm restores `upload.requestId = previous` (`:221`); a re-delivery of the earlier prompt depends on it |
| `B23` | command accepts a file receipt | the `CommandFileReceiptResolver` returns the `FileAttachmentRef` | `return staged?.type === 'file' ? staged.attachment : undefined` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:73` | a command message names a receipt staged by `uploadStream` | registered through `ctx.commands.registerFileReceiptResolver` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:76`); cross: `dsh-commands` consumes it |
| `B24` | command rejects an image receipt | the resolver returns `undefined`; the command finds no file | `return staged?.type === 'file' ? staged.attachment : undefined` — no arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:73` | a command message names a receipt staged by `uploadImageStream` | images reach prompts through the staged record, never through commands |
| `B25` | receipt resolves (**default**) | the `StagedAttachment` for the Agent's exact `Session` | `return this.stagedFiles.get(agent.session)?.get(receiptId)?.attachment` — hit | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:195` | `resolve(agent, receiptIdFromUpload)` | the map is keyed by the `Session` object (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:61`), so a rehydrated object with the same id resolves nothing |
| `B26` | receipt does not resolve | `undefined` | `return this.stagedFiles.get(agent.session)?.get(receiptId)?.attachment` — miss | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:195` | `resolve(otherAgent, receiptId)` or a retired receipt | the documented default for "an unknown or foreign receipt" (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:192`) |
| `B27` | receipts retired on observation | every receipt bound to that `rpcId` is deleted; later `resolve` returns `undefined` | `if (typeof event.data.source.rpcId === 'string') this.retire(session, event.data.source.rpcId)` — yes arm, after the guard at `:294` is false | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:296` | a delivered prompt is logged as `user/message` whose `source.rpcId` names it | cross: `dsh-session` owns `SessionEvent` and `source.rpcId`; the same `retire` serves B31 |
| `B28` | other session events leave receipts staged (**default**) | nothing is retired | `if (event.type !== 'user/message' \|\| event.data.source.kind !== 'user'` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:294` | any `assistant/*` or `turn/*` event | the guard continues on the next line (`\|` `!('rpcId' in event.data.source)) return`, `:295`); a `user/message` whose `rpcId` is not a string also retires nothing (`:296` false) — cross: `dsh-session` |
| `B29` | second Agent resolver refused | throws `file-upload: Agent resolver is already registered`; the first resolver stays installed | `if (this.agentResolution.resolver !== undefined) throw new Error('file-upload: Agent resolver is already registered')` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:98` | call `registerAgentResolver` twice from two plugin fibers | a reload that re-registers before disposing the old fiber hits this |
| `B30` | Agent resolver installed (**default**) | cold Sessions can be resumed by `uploadStream`/`uploadImageStream`; the returned disposer clears this resolver only | `if (this.agentResolution.resolver !== undefined) throw new Error('file-upload: Agent resolver is already registered')` — no arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:98` | `registerAgentResolver(resolve)` once at boot | the disposer clears its own resolver only when still current (`:101`) |
| `B31` | prompt receipts retired explicitly | receipts bound to that `requestId` are deleted; later `resolve` returns `undefined` | `if (upload.requestId === requestId) staged.delete(receiptId)` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:303` | a removed queue occurrence calls `retirePrompt(agent, 'req-1')` | the remove-and-reinsert path; no session event is involved |
| `B32` | unrelated receipts survive retirement (**default**) | nothing changes for receipts bound to another `requestId` or carrying no binding | `if (upload.requestId === requestId) staged.delete(receiptId)` — no arm | `vendor/dsh-harness/packages/client/file-upload/src/index.ts:303` | `retirePrompt(agent, 'req-1')` while a receipt is bound to `req-2` | default path of `retirePrompt`; deleting the last receipt also drops the Session's map (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:305`) |
| `B33` | page-owned carrier | every body goes through the page's `FileUploadFetch`; no Worker is created and `onProgress` is never called | `this.transport = hook === undefined ? workerTransport() : customTransport(hook.fetch)` — no arm (`__DSH_FILE_UPLOAD__` present) | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:171` | a page sets `globalThis.__DSH_FILE_UPLOAD__ = { fetch }` before Cordis boots | the hook is read once in the constructor (`:170`); assigning it later has no effect |
| `B34` | background Worker carrier (**default**) | each request owns one short-lived Worker; progress, cancellation, and worker errors exist | `this.transport = hook === undefined ? workerTransport() : customTransport(hook.fetch)` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:171` | a served `dsh web` page with no hook installed | default path; the Worker source is emitted from `fileUploadWorker.toString()` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:281`) |
| `B35` | exact bytes via Remote | `remote.fileUploads.upload(sessionId, { data: base64, name? }, signal)`; `onProgress` is ignored | `if (!(data instanceof Uint8Array)) {` — no arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:199` | `upload(sessionId, Uint8Array.of(1))` | a `Uint8Array` is the only input that skips the raw route; base64 is built at `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:207` and the result is already a `RemoteResult` |
| `B36` | Blob or stream via the raw route (**default**) | `POST api/session/uploadFileBinary?sessionId=…&name=…` with `content-type: application/octet-stream`; the JSON body is parsed into a `RemoteResult` | `if (!(data instanceof Uint8Array)) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:199` | `upload(sessionId, new Blob(['data']))` | `name` joins the query only when defined (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:201`); the route stays document-relative through `FILE_UPLOAD_ROUTE` (`:245`) |
| `B37` | non-200 transport status | throws `Error('file upload transport failed with HTTP <status>')` | `if (response.status !== 200) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:251` | an intermediary answers `413` | precedence: status is checked before the envelope, so an `{ok:false}` body delivered with a non-200 status becomes this transport error, not `B45` |
| `B38` | browser without Worker | rejects `Error('background upload requires Web Worker support')` | `if (typeof Worker !== 'function') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:277` | a Worker-less page calls `upload` with the default carrier | `B33` bypasses this entirely: the page-owned carrier needs no Worker |
| `B39` | cancelled upload | rejects a `DOMException` named `AbortError`; the Worker is terminated | `if (request.signal?.aborted === true) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:316` | `upload(sessionId, blob, undefined, aborted.signal)` | an abort that arrives after posting runs the listener at `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:287`; both paths reject identically |
| `B40` | worker progress relayed | `onProgress({ loaded, total? })` per message; `total` only when the Worker supplied one | `if (output.kind === 'progress') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:302` | a 4-byte Blob reports `{loaded:2,total:4}` then `{loaded:3}` | the Worker omits `total` when `lengthComputable` is false (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:96`); a stream never reports a total |
| `B41` | worker completion resolves | `{ status, body }` resolves the pending post and the Worker is terminated | `} else if (output.kind === 'complete') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:307` | the Worker posts `{kind:'complete',status:200,body:'done'}` | a late second `complete` is dropped by `if (settled) return` (`:293`), so the first outcome wins |
| `B42` | worker-reported failure | rejects `Error(output.message)` | `} else {` — the `kind` that is neither `progress` nor `complete` | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:309` | the Worker posts `{kind:'error',message:'network failed'}` | the Worker reports XHR transport failure at `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:103` |
| `B43` | Worker crash | rejects `Error(event.message \|\| 'background upload worker failed')` | `worker.onerror = (event) => {` — fires | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:313` | a Worker that throws before posting anything | an empty `event.message` falls back to the literal |
| `B44` | invalid result envelope | throws `TypeError('file upload transport returned an invalid result')` | `if (!isRecord(value) \|\| typeof value.ok !== 'boolean') {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:336` | the Host returns `null` or `{"ok":"yes"}` | wire-boundary validation of the Host JSON; a non-JSON body fails earlier in `JSON.parse` (`:335`) |
| `B45` | failure envelope | resolves `{ ok: false, error: RemoteError }` carrying the Host's code, message, and details | `if (!value.ok) {` — yes arm with a well-formed `error` record | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:339` | `{"ok":false,"error":{"code":"session/attachment-invalid","message":"denied","details":{"reason":"NOPE"}}}` | the `RemoteError` is rebuilt at `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:347`; a malformed record is `B46` instead |
| `B46` | malformed failure record | throws `TypeError('file upload transport returned an invalid failure')` | `if (!isRecord(error) \|\| typeof error.code !== 'string'` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:341` | `{"ok":false,"error":{"code":1,"message":"denied","details":{}}}` | the continuation on `:342` adds `typeof error.message !== 'string' \|\| !isRecord(error.details)` |
| `B47` | invalid file receipt | throws `TypeError('file upload transport returned an invalid receipt')` | `if (!isRecord(result) \|\| typeof result.receiptId !== 'string' \|\| !isRecord(file)` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:355` | `{"receiptId":"r","file":{"attachmentId":"a","name":"x","bytes":-1}}` | the continuation on `:356` adds the `attachmentId`, `name`, and non-negative `bytes` checks |
| `B48` | invalid image receipt | throws `TypeError('file upload transport returned an invalid image receipt')` | `if (!isRecord(result) \|\| typeof result.receiptId !== 'string' \|\| !isRecord(image)` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:371` | `mediaType: 'image/bmp'`, a negative `width`, or a partial `originalDimensions` | the accepted media types are `image/png`, `image/jpeg`, `image/webp`, `image/gif` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:397`); cross: `dsh-attachment` owns `ImageMediaType` |
| `B49` | Blob in the Worker | XHR `POST` with `withCredentials = true`; progress carries `total` when the browser reports it | `if (request.body instanceof Blob) {` — yes arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:87` | a Blob body reaches the Worker | the only source of a `total`, and the only carrier that sends cookies explicitly |
| `B50` | stream in the Worker | `fetch` `POST` with `credentials: 'include'` and `duplex: 'half'`; progress carries `loaded` only | `if (!(request.body instanceof ReadableStream)) {` — no arm | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:108` | a `ReadableStream<Uint8Array>` body reaches the Worker | the stream is transferred to the Worker (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:327`), so it is one-shot; fetch cancellation is forwarded to the source stream (`:130`) |
| `B51` | valid receipt parsed (**default**) | resolves `{ ok: true, value: { receiptId, file } }`, or `{ receiptId, image }` for `uploadImage` | `if (!isRecord(result) \|\| typeof result.receiptId !== 'string' \|\| !isRecord(file)` — no arm (and its image counterpart at `:371`) | `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:355` | `{"ok":true,"value":{"receiptId":"receipt-1","file":{"attachmentId":"file-1","name":"notes & refs.pdf","bytes":4}}}` | default path of both parsers: `fileUploadValue` for `upload`, `imageUploadValue` for `uploadImage`, returning through `{ ok: true, value: parseValue(value.value) }` (`:350`) |

Excluded, because the outcome is not caller-visible:

- `if (body === null) return` (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:75`) — it yields an
  empty chunk sequence, so a 0-byte upload is the same staging path as `B05`, not a different one.
- `if (!(request.body instanceof ReadableStream))` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:108`)
  as a rejection and `if (!(item.value instanceof Uint8Array))` (`:123`) — worker-message validation for a body the
  service types as `FileUploadBody`; no caller of `ctx.fileUpload` can reach either arm.
- `if (settled) return` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:293`) — drops worker
  messages after the pending post already settled; the caller holds the first outcome.
- `if (name !== undefined) query.set('name', name)` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:201`,
  `:233`) — carries the display name; it selects no behaviour.
- `if (staged === undefined) return` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:301`) and
  `if (staged.size === 0) …` (`:305`) — internal map bookkeeping with no caller-visible difference.
- `if (this.agentResolution.resolver === resolve)` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:101`)
  — disposer idempotency.
- `…(request.signal === undefined ? {} : { signal: request.signal })` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:136`)
  and the sibling spreads — an absent signal and an undefined member are the same call.
- `if (chunk.done) return` / `reader.releaseLock()` (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:78`,
  `:84`) — loop and teardown mechanics.
- `commit()` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:46`) — it only flips `settled`; the
  observable arm is `B21`.
- `ctx.on('session/disposed', …)` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:89`) — one outcome,
  deleting that Session's map.
- `export const inject = ['remote']` (`vendor/dsh-harness/packages/client/file-upload/src/client/index.ts:18`) —
  Cordis owns the activation wait, so `ctx.fileUpload` simply does not exist until `remote` is provided.

## Selection paths

Block 1 — the authenticated HTTP route. Every rejection is answered with HTTP 200 once request validation
passes, so the envelope, not the status, selects the outcome.

```mermaid
flowchart TD
  E1(["POST /api/session/uploadFileBinary"])
  P1{"request.method !== 'POST'<br/>vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:24"}
  P2{"mediaType !== 'application/octet-stream'<br/>vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:28"}
  P3{"sessionId === null #124;#124; sessionId === ''<br/>vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:33"}
  P4{"imageMediaType === undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:48"}
  P5{"failure !== undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:56"}
  B01["B01 405 method not allowed"]
  B02["B02 415 content type rejected"]
  B03["B03 400 sessionId required"]
  B04["B04 image staged, 200 ok"]
  B05["B05 file staged, 200 ok (default)"]
  B06["B06 200 ok false, remote error"]
  B07["B07 200 ok false, gateway/internal"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes: no mediaType query" --> B05
  P4 -- "no: mediaType query present" --> B04
  P4 -- "file arm throws" --> P5
  P4 -- "image arm throws" --> P5
  P5 -- "yes: a RemoteError surfaced" --> B06
  P5 -- "no: any other throwable" --> B07
```

Block 2 — the Host service: intake (`upload`, `uploadStream`, `uploadImageStream`), the staged-receipt
lifecycle, and the two registration surfaces. Node ids are `P08`…`P32` so a predicate and its row share a
number.

```mermaid
flowchart TD
  subgraph intake["host intake"]
    E2(["ctx.fileUploads.upload / uploadStream / uploadImageStream"])
    P18{"resolver === undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:277"}
    P08{"agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:284"}
    P09{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:114"}
    P16{"mediaType === undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:164"}
    P17{"length > limit<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:316"}
    P13{"this.ctx.agents.get(agent.id) !== agent<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:256"}
    P10{"remoteErrorOf(error) !== undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:241"}
    P11{"this.ctx.attachments.isAttachmentError(error)<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:242"}
    B08["B08 subagent refused"]
    B09["B09 aborted, no receipt"]
    B10["B10 dependency RemoteError kept"]
    B11["B11 attachment error mapped"]
    B12["B12 gateway/internal wrapped"]
    B13["B13 disposed Session refused"]
    B14["B14 file receipt staged (default)"]
    B15["B15 image receipt staged"]
    B16["B16 unsupported image type"]
    B17["B17 image too large"]
    B18["B18 cold Session not attached"]
  end
  subgraph receipts["staged receipts"]
    E3(["ctx.fileUploads.bindPrompt"])
    E4(["PromptFileBinding dispose"])
    E5(["ctx.fileUploads.resolve"])
    E6(["commands file-receipt resolver"])
    E7(["session/event user message"])
    E8(["ctx.fileUploads.registerAgentResolver"])
    E9(["ctx.fileUploads.retirePrompt"])
    P19{"upload === undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:214"}
    P21{"this.settled<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:51"}
    P23{"staged?.type === 'file'<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:73"}
    P25{"stagedFiles lookup hits<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:195"}
    P27{"event.type !== 'user/message'<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:294"}
    P28{"typeof event.data.source.rpcId === 'string'<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:296"}
    P29{"agentResolution.resolver !== undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:98"}
    P31{"upload.requestId === requestId<br/>vendor/dsh-harness/packages/client/file-upload/src/index.ts:303"}
    B19["B19 prompt receipt unknown"]
    B20["B20 prompt receipts bound (default)"]
    B21["B21 committed binding kept"]
    B22["B22 uncommitted disposal rolls back"]
    B23["B23 command gets the file"]
    B24["B24 command gets nothing"]
    B25["B25 receipt resolves (default)"]
    B26["B26 receipt does not resolve"]
    B27["B27 receipts retired"]
    B28["B28 receipts left staged (default)"]
    B29["B29 second resolver refused"]
    B30["B30 resolver installed (default)"]
    B31["B31 prompt receipts retired"]
    B32["B32 unrelated receipts survive (default)"]
  end
  E2 -- "stream/image methods: no live Agent" --> P18
  P18 -- "yes: no resolver registered" --> B18
  P18 -- "no: resolver resumes the Agent" --> P08
  P08 -- "yes" --> B08
  P08 -- "no" --> P09
  P09 -- "throws" --> B09
  P09 -- "returns, image method" --> P16
  P16 -- "yes" --> B16
  P16 -- "no" --> P17
  P17 -- "yes" --> B17
  P17 -- "no, after saveImages" --> P13
  P09 -- "returns, file method, after storage" --> P13
  P09 -- "file method: the store call throws" --> P10
  P17 -- "saveImages rejects" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> B12
  P13 -- "yes" --> B13
  P13 -- "no, file method" --> B14
  P13 -- "no, image method" --> B15
  E3 --> P19
  P19 -- "yes" --> B19
  P19 -- "no" --> B20
  E4 --> P21
  P21 -- "yes: commit was called" --> B21
  P21 -- "no: previous binding cleared or restored" --> B22
  E5 --> P25
  P25 -- "hit" --> B25
  P25 -- "miss" --> B26
  E6 --> P23
  P23 -- "yes" --> B23
  P23 -- "no" --> B24
  E7 --> P27
  P27 -- "yes" --> B28
  P27 -- "no" --> P28
  P28 -- "yes" --> B27
  P28 -- "no" --> B28
  E8 --> P29
  P29 -- "yes" --> B29
  P29 -- "no" --> B30
  E9 --> P31
  P31 -- "yes" --> B31
  P31 -- "no" --> B32
```

Block 3 — the browser service: which carrier moves the body, which worker body protocol runs, and how the
Host's JSON is parsed. `P33`…`P51` pair with the rows of the same number. Two decisions here (`hook === undefined`,
`data instanceof Uint8Array`) select which later decisions exist at all; their rows are drawn as terminals, and
the continuation from the same predicate is the edge labelled with the outcome that carries on.

```mermaid
flowchart TD
  E10(["ctx.fileUpload.upload / uploadImage"])
  P34{"hook === undefined<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:171"}
  P35{"data instanceof Uint8Array<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:199"}
  P38{"typeof Worker !== 'function'<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:277"}
  P39{"request.signal?.aborted === true<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:316"}
  P49{"request.body instanceof Blob<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:87"}
  P40{"output.kind === 'progress'<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:302"}
  P41{"output.kind === 'complete'<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:307"}
  P43{"worker.onerror fires<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:313"}
  P37{"response.status !== 200<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:251"}
  P44{"!isRecord(value) #124;#124; typeof value.ok !== 'boolean'<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:336"}
  P45{"!value.ok<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:339"}
  P46{"!isRecord(error) #124;#124; typeof error.code !== 'string'<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:341"}
  P47{"!isRecord(result) #124;#124; typeof result.receiptId !== 'string' #124;#124; !isRecord(file)<br/>vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:355"}
  B33["B33 page-owned carrier"]
  B34["B34 worker carrier (default)"]
  B35["B35 exact bytes via Remote"]
  B36["B36 Blob or stream via raw route (default)"]
  B37["B37 non-200 transport status"]
  B38["B38 no Web Worker support"]
  B39["B39 cancelled, AbortError"]
  B40["B40 progress relayed"]
  B41["B41 post resolves"]
  B42["B42 worker-reported failure"]
  B43["B43 Worker crash"]
  B44["B44 invalid result envelope"]
  B45["B45 failure envelope"]
  B46["B46 malformed failure record"]
  B47["B47 invalid file receipt"]
  B48["B48 invalid image receipt"]
  B49["B49 Blob via XHR"]
  B50["B50 stream via fetch"]
  B51["B51 valid receipt parsed (default)"]
  E10 --> P34
  P34 -- "yes: no page hook" --> B34
  P34 -- "no: page hook present" --> B33
  P34 -- "either carrier, then upload()" --> P35
  P35 -- "yes: Uint8Array" --> B35
  P35 -- "no: Blob or ReadableStream" --> B36
  P35 -- "no, worker carrier" --> P38
  P35 -- "no, page carrier" --> P37
  P38 -- "yes" --> B38
  P38 -- "no" --> P39
  P39 -- "yes: already aborted" --> B39
  P39 -- "no: posted to the Worker" --> P49
  P39 -- "worker messages arrive" --> P40
  P49 -- "yes: Blob body" --> B49
  P49 -- "no: ReadableStream body" --> B50
  P40 -- "yes" --> B40
  P40 -- "no: the next output" --> P41
  P41 -- "yes" --> B41
  P41 -- "no: an error kind" --> B42
  P39 -- "worker.onerror fires" --> P43
  P41 -- "worker.onerror fires" --> P43
  P43 -- "fires" --> B43
  P37 -- "yes" --> B37
  P37 -- "no: 200" --> P44
  P44 -- "yes: not a valid envelope" --> B44
  P44 -- "no" --> P45
  P45 -- "yes: ok is false" --> P46
  P45 -- "no: ok is true" --> P47
  P46 -- "yes: malformed failure record" --> B46
  P46 -- "no: well formed" --> B45
  P47 -- "yes: malformed file receipt" --> B47
  P47 -- "yes: malformed image receipt, guard at :371" --> B48
  P47 -- "no: well formed" --> B51
```

## Invariants and traps

- **The route always answers 200 after request validation.** `RemoteError` becomes `{ok:false}` in the body
  (`vendor/dsh-harness/packages/client/file-upload/src/http-route.ts:65`), so any client that only inspects the
  status treats a business failure as success. The browser side compensates at
  `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:251`.
- **The disposed-Session check runs after storage, not before** (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:256`).
  Bytes can already be in the content-addressed store when `session/not-found` is returned; nothing can clean
  them up from here.
- **Receipts are keyed by the exact `Session` object**, not the id: `WeakMap<Session, Map<…>>` at
  `vendor/dsh-harness/packages/client/file-upload/src/index.ts:61`. Passing a different object with the same
  `sessionId` resolves nothing (B26), and `session/disposed` deletes the whole map
  (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:89`).
- **The image byte cap is the smaller of two deployment limits**: `Math.min(limits.maxImageBytes, limits.maxMessageImageBytes)`
  at `vendor/dsh-harness/packages/client/file-upload/src/index.ts:173`. `readAtMost` accumulates per chunk and
  refuses at the boundary (`:315`–`:316`), so the limit holds for a single oversized chunk as well.
- **`saveImages` must return one reference per input in input order** — the staged record takes `refs[0]`
  (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:183`) without a length check. Cross:
  `dsh-attachment` owns that contract.
- **A prompt binding is transactional.** `bindPrompt` writes every `requestId` only after the whole receipt list
  resolves (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:212`–`:217`), and disposal restores the
  previous values unless `commit()` ran (`:51`). Dropping a guard without committing is the rollback.
- **Command receipts are file-only.** `staged?.type === 'file'` (`vendor/dsh-harness/packages/client/file-upload/src/index.ts:73`)
  means an image receipt is invisible to `dsh-commands`; images reach prompts through the staged record instead.
- **The worker source must stay self-contained.** It is serialised with `fileUploadWorker.toString()`
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:281`), so any import added to that
  function breaks the carrier at runtime — not enforced by the type system.
- **The Worker needs an absolute URL.** `new URL(request.path, document.baseURI)` at
  `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:323` exists because the Worker's own base
  is `blob:`; passing the document-relative path straight through would resolve against `blob:`.
- **A `ReadableStream` body is one-shot.** It is transferred to the Worker
  (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:327`), which locks the caller's object;
  a retry needs a newly created stream. Not enforced anywhere.
- **Exact bytes never take the streaming route and Blob/stream never take the Remote.**
  `if (!(data instanceof Uint8Array))` (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:199`)
  is the only split, so `onProgress` is silently ignored for a `Uint8Array`.
- **`__DSH_FILE_UPLOAD__` is read once, in the constructor** (`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:170`).
  A page that installs the hook after Cordis boots keeps the Worker carrier. Not enforced.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/file-upload/tests/file-upload-http.host.spec.ts \
                packages/client/file-upload/tests/file-upload.client.spec.ts
pnpm run test:gui    # vitest run packages/client packages/host
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/client/file-upload/src/client/` | own `./client` export and its own browser compile face (`tsconfig.client.json`); `apply` provides `ctx.fileUpload` | 2 |

The rows for that root (B33–B51) are already in this file because the `./client` export is part of this member's
caller surface; round 2 confirmed them and derived two directory-local rows this table does not carry — the
child file's `B01` (`progress.lengthComputable` at
`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:96`) and `B02` (the page carrier's
`duplex: 'half'` for a stream body at
`vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:265`) — recorded in
`vendor/dsh-harness/packages/client/file-upload/src/client/AGENTS.md`. No other directory in this unit owns an
entry point: `src/http-route.ts` is imported only through the Host face, while `src/protocol.ts` and
`src/types.ts` are shared with the Client face
(`vendor/dsh-harness/packages/client/file-upload/tsconfig.client.json:8`–`:14`). verified by round 2:
vendor/dsh-harness/packages/client/file-upload/src/client/AGENTS.md

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/file-upload`
<!-- study:end -->
