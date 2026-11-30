# @deepseek-ai/dsh-util-file-drag

<!-- study:begin -->
## Scope

A stateless library that gives Web and Desktop one answer to "what filename does this export get?", plus the type declarations for native file preparation. Its exported surface is one pure resolver (`resolveDragFileName`) and a browser transfer token string; everything else is erased types. The resolver never inspects file content, never rejects a supplied name, and always returns a non-empty string — so a caller can name an export from an untrusted name and MIME pair without a failure path. The `DesktopFileDrag` interface is the wire contract between the renderer and the Desktop main process; this package implements none of it.

Callers today: `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:99`, `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:12`, `vendor/dsh-harness/apps/desktop/src/file-drag-files.ts:38` and `vendor/dsh-harness/apps/desktop/src/file-actions.ts:56`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `resolveDragFileName` | `import { resolveDragFileName } from '@deepseek-ai/dsh-util-file-drag'`; `resolveDragFileName({ name, mediaType, outputExtension })` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:49` |
| exported const `FILE_DRAG_TOKEN_TYPE` | `dataTransfer.setData(FILE_DRAG_TOKEN_TYPE, '')` / compare `dataTransfer.types` entry | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:6` |
| exported interface `DesktopFileDrag` (type-only) | `prepare(source, requestId)` / `cancel(requestId)` / `start(handle)` / `release(handle)` on the Desktop bridge | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:28` |
| exported types `DragFileName`, `DesktopFileSource`, `FileDragHandle`, `FileDragRequestId` (type-only) | type positions only; no runtime object | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:15` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | reserved characters replaced | every `<>:"/\|?*` byte and every control char in the supplied name becomes `_`; the returned name is a single path component | `name.replace(/[<>:"/\\\|?*\x00-\x1f]/gu, '_')` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:51` | `{ name: '../../report.pdf', mediaType: 'application/pdf' }` → `_.._report.pdf` | runs before dot/space trimming and before suffix detection, so separators cannot survive into the returned name |
| `B02` | absent name | base name becomes `file`; a MIME-derived suffix is still applied | `const { name = 'file', mediaType, outputExtension } = request` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:50` | `{ mediaType: 'application/pdf' }` → `file.pdf` | destructuring default; an absent `name` with a known MIME still yields `file.<ext>` |
| `B03` | name trims to nothing | base name becomes `file` after leading/trailing dots and spaces are stripped | `.replace(/^[. ]+\|[. ]+$/gu, '') \|\| 'file'` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:51` | `{ name: '  .. ', mediaType: '' }` → `file` | same replace strips `[. ]` from every name, including `..` and a trailing space |
| `B04` | explicit extension wins | returned name ends with the caller's `outputExtension`, leading dot optional, other characters dropped | `const extension = explicit \|\| (suffix === '' \|\| (preferred !== null && !compatible) ? preferred : suffix)` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:58` | `{ name: 'report.pdf', mediaType: 'application/pdf', outputExtension: '.bin' }` → `report.bin` | precedence: wins over `B05`, `B06` and `B07`; scrubbed at `:56` (`replace(/[^a-z\d_-]/giu, '')`), and an empty result falls through |
| `B05` | missing suffix filled from MIME | a name with no dot gains the extension the declared MIME prefers | `suffix === ''` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:58` | `{ name: '报告', mediaType: 'application/pdf' }` → `报告.pdf` | requires `mime.getExtension(declared)` to be non-null (`:55`); an unknown MIME leaves the name bare |
| `B06` | conflicting suffix replaced | a supplied suffix that the declared MIME does not list is replaced by the MIME's preferred extension | `preferred !== null && !compatible` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:58` | `{ name: 'report.png', mediaType: 'application/pdf' }` → `report.pdf` | `compatible` is computed at `:57`; when `preferred === null` (unknown MIME) the supplied suffix survives |
| `B07` | compatible suffix preserved | the caller's suffix survives verbatim, including case | `mime.getAllExtensions(declared)?.has(suffix.toLowerCase()) === true` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:57` | `{ name: 'photo.JPEG', mediaType: 'IMAGE/JPEG; charset=utf-8' }` → `photo.JPEG` | the comparison lowercases both sides but the return keeps the original case; `mediaType` is normalized at `:54` (parameters stripped, lowercased) |
| `B08` | Windows device name | the base name is prefixed with `_`, so the export is not a reserved device | `/^(con\|prn\|aux\|nul\|com[1-9¹²³]\|lpt[1-9¹²³])(?:\.\|$)/iu` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:60` | `{ name: 'CON.pdf', mediaType: 'application/pdf' }` → `_CON.pdf` | applied after the suffix is chosen, so the test runs against `CON.pdf`; case-insensitive, extension survives |
| `B09` | suffix byte cap | the final dot-suffix is at most 32 UTF-8 bytes; beyond that it is cut character-wise | `const extensionTail = truncate(tail, 32)` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:74` | `{ name: 'x.' + 'e'.repeat(40), mediaType: '' }` → `x.` + 31 `e` | `truncate` stops before a character whose UTF-8 length would exceed the budget (`:66`-`:68`) |
| `B10` | 255-byte name cap | the whole returned name is at most 255 UTF-8 bytes, count in bytes, whole characters only, suffix kept | `255 - encoder.encode(extensionTail).length` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:75` | `${'a'.repeat(500)}.pdf` with `application/pdf` → 251 `a` + `.pdf` | the suffix budget is subtracted first (`:74` before `:75`), so truncation can never eat the extension; `TextEncoder` at `:63` keeps surrogate pairs intact (`vendor/dsh-harness/packages/util/file-drag/tests/names.spec.ts:30`) |
| `B11` | no MIME-derived suffix (default) | the sanitized name is returned unchanged apart from caps — no dot is added and no suffix is replaced | `if (extension)` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:59` | `{ name: 'custom.asset', mediaType: 'application/x-custom' }` → `custom.asset` | default: reached when `explicit` is empty, the suffix is non-empty, `preferred` is null, and `compatible` is false |
| `B12` | preparation needs a byte copy | `prepare` resolves `undefined` instead of a handle, so the caller must re-`prepare` with `kind: 'bytes'` | `Promise<FileDragHandle \| undefined>` | `vendor/dsh-harness/packages/util/file-drag/src/index.ts:34` | `prepare({ kind: 'resource', address }, requestId)` for a resource the Host will not authorize | declared only — no implementation in this package; the rule is stated at `:32`-`:33` and implemented by `vendor/dsh-harness/apps/desktop/src/file-drag.ts` |

