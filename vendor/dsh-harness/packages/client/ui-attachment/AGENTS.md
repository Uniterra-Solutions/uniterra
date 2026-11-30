# @deepseek-ai/dsh-client-ui-attachment

<!-- study:begin -->
## Scope

This package is every pixel the conversation UI shows about attachments, and nothing else: it owns no Session
state, no upload transport, and no attachment bytes. A consuming plugin mounts it and gets five slot entries
filled from data the slot owners already hold — the composer's draft rail (one ordered row of image thumbnails
and generic-file cards, upload progress, retry, removal), the full-viewport drop invitation that appears while
an external file drag is over the page, and one shared image gallery that fills the Chat, Trajectory and
tool-result image positions and renders a lone image large, several as 64px tiles, or contained list thumbnails
(the last only where the owner supplies the `thumbnail` hint, which only the Trajectory attachment list does,
`vendor/dsh-harness/packages/client/ui-trajectory/src/client/TrajectoryTable.tsx:1284`; verified by round 2:
`vendor/dsh-harness/packages/client/ui-attachment/src/client/AGENTS.md`) — plus the document-level `ImageLightbox`
behind a click. The user can tell which way every branch went: a card shows a spinner, an
extension and byte size, or a retry control; a thumbnail explains a Host refusal or offers retry; a rail arrow or
a drop overlay is present or absent; the drop either adds attachments or does nothing. Strings come from the
`conversation` locale namespace, and a Factory replacement may pass its own complete label set.

