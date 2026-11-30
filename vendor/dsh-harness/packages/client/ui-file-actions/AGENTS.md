# ui-file-actions

<!-- study:begin -->
## Scope

One owner for original-byte file actions in the Web/Desktop UI: save or download a workspace file or a rendered image without re-encoding it, copy an image to the clipboard as pasteable PNG, contribute `Copy image` / `Download` / `Save as…` to the file and image context menus with localized feedback, and publish `ctx.fileActions` (plus `canSaveAs`) for other client plugins. A browser download never claims a local destination — only the optional Desktop adapter returns `{ status: 'saved', path }`; Web callers always get `{ status: 'requested' }`. Filename policy is delegated to `@deepseek-ai/dsh-util-file-drag`, and authorized Session reads to `remote.workspaceFiles.readBytes`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply(ctx)` | bundle loads `@deepseek-ai/dsh-client-ui-file-actions/client`, `ctx.plugin({ apply })` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/index.ts:24` |
| Host loader `apply()` | `apply()` imported from the package root — a deliberate no-op | `vendor/dsh-harness/packages/client/ui-file-actions/src/index.ts:4` |
| Service `ctx.fileActions.save(source, mode)` | `ctx.fileActions.save({ url, name?, mediaType?, read? }, 'download' \| 'saveAs')` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:37` |
| Service `ctx.fileActions.copyImage(source)` | `await ctx.fileActions.copyImage({ url, read? })` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:65` |
| Service `ctx.fileActions.canSaveAs` | read the boolean; `false` on Web | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:19` |
| Filename `exportName(name, mediaType)` | `exportName('photo.png', 'image/webp')` → `photo.webp` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:11` |
| Context menu `file-actions.file` | right-click a workspace file (`target: 'file'`, order 200) | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:48` |
| Context menu `file-actions.image` | right-click a rendered image (`target: 'image'`, order 100) | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:84` |
| Slot icons `file-actions.copy/download/save` | `slots.register({ name: 'contextMenu.icon', key })` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/index.ts:31` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | native adapter present | `ctx.fileActions.canSaveAs` reads `true`; both menus render a `Save as…` item | `desktop !== undefined`, where `desktop` is `(window as Window & { dshDesktop?: { fileActions?: DesktopFileActions } }).dshDesktop?.fileActions` (`src/client/index.ts:25`) | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:21` | Desktop app frame exposes `window.dshDesktop.fileActions` | also selected at wiring time, one instance per plugin lifetime (`src/client/index.ts:26`) |
| `B02` | Desktop native save | `desktop.save()` is called with `{ url, name?, mediaType?, mode }`; resolves the native `saved` path or `cancelled`; no anchor click, no fabricated path | `this.desktop !== undefined` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:39` | `save({ url: 'https://example.com/image', name: 'image', mediaType: 'image/gif' }, 'download')` → bridge receives `{ url, name, mediaType, mode: 'download' }` | default on Desktop; original URL passed through when no `read` (`files.ts:42`), temp object URL revoked in `finally` (`files.ts:50`) |
| `B03` | Web save | `saveAs` rejects `Error('Save as requires Desktop')` before any read; `download` builds an anchor with `download=exportName(...)` and resolves `{ status: 'requested' }` | `mode === 'saveAs'` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:52` | Web user clicks `Download` on `report.txt` → `requested`; a stray `saveAs` call rejects and `read` is never invoked | true arm = reject (`:52`); false arm = the Web default download (`:63`); preceding `await this.read(source)` is at `:54` |
| `B04` | authorized reader | bytes come from `source.read(signal)`; neither `fetch` nor the protocol check runs | `source.read !== undefined` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:25` | `save({ url: 'file-identity', read: async () => blob }, 'saveAs')` | cross: readers are built over `remote.workspaceFiles.readBytes` at `context-menus.tsx:21` |
| `B05` | source protocol rejected | read rejects `Error('Unsupported file source')`; no clipboard write, no download started | `!['http:', 'https:', 'blob:', 'data:', 'dsh-app:'].includes(url.protocol)` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:27` | `copyImage({ url: 'file:///private/image.png' })` | the five-scheme allowlist is the guard against arbitrary `file:`/`dsh-app:` reads |
| `B06` | Desktop cross-origin clipboard read | bytes come from `desktop.readClipboardImage(url.href)`; Blob type is `content.mediaType \|\| source.mediaType \|\| ''` | `this.desktop !== undefined && ['http:', 'https:'].includes(url.protocol) && url.origin !== location.origin` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:28` | Desktop, page origin `dsh-app://…`, source `https://images.example/chart` | credential-free native fetch; blob construction at `files.ts:31` |
| `B07` | network read failure | read rejects `Error('Original file unavailable')`; no anchor click and no clipboard write | `!response.ok` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:34` | fetch returns 404 for `https://images.example/missing` | same fetch sets `referrerPolicy: 'no-referrer'` (`files.ts:33`) |
| `B08` | clipboard PNG policy | a PNG is copied byte-for-byte; any other decodable image is re-encoded through a canvas and written as `image/png`; decode/canvas/`toBlob` failure rejects | `blob.type === 'image/png'` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/files.ts:69` | `image/webp` original → canvas `toBlob('image/png')` → one `ClipboardItem` write | true arm = passthrough; false arm = the default conversion; `context === null` throws `Image conversion unavailable` (`files.ts:78`), null blob throws `Image conversion failed` (`files.ts:82`) |
| `B09` | cancelled save is silent | promise resolves `{ status: 'cancelled' }`; no toast and no reveal action | `result.status === 'cancelled'` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:29` | Desktop save dialog dismissed | toast for every other status follows at `:30` |
| `B10` | save feedback label | toast text is `Download started`, `Download complete` or `Saved` | `result.status === 'requested' ? 'menu.downloadStarted' : mode === 'download' ? 'menu.downloaded' : 'menu.saved'` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:31` | `{ status: 'requested' }` → `Download started`; `{ status: 'saved', path }` with `mode: 'download'` → `Download complete` | one notify call, `true` success flag; labels resolved through `child.locale.bind('fileActions')` (`src/client/index.ts:37`) |
| `B11` | reveal control | a saved Desktop result adds one text action labelled `Show in Finder` on macOS else `Show in folder`; it calls `remote.session.openWorkspacePath({ path, action: 'reveal' })` and fails with `path.revealError` | `result.status !== 'saved'` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:33` | native `{ status: 'saved', path: '/downloads/original.png' }` on macOS | false arm only; platform predicate is `document.documentElement.dataset.platform === 'darwin'` (`:34`); `requested`/`downloaded` pass `undefined` → no action |
| `B12` | stat-derived disabled | `Copy image` / `Download` / `Save as…` are rendered but `disabled` when the source cannot be resolved | `const available = absolutePath !== undefined` (`context-menus.tsx:60`), fed by `absolutePath = result.ok ? result.value.absolutePath : undefined` (`context-menus.tsx:54`) | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:60` | `remote.workspaceFiles.stat` rejects → every item `disabled: !available` (`:71`, `:75`, `:79`) | a thrown stat is swallowed after `signal.throwIfAborted()` (`:57`); items are disabled, never hidden |
| `B13` | file `Copy image` item | a leading `Copy image` entry (with `separatorBefore`) appears only for image MIME | `mediaType.startsWith('image/')` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:69` | `path: 'chart.png'` → items `file-actions.file/copyImage`, `…/download` | `mediaType` is `mime.getType(path) ?? ''` (`:61`); a MIME-less path yields `''` |
| `B14` | file `Download` item | a `Download` entry appears for every image and for every file on Web | `mediaType.startsWith('image/') \|\| !actions.canSaveAs` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:73` | `path: 'report.txt'` on Web → only `file-actions.file/download` | runs `save(source, 'download')`; `failureLabel` is `menu.saveFailed` |
| `B15` | `Save as…` item | an explicit save-picker entry appears in both menus when the adapter exists; on Desktop a non-image file therefore shows only `Save as…` | `actions.canSaveAs` | `vendor/dsh-harness/packages/client/ui-file-actions/src/client/context-menus.tsx:77` | Desktop, `path: 'report.txt'` → single `file-actions.file/saveAs` | default composition for a non-image Desktop file; image menu applies the same predicate at `context-menus.tsx:101`, after unconditional `copy` and `download` (`:99`–`:100`) |

Excluded, because they are not business branches: the `for` loop over the three icon keys (`src/client/index.ts:32`), the `catch`/`throwIfAborted` rethrow inside `read` (`files.ts:29`–`:31`), the `finally` object-URL revokes (`files.ts:50`, `:86`), and the `mime.getType(...) ?? ''` fallbacks that only pick a string passed on unchanged.

## Selection paths

```mermaid
flowchart TD
  E0(["client plugin apply(ctx)<br/>src/client/index.ts:24"])
  P1{"desktop !== undefined<br/>src/client/files.ts:21"}
  B01["B01 native adapter: canSaveAs true"]
  E1(["ctx.fileActions.save(source, mode)<br/>src/client/files.ts:37"])
  P2{"this.desktop !== undefined<br/>src/client/files.ts:39"}
  B02["B02 Desktop native save"]
  P3{"mode === 'saveAs'<br/>src/client/files.ts:52"}
  B03["B03 Web save: reject saveAs / anchor download"]
  E2(["ctx.fileActions.copyImage(source)<br/>src/client/files.ts:65"])
  R(["this.read(source)<br/>src/client/files.ts:23"])
  P4{"source.read !== undefined<br/>src/client/files.ts:25"}
  B04["B04 authorized reader"]
  P5{"!['http:', 'https:', 'blob:', 'data:', 'dsh-app:'].includes(url.protocol)<br/>src/client/files.ts:27"}
  B05["B05 source protocol rejected"]
  P6{"this.desktop !== undefined and http(s) and origin differs<br/>src/client/files.ts:28"}
  B06["B06 Desktop cross-origin clipboard read"]
  P7{"!response.ok<br/>src/client/files.ts:34"}
  B07["B07 network read failure"]
  P8{"blob.type === 'image/png'<br/>src/client/files.ts:69"}
  B08["B08 clipboard PNG policy"]
  E0 -- "yes" --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> E1
  E1 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes: reject" --> B03
  P3 -- "no: Web download default" --> B03
  E1 --> R
  E2 --> R
  R --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "true" --> B05
  P5 -- "false" --> P6
  P6 -- "true" --> B06
  P6 -- "false" --> P7
  P7 -- "true" --> B07
  P7 -- "false" --> P8
  P8 -- "true: copy bytes" --> B08
  P8 -- "false: re-encode" --> B08