Excluded, because the caller cannot tell them apart from the rows above: the `dot`/`suffix` split (`:52`-`:53`) is the input to `B05`-`B07`; the `outputExtension` scrub (`:56`) only decides whether `B04` fires; the `truncate` loop's `break` (`:68`) is `B09`/`B10` internals; `mime.getAllExtensions(declared)?.` (`:57`) turning undefined into `compatible === false` is folded into `B06`/`B07`; the suffix-join assignment inside `if (extension)` (`:59`) is the observable of `B04`-`B07` and has no separate outcome. `cancel`/`start`/`release` (`:36`-`:40`) are declarations with no local predicate.

## Selection paths

```mermaid
flowchart TD
  E1(["resolveDragFileName(request): string<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:49"])
  E2(["DesktopFileDrag.prepare(source, requestId)<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:34"])
  D0{"const { name = 'file', mediaType, outputExtension } = request<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:50"}
  D1{".replace(/^[. ]+\|[. ]+$/gu, '') \|\| 'file'<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:51"}
  D2["name.replace(/[<>:&quot;/\\|?*\x00-\x1f]/gu, '_')<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:51"]
  D3{"const extension = explicit \|\| (suffix === '' \|\| (preferred !== null && !compatible) ? preferred : suffix)<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:58"}
  D4{"suffix === ''<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:58"}
  D5{"preferred !== null && !compatible<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:58"}
  D6{"mime.getAllExtensions(declared)?.has(suffix.toLowerCase()) === true<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:57"}
  D7{"if (extension)<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:59"}
  D8{"const extensionTail = truncate(tail, 32)<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:74"}
  D9{"255 - encoder.encode(extensionTail).length<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:75"}
  D10{"/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\\.|$)/iu<br/>vendor/dsh-harness/packages/util/file-drag/src/index.ts:60"}
  B01["B01 reserved characters replaced"]
  B02["B02 absent name"]
  B03["B03 name trims to nothing"]
  B04["B04 explicit extension wins"]
  B05["B05 missing suffix filled from MIME"]
  B06["B06 conflicting suffix replaced"]
  B07["B07 compatible suffix preserved"]
  B08["B08 Windows device name"]
  B09["B09 suffix byte cap"]
  B10["B10 255-byte name cap"]
  B11["B11 no MIME-derived suffix (default)"]
  B12["B12 preparation needs a byte copy"]
  E1 --> D0
  D0 -- "absent" --> B02
  D0 -- "present" --> D1
  D1 -- "empty" --> B03
  D1 -- "non-empty" --> D2
  D2 -- "match" --> B01
  D2 -- "no match" --> D3
  D3 -- "non-empty" --> B04
  D3 -- "empty" --> D4
  D4 -- "true" --> B05
  D4 -- "false" --> D5
  D5 -- "true" --> B06
  D5 -- "false" --> D6
  D6 -- "true" --> B07
  D6 -- "false" --> D7
  D7 -- "false" --> B11
  D7 -- "true" --> D10
  D10 -- "match" --> B08
  D10 -- "no match" --> D8
  D8 -- "suffix longer than 32 bytes" --> B09
  D9 -- "name longer than 255 bytes" --> B10
  D8 --> D9
  D9 --> B11
  E2 --> B12
```

