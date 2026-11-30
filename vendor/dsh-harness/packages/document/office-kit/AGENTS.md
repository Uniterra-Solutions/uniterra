# office-kit

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-office-kit` is the Host-side provider that turns an authorized Office file into something a caller can use: PDF bytes for previews, PNG images of selected pages/sheets, or a converted/recalculated file saved under a private per-owner directory. It owns one shared admission queue (readers, queued jobs, source-byte reservations, converter slots), one content-addressed result cache, and one bounded output store; converters come from the separately published `@deepseek-ai/libreoffice-kit`, imported lazily so the provider registers even when Kit is absent. Callers hand in an already-authorized source locator plus a deferred bounded read — this package never authorizes a workspace path itself.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| cordis service `officeKit` | `office-kit` row in `cordis.yml`; `ctx.officeKit` via declaration merge | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:147` |
| `convert()` | `ctx.officeKit.convert({ extension, priority, source }, signal)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:185` |
| `renderImages()` | `ctx.officeKit.renderImages({ extension, source, pages, sheet, range, dpi, maxImages, maxPixels, maxDimension, maxBytes }, signal)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:199` |
| `convertTo()` | `ctx.officeKit.convertTo({ extension, format, sheet, source, output }, signal)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:222` |
| `recalculate()` | `ctx.officeKit.recalculate({ extension, format, source, output }, signal)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:237` |
| Remote `officeKit.render` | `scope.remote.officeKit.render(sessionId, path, priority, signal)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:261` |
| Remote `officeKit.generation` | `scope.remote.officeKit.generation(signal)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:276` |
| exported `resolveKitModule` | `resolveKitModule(() => import.meta.resolve('@deepseek-ai/libreoffice-kit'))` | `vendor/dsh-harness/packages/document/office-kit/src/locate.ts:38` |

