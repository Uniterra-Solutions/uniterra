# @deepseek-ai/dsh-session-log-export

<!-- study:begin -->
## Scope

Callers get **session export in two carriers**. A Host caller (any mounted Web deployment) gets two authenticated Fetch routes: `GET|HEAD /api/session.export` streams one ZIP whose entries are the session's canonical JSONL log, every subagent descendant log, and every attachment the log references; `GET|HEAD /api/session.markdown` answers one Markdown transcript of the selected session. A backend caller gets `formatSessionMarkdown(events, sourcePath?)` — a pure event-snapshot-to-Markdown converter. A browser caller gets the Session Header's `Copy Session as Markdown` / `Download session log` rows, the root download dialog and copy toast, and the human `/export` command that starts a download in the submitting browser. Nothing here is model-visible: no event is appended, no Agent or Session is created, and the archive/clipboard are produced from a persistence read handle.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| HTTP `GET\|HEAD /api/session.export` (ZIP) | `GET api/session.export?sessionId=<id>&includeDescendants=true\|false` | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:89` |
| HTTP `GET\|HEAD /api/session.markdown` | `GET api/session.markdown?sessionId=<id>` | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:104` |
| Agent command `/export` | `/export` (no argument) | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:81` |
| Exported fn `formatSessionMarkdown` | `formatSessionMarkdown(events, sourcePath?)` | `vendor/dsh-harness/packages/session-query/session-log-export/src/markdown.ts:65` |
| Exported fn `streamSessionLogZip` / async gen `sessionLogZipEntries` | `streamSessionLogZip(deps, rootContent, sessionId, includeDescendants, level, signal)` | `vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:635` |
| Browser plugin `apply` (Session Header menu, dialog, toast) | `ctx.plugin(sessionLogDownload)` | `vendor/dsh-harness/packages/session-query/session-log-export/src/client/index.ts:40` |

## Branches

All paths below are project-root-relative; `…/session-log-export/` abbreviates `vendor/dsh-harness/packages/session-query/session-log-export/` only in this sentence — every cell spells the path out.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | ZIP streamed (export default) | `200`, `content-type: application/zip`, `content-disposition: attachment; filename="dsh-session-<id>.zip"`; body streams entry-by-entry, starting with the root log | default — the absence of the rejection predicates below | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:217` | `GET /api/session.export?sessionId=s1` | default; DEFLATE level from config `compressionLevel=6` (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:97`, `vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:40`) |
| `B02` | rejected query | `400` with body `missing or invalid sessionId query parameter` | `sessionIdValue === undefined \|\| sessionIdValue.length === 0` (and, on the same statement, `descendantsValue !== undefined && descendantsValue !== 'true' && descendantsValue !== 'false'` at `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:183`) | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:182` | `GET /api/session.export?sessionId=` | one message for both arms: absent id and a non-boolean `includeDescendants` |
| `B03` | export unavailable | `500` naming the missing services | `deps.sessionQuery === undefined` (the same `if` also tests `deps.sessionPersistence` / `deps.attachments` at `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:189`) | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:188` | host boots without the attachments service | services resolved via `ctx.get` at `vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:63` |
| `B04` | root read failure | `500` with the fixed body `session log export failed to read the stored log` — no error text | `} catch {` around flush+open+read | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:207` | persistence `open` throws a corruption error | message deliberately omits the cause (absolute host paths) |
| `B05` | session absent | `404` with body `session not found`, before any ZIP byte | `rootContent === undefined` | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:214` | `GET …?sessionId=does-not-exist` | `undefined` comes only from `SessionPersistenceNotFoundError` at `vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:160` |
| `B06` | HEAD probe | same status/headers as the GET, empty body (`response.body?.cancel()`) | `request.method === 'GET'` — its false arm builds the body-less `Response` on the next two lines | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:99` | `HEAD api/session.export?sessionId=s1` from the browser preflight | any other method reaching this arm is answered identically; the markdown route has the identical guard at `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:110` |
| `B07` | descendants included | the same `200` ZIP also carries `subagents/<id>/session.jsonl` per descendant, read through a handle each | `includeDescendants` | `vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:363` | `GET …?sessionId=s1&includeDescendants=true` | default is off; the browser always sends `includeDescendants: 'true'` (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/controller.ts:116`); a descendant with no stored log errors the stream (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:377`) |
| `B08` | Markdown transcript (markdown default) | `200`, `content-type: text/markdown; charset=utf-8`, body of `formatSessionMarkdown` | default — the absence of the rejection predicates below | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:148` | `GET /api/session.markdown?sessionId=s1` | default; `sourcePath` is the persistence `stat` path (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:146`) |
| `B09` | markdown rejected query | `400` with body `missing or invalid sessionId query parameter` | `sessionIdValue === null \|\| sessionIdValue.length === 0` | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:134` | `GET /api/session.markdown` | checked before any service lookup, so a broken host still answers `400` |
| `B10` | markdown session not found | `404` with body `session not found` | `isSessionNotFound(error)` | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:155` | `GET /api/session.markdown?sessionId=missing` | matched by stable code `SESSION_QUERY_SESSION_NOT_FOUND`, not by error class (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:170`); cross: `dsh-session-query` owns the code |
| `B11` | markdown opaque failure | `500` with body `session markdown export failed to read the stored log` (the fixed return at `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:158`) | `catch (error: unknown)` after the `isSessionNotFound` arm | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:151` | `sessionQuery.readSession` rejects with an I/O error | default of the error branch; a missing `sessionQuery` service is a separate `500` with a different body, outside the `try` (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:138`); abort is rethrown before either arm at `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:152` |
| `B12` | `/export` accepted | command result `{kind:'success', text:'Session log download requested.'}`, and the submitting browser starts a download | `invocation.rawInput.trim() === ''` | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:85` | `/export` | the browser side keys off `commandName === 'export' && result.kind === 'success'` (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/index.ts:83`) |
| `B13` | `/export <path>` rejected | command result `{kind:'error', text:'The Web /export command does not accept a path.'}`; no download starts | default — the absence of the `invocation.rawInput.trim() === ''` arm above, i.e. the ternary's else branch | `vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:87` | `/export /tmp/log.zip` | default of the command; destination is chosen by the browser, never by a path argument |
| `B14` | download row disabled | Session Header row `Download session log` renders disabled; a click does nothing | `controller.store.getSnapshot().bySession[sessionId]?.status === 'downloading'` | `vendor/dsh-harness/packages/session-query/session-log-export/src/client/index.ts:69` | click download twice on the same Session | the copy row is disabled the same way by `copyController.store.getSnapshot().copying` (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/index.ts:67`) |
| `B15` | source-path block emitted | transcript gains a `Session file:` fenced `text` block holding the path verbatim, right after the `# <title>` heading | `sourcePath !== undefined && sourcePath !== ''` | `vendor/dsh-harness/packages/session-query/session-log-export/src/markdown.ts:68` | `formatSessionMarkdown(events, '/home/u/.dsh/sessions/s1/session.jsonl')` | default: no block at all (route passes `metadata?.location?.path`); degenerate title falls back to `Untitled Session` at `vendor/dsh-harness/packages/session-query/session-log-export/src/markdown.ts:100` |

Accounted for, not rows (no caller-visible difference): fflate's internal error callback (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:661`) — unreachable for valid inputs, `v8 ignore`d; empty fflate chunks (`:666`) — skipped, not observable; `supportsDeferredWrite()` (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/copy-controller.ts:128`) — both hosts settle into the same three notices, only which browser API carries the write differs; toast text selection (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/CopyToast.tsx:30`) — locale-owned rendering of an already-published notice kind; JSONL line parse failures while scanning attachments (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:302`) — the line is skipped and the artifact text is still exported verbatim.

## Selection paths

```mermaid
flowchart TD
  E1(["GET /api/session.export?sessionId=<id>"])
  E2(["GET /api/session.markdown?sessionId=<id>"])
  E3(["agent command /export"])
  W{"request.method === 'GET'<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:99"}
  B06["B06 HEAD: headers, empty body"]
  PX1{"sessionIdValue === undefined || sessionIdValue.length === 0<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:182"}
  B02["B02 400 rejected query"]
  PX2{"deps.sessionQuery === undefined<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:188"}
  B03["B03 500 missing services"]
  PX3["} catch {<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:207"]
  B04["B04 500 root read failure"]
  PX4{"rootContent === undefined<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:214"}
  B05["B05 404 session absent"]
  PX5{"includeDescendants<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:363"}
  B07["B07 subagent logs added"]
  B01["B01 200 ZIP streamed, root log only"]
  PM1{"sessionIdValue === null || sessionIdValue.length === 0<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:134"}
  B09["B09 400 missing sessionId"]
  PM2["try readSession + stat<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:142"]
  B08["B08 200 Markdown transcript"]
  PM3{"isSessionNotFound(error)<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:155"}
  B10["B10 404 session not found"]
  B11["B11 500 opaque failure"]
  PC1{"invocation.rawInput.trim() === ''<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:85"}
  B12["B12 command success + download"]
  B13["B13 command error: no path accepted"]
  E1 --> W
  E2 --> W
  W -- "no" --> B06
  W -- "yes (export)" --> PX1
  W -- "yes (markdown)" --> PM1
  PX1 -- "yes" --> B02
  PX1 -- "no" --> PX2
  PX2 -- "yes" --> B03
  PX2 -- "no" --> PX3
  PX3 -- "threw" --> B04
  PX3 -- "no throw" --> PX4
  PX4 -- "yes" --> B05
  PX4 -- "no" --> PX5
  PX5 -- "yes" --> B07
  PX5 -- "no" --> B01
  PM1 -- "yes" --> B09
  PM1 -- "no" --> PM2
  PM2 -- "resolved" --> B08
  PM2 -- "threw" --> PM3
  PM3 -- "yes" --> B10
  PM3 -- "no" --> B11
  E3 --> PC1
  PC1 -- "yes" --> B12
  PC1 -- "no" --> B13
```

```mermaid
flowchart TD
  E4(["Session Header row: Download session log"])
  E5(["formatSessionMarkdown(events, sourcePath?)"])
  P14{"controller.store.getSnapshot().bySession[sessionId]?.status === 'downloading'<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/client/index.ts:69"}
  B14["B14 download row disabled"]
  D14["row enabled: HEAD preflight, dialog opens"]
  P15{"sourcePath !== undefined && sourcePath !== ''<br/>vendor/dsh-harness/packages/session-query/session-log-export/src/markdown.ts:68"}
  B15["B15 Session file: fenced block emitted"]
  D15["default: heading + transcript only"]
  E4 --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> D14
  E5 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> D15
```

## Invariants and traps

- **The root log is read before the first ZIP byte.** A missing root must answer a clean `404`, so `readSessionLogText` runs outside the stream (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:205`) and only its `undefined` result, checked at `:214`, produces `404`. Moving the read into `sessionLogZipEntries` turns that `404` into a truncated/aborted download.
- **A mid-stream failure errors the stream; it never ships a partial archive.** `terminateZip()` plus `controller.error` at `vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:688` is the only exit for a descendant read failure — the browser reports it, not the dialog.
- **Only two attachment codes are tolerated.** `ATTACHMENT_NOT_FOUND` / `INVALID_ATTACHMENT_REF` (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:437`) are collected into `attachments-missing.txt` (`:423`); every other attachment failure rethrows and fails the whole export (`:401`, `:411`).
- **A surrogate pair is never split across a zip push.** The 64 KiB text chunk backs off one code unit when the boundary lands on a high surrogate (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:611`) — removing it silently writes U+FFFD into the exported log.
- **Producer memory is bounded by the response queue.** `RESPONSE_HIGH_WATER_MARK_BYTES = 65536` (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:503`) plus `ResponseCapacityGate.wait` (`:520`) is what makes a slow consumer slow the producer; the gate must be released from `pull` (`:694`), not from a timer.
- **The archive filename is sanitized twice, in two files, and the two must agree.** Host: `safeSessionIdSegment` (`vendor/dsh-harness/packages/session-query/session-log-export/src/archive.ts:319`); browser: the same `[^A-Za-z0-9_-]` replace (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/controller.ts:36`). They are separate copies; changing one renames only one side of the download.
- **Transcript shaping reads the raw log, not the model context.** Only `event.surfaceOp === 'append'` messages are emitted (`vendor/dsh-harness/packages/session-query/session-log-export/src/markdown.ts:121`, `:127`), so compaction surface replacements cannot remove earlier text and fork-inherited history appears once. A turn whose last assistant message carries tool calls has no unfolded final reply (`vendor/dsh-harness/packages/session-query/session-log-export/src/markdown.ts:169`).
- **Error bodies are sanitized on purpose.** Both `500` arms return fixed text (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:158`, `:212`) because the message may carry absolute host paths into the browser toast; do not "improve" them by appending `error.message`.
- **One in-flight download per Session, one pending copy per plugin instance.** `vendor/dsh-harness/packages/session-query/session-log-export/src/client/controller.ts:82` returns the existing promise; `vendor/dsh-harness/packages/session-query/session-log-export/src/client/copy-controller.ts:96` joins the pending copy (the clipboard is browser-wide). A second click keeps the *first* click's Session — not enforced by any test of the newer request.
- **`/export` is human-plane only.** The command records a command lifecycle but appends no Session event, and the ZIP is not in model history — the model-visible effect is zero (`vendor/dsh-harness/packages/session-query/session-log-export/src/index.ts:85`); the browser starts the download from `command/executed` (`vendor/dsh-harness/packages/session-query/session-log-export/src/client/index.ts:83`).

## Verify

```
pnpm vitest run packages/session-query/session-log-export/tests/route.host.spec.ts
pnpm vitest run packages/session-query/session-log-export/tests
pnpm run typecheck
```

(Paths are relative to `vendor/dsh-harness/`.) The suites that pin the rows above: `tests/route.host.spec.ts` (status mapping), `tests/archive.host.spec.ts` (ZIP entries, missing attachments, bounded streaming), `tests/markdown.host.spec.ts` (transcript shaping), `tests/copy-controller.client.spec.ts` and `tests/controller.client.spec.ts` (browser controllers), `tests/loader-composition.host.spec.ts` (plugin composition).

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/session-query/session-log-export/src/client/` | own compiler face (`tsconfig.client.json`, `./client` export) and its own plugin entry `apply` with slots, context-menu rows, dialog and toast | 2 |

`locale/` is not a package root: eight JSON dictionaries with no branch of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session-query/session-log-export`
<!-- study:end -->