The package ships two faces: the root export is a deliberate no-op host half, and the `./client` export is the
browser plugin that does all registration (`vendor/dsh-harness/packages/client/ui-attachment/src/index.ts:4`,
`vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:23`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Root plugin `apply` (host half) | `ctx.plugin({ apply })` from `@deepseek-ai/dsh-client-ui-attachment`; registers nothing | `vendor/dsh-harness/packages/client/ui-attachment/src/index.ts:4` |
| Client plugin `apply` (export `./client`) | `ctx.plugin({ inject: ['slots', 'fileDrag'], apply })` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:23` |
| Gallery Factory `conversation.images.content` | `ctx.slots.registerFactory({ name: 'conversation.images.content', scope: 'root', locale: 'conversation' }, MessageImagesContent)` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:24` |
| Composer rail slot | `conversation.input.attachments` (single, session-maybe) | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:30` |
| Assistant message image slot | `conversation.chat.message.images`, `priority: 100` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:35` |
| User message image slot | `conversation.chat.user.images`, `priority: 100` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:38` |
| Trajectory image slot | `conversation.trajectory.images`, `priority: 100` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:41` |
| Tool-result image slot | `tool.call.images`, `priority: 100` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:44` |
| User gesture: file drop | document `dragenter` / `dragover` / `dragleave` / `drop` + window `dragend`, installed by the mounted composer | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:82` |
| User gesture: original-image open | click a loaded gallery thumbnail → `ImageLightbox`; click a composer thumbnail → `ImageLightbox` | `vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:155` (gallery); `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:159` (composer, opened by `setPreview` at `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:130`) — verified by round 2: `vendor/dsh-harness/packages/client/ui-attachment/src/client/AGENTS.md` |

The export map's other faces are not entry points with branches: `./src/*` re-exports raw sources, `./locale/*.json`
ships the package's own `meta` strings, and `./package.json` is metadata.

## Branches

Table-wide conventions: `site` is the project-root-relative path of the predicate line; a row whose arm is not a
`yes` says which arm it is in the trigger cell; pipes inside a quoted predicate are escaped as `\|`. "Default"
means the arm reached when the row's predicate (and every earlier guard on the same path) does not take its
reject arm. Branch ids are stable across re-runs.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host half is empty (**default**) | importing the package root adds no service, slot, command, event or shortcut; only `./client` renders anything | `export function apply(): void {}` — the entire body, no arm | `vendor/dsh-harness/packages/client/ui-attachment/src/index.ts:4` | `ctx.plugin({ apply })` from the package root in a host composition | default and only path of the root entry; the client half registers the React slot entries (`vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:23`) |
| `B02` | client load gate (**default**) | with both services present the plugin registers six entries — one gallery Factory and five slots; without `slots`/`fileDrag` it never applies, so rail, gallery, overlay and lightbox are all absent | `export const inject = ['slots', 'fileDrag']` — declaration Cordis reads before `apply` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:17` | standard Web client build: `ctx.plugin({ inject: [...inject], apply })` (`vendor/dsh-harness/packages/client/ui-attachment/tests/plugin.client.spec.ts:41`) registers the Factory at `:24`, the rail at `:30`, and four image slots at `:35`, `:38`, `:41`, `:44` | default path of the client entry: both services are always provided by the renderer and `ui-file-drag`, and the registrations inside `apply` are unconditional — teardown is by plugin fiber, not by predicate. cross: the slot declarations belong to `dsh-client-ui-conversation`, `-ui-chat`, `-ui-tool`, `-ui-trajectory` |
| `B03` | empty draft hides the rail | no rail wrapper, arrows or cards in the DOM; the composer looks exactly as if this plugin were absent | `railItems.length > 0` — false arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:62` | new conversation with `attachments: []` | the default path of the composer entry; the overlay (`:56`) and the original-image preview (`:159`) are sibling arms of the same fragment, so an empty draft can still show either |
| `B04` | drop overlay during an external drag | full-viewport portal appears (illustration, title, optional limits line) as soon as a file drag enters the page | `dragActive` — true arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:56` | drag `report.pdf` from Finder over the window | only `setDragActive(true)` sets it, and only when `!dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE)` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:55`); drop, `dragend` or leaving the viewport resets it (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:47`) |
| `B05` | overlay in its blocked variant | greyed illustration, `attachment.dropBlocked` title, and the limits line is dropped — the overlay says why it is unavailable instead of inviting | `!canAcceptDrop` — yes arm of the `disabled` prop | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:58` | composer at its attachment limit, or mid-send, while a file is dragged over the page | the labels branch on the same flag: `if (!accepting) return { title: t('attachment.dropBlocked') }` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:45`); the desc is gated by `!disabled && labels.desc !== undefined` (`vendor/dsh-harness/packages/client/ui-attachment/src/DropOverlay.tsx:35`) and the blocked illustration by `disabled ? <UploadDisabledIllustration /> : <UploadIllustration />` (`vendor/dsh-harness/packages/client/ui-attachment/src/DropOverlay.tsx:32`) |
| `B06` | non-file drag is ignored | nothing is prevented, no overlay appears, and the browser keeps its own behaviour (a dropped text selection is not attached) | `if (dataTransfer === null \|\| (!dataTransfer.types.includes('Files') && !dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE))) return null` — yes arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:41` | drag a text selection or a browser tab over the page | same arm covers an event with no `dataTransfer`; `'Files'` and `FILE_DRAG_TOKEN_TYPE` are the only accepted types (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:2`) |
| `B07` | in-app image drag raises no overlay | dragging a loaded message image keeps the counter moving but the full-page invitation never appears; the gesture stays usable only over `[data-composer-card]` | `if (!dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE)) setDragActive(true)` — false arm (token present) | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:55` | drag a loaded message image toward the composer | the token is also gated to a composer card: `event.target.closest('[data-composer-card]') === null` returns `null` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:43`), so a drag that leaves the composer attaches nothing; cross: `dsh-client-ui-file-drag` owns `FILE_DRAG_TOKEN_TYPE` and the retained bytes |
| `B08` | blocked drop attaches nothing | the drop is consumed and the overlay cleared, but `onAddFiles` is never called: the draft does not change | `if (canAcceptDrop) {` — no arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:76` | release a file while the composer refuses drops | the cursor already said so: `dataTransfer.dropEffect = canAcceptDrop ? 'copy' : 'none'` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:61`); the guard is re-checked at drop so a stale `copy` cannot attach |
| `B09` | pending-file card state | one card shows a spinner + `file.uploading` and a byte-progress bar, the file's uppercase extension (≤8 chars) + byte size once ready, or the failed line + a retry body | `upload === undefined \|\| upload.status === 'uploading' ? 'uploading' : upload.status === 'ready' ? 'ready' : 'error'` — arms: `'uploading'` (absent or in flight), `'ready'`, `'error'` | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:75` | add `report.pdf` → spinner card; after the owner reports `{status:'ready'}` → `PDF 1.4 MB`; after `{status:'error'}` → `file.uploadFailed` + retry | progress is determinate only when `upload.total !== undefined && upload.total > 0` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:78`) and the width is clamped to 100%; the error arm turns the whole body into a retry button (`vendor/dsh-harness/packages/client/ui-attachment/src/FileCard.tsx:39`). cross: `dsh-client-ui-conversation` owns `uploads` and its statuses |
| `B10` | Host-refused image explains itself | the thumbnail becomes a warning-glyph button whose accessible name *is* the refusal sentence; a tooltip is pinned by click as well as hover, retry is absent, removal stays | `upload?.status === 'error' && upload.reason !== undefined` — true arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:92` | the Host refuses a 3000×3000 PNG with `reason: 'IMAGE_DIMENSION_TOO_LARGE'` | the sentence comes from the owner-injected `uploadFailureText(upload.reason)` (`:93`); the tooltip passes `openOnClick` so a tap or click also pins it (`:99`) and the remove control renders regardless (`:145`). cross: `dsh-client-ui-conversation` owns `uploadFailureText` and the reason set |
| `B11` | failed image upload becomes retry | the thumbnail itself is a refresh-glyph button labelled `file.retry`; clicking re-queues the upload, removal stays available | `upload?.status === 'error'` — true arm, after `B10` is false | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:110` | a network failure with no `reason` on the upload record | precedence: `B10` wins over `B11` — a refusal is never retryable. The click calls `onRetryFile(attachment.id)` (`:117`) |
| `B12` | gallery variant (**default**) | one image with no other attachment renders at 240px on its long edge; two or more (or `compact`) render as fixed 64px tiles; trajectory requests contained `thumbnail` boxes | `thumbnail ? 'thumbnail' : compact \|\| images.length > 1 ? 'tile' : 'single'` — arms: `'single'` is the default (no `thumbnail`, no `compact`, one image) | `vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:174` | a user message with one 800×600 image → 240×180 button; the same message with a file card beside it → 64px tile; `conversation.trajectory.images` → contained box | `singleFit` clamps the rendered ratio to `[0.25, 4]`, never upscales past the natural size, and anchors the crop (`vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:40`, `:42`, `:46`); a preview with no probed dimensions sizes as a 240px square crop (`:96`) |
| `B13` | empty gallery renders nothing | the slot contributes no wrapper and no spacing — an image-less message is indistinguishable from one whose owner never declared images | `if (images.length === 0) return null` — yes arm | `vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:173` | a text-only user message, or a tool result whose image list is empty | default path for all four image slots when the owner passes `images: []`; all four resolve to this one component through the Factory (`vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:29`) |
| `B14` | image load failure offers retry | the frame is replaced by a retry control — icon only for `thumbnail`, the `loadFailed` sentence otherwise; clicking re-arms the same load effect | `if (error) return (` — yes arm | `vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:119` | the authorized URL expires (403) after the message is on screen | `onClick={request}` (`:126`) bumps `attempt` (`:88`), which is a dependency of the load effect (`:110`), so a retry re-runs the identical guarded load; a settled load after unmount is ignored (`:108`) |
| `B15` | original preview closes with its attachment | an open lightbox unmounts when the draft attachment it previews is removed, instead of showing a dead `previewUrl` | `if (preview !== null && !attachments.some(attachment => attachment.id === preview.id)) setPreview(null)` — yes arm | `vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:42` | with the original preview open, click the rail's ✕ on that image | the lightbox itself renders only while `preview !== null` (`:159`) and is opened by `onClick={() => { setPreview(attachment) }}` (`:130`); `preview` is composer-local state, never slot data |

Excluded because no caller can tell which arm ran: the `v8 ignore next` ref guards (`AttachmentRail.tsx:70`,
`:81`, `:89`, `:131`), `dragDepth`'s `Math.max(0, dragDepth.current - 1)` floor (`drop-events.ts:65`), the module-scoped CSS imports,
and the defensive `typeof ResizeObserver !== 'undefined'` (`AttachmentRail.tsx:95`) which is a test-lane parity
check rather than a product branch. The rail's own controls (edge arrows, paging, wheel translation,
reduced-motion choice) are behavioural but were cut by the row cap; they are pinned in Invariants below.

## Selection paths

Two graphs: the composer surface (rail, drop intake, overlay, original preview) and the image surface (gallery,
variant, load/retry). Both start at an entry point in the table above.

```mermaid
flowchart TD
  HOST["export function apply(): void {}<br/>vendor/dsh-harness/packages/client/ui-attachment/src/index.ts:4"] --> B01["B01 host half registers nothing"]
  CLIENT["export const inject = ['slots', 'fileDrag']<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:17"] --> B02["B02 six slot entries registered"]
  B02 --> COMPOSER["conversation.input.attachments<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:30"]
  COMPOSER --> RAIL{"railItems.length > 0<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:62"}
  RAIL -->|false| B03["B03 rail absent"]
  RAIL -->|true| KIND{"attachment.kind === 'file'<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:69"}
  KIND -->|true| CARD{"upload === undefined<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:75"}
  CARD -->|"either arm: uploading / ready / error"| B09["B09 file card state"]
  KIND -->|false| REFUSAL{"upload?.status === 'error' && upload.reason !== undefined<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:92"}
  REFUSAL -->|true| B10["B10 refusal explained, no retry"]
  REFUSAL -->|false| FAILED{"upload?.status === 'error'<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:110"}
  FAILED -->|true| B11["B11 thumbnail is the retry control"]
  FAILED -->|false| PREVIEW{"attachments.some(attachment => attachment.id === preview.id)<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:42"}
  PREVIEW -->|false| B15["B15 preview closes with its attachment"]
  PREVIEW -->|true| LIGHTBOX["preview !== null<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:159"]
  COMPOSER --> DOC["document addEventListener('dragenter' / 'drop')<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:82"]
  DOC --> FILTER{"(!dataTransfer.types.includes('Files') && !dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE))<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:41"}
  FILTER -->|true| B06["B06 non-file drag ignored"]
  FILTER -->|false| TOKEN{"!dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE)<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:55"}
  TOKEN -->|true| B04["B04 full-page overlay"]
  TOKEN -->|false| B07["B07 in-app image drag: no overlay"]
  B04 --> BLOCKED{"!canAcceptDrop<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:58"}
  BLOCKED -->|true| B05["B05 blocked variant, no limits line"]
  BLOCKED -->|false| DESC["labels.desc !== undefined<br/>vendor/dsh-harness/packages/client/ui-attachment/src/DropOverlay.tsx:35"]
  FILTER -->|false| DROP{"if (canAcceptDrop) {<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:76"}
  DROP -->|true| COUNT["files.length > 0<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:79"]
  DROP -->|false| B08["B08 nothing attached"]
```

```mermaid
flowchart TD
  GALLERY["conversation.images.content<br/>vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:24"] --> EMPTY{"if (images.length === 0) return null<br/>vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:173"}
  EMPTY -->|true| B13["B13 nothing rendered"]
  EMPTY -->|false| LOAD{"if (error) return (<br/>vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:119"}
  LOAD -->|true| B14["B14 retry control"]
  LOAD -->|false| VARIANT{"images.length > 1<br/>vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:174"}
  VARIANT -->|"true (or compact): tile; false: single (default)"| B12["B12 gallery variant"]
```

Reading the second graph: the empty check (`B13`) precedes everything; a failed load (`B14`) replaces the frame
before the variant can matter; only a loaded image reaches the variant decision (`B12`). The `thumbnail` arm is
selected by the trajectory slot's own props, not by image count.

## Invariants and traps

- **The overlay is decoration.** `pointer-events: none` on the mask keeps drag targeting on the page below, which is
  what makes the owner's `dragenter`/`dragleave` count accurate (`vendor/dsh-harness/packages/client/ui-attachment/src/DropOverlay.module.css:10`).
  The overlay decides nothing: accept/reject lives in `drop-events.ts` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:76`).
- **One drag counter per mounted view, reset on every exit.** `dragDepth` is a `useRef` and the effect that installs
  the listeners is keyed on `[canAcceptDrop, onAddFiles, readFileDrag]` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:47`);
  a reset happens on drop, `dragend`, and leaving the viewport (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:47`,
  `:69`, `:86`). Removing one of those resets leaves the overlay stuck on screen.