```

```mermaid
flowchart TD
  M0(["contextMenus.resolve file-actions.file<br/>src/client/context-menus.tsx:48"])
  P9{"absolutePath !== undefined<br/>src/client/context-menus.tsx:60"}
  B12["B12 stat-derived disabled"]
  P13{"mediaType.startsWith('image/')<br/>src/client/context-menus.tsx:69"}
  B13["B13 file Copy image item"]
  P14{"mediaType.startsWith('image/') || !actions.canSaveAs<br/>src/client/context-menus.tsx:73"}
  B14["B14 file Download item"]
  P15{"actions.canSaveAs<br/>src/client/context-menus.tsx:77"}
  B15["B15 Save as item in both menus"]
  A0(["menu run: save() or copy()<br/>src/client/context-menus.tsx:26"])
  P16{"result.status === 'cancelled'<br/>src/client/context-menus.tsx:29"}
  B09["B09 cancelled save is silent"]
  P17{"status === 'requested' ? downloadStarted : mode === 'download' ? downloaded : saved<br/>src/client/context-menus.tsx:31"}
  B10["B10 save feedback label"]
  P18{"result.status !== 'saved'<br/>src/client/context-menus.tsx:33"}
  B11["B11 reveal control"]
  M0 --> P9
  P9 -- "true" --> P13
  P9 -- "false: all items disabled" --> B12
  P13 -- "true" --> B13
  P13 -- "always" --> P14
  P14 -- "true" --> B14
  P14 -- "false" --> P15
  P15 -- "true" --> B15
  A0 --> P16
  P16 -- "true" --> B09
  P16 -- "false" --> P17
  P17 -- "label" --> B10
  P17 -- "any status" --> P18
  P18 -- "false: saved" --> B11
