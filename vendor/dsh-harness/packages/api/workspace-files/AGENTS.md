# @deepseek-ai/dsh-api-workspace-files

<!-- study:begin -->
## Scope

This package is the read-only file service the web GUI uses to preview what a Session's filesystem can read. It publishes one Host Remote namespace (`workspaceFiles`) whose methods page UTF-8 text, hand back bounded byte windows or complete files, report file metadata, list one directory, search the workspace by name or relative path, and stream change frames for one target; a Typert lookup turns the Session id on the wire into the workspace root those methods resolve against, and a browser half registers the `file` Client resource that follows a file's metadata. Every path, page, listing and search is bounded by the `Config` caps, and the package has no mutation operation at all.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin (Host service) | `import WorkspaceFiles from '@deepseek-ai/dsh-api-workspace-files'` then `ctx.plugin(WorkspaceFiles, config)`; `static inject = ['fs', 'sandboxPolicy', 'sessions', 'typert']` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:189` |
| Host Remote `read` | `remote.workspaceFiles.read(sessionId, path, range, signal)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:246` |
| Host Remote `readBytes` | `remote.workspaceFiles.readBytes(sessionId, path, options, signal)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:270` |
| Host Remote `stat` | `remote.workspaceFiles.stat(sessionId, path, signal)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:304` |
| Host Remote `list` | `remote.workspaceFiles.list(sessionId, path, signal)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:316` |
| Host Remote `search` | `remote.workspaceFiles.search(sessionId, request, signal)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:358` |
| Host Remote `changes` (stream) | `remote.workspaceFiles.changes(sessionId, path, signal)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:399` |
| Typert lookup `workspaceFileScope` | `ctx.typert.lookups.register('workspaceFileScope', …)`; Host-side id to root resolution before any method above | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:216` |
| Client plugin `apply` | `import { apply, inject } from '@deepseek-ai/dsh-api-workspace-files/client'`, then `ctx.plugin({ inject, apply })`; `inject = ['resources', 'remote', 'remote.workspaceFiles']` (`vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:17`) — verified by round 2: `vendor/dsh-harness/packages/api/workspace-files/src/client/AGENTS.md` | `vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:23` |
| Client `file` resource provider | `ctx.resources` opens `dsh-resource://file/session/<sessionId>/<path>` | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:52` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | path refused | `gateway/bad-request`, message `path is required`; nothing is touched | `path.length === 0` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:450` | `read(scope, '', {}, signal)` | reached from `read`, `readBytes`, `stat`, `list`; `search` takes no path |
| `B02` | entry missing | `workspace-file/not-found` with `{ path }` | `entry === undefined` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:455` | `stat(scope, 'missing.txt', signal)` | re-checked after resolution as `info === undefined` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:486`) |
| `B03` | not a regular file | `workspace-file/not-regular-file` with `kind` = the entry's type; a final symlink is refused even when it points inside the workspace | `entry.type !== 'file'` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:481` | `read(scope, 'docs', {}, signal)` where `docs` is a directory | repeated as `info.type !== 'file'` after `stat` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:489`); `list` has its own gate (B18) |
| `B04` | default page window | page starts at line 1 and holds up to `maxLines` lines; `offset`/`limit` echoed back | `range.offset === undefined` and `range.limit === undefined`; config `maxLines`=5000 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:195`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:417` | `read(scope, 'a.txt', {}, signal)` on a 10-line file returns all 10 lines with `eof: true` | the limit default is read at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:418`; `read` only |
| `B05` | page bounds refused | `gateway/bad-request`; the page is refused before any filesystem call | `limit > this.config.maxLines` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:419`) or `!Number.isSafeInteger(value) \|\| value < min` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:106`); config `maxLines`=5000 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:195`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:419` | `read(scope, 'a.txt', { limit: 5001 }, signal)` with default caps | a bad `limit` wins over a missing path because `resolvePage` runs first (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:253`) |
| `B06` | page above byte cap | `workspace-file/too-large` with `{ path, limit }`; refused, never shortened | `bytes > maxBytes`; config `maxBytes`=2097152 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:193`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:133` | `read(scope, 'giant-line.txt', {}, signal)` where the first line alone is 3 MiB | bytes are admitted before the segment is buffered (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:133`) |
| `B07` | page cut before EOF | page stops at `offset + limit - 1`; `eof: false`, the rest of the file is never decoded | `lineNumber > last` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:149` | `read(scope, 'a.txt', { offset: 1, limit: 2 }, signal)` on a 10-line file | the only early return; a short page is not an error |
| `B08` | page reaches EOF | full page with `eof: true`; an offset past the last line returns `text: ''`, `lines: 0`, `eof: true` | absence of B07 — the chunk loop completes and the trailing line is committed | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:165` | `read(scope, 'a.txt', { offset: 100 }, signal)` on a 10-line file | default path of `read`; `current.length > 0` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:164`) only avoids a spurious empty last line |
| `B09` | non-text refused | `workspace-file/not-text` with `{ path }` | `page.text.includes(NUL)` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:256`) or `isNotTextRefusal(error)` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:508`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:256` | `read(scope, 'logo.png', {}, signal)` | cross: `packages/fs/fs` owns `FS_NOT_TEXT`, matched by `code` only because the class differs across the package boundary (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:522`) |
| `B10` | byte window returned | `data` = at most `length` bytes from `offset`, `eof` from the file size; nothing decoded, nothing refused as binary | `window !== undefined` (range was supplied) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:280` | `readBytes(scope, 'a.bin', { range: { offset: 0, length: 16 } }, signal)` | `eof` falls back to `data.length < length` when the backend omits `size` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:283`) |
| `B11` | complete-file bytes returned | whole file as `Uint8Array`, `eof: true`, under the `maxFileBytes` cap | `options.range === undefined`; config `maxFileBytes`=33554432 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:194`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:277` | `readBytes(scope, 'a.bin', {}, signal)` | default path of `readBytes`; the cap is delegated to `fs.readBytes` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:287`) |
| `B12` | baseFile-relative resolution | `path` is resolved from `baseFile`'s directory before the file gates run | `options.baseFile === undefined` (arm: `baseFile` given) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:278` | `readBytes(scope, 'img/b.png', { baseFile: 'docs/a.md' }, signal)` | the base file passes the same regular-file gates (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:409`) |
| `B13` | non-relative target with baseFile | `gateway/bad-request`, `path must be relative when baseFile is provided` | `relative.length === 0 \|\| relative.startsWith('/') \|\| /^[a-z][a-z\d+.-]*:/iu.test(relative) \|\| relative.includes(NUL)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:406` | `readBytes(scope, '/etc/hosts', { baseFile: 'docs/a.md' }, signal)` | backslashes are normalised to `/` first (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:405`) |
| `B14` | byte window above cap | `workspace-file/too-large` with `{ path, limit }` | `length > this.config.maxBytes`; config `maxBytes`=2097152 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:193`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:432` | `readBytes(scope, 'a.bin', { range: { length: 3145728 } }, signal)` | the complete-file cap does not apply to a window (B16) |
| `B15` | byte window bounds refused | `gateway/bad-request`, `offset plus length must stay a safe integer`, or the integer gate's message | `offset + length > Number.MAX_SAFE_INTEGER` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:429`) or `!Number.isSafeInteger(value) \|\| value < min` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:106`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:429` | `readBytes(scope, 'a.bin', { range: { offset: Number.MAX_SAFE_INTEGER, length: 2 } }, signal)` | `offset` defaults to 0 and `length` to `maxBytes` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:427`) |
| `B16` | complete file above cap | `workspace-file/too-large` with `{ path, limit: maxFileBytes }` | `cause.code === 'FS_TOO_LARGE'`; config `maxFileBytes`=33554432 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:194`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:288` | `readBytes(scope, 'big.bin', {}, signal)` on a 40 MiB file | cross: `packages/fs/fs` raises the code; every other cause is rethrown unchanged (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:291`) |
| `B17` | stat identity | `{ absolutePath, version, bytes? }` without content | absence of B01–B03 — `locateFile` returns | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:496` | `stat(scope, 'a.txt', signal)` | default path of `stat`; `bytes` is omitted when the backend reports no size (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:499`) |
| `B18` | not a directory | `workspace-file/not-directory` with `kind` = the entry's type | `entry.type !== 'directory' && entry.type !== 'symlink'` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:322`); a link that resolves elsewhere fails `info?.type !== 'directory'` (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:332`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:322` | `list(scope, 'a.txt', signal)` | `list` follows a final link on purpose (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:319`); `read` does not (B03) |
| `B19` | directory outside workspace | `workspace-file/outside-workspace` with `{ path }` | `!this.ctx.fs.contains(root, target)` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:464` | `list(scope, '../outside', signal)` where `outside` is a sibling of the workspace | cross: `packages/fs/fs` owns containment; file reads never call this gate |
| `B20` | listing cut at entry cap | first `maxEntries` children returned, `truncated: true` | `children.length > this.config.maxEntries`; config `maxEntries`=2000 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:196`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:340` | `list(scope, '.', signal)` in a directory of 2001 entries with default caps | slice and flag are computed from the same array (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:339`) |
| `B21` | listing returned | `{ path, entries, truncated: false }`; `path` is `''` for the workspace root, `size` rides only on regular files | absence of B18–B20 | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:337` | `list(scope, '.', signal)` | default path of `list`; `workspacePathOf` returns `''` at the root (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:175`), `directoryEntry` drops an absent size (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:184`) |
| `B22` | blank query | `gateway/bad-request`, `query must not be blank` | `query.length === 0` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:365` | `search(scope, { query: '   ', excludedPaths: [], includeHidden: false, respectGitignore: true }, signal)` | the query is trimmed first (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:364`) |
| `B23` | workspace root missing | `workspace-file/not-found` for the root path | `info === undefined` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:370` | search after the workspace directory was deleted | the root comes from `workspaceFileScope`, never from the request |
| `B24` | workspace root not a directory | `workspace-file/not-directory` with the root's kind | `info.type !== 'directory'` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:373` | a Session whose header `cwd` names a regular file | |
| `B25` | no subprocess provider | `workspace-file/search-failed`, `Workspace file search requires a subprocess provider` | `subprocess === undefined` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:377` | a deployment without `dsh-subprocess-local` | cross: `packages/subprocess/subprocess` provides the service; `search` is the only method that needs it |
| `B26` | path-mode matches | matches are entries whose `/`-joined workspace-relative path contains the query | `const byPath = spec.query.includes('/')` (arm: `true`) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:66` | `search(scope, { query: 'docs/api', … }, signal)` | the same predicate also admits inferred ancestor directories (`vendor/dsh-harness/packages/api/workspace-files/src/search.ts:70`) |
| `B27` | name-mode matches | matches are entries whose basename contains the query | `spec.query.includes('/')` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:66` | `search(scope, { query: 'readme', … }, signal)` | default path of the match domain |
| `B28` | hidden entries participate | hidden files and directories can match; VCS metadata still cannot | `spec.includeHidden ? ['--hidden'] : []` | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:80` | `search(scope, { query: '.env', includeHidden: true, … }, signal)` | request field, no config key; default `false` leaves `--hidden` off |
| `B29` | ignore rules off | rg's native ignore rules are disabled, so ignored files can match | `spec.respectGitignore ? [] : ['--no-ignore']` | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:81` | `search(scope, { query: 'dist', respectGitignore: false, … }, signal)` | `VCS_NAMES` are excluded regardless (`vendor/dsh-harness/packages/api/workspace-files/src/search.ts:36`) |
| `B30` | file cap reached | rg is terminated after `maxEntries` listed files; results kept, `incomplete: true` | `listed === spec.maxEntries`; config `search.maxEntries`=100000 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:199`) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:91` | a search in a workspace holding 100 001 files | the record that trips the cap is not admitted (`vendor/dsh-harness/packages/api/workspace-files/src/search.ts:91` runs before `admit`) |
| `B31` | search timed out | `workspace-file/search-failed`, `Workspace file search timed out…`; rejection, not partial results | `timeout.abort(new RemoteError('workspace-file/search-failed', 'Workspace file search timed out; narrow the workspace or increase search.timeoutMs', {}))` on expiry; config `search.timeoutMs`=30000 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:201`) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:62` | a search that outlives the deadline on a network volume | the deadline is combined with the caller signal (`vendor/dsh-harness/packages/api/workspace-files/src/search.ts:64`) |
| `B32` | search process could not run | `workspace-file/search-failed`, `Could not launch or read workspace file search…` | `catch (cause: unknown)` around spawn and read (arm: spawn/read threw) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:102` | a subprocess provider that cannot execute the packaged `rg` binary | the caller's abort is rethrown first (`vendor/dsh-harness/packages/api/workspace-files/src/search.ts:103`) |
| `B33` | unusable ripgrep exit | `workspace-file/search-failed` naming exit code, signal and retained stderr | `!stopped && (outcome.signal !== null \|\| (outcome.exitCode !== 0 && outcome.exitCode !== 1 && outcome.exitCode !== 2))` | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:109` | rg killed by a signal, or exit 3 | exit 1 (no matches) and exit 2 (partial) are not failures |
| `B34` | result cap cut | first `maxResults` matches returned, `truncated: true` | `matches.length > spec.maxResults`; config `search.maxResults`=512 (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:198`) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:118` | a query matching 513 entries | sort by depth then path runs first (`vendor/dsh-harness/packages/api/workspace-files/src/search.ts:112`) |
| `B35` | search result returned | `{ matches, truncated, incomplete }`; exit 1 yields an empty `matches` | absence of B30–B34 — rg exits 0 or 1 within every cap | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:119` | `search(scope, { query: 'readme', … }, signal)` on a small workspace | default path of `search` |
| `B36` | partial discovery reported | results returned with `incomplete: true` | `stopped \|\| outcome.exitCode === 2` (arm: exit 2) | `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:119` | an unreadable subdirectory makes rg exit 2 | shares the flag with B30 but not the cause |
| `B37` | watched directory outside workspace | `workspace-file/outside-workspace`; no frame is yielded | `info?.type === 'directory' && !this.ctx.fs.contains(root, target)` | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:71` | `changes(scope, '../outside', signal)` where the target is a directory outside the root | cross: `packages/fs/fs`; a file outside the workspace is watchable (file-read authority) |
| `B38` | watch unsupported | `workspace-file/watch-unsupported` with the backend's message; no `ready` | `catch (error)` around `fs.watch` | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:84` | a backend with no watcher for the target | an abort during initialization returns instead (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:85`); the error is wrapped at `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:87` |
| `B39` | generation ends before ready | the stream ends with no frame at all | `root === undefined \|\| aborted() \|\| follower.isClosed` (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:60`) or `target === undefined \|\| aborted()` (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:65`) | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:60` | the caller aborts while the workspace root is still resolving | a cancelled generation never acquires a watcher |
| `B40` | ready frame | `{ kind: 'ready' }` once the target watcher is active; changes queued during setup follow | watcher installed — `yield { kind: 'ready' }` | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:92` | first frame of `changes(scope, 'a.txt', signal)` | default path of `changes`; emitted after `fs.watch` resolves (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:79`) |
| `B41` | unrelated invalidation skipped | an `fs/observed` event for another target produces no frame | `observed.targetKey !== target.targetKey` | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:94` | another file is written while this watch is open | every generation subscribes to the shared `fs/observed` event (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:22`) |
| `B42` | change frame with version | `{ kind: 'change', change: { absolutePath, version } }` | `info !== undefined` (arm: `true`) | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:100` | `touch a.txt` after the watch opened | each frame restats, so `version` is current at delivery |
| `B43` | change frame absent | `{ kind: 'change', change: { absolutePath, absent: true } }` | `info !== undefined` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:102` | `rm a.txt` while the watch is open | a missing file stays watchable for re-creation |
| `B44` | live header scope | scope resolved from the live Session header; no Agent activation, no event-body read | `live === undefined` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:224` | a running Session calls `read` | the header is read at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:223`; cross: `packages/session/session` owns it |
| `B45` | persisted header scope | a cold Session resolves through `sessionPersistence.stat` | `live === undefined` (arm: `true`) | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:224` | a Client opens an old Session's file after a restart | cross: `packages/session/session-persistence`; without it a cold Session falls to B46 |
| `B46` | unknown session | the lookup resolves `undefined`, which the Gateway reports as `gateway/lookup-not-found` | `header === undefined` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:228` | `dsh-resource://file/session/<unknown>/a.txt` | cross: `packages/api/gateway` owns the not-found mapping |
| `B47` | sandbox-root fallback | `workspaceRoot` is the sandbox policy root when the header carries no `cwd` | `header.cwd ?? scope.sandboxPolicy.workspaceRoot` | `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:231` | a Session created without a `cwd` | cross: `packages/sandbox/sandbox-policy` owns the root |
| `B48` | unsupported address | one `ok:false` frame with `workspace-file/unsupported-address`, then the stream ends | `parsed === undefined` | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:121` | `dsh-resource://message/abc` | cross: `packages/util/workspace-path` owns the address grammar |
| `B49` | session-less address | one `ok:false` frame with `workspace-file/unknown-workspace`, then the stream ends | `parsed.scope === 'session'` (arm: `false`, the `absolute` scope) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:122` | `dsh-resource://file/absolute/etc/hosts` | the Client never borrows a Tab Session |
| `B50` | session address accepted | the Host call is authorized by the address's own Session id | `parsed.scope === 'session'` (arm: `true`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:122` | `dsh-resource://file/session/s1/a.txt` | default path of `resolve` |
| `B51` | observation ended before ready | one `stat` result frame, then the stream ends; no change following | `!await notices.ready` | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:69` | a `watch-unsupported` failure for the target | a cancelled resource returns without a frame (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:70`) |
| `B52` | first stat failed | the failure frame is yielded; the address stays followed and can recover | `first.ok` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:78` | the file was deleted after the address was opened | `current` stays `undefined`, so the loop keeps restatting |
| `B53` | first stat succeeded | `{ ok: true, value: { absolutePath, version, bytes? } }` | `first.ok` (arm: `true`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:78` | opening an existing file | default path; `notices.bind(absolutePath)` keys later frames (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:79`) |
| `B54` | absent notice while gone suppressed | no frame; the stream keeps waiting | `current === undefined` (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:87`) and `notice.kind === 'absent'` (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:89`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:89` | a second `absent` notice after the first | a `changed` or `refresh` notice revives a gone file; only `absent` is suppressed while gone — verified by round 2: `vendor/dsh-harness/packages/api/workspace-files/src/client/AGENTS.md` |
| `B55` | duplicate version suppressed | no frame for a `changed` notice at a version the consumer already holds; a `refresh` at the same version still re-stats and re-emits | `notice.version === current.version`, reached only under `notice.kind === 'changed'` (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:90`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:93` | a touch that leaves the version token unchanged | versions are opaque and never parsed (`vendor/dsh-harness/packages/api/workspace-files/src/types.ts:34`); `refresh` is the one notice that bypasses this dedupe — verified by round 2: `vendor/dsh-harness/packages/api/workspace-files/src/client/AGENTS.md` |
| `B56` | re-stat failed | `ok:false` frame, `current` cleared; following continues | `!again.ok` | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:98` | the file is replaced by a directory | |
| `B57` | re-stat succeeded | a new metadata frame with the current `absolutePath`, `version`, `bytes` | no suppression fired — the notice loop's default arm | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:103` | the file is written and its version changes | default path of the notice loop; the follower rebinds to the new absolute path (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:103`) |
| `B58` | ready frame | every follower becomes ready; a re-`ready` after reconnect also queues a `refresh` for existing followers | `case 'ready':` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:158` | first frame of a new Host generation | `item.accept()` resets the supervisor backoff (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:159`); the refresh is at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:163` |
| `B59` | change frame | the frame's edit is queued to every follower of the target | `case 'change': {` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:167` | the Host yields a change for `a.txt` | edit mapping at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:211` |
| `B60` | matching notice delivered | the notice reaches the consumer and may cause a re-stat | `next.notice.kind === 'refresh' \|\| this.hostKey === undefined \|\| next.key === this.hostKey` (arm: `true`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:86` | a change for the file whose absolute path was bound after `stat` | keys are backslash-normalised on both sides (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:22`) |
| `B61` | unrelated notice dropped | no notice reaches this consumer | the same predicate, arm: `false` — bound path and a different `key` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:86` | a change for a sibling file while this resource follows `a.txt` | before binding, every notice passes (B60) |
| `B62` | stream ended | all followers end quietly; each keeps its last metadata until reopened | `} catch {` after the `for await` (arm: iteration threw or ended) | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:177` | a normal Host end, which the supervisor's `ended` reports as a plain `Error` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:130`) | `close()` disposes the Host stream and clears followers (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:185`); a carrier loss is retried and reopens the generation instead (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:132`) — verified by round 2: `vendor/dsh-harness/packages/api/workspace-files/src/client/AGENTS.md` |

## Selection paths

Host Remote methods: the shared `inspect`/`locateFile` gates are drawn once; the fan-out after them is per method.

```mermaid
flowchart TD
  E1(["read: remote.workspaceFiles.read(sessionId, path, range, signal)"])
  E2(["readBytes: remote.workspaceFiles.readBytes(sessionId, path, options, signal)"])
  E3(["stat: remote.workspaceFiles.stat(sessionId, path, signal)"])
  E4(["list: remote.workspaceFiles.list(sessionId, path, signal)"])
  E5(["search: remote.workspaceFiles.search(sessionId, request, signal)"])
  E6(["changes: remote.workspaceFiles.changes(sessionId, path, signal)"])

  E1 --> P4
  P4{"range.offset === undefined / range.limit === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:417-418"}
  P4 -- "either omitted" --> B04["B04 default page window"]
  P4 -- "both given" --> P5
  P5{"limit > this.config.maxLines<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:419"}
  P5 -- "yes" --> B05["B05 page bounds refused"]
  P5 -- "no" --> P1

  E2 --> P9
  P9{"options.range === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:277"}
  P9 -- "yes (no range)" --> P12
  P9 -- "no (range given)" --> P11
  P11{"offset + length > Number.MAX_SAFE_INTEGER<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:429"}
  P11 -- "yes" --> B15["B15 byte window bounds refused"]
  P11 -- "no" --> P10
  P10{"length > this.config.maxBytes<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:432"}
  P10 -- "yes" --> B14["B14 byte window above cap"]
  P10 -- "no" --> P12
  P12{"options.baseFile === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:278"}
  P12 -- "yes" --> P1
  P12 -- "no" --> P13
  P13{"relative is empty, absolute, a URL or NUL-bearing<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:406"}
  P13 -- "yes" --> B13["B13 non-relative target with baseFile"]
  P13 -- "no" --> B12["B12 baseFile-relative resolution"]

  E3 --> P1
  E4 --> P1

  P1{"path.length === 0<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:450"}
  P1 -- "yes" --> B01["B01 path refused"]
  P1 -- "no" --> P2
  P2{"entry === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:455"}
  P2 -- "yes" --> B02["B02 entry missing"]
  P2 -- "no: read/readBytes/stat" --> P3
  P2 -- "no: list" --> P16
  P3{"entry.type !== 'file'<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:481"}
  P3 -- "yes" --> B03["B03 not a regular file"]
  P3 -- "no: stat" --> B17["B17 stat identity"]
  P3 -- "no: read" --> P6
  P3 -- "no: readBytes" --> P15

  P6{"bytes > maxBytes<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:133"}
  P6 -- "yes" --> B06["B06 page above byte cap"]
  P6 -- "no" --> P7
  P7{"lineNumber > last<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:149"}
  P7 -- "yes" --> B07["B07 page cut before EOF"]
  P7 -- "no" --> P8
  P8{"page.text.includes(NUL)<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:256"}
  P8 -- "yes" --> B09["B09 non-text refused"]
  P8 -- "no" --> B08["B08 page reaches EOF"]

  P15{"window !== undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:280"}
  P15 -- "yes" --> B10["B10 byte window returned"]
  P15 -- "no" --> P14
  P14{"cause.code === 'FS_TOO_LARGE'<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:288"}
  P14 -- "yes" --> B16["B16 complete file above cap"]
  P14 -- "no" --> B11["B11 complete-file bytes returned"]

  P16{"entry.type !== 'directory' && entry.type !== 'symlink'<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:322"}
  P16 -- "yes" --> B18["B18 not a directory"]
  P16 -- "no" --> P17
  P17{"!this.ctx.fs.contains(root, target)<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:464"}
  P17 -- "yes" --> B19["B19 directory outside workspace"]
  P17 -- "no" --> P18
  P18{"children.length > this.config.maxEntries<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:340"}
  P18 -- "yes" --> B20["B20 listing cut at entry cap"]
  P18 -- "no" --> B21["B21 listing returned"]

  E5 --> P19
  P19{"query.length === 0<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:365"}
  P19 -- "yes" --> B22["B22 blank query"]
  P19 -- "no" --> P20
  P20{"info === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:370"}
  P20 -- "yes" --> B23["B23 workspace root missing"]
  P20 -- "no" --> P21
  P21{"info.type !== 'directory'<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:373"}
  P21 -- "yes" --> B24["B24 workspace root not a directory"]
  P21 -- "no" --> P22
  P22{"subprocess === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:377"}
  P22 -- "yes" --> B25["B25 no subprocess provider"]
  P22 -- "no" --> P23
  P23{"query '/', includeHidden, respectGitignore<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:66,80,81"}
  P23 -- "query contains '/'" --> B26["B26 path-mode matches"]
  P23 -- "query has no '/'" --> B27["B27 name-mode matches"]
  P23 -- "includeHidden true" --> B28["B28 hidden entries participate"]
  P23 -- "respectGitignore false" --> B29["B29 ignore rules off"]
  P23 -- "defaults, none of the above" --> P24
  P24{"spawn or read throws<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:102"}
  P24 -- "yes" --> B32["B32 search process could not run"]
  P24 -- "no" --> P25
  P25{"deadline expires<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:61-62"}
  P25 -- "yes" --> B31["B31 search timed out"]
  P25 -- "no" --> P26
  P26{"!stopped && signal set or exit not 0/1/2<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:109"}
  P26 -- "yes" --> B33["B33 unusable ripgrep exit"]
  P26 -- "no" --> P27
  P27{"listed === spec.maxEntries<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:91"}
  P27 -- "yes (file cap reached)" --> B30["B30 file cap reached"]
  P27 -- "no" --> P28
  P28{"stopped || outcome.exitCode === 2<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:119"}
  P28 -- "yes (exit 2)" --> B36["B36 partial discovery reported"]
  P28 -- "no" --> P29
  P29{"matches.length > spec.maxResults<br/>vendor/dsh-harness/packages/api/workspace-files/src/search.ts:118"}
  P29 -- "yes" --> B34["B34 result cap cut"]
  P29 -- "no" --> B35["B35 search result returned"]

  E6 --> P32
  P32{"root === undefined || aborted() || follower.isClosed<br/>vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:60"}
  P32 -- "yes (setup aborted)" --> B39["B39 generation ends before ready"]
  P32 -- "no" --> P30
  P30{"info?.type === 'directory' && !contains(root, target)<br/>vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:71"}
  P30 -- "yes" --> B37["B37 watched directory outside workspace"]
  P30 -- "no" --> P31
  P31{"fs.watch throws<br/>vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:84-87"}
  P31 -- "yes" --> B38["B38 watch unsupported"]
  P31 -- "no" --> B40["B40 ready frame"]
  P31 -- "no, generation live" --> P33
  P33{"observed.targetKey !== target.targetKey<br/>vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:94"}
  P33 -- "yes" --> B41["B41 unrelated invalidation skipped"]
  P33 -- "no" --> P34
  P34{"info !== undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:100"}
  P34 -- "yes" --> B42["B42 change frame with version"]
  P34 -- "no" --> B43["B43 change frame absent"]
```

The Session-to-root lookup every Host method runs first:

```mermaid
flowchart TD
  E7(["typert lookup: workspaceFileScope.resolve(sessionId)"])
  E7 --> P40
  P40{"live === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:224"}
  P40 -- "no (live header)" --> P42
  P40 -- "yes (cold session)" --> P41
  P41{"header === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:228"}
  P41 -- "yes (no stored header)" --> B46["B46 unknown session"]
  P41 -- "no (persisted header)" --> P42
  P42{"header.cwd ?? scope.sandboxPolicy.workspaceRoot<br/>vendor/dsh-harness/packages/api/workspace-files/src/index.ts:231"}
  P42 -- "cwd absent" --> B47["B47 sandbox-root fallback"]
  P42 -- "cwd present (live)" --> B44["B44 live header scope"]
  P42 -- "cwd present (cold)" --> B45["B45 persisted header scope"]
```

The browser half: address to frames, and the feed frames it consumes.

```mermaid
flowchart TD
  E8(["file resource: provider open(address, { signal })"])
  E8 --> P50
  P50{"parsed === undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:121"}
  P50 -- "yes" --> B48["B48 unsupported address"]
  P50 -- "no" --> P51
  P51{"parsed.scope === 'session'<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:122"}
  P51 -- "no (absolute)" --> B49["B49 session-less address"]
  P51 -- "yes (session address)" --> B50["B50 session address accepted"]
  P51 -- "yes, then follow and stat" --> P52
  P52{"!await notices.ready<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:69"}
  P52 -- "yes (ended before ready)" --> B51["B51 observation ended before ready"]
  P52 -- "no" --> P53
  P53{"first.ok<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:78"}
  P53 -- "no" --> B52["B52 first stat failed"]
  P53 -- "yes (first frame)" --> B53["B53 first stat succeeded"]
  P53 -- "yes, then frames" --> P60
  P60{"frame.kind: ready or change<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:157"}
  P60 -- "ready" --> B58["B58 ready frame"]
  P60 -- "change" --> B59["B59 change frame"]
  P60 -- "change, then follower filter" --> P61
  P60 -- "end or failure" --> B62["B62 stream ended"]
  P61{"refresh, unbound, or matching path<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:86"}
  P61 -- "no (bound, other path)" --> B61["B61 unrelated notice dropped"]
  P61 -- "yes (matching)" --> B60["B60 matching notice delivered"]
  P61 -- "yes, then dedupe" --> P54
  P54{"current === undefined and notice absent<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:87-89"}
  P54 -- "yes" --> B54["B54 absent notice while gone suppressed"]
  P54 -- "no" --> P55
  P55{"notice.version === current.version<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:93"}
  P55 -- "yes" --> B55["B55 duplicate version suppressed"]
  P55 -- "no" --> P56
  P56{"!again.ok<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:98"}
  P56 -- "yes" --> B56["B56 re-stat failed"]
  P56 -- "no" --> B57["B57 re-stat succeeded"]
```

## Invariants and traps

- `read` resolves the page window before touching the filesystem, so a bad `limit` or `offset` wins over a missing path — enforced at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:253`.
- `inspect` gates the requested path with `lstat` before `resolve` follows the final component, so a symlink is refused for `read`/`readBytes`/`stat` even when it points inside the workspace — enforced at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:454`; `list` deliberately follows it instead (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:329`).
- File reads are not workspace-contained; only `list`, directory `changes` and `search` are. The containment call is `fs.contains` at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:464` and `vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:71`, and `search` gets it from `cwd` at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:381`.
- `read` never reads past the page: the cutter returns at the first line past the window (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:149`) and admits each in-page segment against the byte cap before buffering it (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:133`), so one giant line cannot grow memory past `maxBytes`.
- A page's `version` comes from the one `stat` taken before the stream (`vendor/dsh-harness/packages/api/workspace-files/src/index.ts:254`); a page can therefore carry a version older than its content. Callers compare, they do not assume freshness.
- `statOf` omits `bytes` when the backend reports no size — `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:499` — so every `bytes` consumer must accept a missing field.
- Listing slice and `truncated` must be computed from the same array — `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:339` — or a cut listing reports the wrong flag.
- Cross-package error codes are matched by `code`, never by class identity: `FS_TOO_LARGE` at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:288` and `FS_NOT_TEXT` at `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:522`, because the class belongs to whichever `dsh-fs` instance loaded.
- Every other cause is rethrown unchanged — `vendor/dsh-harness/packages/api/workspace-files/src/index.ts:291` — so a filesystem error keeps its own type through `readBytes`.
- `changes` yields `ready` only after `fs.watch` resolves (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:92`); a generation cancelled during setup ends with no frame at all (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:60`), which consumers must treat as "no answer", not "nothing changed".
- The Client provider never throws inside its stream; every failure is an `ok:false` frame — stated at `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:18`.
- A failed `stat` does not end the follow: `current` becomes `undefined` and the address stays followed so a later write can revive it (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:98`). Treating an error frame as terminal is the trap.
- Follower keys are backslash-normalised on both sides (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:22`) and an edit notice matches only its own bound key, or any key before `bind(stat.absolutePath)` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:86`); before binding every notice passes. A `refresh` notice matches whatever is bound, because the feed pushes it with an empty key (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:163`) — verified by round 2: `vendor/dsh-harness/packages/api/workspace-files/src/client/AGENTS.md`.
- VCS metadata (`.git`, `.svn`, …) is excluded from search regardless of `includeHidden`/`respectGitignore` — `vendor/dsh-harness/packages/api/workspace-files/src/search.ts:36` — and is not a configurable knob.
- The public error-code set is closed: `RemoteErrorDetailsMap` is augmented in `vendor/dsh-harness/packages/api/workspace-files/src/types.ts:206`; a new failure without an entry there is a typing break, and callers branch on the code, never the message.
- The Server-side `read` and `stat` accept absolute paths outside the workspace; `list` and directory watches do not. A caller that assumes one containment rule for all methods will be wrong in exactly one direction.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/api/workspace-files/tests
cd vendor/dsh-harness && pnpm vitest run packages/api/workspace-files/tests/read.spec.ts
```

The suites drive a real local backend over a temp workspace plus an outside sibling (`vendor/dsh-harness/packages/api/workspace-files/tests/harness.ts:2`), which is the only fixture that can exercise the symlink, byte-cap and non-text gates; the Client half is driven by a scripted Remote (`vendor/dsh-harness/packages/api/workspace-files/tests/fake-remote.client.ts`).

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/api/workspace-files/src/client/` | Owns a second plugin entry point exported as `./client`: `apply` registers the `file` resource provider, declared by `package.json`'s `dsh.client.inject`. This file records the client entry's branch set at the export boundary (B48–B62); the deeper provider/feed lifecycle rules belong to that directory's own round. | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/workspace-files`
<!-- study:end -->