- **Listeners are document-level and installed per mounted composer.** Two mounted `ComposerAttachments` both receive
  the same drop and each call their own `onAddFiles` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:85`);
  the returned cleanup is the only thing that removes them (`:87`).
- **The token's retained file wins over `dataTransfer.files`.** `const files = image === undefined ? [...dataTransfer.files] : [image]`
  (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:78`) — a browser drag that carries files
  must still deliver the original bytes, and a foreign or expired token with no files adds nothing: on a composer
  card the drop is consumed (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:74`, `:75`) and the
  empty-list guard `files.length > 0` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/drop-events.ts:79`) is what
  keeps `onAddFiles` silent — `B06` admits the token type at `:41`, so it never takes this path (verified by round 2:
  `vendor/dsh-harness/packages/client/ui-attachment/src/client/AGENTS.md`).
- **A local preview must never call the loader.** The load effect returns early on `if (attachment === undefined) return`
  (`vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:104`), and the source is
  `preview?.url ?? loaded` (`:112`); turning the preview arm into a gateway load would break submission echoes.
- **Context menus bind once, from the resolved source, and skip a null one.**
  `getTriggerProps(src === null ? undefined : …)` is called with the resolved source
  (`vendor/dsh-harness/packages/client/ui-attachment/src/MessageImage.tsx:115`), spread on the thumbnail (`:143`), and
  the same object goes to the lightbox (`:156`), so both gestures name the original source.
