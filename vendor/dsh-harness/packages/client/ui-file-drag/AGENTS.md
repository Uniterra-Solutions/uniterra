# `@deepseek-ai/dsh-client-ui-file-drag`

<!-- study:begin -->
## Scope

The application's file-transfer owner for the Web client. Its consumers are other client plugins (via the
injected `fileDrag` service) and the end user, who gets one of two transports when dragging an image, PDF, or
other file out of a conversation: a Desktop native drag that delivers the original file, or a browser drag
carrying a plugin-minted token plus a `DownloadURL` for a Blob of the prepared bytes. The plugin also owns the
single localized "drag failed" toast, which is why a failure survives the unmount of the image that started it.
It does not draw drop targets and does not decide when a gesture starts — `ui-primitives` `DraggableImage`
does that and calls `prepare` / `start`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis client plugin `apply` | profile row `@deepseek-ai/dsh-client-ui-file-drag` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:368`) activates it; it provides `fileDrag` and registers the overlay | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:31` |
| `fileDrag.actions.prepare(source, signal)` | `ctx.fileDrag.actions.prepare({ kind, blob\|url, name, mediaType, resourceAddress }, signal)` from a consumer's inject face (`ui-chat`, `ui-sidebar-documentpreview`) | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:42` → `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:49` |
| `fileDrag.actions.reportFailure()` | `ctx.fileDrag.actions.reportFailure()`; also the internal callback when a native drag is refused | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:38` |
| `fileDrag.read(transfer)` | composer `drop` handler passes the `DataTransfer` to decide whether the drop is an internal file | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:43` → `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:24` |
| `PreparedFileDrag.start(transfer, source)` / `release()` | `prepared.start(event.dataTransfer, event.currentTarget)` inside the image's `dragstart` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:111`, `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:153` |
| `FileDragFeedback` overlay component | rendered by the `shell.overlay` slot as `id: 'file-drag.feedback'` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:46` |
| Host Loader entry `apply` | any Node-side profile that loads the package | `vendor/dsh-harness/packages/client/ui-file-drag/src/index.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host entry no-op | loading the package under a Node/Host profile registers nothing: no service, no slot, no locale, no side effect | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-file-drag/src/index.ts:4` | `pnpm dsh --profile headless` loads the package and `ctx.get('fileDrag')` stays `undefined` | default and only path of the Host entry |
| `B02` | native transport | `prepare` returns a handle-backed operation whose `start()` returns `false`, so the OS performs the drag and the caller cancels the browser one | `bridge?.protocolVersion === 1` (true arm selects `bridge.fileDrag`) | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:33` | Desktop shell exposing `dshDesktop.protocolVersion === 1` | cross: `dshDesktop` is owned by `apps/desktop`; read once at activation, the constant `1` is inline, no config key |
| `B03` | browser transport | `prepare` builds a `File` and a Blob URL; `start()` returns `true` and writes the token payload | same ternary, false arm → `undefined`; re-read as `desktop === undefined` at `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:53` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:33` | Web GUI with no bridge, or a bridge at `protocolVersion: 2` (`vendor/dsh-harness/packages/client/ui-file-drag/tests/plugin.client.spec.tsx:96`) | default; every Web profile takes this, as does a protocol mismatch |
| `B04` | resource borrowing | native request is `kind: 'resource'` with the address, so Desktop drags the authorized original instead of a byte copy | `source.resourceAddress !== undefined` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:60` | `DraggableImage` given `resourceAddress="dsh-resource://file/session/s/a.png"` | a blob source also sends `sha256` and `size` (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:61`-`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:63`); URL sources omit both |
| `B05` | byte-copy fallback | native request is `kind: 'bytes'` with the read bytes, so Desktop writes its own temporary copy | `handle === undefined` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:75` | borrow rejected by the Host, or a source with no `resourceAddress` | default for desktop sources; also the arm after the swallow at `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:70` |
| `B06` | preparation unavailable | `prepare` rejects `File preparation unavailable`; the caller marks the gesture failed and shows a toast on a later attempt | `if (handle === undefined) throw new Error('File preparation unavailable')` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:79` | Desktop `prepare` resolving `undefined` for a byte request | the message never reaches the user; `reportFailure` owns the copy |
| `B07` | URL bytes read | fetches with `referrerPolicy: 'no-referrer'` and builds the file from the response body | `source.kind === 'url'` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:92` | remote image with no loaded original bytes | default arm is the blob: `} else content = source.blob` (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:96`) |
| `B08` | unreadable URL | `prepare` rejects `File read failed` and no preparation is retained | `if (!response.ok) throw new Error('File read failed')` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:94` | `fetch` answers 404 for a deleted attachment | cross: the gesture layer suppresses it as speculation (`vendor/dsh-harness/packages/client/ui-primitives/src/image-drag.ts:45`) |
| `B09` | media type resolution | the exported name suffix and MIME come from the declared `mediaType`; otherwise from the Blob's own type | `source.mediaType \|\| content.type` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:98` | blob typed `application/pdf` with `mediaType: ''` still exports as an application/pdf drag | name suffix conflict rules live in `vendor/dsh-harness/packages/util/file-drag/src/index.ts:49`; an empty type becomes `application/octet-stream` in `DownloadURL` (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:150`) |
| `B10` | stale native preparation | `start()` returns `false` without asking the OS to begin a drag | `if (!this.prepared.has(release)) return false` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:112` | pointer left the image (release ran), then a `dragstart` arrives | caller then cancels the drag; no toast |
| `B11` | native start failure | localized `failed` toast appears in `shell.overlay`, and the preparation is released | `if (!started) this.reportFailure()` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:113` | `desktop.start` resolves `false` or rejects | copy: `vendor/dsh-harness/packages/client/ui-file-drag/src/client/locales.ts:5`; the toast outlives the source component (`vendor/dsh-harness/packages/client/ui-file-drag/tests/plugin.client.spec.tsx:72`) |
| `B12` | browser start refused | `start()` returns `false` and the caller cancels the drag instead of starting a late payload | `if (released \|\| this.disposed) return false` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:129` | image unmounted (release) between preparation and `dragstart`, or plugin disposed | contrast `B10`: same `false`, different reason, no OS call at all |
| `B13` | token matches | `read(transfer)` returns the retained original `File`; any other token yields `undefined` | `this.active?.token === transfer.getData(FILE_DRAG_TOKEN_TYPE)` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:25` | composer drop right after dragging an image out of chat | cross: token type `application/x-dsh-file` is owned by `vendor/dsh-harness/packages/util/file-drag/src/index.ts:6`; instance-local, so a foreign window's drag is ignored |
| `B14` | feedback toast | the overlay renders one `role="alert"` toast, or nothing at all | `return failure === null ? null : <Toast key={failure.sequence} text={failure.text} onDone={dismiss} />` (null is the default arm) | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/feedback.tsx:25` | `reportFailure()` after a refused native drag, then auto-dismiss on the Toast's `onDone` | `sequence` (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:38`) is the `key`, so a second failure restarts the lifetime instead of being deduped |
| `B15` | disposed preparation | `prepare` rejects `File transfers disposed` | `signal = AbortSignal.any([signal, this.lifetime.signal])` followed by `this.assertOpen(signal)` | `vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:50` | plugin fiber disposed while a URL fetch is still pending | the same lifetime abort releases a late native handle (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:160`) |

## Selection paths

```mermaid
flowchart TD
  E0(["Host Loader apply()<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/index.ts:4"]) --> B01["B01 Host entry no-op"]

  E1(["client plugin apply()<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:31"]) --> P1{"bridge?.protocolVersion === 1<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:33"}
  P1 -- "true arm: bridge.fileDrag" --> B02["B02 native transport"]
  P1 -- "false arm: undefined (default)" --> B03["B03 browser transport"]

  E2(["fileDrag.actions.prepare(source, signal)<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:49"]) --> P0{"AbortSignal.any([signal, this.lifetime.signal]) then this.assertOpen(signal)<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:50"}
  P0 -- "aborted: plugin lifetime ended" --> B15["B15 disposed preparation"]
  P0 -- "open" --> P2{"desktop === undefined<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:53"}
  P2 -- "yes: default for Web" --> PR{"source.kind === 'url'<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:92"}
  P2 -- "no: native bridge" --> P3{"source.resourceAddress !== undefined<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:60"}
  P3 -- "yes" --> B04["B04 resource borrowing"]
  P3 -- "no" --> P4{"handle === undefined<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:75"}
  B04 --> P4
  P4 -- "yes" --> B05["B05 byte-copy fallback"]
  B05 --> PR

  PR -- "yes" --> B07["B07 URL bytes read"]
  B07 --> PE{"!response.ok<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:94"}
  PE -- "not ok" --> B08["B08 unreadable URL"]
  PE -- "ok" --> PM{"source.mediaType || content.type<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:98"}
  PR -- "no: else content = source.blob" --> PM
  PM --> B09["B09 media type resolution"]

  B09 -- "browser arm" --> PB{"released || this.disposed<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:129"}
  PB -- "released or disposed" --> B12["B12 browser start refused"]
  PB -- "open" --> OKB(["payload written: token + DownloadURL, start() returns true"])

  B09 -- "byte-copy arm" --> P5{"if (handle === undefined) throw new Error('File preparation unavailable')<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:79"}
  P5 -- "yes" --> B06["B06 preparation unavailable"]
  P5 -- "no" --> PN{"!this.prepared.has(release)<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:112"}
  PN -- "released: no handle in the set" --> B10["B10 stale native preparation"]
  PN -- "live" --> PS{"if (!started) this.reportFailure()<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:113"}
  PS -- "false or rejected" --> B11["B11 native start failure"]
  PS -- "OS accepted" --> OKN(["native drag takes over; start() returns false"])

  E3(["fileDrag.read(transfer)<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:24"]) --> PT{"this.active?.token === transfer.getData(FILE_DRAG_TOKEN_TYPE)<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:25"}
  PT -- "match" --> B13["B13 token matches"]
  PT -- "no match" --> OKR(["undefined: foreign or ended token"])

  E4(["actions.reportFailure()<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:38"]) -- "failure.set({ text: t('failed'), sequence: ++sequence })" --> PF{"failure === null ? null : Toast<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/feedback.tsx:25"}
  E5(["FileDragFeedback render<br/>vendor/dsh-harness/packages/client/ui-file-drag/src/client/feedback.tsx:23"]) --> PF
  PF -- "failure arm" --> B14["B14 feedback toast"]
  PF -- "null arm: nothing rendered" --> OKF(["empty overlay"])
```

## Invariants and traps

- **One active browser transfer per instance.** A second `start` first ends the previous one
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:130`), so an older drag can never
  resolve after a newer one began; the older retained `File` stops resolving from that instant.
- **Retained bytes must outlive React unmount, and only `end` revokes them.** `end` is bound to the detached
  source node's `dragend` and the window `drop`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:145`-`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:146`)
  and is the only place `URL.revokeObjectURL` runs
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:141`). Removing either listener leaks
  the Blob URL for the page's lifetime; plugin disposal
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:158`) is the other exit.
- **`release()` must not end an active transfer.** It revokes the URL only while `!started`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:125`); once started, `end` performs
  the revoke (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:141`). Reordering those two
  makes a completed drag receive a revoked URL.
