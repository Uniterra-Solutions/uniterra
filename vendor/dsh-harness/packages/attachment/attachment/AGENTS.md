# @deepseek-ai/dsh-attachment

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-attachment` defines the `ctx.attachments` service: the abstract `AttachmentStore` seam plus the wire-format admission helpers, the error codes, the branded ids, and the pure projection geometry that attachment consumers import. A caller gets one place to validate, persist, read, and project immutable image and file attachments before the owning session event records the reference — an admitted image returns an `ImageAttachmentRef` (opaque id, verified media type, byte length, dimensions), an admitted file returns a `FileAttachmentRef` (content digest, name, byte length), and every later read is verified against that reference. This package owns the admission decisions (batch count and byte limits, canonical base64, media-type gate, input order, validate-before-commit) and the failure vocabulary; it owns no bytes on disk. The mounted provider — `@deepseek-ai/dsh-attachment-local` in the shipped composition — supplies the resolved `imageLimits`, the normalization, and the storage, and each concrete write and read method here is a documented default that a provider may override, while `validateImage`, `saveImage`, and `readImage` stay abstract. Protocol adapters route on the stable `code` of `AttachmentError` and use `isImageAdmissionError` to separate caller-correctable refusals from storage faults.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service registration | `ctx.attachments` (Cordis service name `'attachments'`) | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:79` |
| service method | `ctx.attachments.admitPromptContent(content)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:135` |
| service method | `ctx.attachments.saveImages(inputs)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:116` |
| exported function | `admitEncodedImages(store, images)` | `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:49` |
| service method + exported function | `ctx.attachments.admitEncodedFile(input)` and `admitEncodedFile(store, file)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:165` |
| default method (provider may override) | `ctx.attachments.saveFile(input)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:216` |
| default method | `ctx.attachments.saveFileStream(input)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:231` |
| default method | `ctx.attachments.readFileStream(ref, signal?)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:247` |
| default method | `ctx.attachments.readImageRequest(ref, target, signal?)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:277` |
| default method | `ctx.attachments.imageHostPath(ref)` and `ctx.attachments.fileHostPath(ref)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:203` |
| pure function | `requestImageDimensions(width, height, maxPixels)` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:19` |
| pure function | `longEdgeDimensions(width, height, longEdge)` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:53` |
| exported classifier | `isAttachmentError(error)` and `ctx.attachments.isAttachmentError(error)` | `vendor/dsh-harness/packages/attachment/attachment/src/error.ts:66` |
| exported classifier | `isImageAdmissionError(error)` | `vendor/dsh-harness/packages/attachment/attachment/src/error.ts:78` |
| abstract (provider-owned) | `validateImage`, `saveImage`, `readImage` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:186` |

Every site below is project-root relative. `limits` is the mounted provider's frozen `imageLimits`; the defaults quoted are the shipped `@deepseek-ai/dsh-attachment-local` values.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | too many images | whole image batch refused with `AttachmentError` code `TOO_MANY_IMAGES`; no member is validated or stored | `count > limits.maxImagesPerMessage` where `count` is the batch length, `maxImagesPerMessage` default `20` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:36`) | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:68` | `saveImages` with 21 uploads under the shipped default | cross: `dsh-attachment-local` owns the `imageLimits` values; on the prompt path `count` is `encoded.length + stored.length` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:142`) |
| `B02` | message image bytes | whole image batch refused with `IMAGES_TOO_LARGE`; nothing stored | `bytes > limits.maxMessageImageBytes`, `maxMessageImageBytes` default `200 * 1024 * 1024` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:38`) | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:71` | two 3-byte uploads with `maxMessageImageBytes: 5` | cross: `dsh-attachment-local`; on the prompt path `bytes` adds each stored part's `encodedBytes` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:145`) |
| `B03` | media type not accepted | whole image batch refused with `UNSUPPORTED_IMAGE_TYPE`; nothing stored | `!limits.mediaTypes.includes(input.mediaType)` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:105` | `image/jpeg` upload where the deployment's `mediaTypes` is `['image/png']` | the gate reads the caller-declared type; the bytes are verified later by the provider (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:207`) |
| `B04` | batch committed (default) | every member validated, then committed in input order; refs returned in that order | the absence of `B01`, `B02`, `B03` — default arm of `saveImages` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:117` | two 1-byte PNG uploads (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:115`) | default; `dsh-attachment-local` overrides `saveImages` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:211`) and keeps the same `validateImageBatch` gate |
| `B05` | empty image upload | refused with `INVALID_IMAGE_BASE64`; no store call | `(data.length === 0 && empty === 'reject')` with `empty` bound `'reject'` at `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:27` | `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:17` | `{ mediaType: 'image/png', data: '' }` | first disjunct of the full `if ((data.length === 0 && empty === 'reject') \|\| decoded.toString('base64') !== data)` |
| `B06` | non-canonical base64 | refused with `INVALID_IMAGE_BASE64` on the image path or `INVALID_FILE_BASE64` on the file path; the store is never called | `decoded.toString('base64') !== data` | `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:17` | `data: 'AAA'` or `data: '!!!!'` | second disjunct of the `if` above; the round trip is the canonicality test, and every member decodes before `saveImages` (`vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:53`) |
| `B07` | empty file upload | accepted as a zero-byte file; `saveFile` receives 0 bytes and the ref reports `bytes: 0` | `data.length === 0` with `empty === 'accept'` (`vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:71`), so the `empty === 'reject'` half is false and `''` round-trips | `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:17` | `admitEncodedFile(store, { data: '' })` | the asymmetry with `B05` is the call-site binding, not a second predicate |
| `B08` | file stored verbatim | returns the provider's `FileAttachmentRef` with the exact byte length | mounted provider overrides `saveFile()` — shipped override at `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:236`, seam default at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:216` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:216` | shipped composition: `admitEncodedFile({ data: 'AQID' })` returns `bytes: 3` | cross: `dsh-attachment-local` owns the disk write; delegation row, not a copy of its branches |
| `B09` | file storage unsupported (default) | rejects `ATTACHMENT_FILES_UNSUPPORTED`; nothing written | provider does not override `saveFile` / `saveFileStream` — default arms at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:218` and `:233` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:218` | `store.saveFile({ data: Uint8Array.of(1) })` on a store that overrides only the image methods (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:170`) | default; `readFileStream` has its own default row `B15` |
| `B10` | prompt without uploads | no storage operation at all; stored and non-image parts are echoed | `encoded.length === 0` (the `? []` arm of `const refs = encoded.length === 0 ? [] : await admitEncodedImages(this, encoded)`) | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:149` | `[{ type: 'text', text: 'hello' }, { type: 'file', attachment }]` (`vendor/dsh-harness/packages/attachment/attachment/tests/admission.spec.ts:125`) | a refusing `saveImages` double proves no call (`vendor/dsh-harness/packages/attachment/attachment/tests/admission.spec.ts:123`) |
| `B11` | text part passed through | the returned part is `{ type: 'text', text }`, same order | `part.type === 'text'` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:152` | `{ type: 'text', text: 'between' }` | |
| `B12` | durable file passed through | the returned part is `{ type: 'file', attachment }`; an already-stored file is never re-written | `part.type === 'file'` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:153` | `{ type: 'file', attachment: FILE_REF }` | no verification on this path: the reference is trusted as recorded |
| `B13` | stored image passed through | the returned part is `{ type: 'image', attachment }`; the image counts toward `B01`/`B02` but is not stored again | `'attachment' in part` (after the text and file arms) | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:154` | `{ type: 'image', attachment: STORED_REF, encodedBytes: 4 }` (`vendor/dsh-harness/packages/attachment/attachment/tests/admission.spec.ts:154`) | the `encodedBytes` contribution is the upload's base64 byte length, not the normalized `bytes` |
| `B14` | encoded image replaced | the returned part carries the durable ref produced for that upload, in part order | default arm of the part map: `part.type === 'image'` and not `'attachment' in part` (guard `isEncodedImage`, `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:56`), so the batch at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:149` ran | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:155` | `{ type: 'image', mediaType: 'image/png', data: 'AQ==' }` → ref `att-1` (`vendor/dsh-harness/packages/attachment/attachment/tests/admission.spec.ts:142`) | the `refs[next++]` cursor assumes `content.filter(isEncodedImage)` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:138`) preserves message order |
| `B15` | file read unsupported (default) | first iteration rejects `ATTACHMENT_FILES_UNSUPPORTED`; no chunk is yielded | provider does not override `readFileStream` — default body at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:253`; the abort check at `:251` runs first | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:253` | `for await (const chunk of store.readFileStream(ref))` on an image-only store (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:188`) | async generator: the failure arrives on the first `next()`, not at call time |
| `B16` | projection unsupported (default) | rejects `ATTACHMENT_PROJECTION_UNSUPPORTED` | provider does not override `readImageRequest` — default body at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:285` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:285` | `UnsupportedProjectionStore.readImageRequest(ref, target)` (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:158`) | the method is not `async`, so an aborted signal throws synchronously at `:282` before this promise is built |
| `B17` | no host path (default) | returns `undefined`; the backend is not host-file-backed | provider does not override `imageHostPath` / `fileHostPath` — default bodies at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:205` and `:267` | `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:205` | `store.imageHostPath(ref)` on a non-file-backed store (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:169`) | callers must treat `undefined` as "no process path", not as an error |
| `B18` | no enlargement | returns the source dimensions unchanged | `scale === 1`, i.e. `maxPixels >= width * height` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:25` | `requestImageDimensions(320, 240, 640_000)` → 320×240 | default for small sources |
| `B19` | width-led fit | aspect-preserving integer size within `maxPixels`, width rounded down, height to nearest | `width >= height` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:26` | `requestImageDimensions(4096, 2048, 640_000)` → 1130×565 | the correction loop at `:29` only lowers the result to the cap |
| `B20` | height-led fit (default) | same budget, height rounded down and width to nearest | default arm: `width >= height` is false | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:35` | `requestImageDimensions(2160, 3840, 640_000)` → 600×1066 (`vendor/dsh-harness/packages/attachment/attachment/tests/request-projection.spec.ts:22`) | default for portrait sources; `requestImageDimensions(2, 4, 5)` → 1×2 |
| `B21` | long edge not binding | returns the source dimensions unchanged | `longEdge >= Math.max(width, height)` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:58` | `longEdgeDimensions(320, 240, 4096)` → 320×240 | default when the target is at or above the source |
| `B22` | width exact, height rounded | long edge is exactly `longEdge`, short edge rounds to nearest, minimum 1 | `width >= height` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:59` | `longEdgeDimensions(8000, 40, 4096)` → 4096×20 | |
| `B23` | height exact, width rounded (default) | long edge is exactly `longEdge` on the height | default arm: `width >= height` is false at `:59` | `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:61` | `longEdgeDimensions(1080, 2400, 1862)` → 838×1862 | default for portrait sources |
| `B24` | attachment error: true | `true`; the value is routable as an attachment failure | `ATTACHMENT_ERROR_CODE_SET.has(error.code)` with the `error instanceof Error`, `'code' in error`, `typeof error.code === 'string'` conjuncts | `vendor/dsh-harness/packages/attachment/attachment/src/error.ts:70` | `Object.assign(new Error('x'), { code: 'ATTACHMENT_WRITE_FAILED' })` → `true` | matches by code, not prototype, so a duplicate package installation interoperates; the service method at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:174` delegates here |
| `B25` | attachment error: false (default) | `false`; the caller must handle the value as a foreign failure | default arm: the value is not an `Error`, has no string `code`, or the code is outside the set | `vendor/dsh-harness/packages/attachment/attachment/src/error.ts:66` | `{ code: 'ATTACHMENT_WRITE_FAILED' }` (not an `Error`) → `false` (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:238`) | default |
| `B26` | caller-correctable image error: true | `true`; the adapter may blame the input and report a correctable refusal | `IMAGE_ADMISSION_ERROR_CODE_SET.has(error.code)` — the nine codes of `IMAGE_ADMISSION_ERROR_CODES` (`vendor/dsh-harness/packages/attachment/attachment/src/error.ts:5`) | `vendor/dsh-harness/packages/attachment/attachment/src/error.ts:84` | `AttachmentError('bad bytes', 'INVALID_IMAGE')` → `true` | the admission subset is a strict subset of `B24`'s set |
| `B27` | storage fault: false (default) | `false`; the failure is a storage fault or foreign error, not a caller mistake | default arm: the code is outside `IMAGE_ADMISSION_ERROR_CODES` | `vendor/dsh-harness/packages/attachment/attachment/src/error.ts:78` | `AttachmentError('corrupt object', 'ATTACHMENT_CORRUPT')` → `false` (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:216`) | default; `ATTACHMENT_WRITE_FAILED`, `ATTACHMENT_CORRUPT`, `INVALID_ATTACHMENT_REF` all land here |

Excluded, because:

- `signal?.throwIfAborted()` at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:251` and `:282` — cancellation precedence: the thrown reason belongs to the caller's `AbortSignal`, and it is recorded in `B15`/`B16` rather than as a separate observable of this package.
- `if (stored.length > 0)` at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:141` — it only gates the aggregate recheck; the refusals it enables are `B01` and `B02`, which own the rows.
- `isEncodedImage` at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:56` and `isStoredImage` at `:63` — an internal partition of prompt parts; its observable effect is `B10`/`B14`.
- the `while (projectedWidth * projectedHeight > maxPixels && projectedWidth > 1)` correction at `vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:29` and its portrait twin at `:37` — loop exit checks; only the returned dimensions (`B19`/`B20`) are observable.
- `code === 'INVALID_IMAGE_BASE64' ? ... : ...` at `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:19` — message text only; the code and the failure are `B05`/`B06`.
- the optional-name spreads at `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:35` and `:72` — they copy an optional `name` into the provider input and decide no admission outcome.
- the `void ref` / `void input` placeholders at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:204`, `:217`, `:232`, `:252`, `:266` — unobservable.
- `AttachmentId` and `ImageVariantId` at `vendor/dsh-harness/packages/attachment/attachment/src/brand.ts:13` and `:25` — an unchecked cast to a branded string, no conditional.

## Selection paths

Block 1 — wire upload admission: the image batch (`E1`) and the single file (`E2`) share the canonical-base64 gate and diverge at the store call.

```mermaid
flowchart TD
  E1(["admitEncodedImages(store, images) / ctx.attachments.saveImages"])
  E2(["admitEncodedFile(store, file) / ctx.attachments.admitEncodedFile"])
  P1{"data.length === 0 && empty === 'reject'<br/>vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:17"}
  P2{"decoded.toString('base64') !== data<br/>vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:17"}
  P3{"count > limits.maxImagesPerMessage<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:68"}
  P4{"bytes > limits.maxMessageImageBytes<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:71"}
  P5{"!limits.mediaTypes.includes(input.mediaType)<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:105"}
  P6{"data.length === 0<br/>empty === 'accept'<br/>vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:71"}
  P7{"decoded.toString('base64') !== data<br/>vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:17"}
  P8{"mounted provider overrides saveFile()<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:216"}
  B01["B01 refused: TOO_MANY_IMAGES"]
  B02["B02 refused: IMAGES_TOO_LARGE"]
  B03["B03 refused: UNSUPPORTED_IMAGE_TYPE"]
  B04["B04 validated then committed in input order"]
  B05["B05 refused: empty image payload"]
  B06["B06 refused: non-canonical base64"]
  B07["B07 accepted: zero-byte file"]
  B08["B08 file stored by the provider"]
  B09["B09 refused: ATTACHMENT_FILES_UNSUPPORTED"]
  E1 --> P1
  P1 -- "yes" --> B05
  P1 -- "no" --> P2
  P2 -- "yes" --> B06
  P2 -- "no" --> P3
  P3 -- "yes" --> B01
  P3 -- "no" --> P4
  P4 -- "yes" --> B02
  P4 -- "no" --> P5
  P5 -- "yes" --> B03
  P5 -- "no" --> B04
  E2 --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "yes" --> B06
  P7 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> B09
```

Block 2 — host prompt admission (`E3`): the write decision and the part map are independent questions over the same content; a prompt containing an encoded image always takes `P9` as no, so `B14` also requires the Block 1 batch to be admitted.

```mermaid
flowchart TD
  E3(["ctx.attachments.admitPromptContent(content)"])
  P9{"encoded.length === 0<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:149"}
  P10{"part.type === 'text'<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:152"}
  P11{"part.type === 'file'<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:153"}
  P12{"'attachment' in part<br/>vendor/dsh-harness/packages/attachment/attachment/src/index.ts:154"}
  B10["B10 no storage call"]
  B11["B11 text passed through"]
  B12["B12 durable file passed through"]
  B13["B13 stored image passed through"]
  B14["B14 encoded image replaced by its new ref"]
  E3 -- "every part, in order" --> P10
  E3 --> P9
  P9 -- "yes" --> B10
  P9 -- "no, refs come from the admitted batch" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> B14
```

Block 3 — caller-side decisions that never reach an upload: the unoverridden defaults (`E4`–`E6`), the pure geometry (`E7`, `E8`), and the failure classifiers (`E9`, `E10`).

```mermaid
flowchart TD
  E4(["store.readFileStream(ref, signal?) with no override"])
  E5(["store.readImageRequest(ref, target, signal?) with no override"])
  E6(["store.imageHostPath(ref) / store.fileHostPath(ref) with no override"])
  E7(["requestImageDimensions(width, height, maxPixels)"])
  E8(["longEdgeDimensions(width, height, longEdge)"])
  E9(["isAttachmentError(error)"])
  E10(["isImageAdmissionError(error)"])
  P13{"scale === 1<br/>vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:25"}
  P14{"width >= height<br/>vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:26"}
  P15{"longEdge >= Math.max(width, height)<br/>vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:58"}
  P16{"width >= height<br/>vendor/dsh-harness/packages/attachment/attachment/src/request-projection.ts:59"}
  P17{"ATTACHMENT_ERROR_CODE_SET.has(error.code)<br/>vendor/dsh-harness/packages/attachment/attachment/src/error.ts:70"}
  P18{"IMAGE_ADMISSION_ERROR_CODE_SET.has(error.code)<br/>vendor/dsh-harness/packages/attachment/attachment/src/error.ts:84"}
  B15["B15 file read: ATTACHMENT_FILES_UNSUPPORTED"]
  B16["B16 projection: ATTACHMENT_PROJECTION_UNSUPPORTED"]
  B17["B17 host path undefined"]
  B18["B18 source dimensions unchanged"]
  B19["B19 width-led fit within maxPixels"]
  B20["B20 height-led fit within maxPixels"]
  B21["B21 long edge not binding: unchanged"]
  B22["B22 long edge exact on width"]
  B23["B23 long edge exact on height"]
  B24["B24 attachment error: true"]
  B25["B25 attachment error: false"]
  B26["B26 caller-correctable image error: true"]
  B27["B27 storage fault: false"]
  E4 -- "provider keeps the default" --> B15
  E5 -- "provider keeps the default" --> B16
  E6 -- "provider keeps the default" --> B17
  E7 --> P13
  P13 -- "yes" --> B18
  P13 -- "no" --> P14
  P14 -- "yes" --> B19
  P14 -- "no" --> B20
  E8 --> P15
  P15 -- "yes" --> B21
  P15 -- "no" --> P16
  P16 -- "yes" --> B22
  P16 -- "no" --> B23
  E9 --> P17
  P17 -- "yes" --> B24
  P17 -- "no" --> B25
  E10 --> P18
  P18 -- "yes" --> B26
  P18 -- "no" --> B27
```

## Invariants and traps

- **Validate the whole batch before the first commit.** `saveImages` runs `validateImageBatch`, then validates every member, then commits (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:117`, `:118`, `:121`). A validation failure leaves nothing stored; a storage failure in member k returns no refs even though members before k may already be durable (the content-addressed object stays unreachable) — `vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:144`.
- **The base64 gate precedes any store call.** `admitEncodedImages` decodes every member through `images.map(saveInput)` before `saveImages` is invoked (`vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:53`), so one non-canonical upload prevents the whole batch from being stored.
- **The stored-image recheck is conditional.** `if (stored.length > 0)` at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:141` — with no stored image the prompt path relies on `saveImages`' encoded-only check; with any stored image the count is `encoded.length + stored.length` and the byte total adds `encodedBytes` (the upload's byte length), not the normalized `bytes` (`:145`, `:146`). Refusal therefore happens before any write (`vendor/dsh-harness/packages/attachment/attachment/tests/admission.spec.ts:177`).
- **Order preservation is a data invariant, not a check.** The `refs[next++]` cursor at `vendor/dsh-harness/packages/attachment/attachment/src/index.ts:155` assumes `content.filter(isEncodedImage)` (`:138`) keeps message order; reordering either the batch or the parts would attach the wrong reference to a part.
- **`readImageRequest` throws synchronously on an aborted signal.** The method is not `async` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:277`), so `signal?.throwIfAborted()` at `:282` raises before a promise exists — a caller wrapping only `.catch()` misses it (`vendor/dsh-harness/packages/attachment/attachment/tests/index.spec.ts:163`).
- **`readFileStream` is an async generator.** The unsupported rejection (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:253`) surfaces on the first `next()`, and the abort check at `:251` runs at that point, not when the iterable is created.
- **A seam default fails loud, never silently.** An unoverridden `saveFile`/`saveFileStream` rejects `ATTACHMENT_FILES_UNSUPPORTED` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:218`, `:233`) and `readImageRequest` rejects `ATTACHMENT_PROJECTION_UNSUPPORTED` (`:285`); `imageHostPath`/`fileHostPath` return `undefined` (`:205`, `:267`) so a caller cannot mistake "no host file" for a path.
- **Admission type is the declaration; verification is the provider's.** `B03` reads `input.mediaType` (`vendor/dsh-harness/packages/attachment/attachment/src/index.ts:105`); the bytes are only checked when the provider's `validateImage` decodes them (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:207`), so a lying declaration fails after the batch gates, not before.
- **Error identity is by code set.** `isAttachmentError` accepts any `Error` whose `code` is in `ATTACHMENT_ERROR_CODE_SET` (`vendor/dsh-harness/packages/attachment/attachment/src/error.ts:70`, after the `instanceof Error` and string-`code` conjuncts at `:67` and `:69`), which is what makes duplicate package installations interoperate; `isImageAdmissionError` (`:84`) is the strict admission subset, so storage faults are never reported as caller-correctable.
- **An empty image is refused, an empty file is accepted.** The asymmetry is the `empty` binding — `'reject'` at `vendor/dsh-harness/packages/attachment/attachment/src/admission.ts:27`, `'accept'` at `:71` — and no limit is applied to file bytes on any path.

## Verify

```sh
# from the project root
cd vendor/dsh-harness && pnpm exec vitest run packages/attachment/attachment/tests
cd vendor/dsh-harness && pnpm exec tsc -b packages/attachment/attachment/tsconfig.json
```

## Nested package roots

None — this directory is a leaf; `src/` holds six modules and no sub-package owns an entry point. The shipped provider is the sibling member `vendor/dsh-harness/packages/attachment/attachment-local`, which implements the abstract methods and owns its own branches; it is a `cross:` reference here, not a nested root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/attachment/attachment`
<!-- study:end -->