- **Labels are one namespace and one complete set.** Every string resolves through the `conversation` namespace
  (`vendor/dsh-harness/packages/client/ui-attachment/src/client/labels.ts:13`); a Factory replacement may pass `labels`
  and then owns all of them — `labels ?? messageImageLabels(t)` does not merge
  (`vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:18`).
- **Official entries sit at `priority: 100`.** A plugin's higher priority replaces only its own image position, and
  removing it restores the official entry (`vendor/dsh-harness/packages/client/ui-attachment/src/client/index.ts:36`);
  lowering these priorities would let any third-party entry silently win everywhere.
- **Rail paging is geometry, not state.** Arrows are recomputed with 1px slack (`const left = el.scrollLeft > 1`,
  `vendor/dsh-harness/packages/client/ui-attachment/src/AttachmentRail.tsx:72`), a new item is revealed at the end only
  when the count grew (`vendor/dsh-harness/packages/client/ui-attachment/src/AttachmentRail.tsx:77`), and the wheel
  listener is attached with `{ passive: false }` (`:122`) because React's root wheel listener is passive — moving it
  into `onWheel` would scroll the conversation behind the composer.
- **`FileCard` clamps what it is given.** `Math.min(1, Math.max(0, progress))` (`vendor/dsh-harness/packages/client/ui-attachment/src/FileCard.tsx:75`)
  and the 8-character extension cap (`:33`) mean an owner may pass raw ratios and long extensions.