`getGeneration` has no row: it returns `this.generation` unless `signal.throwIfAborted()` rejects (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:276`). `resolveKitModule`'s own missing-Kit arm surfaces to callers only through `B12` (`vendor/dsh-harness/packages/document/office-kit/src/locate.ts:39`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | PDF returned (default of `convert`) | resolves `{ pdf, missingFonts, cacheKey, generation }`; caller owns the bytes and may keep them past disposal | `operation: { kind: 'pdf' }` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:186` | `convert({ extension: 'docx', priority: 'foreground', source })` on a 10 KiB unchanged file | default; no admission or engine failure fired |
| `B02` | images returned (default of `renderImages`) | resolves `{ images, pageCount, dpi, missingFonts }`, one PNG per selected page/sheet in document order, each `.png` caller-owned | `kind: 'images'` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:202` | `renderImages({ extension: 'pdf', pages: [1, 2], maxImages: 4, maxPixels: 4e6, maxDimension: 4096, maxBytes: 8e6 })` | default; always runs `priority: 'foreground'` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:201`) |
| `B03` | file saved (default of `convertTo` and `recalculate`) | resolves `{ path, bytes, pageCount?, missingFonts }` and a file appears under `outputDirectory/session-<hash>/<uuid>/<name>` | `await this.outputs.save(output.owner, output.name, result.data)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:247` | `convertTo({ extension: 'docx', format: 'pdf', output: { owner: sessionId, name: 'report.pdf' } })` | default; `recalculate` uses the same `saveFile` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:239`) |
| `B04` | preview PDF returned (default of `render`) | Remote resolves multipart `RenderedDocumentBytes`: source `absolutePath`/`version`, `eof: true`, `bytes`, `data`, `missingFonts`, `generation` | `range: { offset: 0, length: 1 }` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:291` | `render(scope, 'report.docx', 'foreground', signal)` | default; the one-byte probe is the authorization read |
| `B05` | unsupported preview extension | rejects `RemoteError('document-render/failed')` with `details.reason === 'unsupported-format'` | `if (extension !== 'doc' && extension !== 'docx' && extension !== 'xls'` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:284` | `render(scope, 'notes.txt', 'foreground', signal)` | predicate continues `&& extension !== 'xlsx' && extension !== 'ppt' && extension !== 'pptx'` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:285`); the runtime check enforces exactly the six members `OfficeExtension` declares (`vendor/dsh-harness/packages/document/office-kit/src/types.ts:8`), so a seventh format never reaches the queue |
| `B06` | source changed under preview | rejects `RemoteError('document-render/failed')` with `details.reason === 'source-changed'`; no PDF bytes | `if (current.absolutePath !== source.absolutePath \|\| current.version !== source.version)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:294` | `render` on a file rewritten between the `stat` at `vendor/dsh-harness/packages/document/office-kit/src/index.ts:292` and the read | also raised from the deferred read (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:306`, `vendor/dsh-harness/packages/document/office-kit/src/index.ts:317`) and the queue (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:262`) |
| `B07` | preview cancelled | rejects `RemoteError('gateway/cancelled')`, not `document-render/failed` — the caller must distinguish user cancel from conversion failure | `if (signal.aborted)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:326` | aborting the `AbortSignal` passed to `render` | checked first inside the catch, so it wins over an `OfficeKitError` raised during the abort |
| `B08` | admission at reader limit | rejects `OfficeKitError` code `busy` before any source read | `if (this.readers >= readerLimit)` | `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:157` | 33rd concurrent `convert` with `maxReaders` at its default 32 | `readerLimit` is `request.priority === 'background' ? this.config.maxReaders - 1 : this.config.maxReaders` (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:156`); cache hits do not consume a slot |
| `B09` | speculative work refused | a `priority: 'background'` request rejects `busy` even when capacity is free; foreground is unaffected | `if (request.priority === 'background' && this.config.maxBackgroundConversions === 0)` | `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:158` | `convert({ …, priority: 'background' })` with `maxBackgroundConversions: 0` | config default is `1` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:91`); a ready cache alias still answers |
| `B10` | queue full | foreground evicts the oldest queued background job (that job's readers reject `busy`) and proceeds; otherwise the new caller rejects `busy` | `if (this.queue.length >= this.config.maxQueuedJobs)` | `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:161` | 9th distinct pending source with `maxQueuedJobs` at its default 8 | eviction arm is `request.priority === 'foreground' ? this.queue.find(item => item.priority === 'background') : undefined` (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:162`); no eviction target → `busy` at `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:163` |
| `B11` | source too large | rejects `OfficeKitError` code `input-too-large` before reading, or after the bounded read exceeds the reservation | `if (request.source.bytes !== undefined && request.source.bytes > this.config.maxInputBytes)` | `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:142` | a source stat of 60 MiB with `maxInputBytes` at its 50 MiB default | the post-read arm is `if (input.bytes.byteLength > reserved)` (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:263`); `render` also maps a `FS_TOO_LARGE` read to `input-too-large` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:311`) |
| `B12` | Kit unavailable | rejects `OfficeKitError` code `unavailable` with the install hint appended; the provider stays registered and retries the lookup on the next conversion | `if (kit.kind === 'missing')` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:348` | a deployment whose `@deepseek-ai/libreoffice-kit` is not installed | second arm is a failed dynamic import → `unavailable` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:353`); the failed promise is deleted (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:342`) so it is not sticky; warning logged once per distinct cause (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:362`) |
| `B13` | engine failure classified | `TypeError`/`RangeError` become `invalid-request` with the engine message; the listed engine codes keep their code; anything else becomes `failed` | `if (cause instanceof TypeError \|\| cause instanceof RangeError)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:397` | an out-of-range `dpi` or a page number past the document | passthrough set at `vendor/dsh-harness/packages/document/office-kit/src/index.ts:400`–`vendor/dsh-harness/packages/document/office-kit/src/index.ts:401`: `input-too-large`, `output-too-large`, `invalid-document`, `unsupported-format`, `invalid-output`, `timeout`, `unavailable`; `default` at `vendor/dsh-harness/packages/document/office-kit/src/index.ts:403` |
| `B14` | rendered images over budget | rejects `output-too-large` naming the declared total and the limit, before any PNG is read | `if (declared > operation.maxBytes)` | `vendor/dsh-harness/packages/document/office-kit/src/index.ts:458` | `renderImages` on a 40-page PDF with `maxBytes: 1e6` where the engine declares 3 MB | per-image reads then share the remaining budget (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:462`, `vendor/dsh-harness/packages/document/office-kit/src/index.ts:474`), so a lying engine also fails here |
| `B15` | output store cannot take the file | one output larger than the store budget rejects `output-too-large`; a save that cannot free room from failed deletions rejects `unavailable` — either way no path is returned | `if (data.byteLength > this.options.maxBytes)` | `vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:97` | `convertTo` of a 600 MiB file with `maxOutputStoreBytes` at its 512 MiB default | second arm `if (this.bytes + data.byteLength > this.options.maxBytes)` (`vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:104`); eviction order is oldest-first (`vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:100`) |

Excluded, because they change nothing the caller can observe: the ready-alias and digest cache hits and the LRU eviction (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:149`, `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:267`, `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:307`) — caching, the caller gets the same bytes; the in-flight digest join (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:275`) — it only moves readers between equal jobs; the one-warning-per-cause set (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:362`) — logging; the `readFile` format dispatch (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:437`) and the image path-containment guard (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:465`) — engine-bug containment whose failure is `invalid-output` like every other invalid output; the engine-package resolver's `MODULE_NOT_FOUND` arm (`vendor/dsh-harness/packages/document/office-kit/src/locate.ts:62`) — its visible effect is Kit's native→WASM fallback, decided inside the external kit.

