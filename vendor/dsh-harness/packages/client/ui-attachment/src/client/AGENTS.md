# @deepseek-ai/dsh-client-ui-attachment — `src/client`

<!-- study:begin -->
## Scope

`src/client/` is the browser half of `@deepseek-ai/dsh-client-ui-attachment`: every decision its mounted entries make after the parent's `./client` `apply` has registered them. It renders the composer rail's items (a per-draft dispatch between a file card and an image tile, the uploading image's progress track, the clickable thumbnail that opens the document-level `ImageLightbox`, the unnamed-file label fallbacks), the shared image gallery (one `conversation.images.content` Factory component plus the thin adapter that fills the four image slots and forwards only the layout hints the owner supplied), the document drop intake that resolves a drag into `onAddFiles(files, directories)`, and the label resolution that feeds the drop overlay's limits line. It owns no Session state, no upload transport and no attachment bytes: drafts, upload records and every string arrive through the slot owner props or the `conversation` locale namespace. The parent `AGENTS.md` owns the host half, the `./client` load gate and the registration list (slot names, priorities, inject faces), so this file starts where those hand control over and does not restate them.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Composer rail component | `conversation.input.attachments` renders `<ComposerAttachments …/>` with the slot owner props and the injected `readFileDrag` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:34` |
| Document drop listeners | the composer's effect calls `installDocumentDropEvents(canAcceptDrop, onAddFiles, dragDepth, setDragActive, readFileDrag)`; the returned function is the cleanup | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:32` (called at `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:46`) |
| Gallery Factory component | `conversation.images.content` renders `<MessageImagesContent …/>` with the Factory props and inject face | `vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:15` |
| Image-slot adapter | `conversation.chat.message.images`, `conversation.chat.user.images`, `conversation.trajectory.images` and `tool.call.images` render `<MessageImages …/>`, which calls `renderFactorySlot('conversation.images.content', …)` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:28` |
| Label factories | `dropOverlayLabels` / `fileCardLabels` / `attachmentRailLabels` / `messageImageLabels` / `lightboxLabels`, called during render by the composer and the gallery components | `vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:40` |

Default paths: the rail's empty-draft default (nothing rendered) and the image slots' empty-gallery default are the parent's B03 and B13, so this file starts below those gates. Within a rendered rail the default is `B01` (upload absent or ready → the clickable thumbnail), within the drop scan `B05` (no entry API → no directory named), within the gallery adapter `B07` (no hint forwarded), and within the overlay labels the true arm of `B08` (title only). The gallery Factory's label default (`labels ?? messageImageLabels(t)`) and the gallery variant are the parent's invariant and B12.

## Branches

Ids are local to this file and stable across re-runs; the parent's rows keep their ids in `vendor/dsh-harness/packages/client/ui-attachment/AGENTS.md`, so `parent B0x` anywhere in this file names a row in that file, never a row here. `site` is project-root-relative. A row whose arm is not `true`/`false` says which arm it is. Pipes inside a quoted predicate are escaped as `\|`. "Default" means the arm reached when the row's predicate and every earlier guard on the same path do not take their other arm.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | clickable image thumbnail (**default**) | an image tile with no upload record, a `ready` upload or an in-flight upload is one button showing `previewUrl`; clicking it mounts `ImageLightbox` over the composer; `aria-busy` is `true` only in flight | `upload?.status === 'error'` — false arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:110` | `uploads[id] = { status: 'ready', … }` → the tile has `title="查看原图"` and `aria-busy="false"`, and a click opens the preview dialog (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:251`, `:196`) | default of the rendered rail; the refusal and failure tiles that replace this button are parent B10/B11; uploading keeps this button and adds `B02`; `preview` is composer-local state (`:37`), and the lightbox renders while `preview !== null` (`:159`) |
| `B02` | uploading image progress | the tile also renders a full-width track under the thumbnail; the bar is filled to `loaded / total` when `total` is positive and empty otherwise | `upload?.status === 'uploading'` — true arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:135` | `{ status: 'uploading', loaded: 1, total: 2 }` → `[style="width: 50%;"]` (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:250`); `{ status: 'uploading', loaded: 3 }` → a track with no width (`:243`) | determinate only when `upload.total === undefined \|\| upload.total <= 0` is false (`:139`); the fill is clamped by `Math.min(1, upload.loaded / upload.total)` (`:141`); the tile itself is `B01`'s button, and its `aria-busy` reads the same predicate at `:129` |
| `B03` | file attachment dispatch | a `kind: 'file'` draft renders a `FileCard` — name, byte size, upload state, remove, retry — in the rail instead of an image tile | `attachment.kind === 'file'` — true arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:69` | a `middle.pdf` draft between two image drafts keeps its place in pick order (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:207`) | the card's own state and control decisions are parent B09; the false arm is the image tile (`B01`/`B02`, and parent B10/B11); rail order is the owner's `attachments` order, mapped 1:1 (`:49`-`52`) |
| `B04` | dropped directory is named | the second argument of `onAddFiles` carries the dropped `File` whose item entry reports `isDirectory`, so the owner can refuse or expand a folder; the file list still contains it | `item.webkitGetAsEntry()?.isDirectory !== true` — false arm (true is `continue`) | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:17` | drop a `project` folder and `notes.md` → `onAddFiles([project, notes], new Set([project]))` (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:135`) | a directory's `File` is indistinguishable from an empty file, so the entry API is the only source (`:5`-`9`); pairing is positional — `const file = files[fileIndex++]` (`:15`) — and a missing file is skipped (`:18`); items whose `kind !== 'file'` do not consume an index (`:14`) |
| `B05` | no entry API reports no directory | the drop still adds its files, but nothing is flagged as a directory | `typeof item.webkitGetAsEntry !== 'function'` — true arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:16` | an item list whose entries have no `webkitGetAsEntry` (jsdom, or a browser without it) → `onAddFiles([note], new Set())` (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:137`-`145`) | an entry answering `null` reaches the same outcome through `?.isDirectory !== true` (`:17`); the module comment states browsers without the API report no directories (`:6`) |
| `B06` | unnamed attachment label | a `File` with an empty name shows the localized placeholder instead of a blank: `file.label` as a card name, `image.pending` on a tile and in its retry/remove names, `image.original` as the lightbox alt | `attachment.file.name \|\| t('file.label')` — falsy arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:73` | `new File([…], '')` as a pasted image → alt `待发送图片` and lightbox alt `原图` (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:225`-`231`) | the image arm resolves the fallback once at `:91`, and the lightbox repeats it at `:162`; cross: `dsh-client-ui-conversation` owns the `conversation` dictionary (`file.label`, `image.pending`, `image.original`) |
| `B07` | only supplied layout hints are forwarded | the adapter passes `compact` / `thumbnail` to the Factory only when the owner supplied them, so a replacement Factory sees the key absent rather than `false`; with neither supplied the official Factory applies its own `false` defaults | `compact === undefined` — true arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:31` | `conversation.chat.user.images` always supplies a `compact` hint and never a `thumbnail`: `compact: compactImages` (`vendor/dsh-harness/packages/client/ui-chat/src/client/chat/UserContent.tsx:29`) where `const compactImages = attachments.length > 1` (`:18`) — a one-attachment user message arrives `compact: false` and takes the single variant, two or more (a file card counts) arrive `compact: true` and take the tile variant | `thumbnail` repeats the decision at `:32`; the Factory's defaults are `compact = false, thumbnail = false` (`:15`); the variant choice after that is parent B12 (`vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:174`) |
| `B08` | limits line only with limits | the accepting overlay carries a second line naming count and size limits; without `dropLimits` it is title-only | `limits === undefined` — false arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:48` | `dropLimits: { count: 20, size: '5MB' }` during a file drag → the status text holds the title and `图片限制：最多 20 张，每张 5MB` (`vendor/dsh-harness/packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx:97`, `:110`-`111`) | the blocked variant returns before this line (`:45`); the overlay's render gate is `!disabled && labels.desc !== undefined` (`vendor/dsh-harness/packages/client/ui-attachment/src/DropOverlay.tsx:35`, outside this unit); cross: `dsh-client-ui-conversation` owns `attachment.dropDesc`/`attachment.dropTitle` |

Excluded because the caller cannot tell the arms apart or the parent already owns them: the drop-accept gate and its cursor (`drop-events.ts:61`, `:76`) and the drag counter's reset paths (`:47`, `:65`, `:66`, `:69`, `:86`) — parent B04, B08 and its invariants; the non-file and token/composer-card filters (`:41`, `:43`, `:55`) — parent B06/B07; the retained-file fallback (`:77`, `:78`) and the empty-list guard (`files.length > 0`, `:79`) — parent invariant; the refusal computation, the failure arms and the preview-close sync (`ComposerAttachments.tsx:42`, `:92`, `:110` true arm, `:159`) — parent B10/B11/B15; the module-scoped CSS import (`:16`) and each label factory's unconditional body.

## Selection paths

One graph: the four entry points and the decisions below them. The parent's graph owns the registration and load-gate edges that lead into these nodes.

```mermaid
flowchart TD
  COMPOSER(["conversation.input.attachments → ComposerAttachments<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:34"])
  DROP(["installDocumentDropEvents<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:32"])
  LABELS(["dropOverlayLabels<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:40"])
  ADAPTER(["MessageImages → conversation.images.content<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:29"])
  COMPOSER --> KIND{"attachment.kind === 'file'<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:69"}
  KIND -->|"true"| B03["B03 file attachment renders a FileCard"]
  KIND -->|"false"| FAILED{"upload?.status === 'error'<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:110"}
  FAILED -->|"true"| PARENT_FAIL["parent rows: refusal and retry tiles"]
  FAILED -->|"false"| BUSY{"upload?.status === 'uploading'<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:135"}
  BUSY -->|"true"| B02["B02 uploading image shows a progress track"]
  BUSY -->|"false"| B01["B01 clickable thumbnail opens the original preview"]
  COMPOSER --> NAMED{"attachment.file.name || t('file.label')<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:73"}
  NAMED -->|"falsy"| B06["B06 unnamed attachment gets the placeholder label"]
  NAMED -->|"truthy"| NAMED_OK["the File's own name"]
  DROP --> SCAN(["droppedDirectories(dataTransfer, files)<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:79"])
  SCAN --> NO_API{"typeof item.webkitGetAsEntry !== 'function'<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:16"}
  NO_API -->|"true"| B05["B05 no entry API: no directory is named"]
  NO_API -->|"false"| IS_DIR{"item.webkitGetAsEntry()?.isDirectory !== true<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:17"}
  IS_DIR -->|"false"| B04["B04 dropped directory named in the onAddFiles set"]
  IS_DIR -->|"true"| NOT_DIR["not a directory: skipped"]
  LABELS --> ACCEPTING{"!accepting<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:45"}
  ACCEPTING -->|"true"| BLOCKED["parent rows: blocked overlay labels"]
  ACCEPTING -->|"false"| LIMITS{"limits === undefined<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:48"}
  LIMITS -->|"false"| B08["B08 limits line names count and size"]
  LIMITS -->|"true"| TITLE_ONLY["title only"]
  ADAPTER --> HINT{"compact === undefined<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:31"}
  HINT -->|"true"| B07["B07 only supplied layout hints are forwarded"]
  HINT -->|"false"| FORWARDED["compact forwarded"]
```

Reading the graph: `B03` and the refusal/failure tiles are mutually exclusive per draft; the uploading case renders `B01`'s button plus `B02`'s track; `B06` is orthogonal to the kind dispatch because both the card name and the image name carry a fallback; in the drop scan the entry-API check runs per item before the directory check, so one drop can hit `B05` for one item and `B04` for the next.

## Invariants and traps

- **A draft's rail identity is `attachment.id`, and that becomes the React key.** `id: attachment.id` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:50`) feeds `key={item.id}` (`vendor/dsh-harness/packages/client/ui-attachment/src/AttachmentRail.tsx:156`); duplicate draft ids collide on that key, so one draft's tile and its `onRemoveAttachment`/`onRetryFile` closures can be replaced or dropped. Uniqueness is the owner's contract and is not re-checked here — not enforced.
- **The composer preview freezes the attachment object at click time.** `setPreview(attachment)` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:130`) stores the object, the sync effect compares only `preview.id` (`:42`), and the lightbox src is `preview.previewUrl` (`:161`); an owner that republishes the same id with a new `previewUrl` keeps the stale URL until the preview closes, and the preview never goes through the image-slot loader.
- **Directory detection only sees the files about to be added.** `onAddFiles(files, droppedDirectories(dataTransfer, files))` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:79`) passes the resolved list, and the pairing with `dataTransfer.items` is positional (`:15`); passing `dataTransfer.files` instead, or counting non-file items in the index, mis-pairs or invents directories — not enforced by types.
- **An unnamed file's card title falls back; its remove/retry labels do not.** `name={attachment.file.name \|\| t('file.label')}` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:73`) feeds the card, while `labels={fileCardLabels(t, attachment.file.name)}` (`:81`) interpolates the raw name, so an empty name yields a placeholder title beside a remove label with an empty interpolation (`vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:61`). The image arm avoids this by resolving `name` once (`:91`).
- **The docked props are a hand-maintained `Pick`.** `ComposerAttachmentsInput` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:29`-`31`) and `MessageImagesProps` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:8`) enumerate the owner props, so a new owner prop reaches neither component until it is listed here — not enforced.

## Verify

Read-only checks; nothing here installs, builds or formats.

```
cd vendor/dsh-harness
sed -n '69p;110p;135p' packages/client/ui-attachment/src/client/ComposerAttachments.tsx
sed -n '16,18p;79p' packages/client/ui-attachment/src/client/drop-events.ts
pnpm vitest run packages/client/ui-attachment/tests/plugin.client.spec.ts \
                packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx \
                packages/client/ui-attachment/tests/image-slot-isolation.client.spec.tsx
```

The package's other specs (`attachment-rail`, `message-image`, `drop-overlay`) exercise `src/` components this directory renders but does not own; `pnpm run test:gui` runs the whole client suite.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its six files (`index.ts`, `ComposerAttachments.tsx`, `ComposerAttachments.module.css`, `drop-events.ts`, `labels.ts`, `MessageImages.tsx`) carry no manifest, and the nearest package root above (`vendor/dsh-harness/packages/client/ui-attachment`) reaches them only through its `./client` export, which is the parent's entry.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-attachment/src/client`
<!-- study:end -->
