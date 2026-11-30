# deepseek-chat-import

<!-- study:begin -->
## Scope

Turns one browser-uploaded `deepseek_data-*.zip` (chat.deepseek.com export, `export_format_version: 3`) into stored DSH Sessions inside a Workspace the caller names. The Host half owns one owner-only upload route, one Remote method that reports the archive size limit, and the conversion pipeline (ZIP re-read from memory → `chat_session_index.json` ranking → image attachments → seed-event log → `SessionPersistence`); the browser half owns the `sidebar.session.action` entry button, its dialog, and the `application/x-ndjson` answer reader. Callers get back a summary: workspace id/path, the written `sessionIds` newest-first, `conversationCount`, `omittedByLimit`, and a `skipped` list with one reason per conversation that lost. Nothing under this directory is written to disk; the archive lives in memory for the length of the request.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host HTTP route | `POST /api/deepseek-chat-import/archive?workspaceId=<id>`, `content-type: application/octet-stream`, raw ZIP body | registered at `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:94`, handler at `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:65` |
| Remote method | `ctx.remote.deepseekChatImport.limits(signal)` → `{ maxUploadBytes }` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:112` |
| Browser slot layer | `sidebar.session.action` id `deepseek-chat-import`, wrapping the New-session row | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/client/mount.ts:43` |
| Exported fn | `importDeepseekChatExport(deps, request, signal)` (dep-injected, no Context) | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:153` |
| Exported fn | `convertConversation(file, options)` / `selectBranch(file)` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:139` / `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:98` |
| Service unload | disposing the plugin fiber aborts the running import and awaits it | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:97` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | wrong media type | `415` with the plain-text body `content type must be application/octet-stream`; no slot taken, no body buffered | `if (mediaType !== 'application/octet-stream') {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:68` | `POST /api/deepseek-chat-import/archive?workspaceId=ws1` with `content-type: application/zip` | checked before the query string, so a bad type hides a bad `workspaceId` |
| `B02` | missing workspace id | `400` with the plain-text body `workspaceId is required` | `if (workspaceId === null \|\| workspaceId === '')` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:72` | `POST /api/deepseek-chat-import/archive` with no query string | the Browser always sends one (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/client/upload.ts:119`) |
| `B03` | slot busy | `200` NDJSON carrying exactly one `{"type":"outcome","outcome":{"ok":false,"error":{"reason":"busy",…}}}`; body cancelled | `if (claim === undefined) {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:74` | two tabs uploading at once | slot is `this.active` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:121`); one import per plugin instance |
| `B04` | unknown workspace | `200` NDJSON outcome `workspace-not-found` naming the id; nothing written | `if (workspace === undefined) {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:81` | `workspaceId=deleted-ws` | resolved through `ctx.workspaceRegistry.get` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:77`) |
| `B05` | archive too large | `200` NDJSON outcome `too-large` naming `maxUploadBytes`; loop stops reading, no conversation written | `if (declared > limit) {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:152` | `content-length` above `config.maxUploadBytes` (default 512 MiB, `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:60`) | the streamed re-check is `if (end > limit) {` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:166`); both reach the terminal `failure('too-large', …)` at `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:88` |
| `B06` | streamed import (default) | `200`, `content-type: application/x-ndjson; charset=utf-8`, N progress lines (`{"type":"progress","done":n,"total":t}`) then exactly one `{"type":"outcome","outcome":{"ok":true,"value":…}}` | the absence of `B01`–`B05`, `B07` and `B09` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:90` | `POST` a 3-conversation export into an existing workspace | default; headers also pin `cache-control: no-store, no-transform` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:56`). A cancelled request closes the body with **no** outcome line, a non-`ExportSourceError` calls `controller.error` and the client reports a transport failure |
| `B07` | archive failure outcome | `200` NDJSON, progress lines already sent, then one outcome with `ok:false` and `error.reason` from the export failure class | `error instanceof ExportSourceError` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:126` | upload a ZIP whose `manifest.json` says version 2 | status is still `200`; the caller must read the body, not the code |
| `B08` | principal not the owner | Remote rejects with `RemoteError('deepseekChatImport/owner-only')`; the browser hides the trigger because `useRemoteAccess('deepseekChatImport/limits')` is false (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/client/ImportSessions.tsx:61`) | `if (principalOf(this.ctx.invocation) !== undefined) {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:114` | a delegated/remote-access session opens the sidebar | the UI is not the enforcement: the route itself is owner-gated by the Remote service |
| `B09` | unsupported export version | whole import fails with `unsupported-version`; nothing written | `if (!version.success \|\| version.data.export_format_version !== SUPPORTED_EXPORT_FORMAT_VERSION) {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:169` | `manifest.json` = `{"export_format_version":2}` | version is checked before the index is read; only version 3 is accepted (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/format.ts:12`) |
| `B10` | session cap | result carries at most `maxSessions` Sessions and `omittedByLimit = ranked.length - next` counts the untouched conversations | `Math.min(limits.maxSessions, ranked.length)` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:174` | 1200-row index with `maxSessions: 1000` (default, `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:58`) | selection takes the most recently updated rows first (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:435`) |
| `B11` | skipped conversation replaced | a conversation beyond the cap is imported in place of one that failed; `skipped` keeps the failure and `omittedByLimit` shrinks by one per replacement | `if (await attemptRow(row, next - 1)) outstanding -= 1` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:272` | cap 2, first chosen conversation lacks a `chat_sessions/*.json` entry, third row imports | loop guard `while (outstanding > 0 && next < ranked.length) {` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:268`); replaces only after the whole stream pass |
| `B12` | synthetic file cards | every exported image and file becomes a `{ type: 'file', attachment }` content block instead of `{ type: 'image' }`; model sees no image bytes | `if (attachments === undefined) return stored` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:334` | plugin composed without `@deepseek-ai/dsh-attachment` | mirrored in conversion at `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:386`; the synthetic id is deterministic in the export file id (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:393`) |
| `B13` | branch fallback | imported transcript is the root→`current_message_id` path; when that field is null/absent/unknown the greatest message id becomes the leaf | `const selected = current === null \|\| current === undefined ? undefined : byId.get(current)` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:108` | conversation file with `current_message_id: null` and a regenerated branch | fallback is a leaf because a child id is always greater than its parent (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:92`) |
| `B14` | content-filtered question dropped | the user question **and** its reply leave the log entirely; a conversation where every question was filtered fails as `every question of the conversation was withdrawn by content filtering` | `if (reply?.status === 'CONTENT_FILTER') {` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:154` | reply `status: "CONTENT_FILTER"` on turn 2 | skipped before the turn counter advances, so later turn numbers stay contiguous; the all-withdrawn failure is thrown at `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:164` |
| `B15` | template reply excluded | the turn opens (turn/start, user message) but closes with `turn/end` `reason.kind: 'error'` and code `DEEPSEEK_EXPORT_TEMPLATE_RESPONSE`; reply stays out of model history | `if (template !== undefined)` | `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:369` | reply containing a `TEMPLATE_RESPONSE` fragment | precedence: template > non-`FINISHED` status (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:370`, codes from `UNFINISHED_STATUS_CODES`, `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:38`) > empty reply (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:376`) |

## Selection paths

```mermaid
flowchart TD
  E1(["POST /api/deepseek-chat-import/archive?workspaceId="])
  P1{"if (mediaType !== 'application/octet-stream') {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:68"}
  P2{"if (workspaceId === null \|\| workspaceId === '')<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:72"}
  P3{"if (claim === undefined) {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:74"}
  P4{"if (workspace === undefined) {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:81"}
  P5{"if (declared > limit) {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:152"}
  P6{"error instanceof ExportSourceError<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:126"}
  B01["B01 415 wrong media type"]
  B02["B02 400 workspaceId"]
  B03["B03 busy"]
  B04["B04 workspace-not-found"]
  B05["B05 too-large"]
  B06["B06 default 200 NDJSON stream"]
  B07["B07 archive failure outcome line"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> B06

  E2(["importDeepseekChatExport (inside the 200 stream)"])
  P7{"if (!version.success \|\| version.data.export_format_version !== SUPPORTED_EXPORT_FORMAT_VERSION) {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:169"}
  P8{"Math.min(limits.maxSessions, ranked.length)<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:174"}
  P9{"if (await attemptRow(row, next - 1))<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:272"}
  P10{"if (attachments === undefined)<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:334"}
  B09["B09 unsupported-version"]
  B10["B10 session cap"]
  B11["B11 skipped conversation replaced"]
  B12["B12 synthetic file cards"]
  E2 --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 -- "ranked longer than cap" --> B10
  P8 -- "fits" --> P9
  P9 -- "replacement written" --> B11
  P8 -- "no attachment service" --> P10
  P10 -- "yes" --> B12

  E3(["convertConversation(file, options)"])
  P11{"const selected = current === null \|\| current === undefined ? undefined : byId.get(current)<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:108"}
  P12{"if (reply?.status === 'CONTENT_FILTER') {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:154"}
  P13{"if (template !== undefined)<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:369"}
  B13["B13 branch fallback to greatest id"]
  B14["B14 content-filtered question dropped"]
  B15["B15 template reply excluded"]
  E3 --> P11
  P11 -- "current_message_id null, absent or unknown" --> B13
  E3 --> P12
  P12 -- "yes" --> B14
  E3 --> P13
  P13 -- "yes" --> B15

  E4(["deepseekChatImport.limits(signal)"])
  P14{"if (principalOf(this.ctx.invocation) !== undefined) {<br/>vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:114"}
  B08["B08 owner-only RemoteError"]
  E4 --> P14
  P14 -- "yes" --> B08
```

## Invariants and traps

- **One import at a time per plugin instance.** The slot is claimed before the body is read and released exactly once, by the response body's `.finally` — `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:136`. The pre-stream `finally` releases only when `streaming` is still false (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:78`); setting `streaming = true` before returning the `Response` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/upload.ts:89`) is what transfers ownership to the body.
- **Unload waits for the writer.** The disposer aborts the claim's controller and awaits `active.settled` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:97`), so no Session write outlives the fiber.
- **Failures before the passes write nothing; a break during a pass does.** Manifest/index/version/no-conversation failures are thrown before `archive.stream`; an `unreadable-archive` mid-pass leaves the Sessions already delivered (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:136`).
- **Images are stored before any conversation is parsed, and are never removed.** An image whose conversation later fails conversion or `Session.create` validation stays stored with no referencing event — `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:194`. Do not reorder the two passes without accepting that cost.
- **Seed validation precedes persistence.** `Session.create(id, conversion.events, header)` runs before `persistence.create` so an invalid seed writes no Session at all — `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/importer.ts:564`.
- **Duplicate ZIP entry names are rejected**, because by-name `read` would inflate every match and bypass the per-entry limit — `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/archive.ts:149`.
- **The first turn carries an empty system head** so a resumed Agent replaces node 0 instead of appending a later system message, which the stored format rejects — `vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/conversation.ts:194`.
- **`maxTitleBytes` must equal the session-title service limit** (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/index.ts:64`); it is a config field with default 80, not a constant — lowering/raising one side alone truncates differently between imported and live Sessions — not enforced across packages, only documented in the config description.
- **A stream that ends without an outcome line is a failure, not a success**: the client reports `the server ended the answer without a result` (`vendor/dsh-harness/packages/experimental/deepseek-chat-import/src/client/upload.ts:95`), so any edit that closes the body early changes the caller's verdict.
- **HTTP status does not carry the failure.** `busy`, `workspace-not-found`, `too-large` and every archive failure are `200` with an outcome line; only `415`/`400` use status codes.

## Verify

```
pnpm run typecheck
pnpm run test -- packages/experimental/deepseek-chat-import/tests
pnpm run test -- tests/importer.host.spec.ts
pnpm run test -- tests/upload.client.spec.ts
pnpm run build
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the browser face of the same package (`tsconfig.client.json`), not a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/deepseek-chat-import`
<!-- study:end -->