## Selection paths

```mermaid
flowchart TD
  E1(["convert()<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:185"])
  E2(["renderImages()<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:199"])
  E3(["convertTo() / recalculate()<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:222"])
  E4(["Remote officeKit.render<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:261"])
  P1{"request.source.bytes !== undefined && request.source.bytes > this.config.maxInputBytes<br/>vendor/dsh-harness/packages/document/office-kit/src/queue.ts:142"}
  P2{"this.readers >= readerLimit<br/>vendor/dsh-harness/packages/document/office-kit/src/queue.ts:157"}
  P3{"request.priority === 'background' && this.config.maxBackgroundConversions === 0<br/>vendor/dsh-harness/packages/document/office-kit/src/queue.ts:158"}
  P4{"this.queue.length >= this.config.maxQueuedJobs<br/>vendor/dsh-harness/packages/document/office-kit/src/queue.ts:161"}
  D1{"entry point"}
  P5{"extension !== 'doc' && extension !== 'docx' && extension !== 'xls' && extension !== 'xlsx' && extension !== 'ppt' && extension !== 'pptx'<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:284"}
  P6{"current.absolutePath !== source.absolutePath || current.version !== source.version<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:294"}
  P7{"if (signal.aborted)<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:326"}
  P8{"kit.kind === 'missing'<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:348"}
  P9{"cause instanceof TypeError || cause instanceof RangeError<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:397<br/>switch (code)<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:399"}
  P10{"declared > operation.maxBytes<br/>vendor/dsh-harness/packages/document/office-kit/src/index.ts:458"}
  P11{"data.byteLength > this.options.maxBytes<br/>vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:97"}
  B01["B01 PDF returned"]
  B02["B02 images returned"]
  B03["B03 file saved"]
  B04["B04 preview PDF"]
  B05["B05 unsupported preview extension"]
  B06["B06 source changed under preview"]
  B07["B07 preview cancelled"]
  B08["B08 admission at reader limit"]
  B09["B09 speculative work refused"]
  B10["B10 queue full"]
  B11["B11 source too large"]
  B12["B12 Kit unavailable"]
  B13["B13 engine failure classified"]
  B14["B14 rendered images over budget"]
  B15["B15 output store cannot take the file"]
  E1 --> P1
  E2 --> P1
  E3 --> P1
  E4 --> P1
  P1 -- "yes" --> B11
  P1 -- "no" --> P2
  P2 -- "yes" --> B08
  P2 -- "no" --> P3
  P3 -- "yes" --> B09
  P3 -- "no" --> P4
  P4 -- "yes" --> B10
  P4 -- "no" --> D1
  D1 -- "convert" --> P8
  D1 -- "renderImages" --> P10
  D1 -- "convertTo / recalculate" --> P11
  D1 -- "render" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B04
  P8 -- "yes" --> B12
  P8 -- "no" --> P9
  P9 -- "yes" --> B13
  P9 -- "no: listed code or success" --> B01
  P10 -- "yes" --> B14
  P10 -- "no" --> B02
  P11 -- "yes" --> B15
  P11 -- "no" --> B03
```

