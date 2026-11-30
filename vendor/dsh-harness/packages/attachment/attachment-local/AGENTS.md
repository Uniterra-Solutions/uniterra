# @deepseek-ai/dsh-attachment-local

<!-- study:begin -->
## Scope

Durable, machine-local storage for the binary attachments a prompt carries. Images are admitted through a
decode → normalize → publish pipeline that writes one provider-independent object per digest below
`<DSH_HOME>/attachments/v1/objects/` and returns a content-addressed reference; generic files are stored
byte-for-byte under their sanitized display name, with the canonical bytes shared by every name;
model-request image variants are derived from the stored image and cached under the DSH cache root, outside
the durable root. Everything is reached through the `ctx.attachments` methods that
`@deepseek-ai/dsh-attachment` declares plus the helper functions this package re-exports. Nothing here runs
a server, a CLI, or a timer: a caller either gets a reference, gets bytes, or gets a stable
`AttachmentError` code.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service (default export) | `- name: '@deepseek-ai/dsh-attachment-local'` in `cordis.yml`; registers `ctx.attachments` and reads `Config` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:295` |
| Service `saveImage` / `saveImages` | `ctx.attachments.saveImage({ data, mediaType, name? })`, `ctx.attachments.saveImages([...])` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:221` |
| Service `validateImage` | `ctx.attachments.validateImage(input)` — full admission including normalization, no write | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:207` |
| Service `readImage` / `imageHostPath` | `ctx.attachments.readImage(ref, signal?)`, `ctx.attachments.imageHostPath(ref)` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:228` |
| Service `readImageRequest` | `ctx.attachments.readImageRequest(ref, { width, height, maxBytes }, signal?)` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:252` |
| Service `saveFile` / `saveFileStream` / `readFileStream` / `fileHostPath` | `ctx.attachments.saveFile({ data, name? })`, `.saveFileStream({ data, name?, signal })`, `.readFileStream(ref, signal?)`, `.fileHostPath(ref)` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:236` |
| Exported helpers | `import { prepareImageFile, commitPreparedImageFile, readImageFile, saveImageFile, validateImageFile, normalizeImage, canPassThroughNormalization, readRequestImageFile, requestImageVariantId } from '@deepseek-ai/dsh-attachment-local'` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:29` |
| Exported `DEFAULT_*` / `MAX_*` constants and `Config` | `import { DEFAULT_MAX_IMAGE_BYTES, MAX_IMAGE_COMPRESSION_CONCURRENCY, type Config } from '@deepseek-ai/dsh-attachment-local'` | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:34` |