## Verify

Read-only checks; nothing here installs, builds or formats.

```
cd vendor/dsh-harness
pnpm vitest run packages/client/ui-attachment/tests/plugin.client.spec.ts \
                packages/client/ui-attachment/tests/composer-attachments.client.spec.tsx \
                packages/client/ui-attachment/tests/message-image.client.spec.tsx \
                packages/client/ui-attachment/tests/attachment-rail.client.spec.tsx \
                packages/client/ui-attachment/tests/drop-overlay.client.spec.tsx
pnpm run test:gui    # vitest run packages/client packages/host
```

`bundle` (`tsdown`, `vendor/dsh-harness/packages/client/ui-attachment/tsdown.config.ts:3`) produces the `lib/` this
package is consumed through; the GUI HMR path needs the client bundle rebuilt for a running Web client.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/client/ui-attachment/src/client/` | the package's `./client` export resolves here (the directory carries no manifest): its own `apply`, and the browser-only inject face (`slots`, `fileDrag`) | 2 |

The rows for that half (B02–B11, B15) are already in this file because the `./client` export is part of this
member's caller surface. The round-2 study re-checked every one of them against the code and they stand, and it
additionally recorded eight rows of its own for decisions this table carries only in passing or not at all — the
clickable thumbnail default, the uploading image's progress track, the file/image dispatch, the drop's directory
scan, the unnamed-file label fallbacks, the layout-hint forwarding and the limits line (verified by round 2:
`vendor/dsh-harness/packages/client/ui-attachment/src/client/AGENTS.md`). No other
directory owns an entry point: `src/AttachmentRail.tsx`, `src/FileCard.tsx`, `src/MessageImage.tsx` and
`src/DropOverlay.tsx` are shared components rendered only through `src/client/` (`vendor/dsh-harness/packages/client/ui-attachment/src/client/ComposerAttachments.tsx:8`,
`vendor/dsh-harness/packages/client/ui-attachment/src/client/MessageImages.tsx:5`), and `locale/` is data.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-attachment`
<!-- study:end -->