```

## Invariants and traps

- A browser download never reports a path: Web `save` returns `{ status: 'requested' }` only — enforced at `src/client/files.ts:63`; consumers must not treat `requested` as `saved`. The reveal action exists only for `saved` (`context-menus.tsx:33`).
- `saveAs` is rejected *before* the source is read: `mode === 'saveAs'` throws at `files.ts:52`, the `read` call is at `files.ts:54` — the test asserts the reader is never invoked.
- Every read and every resolved save is fenced by the plugin lifetime: `lifetime.signal.throwIfAborted()` at `files.ts:24`, `:30`, `:38`, `:41`, `:48`, `:55`, and `dispose()` aborts at `files.ts:92`, so a read that settles after unload rejects instead of writing.
- Exactly one browser download object URL is live: the previous `downloadUrl` is revoked before replacement (`files.ts:58`) and on dispose (`files.ts:93`); `dispose` also clears the field (`files.ts:94`).
- The Desktop save passes the original URL untouched when no reader exists, and only a `read`-derived blob becomes a temporary object URL that is revoked in `finally` (`files.ts:42`, `files.ts:50`).
- Response MIME outranks the suggested name when choosing the download suffix: `blob.type || source.mediaType || ''` feeds `exportName` (`files.ts:56`); `exportName` itself delegates to `resolveDragFileName` (`files.ts:12`) — cross: `@deepseek-ai/dsh-util-file-drag` owns the 255-byte, reserved-name and suffix-repair policy.
- The two menus are registered inside `ctx.inject(['contextMenus', 'slots', 'locale', 'remote', 'remote.workspaceFiles', 'remote.session'], …)` (`src/client/index.ts:29`); without all six services nothing renders, and every icon/menu/effect is withdrawn on fiber dispose (`tests/plugin-menus.client.spec.ts:61`–`:64`).
- The package-root `apply()` is empty (`src/index.ts:4`): importing the root entry deliberately provides no `fileActions`. Only the `/client` entry (`src/client/index.ts:24`) creates the service and calls `ctx.provide('fileActions', actions)` (`:27`).
- Read failures are plain `Error` with the message the menu passes in (`context-menus.tsx:21`–`:24`), surfaced through each item's `failureLabel` (`:70`, `:74`, `:78`); there is no error code to branch on.
- Not enforced: `copyImage` assumes a user activation at the moment `navigator.clipboard.write` runs (`files.ts:88`) — the read and canvas work happen before the write, so a slow decode can outlive the gesture.

## Verify

```
pnpm exec tsc -b tsconfig.client.json            # compiles this package's client project
pnpm exec vitest run packages/client/ui-file-actions/tests/files.client.spec.ts
pnpm exec vitest run packages/client/ui-file-actions/tests/plugin-menus.client.spec.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` holds the single client entry; there is no nested `package.json`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-file-actions`
<!-- study:end -->