`package.json` also exposes `./src/*`, so every module in `src/` is importable; `store.ts` additionally
exports `publishImmutableObject`, `publishImmutableObjectStream`, `publishImmutableAlias`,
`normalizedImagePath`, and `file-store.ts` exports `fileLeafName`, `storedFilePath`, the write/read verbs.
The table below covers the surface reachable through the entries above; the same rows apply to a direct
`./src/*` importer of the module that owns them.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount config guard | plugin construction throws `attachment-local: imageCompressionConcurrency must be an integer from 1 through 8`; no `ctx.attachments` service is registered | `if (!Number.isSafeInteger(compressionConcurrency)` … `\|\| compressionConcurrency > MAX_IMAGE_COMPRESSION_CONCURRENCY)` — true arm; config `imageCompressionConcurrency` default `2` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:60`), maximum `8` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:62`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:196` | `imageCompressionConcurrency: 9` in `cordis.yml` | the `z` schema also caps the field at 8 (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:162`), so this arm is reachable from a hand-built config |
| `B02` | source over the encoded-byte limit | `AttachmentError` `IMAGE_TOO_LARGE`; nothing is written | `if (input.data.byteLength > limits.maxImageBytes)` — true arm; config `maxImageBytes` default 50 MiB (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:34`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:104` | submit a 60 MiB JPEG | admission-bound, not a shrink: the source is refused |
| `B03` | unsupported or undecodable raster | `AttachmentError` `INVALID_IMAGE` | `if (mediaType === undefined)` — true arm, i.e. the format is outside `png`/`jpeg`/`webp`/`gif` (`vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:45`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:66` | `saveImage` with BMP bytes declared `image/bmp` | a decode fault takes the same code from `vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:131` |
| `B04` | declared type ≠ detected type | `AttachmentError` `IMAGE_TYPE_MISMATCH` | `if (detected.mediaType !== declaredMediaType)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:63` | JPEG bytes submitted as `image/png` | |
| `B05` | decoded pixels over the limit | `AttachmentError` `IMAGE_TOO_MANY_PIXELS` | `if (limits?.maxPixels !== undefined && detected.width * detected.height > limits.maxPixels)` — true arm; config `maxImagePixels` default 64_000_000 (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:40`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:121` | a 9000×8000 photo | |
| `B06` | per-side dimension over the limit | `AttachmentError` `IMAGE_DIMENSION_TOO_LARGE` | `if (limits?.maxDimension !== undefined && Math.max(detected.width, detected.height) > limits.maxDimension)` — true arm; config `maxImageDimension` default 65_535 (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:46`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:124` | a 70 000 px wide PNG under the pixel cap | the default deliberately leaves admission to `maxImagePixels` |
| `B07` | clean source stored byte-identically | reference id is the sha256 of the submitted bytes, `bytes` is the submitted length, no `originalDimensions` | `if (canPassThroughNormalization(detected, data.byteLength, policy))` — true arm; the conjunction is at `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:41`–`48`; config `normalizedImageMaxBytes` 4 MiB (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:58`), `normalizedImageMaxPixels` 2048² (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:54`), `normalizedImageMaxDimension` 8192 (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:56`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:114` | a 100×100 8-bit sRGB PNG of 20 KiB with no EXIF, XMP, or ICC | default; the publish stage is `B12`–`B16` |
| `B08` | dirty source re-encoded | fresh single-frame 8-bit sRGB object; alpha keeps WebP, opaque becomes JPEG; the encoded size fits the ladder target; `originalDimensions` present when the raster was reduced | false arm of `if (canPassThroughNormalization(detected, data.byteLength, policy))`; plus `const mediaType = hasAlpha ? 'image/webp' : 'image/jpeg'` (`vendor/dsh-harness/packages/attachment/attachment-local/src/encoding.ts:34`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:114` | a 4000×3000 EXIF-rotated JPEG carrying an ICC profile | geometry is pixel budget then long-edge cap (`vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:90`) |
| `B09` | no ladder quality fits the byte target | the smallest output (quality 60) is stored even though it exceeds `normalizedImageMaxBytes`; the request succeeds | `if (candidate.data.byteLength <= maxBytes) return candidate` — false for every candidate, ending in `return { smallest }` (`vendor/dsh-harness/packages/attachment/attachment-local/src/encoding.ts:71`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/encoding.ts:66` | a 2048² noise PNG against the 4 MiB target | kept by `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:124`; the size is still reported honestly in `ref.bytes` |
| `B10` | normalized output fails verification | `AttachmentError` `ATTACHMENT_WRITE_FAILED` "Image normalization did not produce a single-frame 8-bit sRGB image with matching metadata." | `if (detected.mediaType !== image.mediaType` … `\|\| !encodedAlphaIsCompatible(expectedAlpha, detected))` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:57` | an encoder that returns a multi-frame or 16-bit result | also the true arm of `B11`'s catch: a typed error rethrown unchanged |
| `B11` | normalization raised an untyped error | `AttachmentError` `ATTACHMENT_WRITE_FAILED` naming the source, e.g. `The 16-bit PNG could not be converted to the normalized 8-bit sRGB form.` | `if (error instanceof AttachmentError) throw error` — false arm of the `catch` opened at `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:126` | `vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:127` | a libvips fault while re-encoding a 16-bit PNG | the true arm keeps the typed error and its code |
| `B12` | prepared bytes no longer match their reference | `AttachmentError` `ATTACHMENT_CORRUPT` | `if (digest(normalized) !== sha256 \|\| normalized.byteLength !== prepared.ref.bytes)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:197` | a hand-built `PreparedImageFile` whose `data` and `ref` disagree | exported `commitPreparedImageFile` is the entry that sees it |
| `B13` | identical bytes already stored | one object, no second write, the same reference returned | `if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error` — false arm, followed by a matching digest at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:363` | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:362` | the same PNG uploaded twice | the same object stage runs for files (`vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:102`) |
| `B14` | conflicting object at the digest path | `AttachmentError` `ATTACHMENT_CORRUPT` "Stored attachment failed integrity verification." | `if (await digestFile(target) !== staged.sha256)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:363` | replace `objects/ab/ab…` with other bytes of the same length | the alias twin is `B37` (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:287`) |
| `B15` | object published | durable read-only object at `objects/<first 2 hex>/<sha256>`, every ancestor entry fsynced before the reference is returned | no error from `await link(staged.path, target)` (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:359`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:359` | the first upload of a PNG | default; `chmod(target, 0o400)` at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:372` |
| `B16` | publish or link failed | `AttachmentError` `ATTACHMENT_WRITE_FAILED`, the staging name removed first | `if (error instanceof AttachmentError) throw error` — false arm of the `catch` at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:385` | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:385` | a read-only `DSH_HOME` volume, or `ENOSPC` | a concurrent writer's link race is the `EEXIST` arm, not this one |
| `B17` | malformed image reference | `AttachmentError` `INVALID_ATTACHMENT_REF` from `readImage`, `imageHostPath`, and `readImageRequest` | `if (match?.[1] === undefined) throw new AttachmentError('Attachment reference is invalid.', 'INVALID_ATTACHMENT_REF')` — true arm of `/^sha256:([a-f0-9]{64})$/` (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:22`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:41` | `imageHostPath({ attachmentId: 'sha256:abc' } as ImageAttachmentRef)` | the base default returns `undefined` here; this override throws |
| `B18` | stored image object missing | `AttachmentError` `ATTACHMENT_NOT_FOUND` | `if (error instanceof Error && 'code' in error && error.code === 'ENOENT') throw new AttachmentError('Attachment object is missing.', 'ATTACHMENT_NOT_FOUND')` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:443` | delete an object file, then replay history | a read never repairs the object |
| `B19` | stored image unreadable | `AttachmentError` `ATTACHMENT_READ_FAILED` | non-`ENOENT` arm of the `catch` at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:441`: `throw new AttachmentError('Unable to read image attachment.', 'ATTACHMENT_READ_FAILED', { cause: error })` | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:444` | `EACCES` on the object after a permission change | |
| `B20` | stored image corrupt | `AttachmentError` `ATTACHMENT_CORRUPT` | `if (digest(data) !== sha256)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:447` | flip one byte inside the stored object | a second check compares the header probe with the reference fields (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:453`) |
| `B21` | stored image returned verified | `{ ref, data }` with the caller's display fields preserved; header probe only, no raster decode | absence of `B17`–`B20` | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:457` | read a just-saved PNG | default for `readImage` and the derived paths behind `imageHostPath` |
| `B22` | request target invalid | `AttachmentError` `INVALID_ATTACHMENT_REF`, e.g. `Image request maxBytes must be a positive integer.` | `if (!Number.isSafeInteger(value) \|\| value <= 0)` — true arm, per `width`, `height`, `maxBytes` | `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:44` | `target = { width: 1024, height: 1024, maxBytes: 0 }` | |
| `B23` | cached variant reused | the cached bytes are returned with the recorded variant id; no transform and no write | `if (detected.depth !== 'uchar' \|\| detected.space !== 'srgb'` … `\|\| !encodedAlphaIsCompatible(expectedAlpha, detected)) return undefined` — false arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:133` | repeat an identical `readImageRequest` | default fast path; the check also rejects a variant larger than the target |
| `B24` | variant regenerated and cached | fresh JPEG/WebP written atomically under `request-images/<2 hex>/<hash>` and returned | `if (cached === undefined && version.data !== attachment.data) await writeCached(path, version.data)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:197` | the first request for a target | default for a first request; temp name plus rename at `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:160` |
| `B25` | target at or above the source | the stored normalized bytes are returned unchanged and nothing is cached | `if (target.width >= attachment.ref.width && target.height >= attachment.ref.height && attachment.data.byteLength <= target.maxBytes)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:103` | a route asks 2048×2048 for a stored 800×600 image | no upscaling: the source size wins |
| `B26` | request byte target unreachable | the smallest ladder output is returned even though it exceeds `target.maxBytes` | `return isExhaustedEncoding(encodedVersion) ? encodedVersion.smallest : encodedVersion` — exhausted arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:117` | a 640 000-pixel photo with `maxBytes: 50_000` | the provider route owns any hard byte cap |
| `B27` | derived output fails verification | `AttachmentError` `ATTACHMENT_WRITE_FAILED` "Encoded model-request image does not match its verified 8-bit sRGB metadata." | `if (detected.depth !== 'uchar' \|\| detected.space !== 'srgb'` … `\|\| !encodedAlphaIsCompatible(expectedAlpha, detected))` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:149` | an encoder that emits 16-bit output | |
| `B28` | concurrent identical variant shares one transform | both callers receive the same variant; aborting a non-last waiter cancels only that waiter | `if (operation === undefined)` — false arm, i.e. an in-flight entry exists for this variant id | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:274` | two parallel `readImageRequest` calls for one ref and target | cancellation rule at `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:144` (`B29`) |
| `B29` | last waiter cancels the shared transform | the shared work is aborted with the waiter's reason; the next identical request starts a fresh one | `if (cancelled && this.waiters === 0 && !this.settled && signal !== undefined)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:144` | one caller aborts and no other waiter remains | an aborted entry is dropped at `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:270` |
| `B30` | malformed file reference | `AttachmentError` `INVALID_ATTACHMENT_REF` from `fileHostPath`, `readFileStream`, and any path derivation | `if (match?.[1] === undefined \|\| ref.name !== fileLeafName(ref.name))` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:60` | a ref carrying `name: '../etc/passwd'` | a stored reference must already equal its own sanitized leaf |
| `B31` | no usable display name | the file is stored and referenced as `file` | `if (value === undefined) return 'file'` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:46` | `saveFile({ data })` with no `name` | the same fallback covers `''`, `.`, and `..` (`vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:55`) |
| `B32` | Windows device stem | the stored leaf is prefixed with `_` (`_con.txt`) so one reference stays valid on every host | `if (isWindowsDeviceName(clean))` — true arm; the `_` prefix assignment is on the same line | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:53` | `name: 'con.txt'` | control characters and `<>:"\|?*` become `_` earlier in the same function |
| `B33` | file object missing | `AttachmentError` `ATTACHMENT_NOT_FOUND` | `if (error instanceof Error && 'code' in error && error.code === 'ENOENT')` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:170` | delete a stored file, then replay history | |
| `B34` | file unreadable | `AttachmentError` `ATTACHMENT_READ_FAILED` | non-`ENOENT` arm of the `catch` at `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:168`: `throw new AttachmentError('Unable to read file attachment.', 'ATTACHMENT_READ_FAILED', { cause: error })` | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:173` | `EACCES` on the stored file | |
| `B35` | stored file changed | `AttachmentError` `ATTACHMENT_CORRUPT`, raised after the last chunk so earlier chunks were already delivered | `if (bytes !== ref.bytes \|\| hash.digest('hex') !== sha256)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:178` | append one byte to a stored file | the stream verifies at the end, not per chunk |
| `B36` | repeat save of the same bytes and name | `EEXIST` with a matching digest is accepted; one object, one alias, no error | `if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error` — false arm, followed by a matching digest at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:287` | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:286` | the same PDF uploaded twice | a second display name for one digest is a second alias, one object (`vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:81`) |
| `B37` | conflicting alias bytes | `AttachmentError` `ATTACHMENT_CORRUPT` | `if (await digestFile(target) !== sha256)` — true arm | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:287` | replace `files/<2 hex>/<sha>/<name>` with other bytes | the object twin is `B14` (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:363`) |
| `B38` | file publish failed | `AttachmentError` `ATTACHMENT_WRITE_FAILED` | `if (error instanceof AttachmentError) throw error` — false arm of the `catch` at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:298` | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:299` | the alias parent directory cannot be created | a typed `AttachmentError` from `B37` passes through the true arm |
| `B39` | file stored verbatim | exact bytes, mode 0400, at `files/<first 2 hex>/<sha256>/<sanitized name>`; `attachmentId` is the sha256 | no error from `await link(source, target)` (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:283`) | `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:283` | a 2 MiB PDF named `report.pdf` | default; there are no admission limits on file bytes |
| `B40` | file streamed back | exact stored chunks (64 KiB `highWaterMark`), length and digest checked at the end | absence of `B30` and `B33`–`B35` | `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:147` | `readFileStream` for a saved PDF | default for the read entry |

Excluded, because no caller can tell them apart: `if (data.byteLength === 0)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:61`) is a message-only variant of the
`INVALID_IMAGE` failure the decode path produces; `if (staged.sha256 !== sha256)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:223`) recomputes the digest of the
same bytes it was given; `if (this.active < this.concurrency)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/compression-limiter.ts:48`) changes latency,
not the result; `if (process.platform === 'win32')`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:134`) delegates Windows durability to
NTFS journaling; `if (released) return`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:120`), `if (parent === level)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:166`), and `if (first === undefined)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/encoding.ts:61`) are idempotence and
filesystem-root guards; every `signal?.throwIfAborted()` (e.g.
`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:436`) re-raises the caller's own
cancellation. Also excluded as `cross:` — the batch policy behind `this.validateImageBatch(inputs)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:212`) with `maxImagesPerMessage`,
`maxMessageImageBytes`, and `mediaTypes` belongs to `@deepseek-ai/dsh-attachment`; lazy Sharp loading
(`vendor/dsh-harness/packages/attachment/attachment-local/src/sharp.ts:7`) belongs to
`@deepseek-ai/dsh-lazy-require`; `resolveDshHome(config.dshHome)`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:179`) and `dshCachePath({ dshHome },
'attachments')` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:181`) belong to
`@deepseek-ai/dsh-home-paths`. The optional `name` field on an image reference is recorded under Invariants
because it selects no alternative outcome.

## Selection paths

Image write path: the admission guards, then the pass-through/normalization split, then — from the second
entry, which is also the tail of `saveImage` — the publish stage shared by every image reference.

```mermaid
flowchart TD
  E1(["ctx.attachments.saveImage(input) / saveImages(inputs)"])
  C1{"!Number.isSafeInteger(compressionConcurrency) or &lt; 1 or &gt; MAX_IMAGE_COMPRESSION_CONCURRENCY<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:196"}
  B01["B01 mount refused: bad imageCompressionConcurrency"]
  P1{"input.data.byteLength &gt; limits.maxImageBytes<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:104"}
  B02["B02 rejected: IMAGE_TOO_LARGE"]
  P2{"mediaType === undefined<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:66"}
  B03["B03 rejected: INVALID_IMAGE"]
  P3{"detected.mediaType !== declaredMediaType<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:63"}
  B04["B04 rejected: IMAGE_TYPE_MISMATCH"]
  P4{"detected.width * detected.height &gt; limits.maxPixels<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:121"}
  B05["B05 rejected: IMAGE_TOO_MANY_PIXELS"]
  P5{"Math.max(detected.width, detected.height) &gt; limits.maxDimension<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:124"}
  B06["B06 rejected: IMAGE_DIMENSION_TOO_LARGE"]
  P6{"canPassThroughNormalization(detected, data.byteLength, policy)<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:114"}
  B07["B07 stored byte-identically"]
  P7{"hasAlpha ? 'image/webp' : 'image/jpeg'<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/encoding.ts:34"}
  P8{"candidate.data.byteLength &lt;= maxBytes<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/encoding.ts:66"}
  B08["B08 stored re-encoded 8-bit sRGB"]
  B09["B09 stored smallest ladder output"]
  P9{"detected.mediaType !== image.mediaType or detected.animated or metadata mismatch<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:57"}
  B10["B10 rejected: ATTACHMENT_WRITE_FAILED (verify)"]
  P10{"error instanceof AttachmentError<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:127"}
  B11["B11 rejected: ATTACHMENT_WRITE_FAILED naming source"]
  E2(["commitPreparedImageFile(root, prepared)"])
  P11{"digest(normalized) !== sha256 or byteLength !== ref.bytes<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:197"}
  B12["B12 rejected: ATTACHMENT_CORRUPT (prepared mismatch)"]
  P12{"link(staged.path, target) raised<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:359"}
  B15["B15 object published"]
  P13{"error.code === 'EEXIST'<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:362"}
  B16["B16 rejected: ATTACHMENT_WRITE_FAILED"]
  P14{"digestFile(target) !== staged.sha256<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:363"}
  B13["B13 deduplicated: existing object, same ref"]
  B14["B14 rejected: ATTACHMENT_CORRUPT (conflicting object)"]

  E1 --> C1
  C1 -- "no" --> P1
  C1 -- "yes" --> B01
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "alpha" --> P8
  P7 -- "opaque" --> P8
  P8 -- "yes" --> P9
  P8 -- "no, every candidate over target" --> B09
  P9 -- "yes" --> B08
  P9 -- "no" --> B10
  P7 -- "raises" --> P10
  P8 -- "raises" --> P10
  P10 -- "yes, typed error rethrown" --> B10
  P10 -- "no" --> B11
  E2 --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> P12
  P12 -- "no error" --> B15
  P12 -- "raises" --> P13
  P13 -- "no, any other error" --> B16
  P13 -- "yes, EEXIST" --> P14
  P14 -- "no, digest matches" --> B13
  P14 -- "yes" --> B14
```

Read and request-projection path. `B17`–`B21` are shared by the three read entries; the cache and encoder
rows belong to `readImageRequest`.

```mermaid
flowchart TD
  E3(["ctx.attachments.readImage(ref) / imageHostPath(ref)"])
  E4(["ctx.attachments.readImageRequest(ref, target)"])
  P1{"match?.[1] === undefined<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:41"}
  B17["B17 rejected: INVALID_ATTACHMENT_REF"]
  P2{"error.code === 'ENOENT'<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:443"}
  B18["B18 rejected: ATTACHMENT_NOT_FOUND"]
  B19["B19 rejected: ATTACHMENT_READ_FAILED"]
  P3{"digest(data) !== sha256 or metadata differs from ref<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:447"}
  B20["B20 rejected: ATTACHMENT_CORRUPT"]
  P4{"then readImageRequest projects the stored image<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:276"}
  B21["B21 stored image returned verified"]
  P5{"!Number.isSafeInteger(value) or value &lt;= 0<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:44"}
  B22["B22 rejected: INVALID_ATTACHMENT_REF (target)"]
  P6{"detected.depth !== 'uchar' or detected.space !== 'srgb' or oversized or alpha incompatible<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:133"}
  B23["B23 cached variant reused"]
  P7{"target.width &gt;= ref.width and target.height &gt;= ref.height and byteLength &lt;= maxBytes<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:103"}
  B25["B25 stored bytes returned unchanged"]
  P8{"isExhaustedEncoding(encodedVersion)<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:117"}
  B26["B26 smallest ladder output returned"]
  P9{"detected.depth !== 'uchar' or detected.space !== 'srgb' or metadata mismatch<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:149"}
  B27["B27 rejected: ATTACHMENT_WRITE_FAILED"]
  B24["B24 variant written to the cache"]
  P10{"operation === undefined<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:274"}
  B28["B28 concurrent callers share one transform"]
  P11{"cancelled and this.waiters === 0 and !this.settled<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:144"}
  B29["B29 last waiter cancels the shared transform"]

  E3 --> P1
  E4 --> P10
  E4 --> P11
  P11 -- "yes, no other waiter remains" --> B29
  P11 -- "no" --> B28
  P10 -- "no, an entry is in flight" --> B28
  P10 -- "yes" --> P5
  P5 -- "yes" --> B22
  P5 -- "no" --> P1
  P1 -- "yes" --> B17
  P1 -- "no" --> P2
  P2 -- "yes" --> B18
  P2 -- "no, another read error" --> B19
  P2 -- "no, read succeeded" --> P3
  P3 -- "yes" --> B20
  P3 -- "no" --> P4
  P4 -- "readImage / imageHostPath" --> B21
  P4 -- "readImageRequest" --> P6
  P6 -- "yes, cache accepted" --> B23
  P6 -- "no" --> P7
  P7 -- "yes" --> B25
  P7 -- "no" --> P8
  P8 -- "yes, exhausted" --> B26
  P8 -- "no, a candidate fits" --> P9
  P9 -- "yes" --> B24
  P9 -- "no" --> B27
```

Verbatim file path. The object stage behind `saveFile`/`saveFileStream` is the image block's `B13`–`B16`
(`vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:102` reuses
`publishImmutableObject`), so only the alias stage and the file-name rules appear here.

```mermaid
flowchart TD
  E5(["ctx.attachments.saveFile(input) / saveFileStream(streamInput)"])
  E6(["ctx.attachments.readFileStream(ref) / fileHostPath(ref)"])
  P1{"match?.[1] === undefined or ref.name !== fileLeafName(ref.name)<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:60"}
  B30["B30 rejected: INVALID_ATTACHMENT_REF"]
  P2{"value === undefined<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:46"}
  B31["B31 stored and referenced as 'file'"]
  P3{"isWindowsDeviceName(clean)<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:53"}
  B32["B32 stored with an underscore-prefixed name"]
  P4{"link(source, target) raised<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:286"}
  B38["B38 rejected: ATTACHMENT_WRITE_FAILED"]
  P5{"digestFile(target) !== sha256<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:287"}
  B37["B37 rejected: ATTACHMENT_CORRUPT"]
  B36["B36 deduplicated alias, same ref"]
  B39["B39 file stored verbatim"]
  P6{"error.code === 'ENOENT'<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:170"}
  B33["B33 rejected: ATTACHMENT_NOT_FOUND"]
  B34["B34 rejected: ATTACHMENT_READ_FAILED"]
  P7{"bytes !== ref.bytes or hash.digest('hex') !== sha256<br/>vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:178"}
  B35["B35 rejected: ATTACHMENT_CORRUPT after the last chunk"]
  B40["B40 exact stored chunks streamed back"]

  E5 --> P1
  P1 -- "yes" --> B30
  P1 -- "no" --> P2
  P2 -- "yes" --> B31
  P2 -- "no" --> P3
  P3 -- "yes" --> B32
  P3 -- "no" --> P4
  P4 -- "no error" --> B39
  P4 -- "EEXIST" --> P5
  P4 -- "any other error" --> B38
  P5 -- "yes" --> B37
  P5 -- "no, digest matches" --> B36
  E6 --> P1
  E6 --> P6
  P6 -- "yes" --> B33
  P6 -- "no, another read error" --> B34
  P6 -- "no, stream opened" --> P7
  P7 -- "yes" --> B35
  P7 -- "no" --> B40
```

## Invariants and traps

- **Durability is an fsync chain, not existence.** Every ancestor directory entry is synced up to a
  process-vouched boundary before a reference can reach a session checkpoint, and "already existed" is never
  read as "already durable" — `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:156`–`169`, repeated for the target at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:377`–`382`.
  The proof is per process in a module-level `durableHomes` set (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:23`), so a second process
  re-syncs.
- **Objects are immutable and read-only.** `chmod(target, 0o400)` at `vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:372`; the staging name is
  unlinked *before* that chmod because Windows shares the read-only attribute across hard links and then
  refuses to unlink either name (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:367`–`372`).
- **One canonical file object, one alias per display name.** `file-objects/<2>/<sha>` holds the bytes and
  `files/<2>/<sha>/<name>` is a hard link to it (`vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:81`, `vendor/dsh-harness/packages/attachment/attachment-local/src/file-store.ts:103`), so two
  names for the same bytes cost one object — and `fileHostPath` ends in the real filename.
- **An image reference reports what was stored, not what was submitted.** `width`/`height`/`bytes` and
  `mediaType` come from the normalized object, and `originalDimensions` appears only when the raster was
  reduced (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:121`).
- **An image ref omits `name` when the sanitized leaf is empty** (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:120`); a caller must treat
  `name` as optional and must not rebuild it from the submitted path.
- **Admission limits are write-time policy.** Loosening or tightening a limit, or the fact that the read path
  only re-derives header fields (`vendor/dsh-harness/packages/attachment/attachment-local/src/store.ts:451`), means an admitted image stays readable after a
  deployment narrows its limits.
- **Batch policy is inherited, not local.** `saveImages` calls the base `validateImageBatch(inputs)`
  (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:212`); the `maxImagesPerMessage`, `maxMessageImageBytes`, and `mediaTypes` rows live in
  `@deepseek-ai/dsh-attachment`. `saveImage` and `validateImage` enforce only the per-image limits, so a
  single-image caller can exceed the message-level policy.
- **`saveImages` prepares every member before the first commit** (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:213`): a refused member
  writes nothing, while a commit failure can leave already-published objects unreachable — nothing in this
  package ever deletes an object.
- **The request cache is keyed by a descriptor that includes the transform version**
  (`REQUEST_IMAGE_TRANSFORM_VERSION = 'request-image-v6'`, `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:26`, hashed at
  `vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:56`). Changing an encoder without bumping that constant serves stale variants — not
  enforced.
- **The request cache is disposable, the durable root is not.** The cache root is
  `dshCachePath({ dshHome }, 'attachments')` (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:181`) while objects live under
  `<dshHome>/attachments/v1`, so clearing the cache must lose nothing (`B23` regenerates).
- **Every raster transform is bounded per instance, FIFO** (`vendor/dsh-harness/packages/attachment/attachment-local/src/compression-limiter.ts:48`), and all four
  raster paths go through it (`vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:208`, `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:222`, `vendor/dsh-harness/packages/attachment/attachment-local/src/index.ts:275`).
- **Orientation is applied and metadata is stripped**: EXIF orientations 5–8 transpose the reported axes
  (`vendor/dsh-harness/packages/attachment/attachment-local/src/image.ts:71`), and any descriptive metadata, ICC profile, or animation forces re-encoding
  (`vendor/dsh-harness/packages/attachment/attachment-local/src/normalization.ts:43`).
- **A cache variant never upscales** (`vendor/dsh-harness/packages/attachment/attachment-local/src/request-image.ts:90`), so a route target above the source returns
  the source size — the caller sees a smaller image than it asked for.
- Not enforced: nothing collects unreachable objects or expired cache variants; retention is not implemented
  in this unit.

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/attachment/attachment-local
pnpm run typecheck
```

`tests/store.spec.ts` and `tests/file-store.spec.ts` exercise the durability and error-code rows;
`tests/request-image.spec.ts` covers the cache, the ladder, and the shared-transform cancellation rows;
`tests/index.spec.ts` covers the config resolution and the batch entry.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds modules (`store.ts`,
`file-store.ts`, `image.ts`, `normalization.ts`, `encoding.ts`, `request-image.ts`,
`compression-limiter.ts`, `sharp.ts`) with no manifest, no bin, and no export map of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/attachment/attachment-local`
<!-- study:end -->