`B01`, `B02`, `B05`-`B10` are stacked transformations rather than alternative endings: their graph leaves state one assertion each, and every sanitized name passes `B01`,`B08`, then the two caps.

## Invariants and traps

- The return value is never empty, but the two fallbacks cover different inputs: the destructuring default (`vendor/dsh-harness/packages/util/file-drag/src/index.ts:50`) covers an absent `name`, and the `|| 'file'` after trimming (`:51`) covers a name that trims to `''`. Dropping the first makes `{ mediaType: 'application/pdf' }` throw on `undefined.replace`; dropping the second returns `''` for `{ name: '  .. ', mediaType: '' }` (`vendor/dsh-harness/packages/util/file-drag/tests/names.spec.ts:14`).
- Extension precedence is `explicit` > MIME preferred > supplied suffix, fixed by one ternary (`vendor/dsh-harness/packages/util/file-drag/src/index.ts:58`). Reordering it, or computing `compatible` after the choice, renames files that callers already exported.
- `mediaType` must be normalized (parameters cut, trimmed, lowercased) before either `mime` call (`:54`); `mime.getExtension('IMAGE/JPEG; charset=utf-8')` would not resolve, and the name would fall to `B11`.
- The byte cap is bytes, not code units: `TextEncoder` (`:63`) drives both truncations, so an edit that swaps in `String.prototype.slice` can split a surrogate pair and still pass a `length <= 255` check. The tests assert `isWellFormed()` (`vendor/dsh-harness/packages/util/file-drag/tests/names.spec.ts:30`).
- The suffix is truncated first and its byte length is subtracted from the 255 budget (`:74`, `:75`); making the base cap unconditional would drop the extension on long names.
- Path sanitization happens before trimming (`:51`), which is why `../../report.pdf` becomes `_.._report.pdf` and is not rejected: the resolver has no failure return, so callers must not expect a throw for hostile input.
- No renderer filesystem path crosses `DesktopFileDrag` (`vendor/dsh-harness/packages/util/file-drag/src/index.ts:27`); a `resource` source carries an opaque `address` that Desktop validates. This package enforces nothing there — not enforced.
- No module-level state, cache or singleton: the package is safe to inline into a client bundle, so `FILE_DRAG_TOKEN_TYPE` must stay a plain string literal (`:6`) that both sides compare by value, not a symbol or registry key.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/util/file-drag/tests/names.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Native delivery lives in `vendor/dsh-harness/apps/desktop/` and browser preparation in `vendor/dsh-harness/packages/client/ui-file-drag/`, both outside this unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e925731 HEAD -- vendor/dsh-harness/packages/util/file-drag`
<!-- study:end -->