- **The drag payload is written synchronously in `start`**, after `transfer.items.clear()`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:147`-`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:150`).
  This is why preparation has to finish before the gesture: the caller refuses a `start` with no preparation
  rather than blocking the event (`vendor/dsh-harness/packages/client/ui-primitives/src/image-drag.ts:59`).
- **The token is the security boundary of an internal drop.** `read` compares against this instance's token only
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/transfers.ts:25`), so a token minted by another
  tab, window, or application resolves to `undefined` and the drop falls through to the external-file overlay.
  The token stays opaque; do not log or forward it.
- **The Desktop bridge is resolved once, at activation**
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:32`-`vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:33`).
  A bridge installed later, or a Desktop upgrade past protocol `1`, leaves the Web path in place for the
  plugin's lifetime; there is no re-read and no fallback.
- **The failure overlay is registered behind the slot declaration, not at load.**
  `ctx.slots.inject('shell.overlay', ...)`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:46`) means a profile without a shell
  declaring `shell.overlay` keeps the service working and silently drops the toast — `B14` then never renders.
  `dispose` clears the feedback too (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:45`).
- **Toast identity is `sequence`, not the text.** `sequence` is incremented per report
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/index.ts:38`) and used as the `key`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/feedback.tsx:25`), so the same message twice is two
  lifetimes; deduping by `text` would swallow the second failure.
- **Locale keys are the type contract.** Every dictionary satisfies `Record<keyof typeof zh, string>`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/locales.ts:5`) and the namespace map declares only
  `fileDrag`
  (`vendor/dsh-harness/packages/client/ui-file-drag/src/client/locales.ts:25`-`vendor/dsh-harness/packages/client/ui-file-drag/src/client/locales.ts:29`);
  locale selection and fallback are owned by `vendor/dsh-harness/packages/client/locale`, not here — cross, not
  enforced locally.

## Verify

```
pnpm exec vitest run packages/client/ui-file-drag              # both specs, jsdom, seconds
pnpm run test:gui                                              # client + host GUI suites
pnpm --filter @deepseek-ai/dsh-client-ui-file-drag bundle      # rebuild lib/client.js before probing dsh web
```

`tests/transfers.client.spec.ts` drives the transfer matrix with a fake `DesktopFileDrag`; `tests/plugin.client.spec.tsx`
boots the real plugin through `SlotTestRuntime` and asserts the rendered `role="alert"` copy.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The shared token type, export-name rules, and
the `DesktopFileDrag` protocol live in sibling units `vendor/dsh-harness/packages/util/file-drag/` and
`vendor/dsh-harness/packages/client/ui-primitives/`; they are separate study units, not children of this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-file-drag`
<!-- study:end -->
