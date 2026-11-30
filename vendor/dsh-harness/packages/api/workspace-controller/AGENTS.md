# @deepseek-ai/dsh-api-workspace-controller

<!-- study:begin -->
## Scope

This package is the Host owner of Workspace navigation over Remote. It serves the generated `ctx.remote.workspace` namespace (create, rename, delete, reorder, archive/pin Sessions, first-use initialization, and a reconnect-safe follow stream) and the generated `ctx.remote.directoryPicker` namespace (pick, list, create one directory), and it ships the Client half: the `ctx.workspaces` service, `ClientWorkspaceModel`, and the stream adapter that applies Host frames. Callers observe Remote results and stable error codes, ordered follow frames, and the Client projection. It owns no durable state — `@deepseek-ai/dsh-workspace` is authoritative for the registry and `@deepseek-ai/dsh-api-remote-access` for admission — and it creates no Session, message, or prompt.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Loader row (plugin) | `cordis.yml`: `name: '@deepseek-ai/dsh-api-workspace-controller'` with `documentsDirectory` / `documentsLookupTimeoutMs` | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:159` |
| Remote `workspace.create` | `ctx.remote.workspace.create({ path })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:90` |
| Remote `workspace.initializeDefault` | `ctx.remote.workspace.initializeDefault(signal)` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:103` |
| Remote `workspace.rename` | `ctx.remote.workspace.rename({ workspaceId, title })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:119` |
| Remote `workspace.delete` | `ctx.remote.workspace.delete({ workspaceId })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:129` |
| Remote `workspace.insertBefore` | `ctx.remote.workspace.insertBefore({ workspaceId, beforeWorkspaceId? })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:139` |
| Remote `workspace.insertSessionBefore` | `ctx.remote.workspace.insertSessionBefore({ workspaceId, sessionId, beforeSessionId? })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:149` |
| Remote `workspace.archiveSession` | `ctx.remote.workspace.archiveSession({ sessionId, stopActivity? })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:159` |
| Remote `workspace.unarchiveSession` | `ctx.remote.workspace.unarchiveSession({ sessionId })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:169` |
| Remote `workspace.pinSession` | `ctx.remote.workspace.pinSession({ sessionId })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:179` |
| Remote `workspace.unpinSession` | `ctx.remote.workspace.unpinSession({ sessionId })` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:189` |
| Remote stream `workspace.follow` | `ctx.remote.workspace.follow(signal)` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:205` |
| Remote `directoryPicker.pick` | `ctx.remote.directoryPicker.pick(signal)` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:54` |
| Remote `directoryPicker.list` | `ctx.remote.directoryPicker.list(path, signal)` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:71` |
| Remote `directoryPicker.createDirectory` | `ctx.remote.directoryPicker.createDirectory(path, name)` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:87` |
| Client plugin `apply` | Client bundle `inject = ['remote', 'remote.workspace']`, service `ctx.workspaces` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:47` |
| Client `createWorkspaceStateStream` | `createWorkspaceStateStream(remote, { accept, carrierFailed?, failed })` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:78` |
| Client `ClientWorkspaceModel` | `new ClientWorkspaceModel(ctx.remote.workspace)`; `getSnapshot` / `subscribe` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:62` |
| Client service `WorkspaceController` | `ctx.workspaces.create / rename / delete / insertBefore / insertSessionBefore / archiveSession / unarchiveSession / pinSession / unpinSession` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/service.ts:118` |
| Display fold `workspaceDisplayTitle` | `workspaceDisplayTitle(title, localizedDefault)` (also `DEFAULT_WORKSPACE_DIRECTORY`) | `vendor/dsh-harness/packages/api/workspace-controller/src/default-workspace.ts:28` |
| Documents-path validation | `validateDocumentsDirectory(directory, platform?)` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:21` |
| First-use directory lookup | `defaultWorkspaceDirectory(documentsDirectory, signal, internals?)` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:37` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | create: existing registration reused | response carries `created: false` and the stored row; no second registration | `if (existing !== undefined)` (arm `yes`) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:49` | `create({path:'/tmp/ws'})` called twice | cross: `@deepseek-ai/dsh-workspace` owns `resolveByPath` |
| `B02` | create: new registration (default) | `created: true` plus the new row | no existing row: `const workspace = await this.ctx.workspaceRegistry.create(request.path)` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:52` | first call with a fresh absolute path | default; cross: `@deepseek-ai/dsh-workspace` owns directory creation |
| `B03` | create: invalid path refused | `RemoteError` `workspace/invalid-path` with `{path}` | `if (remoteErrorOf(error) !== undefined) throw error` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:55` | `create({path:'/does/not/exist'})` | cross: `@deepseek-ai/dsh-workspace` |
| `B04` | dependency rejection unchanged | the dependency's own failure class and message reach the caller unremapped | `if (remoteErrorOf(error) !== undefined) throw error` (arm `yes`: the arm where the error is not remapped) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:55` | registry throws its own `RemoteError` | shared pass-through arm: also `:122`, `:137`, `:180`, `:212` |
| `B05` | rename: blank title refused | `gateway/bad-request` `Workspace rename requires a non-blank title`, before any queue entry | `if (title === '')` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:73` | `rename(id, '   ')` | title is trimmed at `:72`; checked outside `enqueue` |
| `B06` | rename: unchanged title | the same row is returned and no write happens | `if (title !== workspace.title)` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:78` | `rename(id, existingTitle)` | |
| `B07` | rename: duplicate title refused | `workspace/name-conflict` with `{name}` | `candidate.id !== workspace.id && candidate.title === title)) {` (arm `yes`) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:80` | two Workspaces, rename one to the other's title | cross: `@deepseek-ai/dsh-workspace` owns `list()` |
| `B08` | rename: title written (default) | updated row carrying the trimmed title | guard at `:78` arm `yes` → `await workspace.setTitle(title)` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:87` | `rename(id, '  Research  ')` | |
| `B09` | missing Workspace refused | `workspace/not-found` with `{workspaceId}` | `if (workspace === undefined) throw workspaceNotFound(workspaceId)` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:231` | `rename(unknownId, 'x')` | also `:100` (delete) and `:122` (reorder mapping) |
| `B10` | delete: registration removed (default) | `{deleted: true}`; files and Sessions are untouched | no failure arm: `return { deleted: true }` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:103` | `delete(id)` | missing id takes `B09` |
| `B11` | insertBefore: unknown identity | `workspace/not-found` | `if (!(error instanceof WorkspaceOrderInvalidError)) throw error` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:122` | move with an anchor that was deleted | cross: `@deepseek-ai/dsh-workspace` owns the error class |
| `B12` | insertBefore: complete order (default) | the full `workspaceIds` array after the move | `return { workspaceIds: [...workspaceIds] }` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:120` | `insertBefore(b, a)` | an omitted anchor appends (registry semantics) |
| `B13` | insertSessionBefore: invalid move | `workspace/move-invalid` with `{workspaceId, sessionId, beforeSessionId?}` | `if (!(error instanceof WorkspaceMoveInvalidError)) throw error` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:137` | move a Session that is not accounted to the Workspace | cross: `@deepseek-ai/dsh-workspace` |
| `B14` | insertSessionBefore: updated row (default) | the Workspace carrying the new manual order | `return { workspace: workspaceView(workspace) }` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:151` | move a Session to the top | |
| `B15` | archive: stopActivity honoured | running work is stopped before the archive write and not awaited; the response arrives once the set is durable | `request.stopActivity === true ? { stopActivity: true } : {}` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:166` | `archiveSession(id,{stopActivity:true})` on a busy Session | response payload is `B18`; stops are fire-and-forget (`types.ts:118`) |
| `B16` | archive/pin: unknown Session | `session/not-found` with `{sessionId}` | `if (error instanceof WorkspaceUnknownSessionError) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:169` | archive an id the registry never saw | also `:206` (pin) |
| `B17` | archive: running work refused | `workspace/session-active` with `{sessionId, activity}`; nothing is written | `if (error instanceof WorkspaceActiveSessionError) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:172` | `archiveSession(id)` while its turn runs | the default when `stopActivity` is absent |
| `B18` | archive: set installed (default) | complete `archivedSessionIds`, re-read from the registry | `return { archivedSessionIds: [...this.ctx.workspaceRegistry.archivedSessionIds] }` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:182` | archive an idle Session | never the mutation's return value |
| `B19` | unarchive: idempotent (default) | complete archive set; an id that was not archived is a no-op success | no predicate: `await this.ctx.workspaceRegistry.unarchiveSession(request.sessionId)` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:193` | `unarchiveSession(id)` twice | cross: `@deepseek-ai/dsh-workspace` |
| `B20` | pin: archived Session refused | `gateway/bad-request` | `if (error instanceof WorkspaceArchivedSessionPinError) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:209` | pin an archived Session | |
| `B21` | pin: set installed (default) | complete pin set, most recently pinned first | `return { pinnedSessionIds: [...this.ctx.workspaceRegistry.pinnedSessionIds] }` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:214` | `pinSession(id)` | fresh read |
| `B22` | unpin: idempotent (default) | complete pin set; a not-pinned id is a no-op success | no predicate: `await this.ctx.workspaceRegistry.unpinSession(request.sessionId)` | `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:225` | `unpinSession(id)` twice | cross: `@deepseek-ai/dsh-workspace` |
| `B23` | initializeDefault: ineligible | resolves `undefined`; no Session, no message, no row | `return workspace === undefined ? undefined : { workspace: workspaceView(workspace) }` (arm `undefined`) | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:111` | first use with no usable Documents directory and no override | cross: `@deepseek-ai/dsh-workspace` owns eligibility |
| `B24` | initializeDefault: durable Workspace (default) | `{ workspace }` for the existing or newly created default | same ternary, arm `{ workspace: workspaceView(workspace) }` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:111` | second startup | an existing default is never renamed or relocated |
| `B25` | load: invalid configured directory | plugin construction throws, so the Loader row fails | `if (this.config.documentsDirectory !== undefined) validateDocumentsDirectory(this.config.documentsDirectory)` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:75` | config `documentsDirectory: 'relative/docs'` | config key `documentsDirectory` (no default, `index.ts:59`) |
| `B26` | lookup: configured override used | the override path is used and no OS command runs | `if (directory === undefined) {` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:46` | `documentsDirectory: '/data/docs'` | config key `documentsDirectory` |
| `B27` | lookup: OS command per platform | the Documents directory comes from `osascript`, PowerShell, or `xdg-user-dir` | `switch (platform) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:49` | macOS host with no override | `:51` darwin, `:56` win32, `:64` linux; the graph continues into `B29`-`B33` |
| `B28` | lookup: unsupported platform | rejects with `system Documents directory is unavailable on {platform}` | `default:` → `throw new Error(...)` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:67` | a FreeBSD host with no override | |
| `B29` | lookup: disabled Linux Documents | rejects with `system Documents directory is unavailable` | `if (directory === '' \|\| (platform === 'linux' && paths.normalize(directory) === (internals.home ?? homedir())))` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:71` | `xdg-user-dir DOCUMENTS` prints `$HOME` | |
| `B30` | path: not fully qualified | throws `Documents directory must be fully qualified` | `if (!paths.isAbsolute(directory) \|\| (platform === 'win32' && (root === '\\' \|\| root === '/')))` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:24` | `'docs'`; or `'\\\\foo'` on win32 | a win32 bare root is refused |
| `B31` | path: normalized (default) | the normalized absolute path is returned | `return paths.normalize(directory)` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:27` | `'/data//docs'` → `/data/docs` | |
| `B32` | lookup: aborted | rejects with the abort reason; no registration | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:44` | caller aborts, or the lookup deadline elapses | also `:76`; deadline `AbortSignal.timeout(documentsLookupTimeoutMs)` at `index.ts:106`, default `10_000` (`index.ts:60`) |
| `B33` | lookup: candidate path (default) | `<documents>/deepseek-harness/default-workspace` | `return paths.join(directory, 'deepseek-harness', DEFAULT_WORKSPACE_DIRECTORY)` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:77` | macOS `~/Documents/deepseek-harness/default-workspace` | constant at `default-workspace.ts:16` |
| `B34` | follow: pre-aborted generation | the async iterable rejects before any baseline | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:89` | `follow(alreadyAbortedSignal)` | |
| `B35` | follow: baseline | exactly one `baseline` frame, filtered to admitted Workspaces and Session ids | `const items = value.items.filter(item => visible(item.workspaceId))` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:215` | a non-owner connects | cross: `@deepseek-ai/dsh-api-remote-access`; also runs for `replace` (`:235`) |
| `B36` | follow: admitted change | `upsert` frame carrying only admitted Session ids | `if (visible(workspaceId)) {` (arm `yes`) | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:231` | owner renames a Workspace | the id joins `delivered` (`:232`) |
| `B37` | follow: delisted after delivery | `replace` frame with the complete filtered state instead of `remove` | `} else if (delivered.has(workspaceId)) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:234` | access revoked, then the row changes | a removed id is never resurrected on the Client |
| `B38` | follow: never-delivered change (default) | no frame is produced for that change | `:231` arm `no` and `:234` arm `no` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:234` | a Workspace the caller was never admitted to is edited | default arm of the `upsert` case |
| `B39` | follow: removal | `remove` frame only for a Workspace this generation delivered | `if (delivered.delete(frame.workspaceId)) yield frame` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:240` | owner deletes a Workspace | arm `no` yields nothing |
| `B40` | follow: order with a delisted id | `replace` instead of `order` | `if (frame.workspaceIds.some(workspaceId => delivered.has(workspaceId) && !visible(workspaceId)))` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:243` | reorder while access is revoked | |
| `B41` | follow: order (default) | `order` frame with admitted ids only | `yield { type: 'order', workspaceIds: frame.workspaceIds.filter(visible) }` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:246` | owner drag-reorders | |
| `B42` | follow: archived set | `archived` frame filtered by Session admission | `yield { type: 'archived', archivedSessionIds: sessions(frame.archivedSessionIds) }` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:250` | archive a Session | |
| `B43` | follow: pinned set | `pinned` frame filtered by Session admission | `yield { type: 'pinned', pinnedSessionIds: sessions(frame.pinnedSessionIds) }` | `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:253` | pin a Session | |
| `B44` | feed: no frame (default) | a change outside the Workspace domain, a non-`put` state write, or another table publishes nothing | `if (change.domain !== 'workspace') return` | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:102` | a session-domain write | also `:104` and `:131` |
| `B45` | feed: new Workspace | `upsert` frame for an id not yet known | `if (this.knownIds.has(id)) continue` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:109` | the registry commits a create | publishes at `:115`; the loop then reaches `B46`-`B48` |
| `B46` | feed: order changed | `order` frame with the complete new order | `if (orderChanged) this.publish({ type: 'order', workspaceIds: [...state.workspaceIds] })` | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:118` | any reorder | only when the id array differs |
| `B47` | feed: archive set changed | `archived` frame | `if (!sameStrings(this.archived, nextArchived)) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:120` | archive or unarchive | |
| `B48` | feed: pin set changed | `pinned` frame | `if (!sameStrings(this.pinned, nextPinned)) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:125` | pin or unpin | |
| `B49` | feed: row deleted | `remove` frame once for a known id | `if (!this.knownIds.delete(change.key)) return` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:133` | delete a Workspace | an unknown id publishes nothing |
| `B50` | feed: row updated | `upsert` frame for a known id | `if (!this.knownIds.has(change.key)) return` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:137` | rename a Workspace | a row that arrives before its state frame is dropped |
| `B51` | picker: capability mismatch | `directory-picker/unavailable` with `{capability}` | `if (capability.kind !== kind) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:111` | `pick()` on a browse-only backend | cross: `@deepseek-ai/dsh-host-directory-picker`; `pick` needs `native` (`:56`), `list`/`createDirectory` need `browse` (`:73`, `:97`) |
| `B52` | picker: caller aborted | `gateway/cancelled` | `if (signal.aborted) return new RemoteError('gateway/cancelled', cancelled, {}, { cause: error })` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:167` | disconnect during `list` | checked before the business classification |
| `B53` | picker: seam closed code | `directory-picker/unreadable`, `exists`, or `create-failed` with `{path}` | `if (error instanceof DirectoryPickerError) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:140` | create a name that already exists | projection table at `:127` |
| `B54` | picker: unknown browse failure | `gateway/internal` | `return new RemoteError('gateway/internal', errorMessage(error), {}, { cause: error })` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:148` | the backend throws a plain `Error` | |
| `B55` | picker: unknown pick failure | `gateway/internal` with the `directory picker failed: ` prefix | `return new RemoteError('gateway/internal', \`${failed}: ${errorMessage(error)}\`, {}, { cause: error })` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:169` | the OS chooser crashes | prefix supplied at `:60` |
| `B56` | picker: invalid new-directory name | `gateway/bad-request` with `{issues}` | `if (!request.success) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:90` | `createDirectory('/tmp', 'a/b')` | schema refine at `:18-25` |
| `B57` | pick: result (default) | the chosen absolute path, or `null` when the operator cancels | `return await capability.pick(signal)` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:58` | open the chooser, then cancel | |
| `B58` | list: listing (default) | one directory level plus its ancestry | `return await capability.list(path, signal)` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:75` | `list(undefined)` lists the home directory | |
| `B59` | createDirectory: created path (default) | the new directory's absolute path | `return await capability.createDirectory(request.data.path, request.data.name)` | `vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:99` | create `notes` under an existing parent | |
| `B60` | apply: installed (default) | `ctx.workspaces` exists and the follow stream starts, disposed with the fiber | `control.start()` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:55` | GUI boot | service at `:49`, disposal at `:56` |
| `B61` | apply: carrier loss unobserved | a carrier drop is never reported to the model, so its state never returns to `loading` | `...(options.carrierFailed === undefined ? {} : { carrierFailed: options.carrierFailed }),` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:88` | `createWorkspaceStateStream` called without `carrierFailed` | the package's own `apply` always passes it (`:52`) |
| `B62` | stream: baseline frame | the projection is replaced, `phase` becomes `ready`, `state` becomes `idle` | `isSnapshot: (frame): frame is WorkspaceBaselineFrame => frame.type === 'baseline',` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:92` | first connect | `replace` increments take the same path (`:101`) |
| `B63` | stream: increment dispatch (default) | one sink operation per frame type: `replace`/`upsert`/`remove`/`order`/`archived`/`pinned` | `switch (frame.type) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:100` | any increment | arms at `:101-117` |
| `B64` | model: unary success merged | the returned row appears before the follow frame arrives | `if (result.ok) this.upsert(result.value.workspace)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:100` | `create()` succeeds | also `:123` (rename) and `:180` (insertSessionBefore) |
| `B65` | model: initializeDefault ineligible | the caller receives `undefined` and no row is merged | `if (result.ok && result.value !== undefined) this.upsert(result.value.workspace)` (arm `no`) | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:111` | first use ineligible | |
| `B66` | model: delete echo | the row disappears immediately and subscribers are notified synchronously | `if (result.ok) this.remove(workspaceId, true)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:134` | `delete()` succeeds | |
| `B67` | model: optimistic reorder | the local order changes before the round trip | `this.installOrder(insertIdBefore(localOrder, workspaceId, beforeWorkspaceId))` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:151` | drag a Workspace | the helper no-ops on unknown ids (`B87`) |
| `B68` | model: superseded reorder reply | the reply installs no order; the newer request or frame stands | `if (requestGeneration === this.orderRequestGeneration` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:156` | two drags in flight | span continues at `:157` |
| `B69` | model: reconciled order (default) | the committed order is installed from the reply, or the last committed order on failure | `this.installOrder(result.ok ? result.value.workspaceIds : this.committedOrder, result.ok)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:158` | one drag | |
| `B70` | model: superseded archive reply | installs nothing | `if (result.ok && requestSeq === this.archiveRequestSeq) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:200` | archive then unarchive quickly | also `:220` (unarchive) |
| `B71` | model: archive set installed (default) | the set is installed and the Session's pin is dropped locally | `this.installPinned(this.pinnedSessionIds.filter(id => id !== sessionId))` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:204` | archive succeeds | the Host drops the pin in the same write |
| `B72` | model: superseded pin reply | installs nothing | `if (result.ok && requestSeq === this.pinRequestSeq) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:237` | pin then unpin quickly | also `:254` (unpin) |
| `B73` | model: pin set installed (default) | the complete pin set is installed | `this.installPinned(result.value.pinnedSessionIds)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:238` | `pinSession()` succeeds | |
| `B74` | model: removed id not resurrected | a delayed frame for a deleted Workspace is ignored; no row reappears | `if (this.removedIds.has(view.workspaceId)) return` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:385` | an upsert arrives after the delete | baseline filter at `:417`; the set is process-local |
| `B75` | model: older row rejected | a row with a lower `updatedAt` never overwrites a newer one | `if (installed !== undefined && Date.parse(view.updatedAt) < Date.parse(installed.updatedAt)) return` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:390` | a stream echo of an older row | |
| `B76` | model: unseen id ordering | the id is prepended to the committed order | `if (!this.committedOrder.includes(view.workspaceId)) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:391` | first upsert after reconnect | |
| `B77` | model: row placement | a new row is prepended; an existing row is replaced in place | `this.items = index === -1` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:394` | create, then rename | arms at `:395` and `:396` |
| `B78` | model: absent row removal | subscribers are still notified for an earlier increment's pending removal | `if (items.length === this.items.length) {` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:404` | a delete echo for a row an increment already removed | immediate flush at `:407` |
| `B79` | model: carrier loss | rows stay visible, `state` becomes `loading`, `error` is cleared | no predicate: `handleCarrierFailure(): void` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:312` | transport retry | |
| `B80` | model: non-remote stream failure | rethrown instead of becoming `state: 'error'` | `if (!isRemoteFailure(error)) throw error` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:323` | a protocol bug | cross: `@deepseek-ai/dsh-api-gateway` owns `isRemoteFailure` |
| `B81` | model: terminal stream failure | `state` becomes `error` and the failure is published in the snapshot | arm `no` of `B80`: `this.state = 'error'` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:324` | the stream ends with a Host `RemoteError` | |
| `B82` | client: create/initializeDefault failure | `WorkspaceCreateError` carrying `rpcError` | `if (!result.ok) throw new WorkspaceCreateError(result.error)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/service.ts:132` | create an invalid path | also `:138` |
| `B83` | client: archive failure | `WorkspaceArchiveError` carrying `rpcError`, so `workspace/session-active` is distinguishable | `if (!result.ok) throw new WorkspaceArchiveError(result.error)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/service.ts:160` | archive a busy Session without `stopActivity` | |
| `B84` | client: other command failure | plain `Error` with the operation name and Remote code | `if (!result.ok) throw commandError('rename', result.error)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/service.ts:144` | rename to a duplicate title | builder at `:189`; also `:155`, `:165`, `:170`, `:175`, `:184` |
| `B85` | client: success default | the projection value (or nothing for `void` verbs) is returned | `return result.value.workspace` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/service.ts:133` | rename succeeds | same pattern in every verb |
| `B86` | display title | an automatic title renders as the localized default; any other renders verbatim | `return title === DEFAULT_WORKSPACE_DIRECTORY ? localizedDefault : title` | `vendor/dsh-harness/packages/api/workspace-controller/src/default-workspace.ts:29` | stored title `default-workspace` in a `ja` UI | constant at `:16` |
| `B87` | model: optimistic no-op | no local reorder when the moved id or its anchor is absent, or the anchor is the id itself | `if (!ids.includes(id) \|\| (beforeId !== undefined && !ids.includes(beforeId)) \|\| beforeId === id)` | `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:461` | drag with an anchor deleted by another tab | |

Excluded, because nothing a caller observes changes: the `assertNever` backstops (`src/index.ts:264`, `src/client/index.ts:126`) are unreachable for a decoded frame; `WorkspaceFollower.push`'s closed guard (`src/feed.ts:160`), `wait`'s re-check (`src/feed.ts:193`) and the feed's missing-Workspace throw (`src/feed.ts:111`) are v8-ignored or defensive asserts; `installArchived`/`installPinned`/`installOrder` equality guards (`src/client/model.ts:360`, `:367`, `:379`) only suppress a notification; `invalidate`'s microtask coalescing (`src/client/model.ts:423-439`) and `flush`'s empty-listener guard (`:443`) change notification count, not snapshot content; `getSnapshot`/`refreshSnapshot` (`:343`, `:449`) are a memoization cache; `enqueue` (`src/commands.ts:235`) only serializes; `errorMessage` and `sameStrings` are pure helpers.

## Selection paths

A branch node with an outgoing edge (`B15`, `B26`, `B27`, `B31`, `B45`, `B67`, `B76`) is a step that decides *how* the arm continues; every other branch node ends its arm.

### Host Workspace commands and first-use directory

```mermaid
flowchart TD
  E1(["ctx.remote.workspace.create(path)"])
  E2(["ctx.remote.workspace.rename(workspaceId, title)"])
  E3(["ctx.remote.workspace.delete(workspaceId)"])
  E4(["ctx.remote.workspace.insertBefore(workspaceId, beforeWorkspaceId?)"])
  E5(["ctx.remote.workspace.insertSessionBefore(workspaceId, sessionId, beforeSessionId?)"])
  E6(["ctx.remote.workspace.archiveSession(sessionId, stopActivity?)"])
  E7(["ctx.remote.workspace.unarchiveSession(sessionId)"])
  E8(["ctx.remote.workspace.pinSession(sessionId)"])
  E9(["ctx.remote.workspace.unpinSession(sessionId)"])
  E10(["ctx.remote.workspace.initializeDefault(signal)"])
  E11(["Loader row: documentsDirectory and documentsLookupTimeoutMs"])
  E12(["defaultWorkspaceDirectory(documentsDirectory, signal)"])
  P1{"existing !== undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:49"}
  P2{"remoteErrorOf(error) !== undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:55"}
  P3{"title === ''<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:73"}
  P4{"title !== workspace.title<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:78"}
  P5{"candidate.title === title<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:80"}
  P6{"registry.delete is false<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:100"}
  P7{"workspace === undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:231"}
  P8{"error is not WorkspaceOrderInvalidError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:122"}
  P9{"error is not WorkspaceMoveInvalidError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:137"}
  P10{"request.stopActivity === true<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:166"}
  P11{"error instanceof WorkspaceUnknownSessionError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:169"}
  P12{"error instanceof WorkspaceActiveSessionError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:172"}
  P13{"error instanceof WorkspaceArchivedSessionPinError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:209"}
  P14{"workspace === undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:111"}
  P15{"directory === undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:46"}
  P16{"switch (platform)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:49"}
  P17{"directory is empty, or linux and equal to home<br/>vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:71"}
  P18{"paths.isAbsolute(directory)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:24"}
  P19{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/api/workspace-controller/src/default-directory.ts:44"}
  B01["B01 create: existing registration reused"]
  B02["B02 create: new registration (default)"]
  B03["B03 create: workspace/invalid-path"]
  B04["B04 dependency rejection unchanged"]
  B05["B05 rename: gateway/bad-request blank title"]
  B06["B06 rename: unchanged title, no write"]
  B07["B07 rename: workspace/name-conflict"]
  B08["B08 rename: title written (default)"]
  B09["B09 missing Workspace: workspace/not-found"]
  B10["B10 delete: registration removed (default)"]
  B11["B11 insertBefore: workspace/not-found"]
  B12["B12 insertBefore: complete order (default)"]
  B13["B13 insertSessionBefore: workspace/move-invalid"]
  B14["B14 insertSessionBefore: updated row (default)"]
  B15["B15 archive: running work stopped first"]
  B16["B16 unknown Session: session/not-found"]
  B17["B17 archive: workspace/session-active"]
  B18["B18 archive: complete set (default)"]
  B19["B19 unarchive: idempotent set (default)"]
  B20["B20 pin: gateway/bad-request archived Session"]
  B21["B21 pin: complete set (default)"]
  B22["B22 unpin: idempotent set (default)"]
  B23["B23 initializeDefault: undefined (ineligible)"]
  B24["B24 initializeDefault: durable Workspace (default)"]
  B25["B25 load: invalid documentsDirectory throws"]
  B26["B26 lookup: configured override used"]
  B27["B27 lookup: platform OS command"]
  B28["B28 lookup: unsupported platform throws"]
  B29["B29 lookup: disabled Linux Documents throws"]
  B30["B30 path: not fully qualified throws"]
  B31["B31 path: normalized (default)"]
  B32["B32 lookup: aborted"]
  B33["B33 lookup: candidate path (default)"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E1 -- "registry rejects" --> P2
  P2 -- "yes: already a RemoteError" --> B04
  P2 -- "no" --> B03
  E2 --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P4
  P4 -- "no" --> B06
  P4 -- "yes" --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> B08
  E3 --> P6
  P6 -- "yes: nothing deleted" --> B09
  P6 -- "no" --> B10
  E4 --> P8
  P8 -- "yes: another error class" --> B04
  P8 -- "no" --> B11
  E4 -- "resolves" --> B12
  E5 --> P7
  P7 -- "no" --> P9
  P9 -- "yes: another error class" --> B04
  P9 -- "no" --> B13
  E5 -- "resolves" --> B14
  E6 --> P10
  P10 -- "yes" --> B15
  B15 -- "then the registry write" --> P11
  P10 -- "no" --> P11
  P11 -- "yes" --> B16
  P11 -- "no" --> P12
  P12 -- "yes" --> B17
  P12 -- "no" --> B04
  E6 -- "resolves" --> B18
  E7 -- "always" --> B19
  E8 --> P11
  P11 -- "no" --> P13
  P13 -- "yes" --> B20
  P13 -- "no" --> B04
  E8 -- "resolves" --> B21
  E9 -- "always" --> B22
  E10 --> P14
  P14 -- "yes" --> B23
  P14 -- "no" --> B24
  E11 -- "set and not fully qualified" --> B25
  E12 --> P15
  P15 -- "no: override set" --> B26
  B26 -- "override validated" --> P18
  P15 -- "yes" --> P16
  P16 -- "darwin" --> B27
  P16 -- "win32" --> B27
  P16 -- "linux" --> B27
  P16 -- "default:" --> B28
  B27 -- "printed path checked" --> P17
  P17 -- "yes" --> B29
  P17 -- "no" --> P18
  P18 -- "no" --> B30
  P18 -- "yes" --> B31
  B31 -- "normalized" --> P19
  P19 -- "yes" --> B32
  P19 -- "no" --> B33
```

### Follow stream: access filtering and feed production

```mermaid
flowchart TD
  E13(["ctx.remote.workspace.follow(signal)"])
  E14(["ctx.on('domain/changed', handler)"])
  P20{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:89"}
  P21{"switch (frame.type)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:225"}
  P22{"visible(workspaceId)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:231"}
  P23{"delivered.has(workspaceId)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:234"}
  P24{"delivered.delete(frame.workspaceId)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:240"}
  P25{"some delivered and not visible<br/>vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:243"}
  P26{"change.domain !== 'workspace'<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:102"}
  P27{"change.table === ''<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:103"}
  P28{"change.operation !== 'put'<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:104"}
  P29{"knownIds.has(id)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:109"}
  P30{"orderChanged<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:107"}
  P31{"! sameStrings(archived, nextArchived)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:120"}
  P32{"! sameStrings(pinned, nextPinned)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:125"}
  P33{"change.table !== 'workspaces'<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:131"}
  P34{"change.operation === 'deleted'<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:132"}
  P35{"knownIds.delete(change.key)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:133"}
  P36{"knownIds.has(change.key)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/feed.ts:137"}
  B34["B34 follow: pre-aborted generation"]
  B35["B35 follow: filtered baseline"]
  B36["B36 follow: admitted upsert"]
  B37["B37 follow: delisted, replace frame"]
  B38["B38 follow: never delivered, no frame (default)"]
  B39["B39 follow: remove for a delivered id"]
  B40["B40 follow: order with a delisted id, replace"]
  B41["B41 follow: filtered order (default)"]
  B42["B42 follow: filtered archived set"]
  B43["B43 follow: filtered pinned set"]
  B44["B44 feed: no frame (default)"]
  B45["B45 feed: new Workspace upsert"]
  B46["B46 feed: order changed"]
  B47["B47 feed: archive set changed"]
  B48["B48 feed: pin set changed"]
  B49["B49 feed: deleted row remove"]
  B50["B50 feed: updated row upsert"]

  E13 --> P20
  P20 -- "yes" --> B34
  P20 -- "no" --> P21
  P21 -- "baseline" --> B35
  P21 -- "upsert" --> P22
  P21 -- "remove" --> P24
  P21 -- "order" --> P25
  P21 -- "archived" --> B42
  P21 -- "pinned" --> B43
  P22 -- "yes" --> B36
  P22 -- "no" --> P23
  P23 -- "yes" --> B37
  P23 -- "no" --> B38
  P24 -- "yes" --> B39
  P25 -- "yes" --> B40
  P25 -- "no" --> B41
  E14 --> P26
  P26 -- "no" --> B44
  P26 -- "yes" --> P27
  P27 -- "yes" --> P28
  P27 -- "no" --> P33
  P28 -- "yes" --> B44
  P28 -- "no" --> P29
  P29 -- "no: new id" --> B45
  P29 -- "yes: known" --> P30
  B45 -- "loop continues" --> P30
  P30 -- "yes" --> B46
  P30 -- "no" --> P31
  P31 -- "yes" --> B47
  P31 -- "no" --> P32
  P32 -- "yes" --> B48
  P32 -- "no" --> B44
  P33 -- "yes" --> B44
  P33 -- "no" --> P34
  P34 -- "yes" --> P35
  P34 -- "no" --> P36
  P35 -- "yes: was known" --> B49
  P35 -- "no" --> B44
  P36 -- "yes" --> B50
  P36 -- "no" --> B44
```

### Directory picker and Client projection

```mermaid
flowchart TD
  E15(["ctx.remote.directoryPicker.pick(signal)"])
  E16(["ctx.remote.directoryPicker.list(path, signal)"])
  E17(["ctx.remote.directoryPicker.createDirectory(path, name)"])
  E18(["Client plugin apply(ctx)"])
  E19(["createWorkspaceStateStream(remote, options)"])
  E20(["ClientWorkspaceModel command methods"])
  E21(["ctx.workspaces verbs"])
  E22(["workspaceDisplayTitle(title, localizedDefault)"])
  P40{"! request.success<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:90"}
  P41{"pick: capability.kind !== kind<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:111"}
  P42{"list: capability.kind !== kind<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:111"}
  P43{"createDirectory: capability.kind !== kind<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:111"}
  P44{"pick: signal.aborted<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:167"}
  P45{"list: signal.aborted<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:167"}
  P46{"list: error instanceof DirectoryPickerError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:140"}
  P47{"createDirectory: error instanceof DirectoryPickerError<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:140"}
  P49{"options.carrierFailed === undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:88"}
  P50{"frame.type === 'baseline'<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:92"}
  P51{"result.value !== undefined<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:111"}
  P52{"requestGeneration and frameGeneration still current<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:156"}
  P53{"result.ok and requestSeq === archiveRequestSeq<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:200"}
  P54{"result.ok and requestSeq === pinRequestSeq<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:237"}
  P55{"removedIds.has(view.workspaceId)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:385"}
  P56{"view.updatedAt less than installed.updatedAt<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:390"}
  P57{"! committedOrder.includes(view.workspaceId)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:391"}
  P58{"index === -1<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:394"}
  P59{"items.length === this.items.length<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:404"}
  P60{"! isRemoteFailure(error)<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:323"}
  P61{"! result.ok<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/service.ts:132"}
  P62{"title === DEFAULT_WORKSPACE_DIRECTORY<br/>vendor/dsh-harness/packages/api/workspace-controller/src/default-workspace.ts:29"}
  P63{"ids.includes(id) is false, anchor unknown, or anchor is id<br/>vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:461"}
  B51["B51 picker: directory-picker/unavailable"]
  B52["B52 picker: gateway/cancelled"]
  B53["B53 picker: mapped directory-picker code"]
  B54["B54 picker: gateway/internal"]
  B55["B55 picker: gateway/internal with prefix"]
  B56["B56 createDirectory: gateway/bad-request"]
  B57["B57 pick: path or null (default)"]
  B58["B58 list: listing (default)"]
  B59["B59 createDirectory: created path (default)"]
  B60["B60 apply: service installed, stream started"]
  B61["B61 stream: carrier loss unobserved"]
  B62["B62 stream: baseline applied"]
  B63["B63 stream: increment dispatched (default)"]
  B64["B64 model: unary success merged"]
  B65["B65 model: initializeDefault undefined"]
  B66["B66 model: delete echo immediate"]
  B67["B67 model: optimistic reorder"]
  B68["B68 model: superseded reorder reply"]
  B69["B69 model: reconciled order (default)"]
  B70["B70 model: superseded archive reply"]
  B71["B71 model: archive set installed (default)"]
  B72["B72 model: superseded pin reply"]
  B73["B73 model: pin set installed (default)"]
  B74["B74 model: removed id not resurrected"]
  B75["B75 model: older row rejected"]
  B76["B76 model: unseen id prepended to order"]
  B77["B77 model: new row prepended, known replaced"]
  B78["B78 model: absent row removal notifies"]
  B79["B79 model: carrier loss keeps rows"]
  B80["B80 model: non-remote stream failure rethrown"]
  B81["B81 model: stream failure published as error"]
  B82["B82 client: WorkspaceCreateError"]
  B83["B83 client: WorkspaceArchiveError"]
  B84["B84 client: plain Error"]
  B85["B85 client: value returned (default)"]
  B86["B86 display title substitution"]
  B87["B87 model: optimistic no-op"]

  E17 --> P40
  P40 -- "yes" --> B56
  P40 -- "no" --> P43
  P43 -- "yes" --> B51
  P43 -- "no" --> P47
  P47 -- "yes" --> B53
  P47 -- "no" --> B54
  E17 -- "resolves" --> B59
  E15 --> P41
  P41 -- "yes" --> B51
  P41 -- "no" --> P44
  P44 -- "yes" --> B52
  P44 -- "no" --> B55
  E15 -- "chooser returns" --> B57
  E16 --> P42
  P42 -- "yes" --> B51
  P42 -- "no" --> P45
  P45 -- "yes" --> B52
  P45 -- "no" --> P46
  P46 -- "yes" --> B53
  P46 -- "no" --> B54
  E16 -- "listing returned" --> B58
  E18 -- "apply runs" --> B60
  E19 --> P49
  P49 -- "yes" --> B61
  E19 --> P50
  P50 -- "yes" --> B62
  P50 -- "no" --> B63
  E20 --> P51
  P51 -- "yes" --> B64
  P51 -- "no" --> B65
  E20 -- "create, rename, insertSessionBefore succeed" --> B64
  E20 -- "delete succeeds" --> B66
  E20 -- "insertBefore computes the order" --> P63
  P63 -- "yes" --> B87
  P63 -- "no" --> B67
  B67 -- "reply arrives" --> P52
  P52 -- "yes" --> B69
  P52 -- "no" --> B68
  E20 -- "archive or unarchive reply" --> P53
  P53 -- "yes" --> B71
  P53 -- "no" --> B70
  E20 -- "pin or unpin reply" --> P54
  P54 -- "yes" --> B73
  P54 -- "no" --> B72
  E20 -- "upsert frame" --> P55
  P55 -- "yes" --> B74
  P55 -- "no" --> P56
  P56 -- "yes" --> B75
  P56 -- "no" --> P57
  P57 -- "yes" --> B76
  B76 -- "then placement" --> P58
  P57 -- "no" --> P58
  P58 -- "yes or no" --> B77
  E20 -- "remove echo" --> P59
  P59 -- "yes" --> B78
  E20 -- "carrier loss" --> B79
  E20 -- "stream failure" --> P60
  P60 -- "yes" --> B80
  P60 -- "no" --> B81
  E21 --> P61
  P61 -- "yes: create or initializeDefault" --> B82
  P61 -- "yes: archiveSession" --> B83
  P61 -- "yes: other verb" --> B84
  P61 -- "no" --> B85
  E22 --> P62
  P62 -- "yes or no" --> B86
```

## Invariants and traps

- `create` resolves by path before creating, so a second call is idempotent and never registers a duplicate row — `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:48`.
- Only `create`, `rename`, and `delete` run through `enqueue`; `insertBefore`, `insertSessionBefore`, `archiveSession`, `unarchiveSession`, `pinSession`, and `unpinSession` are un-serialized, so their failure mode is a registry state error rather than a queue — `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:46`, `:76`, `:99` versus `:112`, `:132`, `:162`.
- `rename` trims the title once and rejects a blank one *before* entering the queue — `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:72-75`.
- Archive and pin responses are always re-read from `ctx.workspaceRegistry` after the mutation, never derived from the mutation's return value, so concurrent writers cannot be missing from the response — `vendor/dsh-harness/packages/api/workspace-controller/src/commands.ts:182`, `:214`.
- The follow stream never emits `remove` for a Workspace it did not deliver, and never resurrects a removed id on the Client; delisting therefore becomes `replace` — `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:240`, `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:385`.
- `filtered()` clears and repopulates the `delivered` set, so after a `replace` the stream has forgotten every id not in the new baseline — `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:216-217`.
- `replace` is an ordinary increment, not a new generation's opening frame; the Client applies it like a baseline but does not treat it as a reconnect — `vendor/dsh-harness/packages/api/workspace-controller/src/types.ts:160-164`, `vendor/dsh-harness/packages/api/workspace-controller/src/client/index.ts:101-103`.
- A stream order outranks an older unary echo: `orderFrameGeneration` is bumped by `replaceBaseline` and `replaceOrder`, and the unary reply installs only when its captured generations still match — `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:265`, `:289`, `:156-159`.
- Notifications are coalesced per microtask; `invalidate(true)` flushes synchronously. Subscribers can observe fewer notifications than state mutations — `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:423-440`.
- `removedIds` is per-model and process-local, so a page reload forgets it — `vendor/dsh-harness/packages/api/workspace-controller/src/client/model.ts:80`.
- The documents lookup holds the registry mutation queue, and `documentsLookupTimeoutMs` (default `10_000`) bounds it; cancellation can stop the lookup but does not roll back a completed registration — `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:60`, `:106`.
- The localized default title depends on the stored title being exactly `default-workspace`; renaming away and back re-localizes the row — `vendor/dsh-harness/packages/api/workspace-controller/src/default-workspace.ts:16`, `:29`.
- `initializeDefault` signals ineligibility with `undefined`, not a rejection; a Client that only catches errors will render an empty list instead — `vendor/dsh-harness/packages/api/workspace-controller/src/index.ts:111`.
- The Remote namespace surface (`./typert`, `./remote` exports) is generated from the `@Remote` decorators in `src/index.ts` and `src/directory-picker.ts`; there is no hand-written namespace module — `vendor/dsh-harness/packages/api/workspace-controller/tsdown.config.ts:3`.

## Verify

```
pnpm exec vitest run packages/api/workspace-controller
pnpm exec tsc -b packages/api/workspace-controller/tsconfig.json
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the Client build face of the same package, not a nested workspace member.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/workspace-controller`
<!-- study:end -->