## Invariants and traps

- Constructor rejects a self-inconsistent config at load, before any conversion: relative `fontDirectories` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:148`), `maxSourceBytes < maxInputBytes` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:149`), relative `outputDirectory` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:150`). Raising `maxInputBytes` without raising `maxSourceBytes` makes the plugin throw at mount.
- Unknown source size reserves the whole input limit, not zero: `Math.max(1, job.request.source.bytes ?? this.config.maxInputBytes)` (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:228`). One source of unknown size can therefore block all other admissions up to `maxSourceBytes`.
- Every result handed out is a deep copy of the retained one — `Uint8Array.from` per buffer and fresh `missingFonts` list (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:88`, used at `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:154` and `vendor/dsh-harness/packages/document/office-kit/src/queue.ts:302`). A caller mutating its bytes cannot corrupt the cache.
- A successful conversion may still be un-cached: `if (bytes > this.config.maxCachedBytes) return` (`vendor/dsh-harness/packages/document/office-kit/src/queue.ts:306`). Do not infer "cache present" from "call succeeded".
- Kit load is lazy and failures are not sticky: the first converter request imports Kit (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:379`), and a rejected import deletes `this.loadedKit` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:342`), so one missing install does not poison the provider after the package is added.
- Every conversion owns a private `mkdtemp` scratch directory that is removed in a `finally` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:387`, `vendor/dsh-harness/packages/document/office-kit/src/index.ts:406`); an edit that returns before the `finally` leaks `dsh-office-kit-*` directories.
- Output files are only ever written with `basename(name)` under a fresh per-output directory, directory mode `0o700` / file mode `0o600` (`vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:107`, `vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:41`, `vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:42`). Passing `name` with directories cannot escape the store.
- Session disposal deletes that owner's files and waits for the release: `ctx.on('session/disposed', (session) => { void this.outputs.release(session.id) })` (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:163`). Disposing a Session silently invalidates every path previously returned for it.
- A file counts against `maxOutputStoreBytes` until its `rm` succeeds; a failed deletion is warned and retried later (`vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:173`, `vendor/dsh-harness/packages/document/office-kit/src/outputs.ts:177`) — not enforced deletion, only best effort, which is why `B15`'s `unavailable` exists.
- Producer/consumer pairing: `outputDirectory` is exposed on the service (`vendor/dsh-harness/packages/document/office-kit/src/index.ts:159`) and consumers must check that their execution world can read it — the provider never copies outputs into a workspace.

## Verify

```
pnpm vitest run packages/document/office-kit/tests/queue.spec.ts
pnpm vitest run packages/document/office-kit/tests
pnpm run typecheck
```

`vendor/dsh-harness/packages/document/office-kit/tests/` covers admission and cancellation (`vendor/dsh-harness/packages/document/office-kit/tests/queue.spec.ts`), the store (`vendor/dsh-harness/packages/document/office-kit/tests/outputs.spec.ts`), the Remote surface (`vendor/dsh-harness/packages/document/office-kit/tests/remote.spec.ts`), Kit loading (`vendor/dsh-harness/packages/document/office-kit/tests/engine-package.spec.ts`, `vendor/dsh-harness/packages/document/office-kit/tests/kit-lookup.spec.ts`), and output validation (`vendor/dsh-harness/packages/document/office-kit/tests/output.spec.ts`). Quote-level checks: `sed -n '157p' vendor/dsh-harness/packages/document/office-kit/src/queue.ts` per row site.

## Nested package roots

None — this directory is a leaf; `src/` has no subdirectories and no deeper unit owns an entry point. The engine it drives lives outside this tree, in the published `@deepseek-ai/libreoffice-kit` package, and its own branches are not mapped here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/document/office-kit`
<!-- study:end -->
