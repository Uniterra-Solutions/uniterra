# @deepseek-ai/dsh-client-ui-reference

<!-- study:begin -->
## Scope

The Web client's single `@` reference surface: one composer trigger source that lists workspace files, direct subagent Sessions and other Sessions, plus the renderers and typed-text matchers that turn an already-sent `@path` / `@session` mention back into a chip. Callers are the composer input machine (which gets candidates, a drill header, and an insert payload), the conversation renderer (which gets two `conversation.user.text.node` components), and the user (who sees the menu ordering, the chip that appears, the breadcrumb header, the right-Sidebar preview, and the retry dialog when previewing fails). Every discovery call is a Host Remote call; this package owns no file access, no session authority and no model-visible input.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Browser plugin `apply(ctx)` | cordis activates `@deepseek-ai/dsh-client-ui-reference/client` via the package.json `dsh.client` declaration and `exports["./client"]` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:55` |
| Host plugin `apply()` (node half) | Loader boots the package on the Host; empty body | `vendor/dsh-harness/packages/client/ui-reference/src/index.ts:9` |
| `@` trigger source | user types `@` in the composer (`trigger: '@'`) | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:76` |
| Slot `conversation.user.text.node`, `key: 'file'` | a file mention in rendered user text | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:62` |
| Slot `conversation.user.text.node`, `key: 'folder'` | a folder mention in rendered user text | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:72` |
| userText rules `file` / `folder` | the conversation scans typed user text | `vendor/dsh-harness/packages/client/ui-reference/src/client/user-text-rules.ts:32` (file), `vendor/dsh-harness/packages/client/ui-reference/src/client/user-text-rules.ts:42` (folder) |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default candidate list | the `@` menu opens with file rows, then direct-subagent rows, then other Session rows, each under its own section heading | no filter below holds — the composite `return [` at `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:123` runs for every request | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:123` | type `@` with an empty query in an open Session | default; section copy is chosen per row, not re-sorted (`index.ts:118`) |
| `B02` | unretained Session | the menu rejects with `reference candidates require a retained session "…"`; neither domain returns rows | `sessions.binding(session.sessionId) === undefined` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:79` | `@` in a Session whose client binding was released | cross: `api-session-controller` owns `binding` |
| `B03` | Session not open | the menu rejects with the Session's `openError` (else `session "…" is not open`); both lookups are skipped | `state.openState !== 'open'` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:88` | `@` while the target Session's initial history open is still pending or failed | cross: `sessions.using` / `referenceCandidates` reference |
| `B04` | one domain failed | the failed domain contributes zero rows while the other still lists | `result.ok ? result.value : []` — false arm (both halves, `fileLookup` here and `sessionLookup` at `index.ts:96`) | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:92` | Host `fileReferences.list` answers `{ ok: false }` → Sessions still listed | intentional quiet failure, per package README |
| `B05` | quoted token | an open `@"…` token lists files only; no Session rows are requested at all | `quoted === true` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:93` | type `@"docs/` → file rows only | the Session half is `Promise.resolve([])` at `index.ts:94` |
| `B06` | breadcrumb header vs row location | drilled listings show a Workspace→current-dir breadcrumb and file rows carry no parent; undrilled listings show no header and each file row gains the parent as `description` | `if (!drilled) return undefined` (`index.ts:206`) and `crumbsFor(query, quoted === true, drilled, t) === undefined` (`index.ts:103`) | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:103` | drill into `src/` → header `Workspace / src`, row `index.ts` with no description; typing `src/` by hand → no header, row `index.ts` with description `src` | two more suppression gates, both `return undefined`: no slash in the query (`index.ts:207`) and a crumb that the file grammar cannot re-write as a mention (`index.ts:219`) |
| `B07` | direct subagent rows | rows for direct subagents render before other Sessions under `section.subagents`; other Sessions use `section.sessions` | `summary?.origin === 'subagent' && summary.parentId === session.sessionId` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:109` | `@` in a Session that spawned one subagent | cross: `sessions.list` snapshot supplies `origin`/`parentId`; rank order is `index.ts:125-126` |
| `B08` | directory drill pick | the literal descent text stays editable (`@src/`), with `continue: true`; the menu stays open one level deeper | `value.fileKind === 'directory' && action === 'drill'` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:139` | Tab, row chevron, or header crumb on the `src` folder row | |
| `B09` | settling pick on a directory | an atomic reference is inserted with `appearance: 'folder'` and a trailing-slash label (`src/`); its serialized/clipboard form is the canonical `@src/` mention | `value.fileKind === 'directory'` — true arm of the ternary at `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:146` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:146` | Enter or click on the `src` folder row | `appearance` is the sibling ternary at `index.ts:147`; `ref`/`clipboardText` are the mention (`index.ts:148`) |
| `B10` | settling pick on a file | an atomic reference is inserted with `appearance: 'file'` and the bare filename as label; quoted spelling is preserved in the mention | `value.fileKind === 'directory'` — false arm of the ternary at `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:146` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:146` | Enter on `README.md` → chip `README.md`, mention `@README.md` | |
| `B11` | non-file chip click | the reference is not handled (`return false`): no Sidebar resource opens, the chip keeps its own editing behavior | `appearance !== 'file'` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:166` | click an inserted `@session` chip → Sidebar untouched; click a file chip → preview opens | |
| `B12` | preview failure dialog | the chip stays visible and a modal appears (`fileOpen.title`, `fileOpen.failed {path}`) with Close and Retry; a successful retry closes it, a failing one re-opens it | `interactive && failedPath === path` (render condition; state set by the `catch` at `FileReference.tsx:36`) | `vendor/dsh-harness/packages/client/ui-reference/src/client/FileReference.tsx:50` | `openFile` throws for a deleted file → "Couldn't open file" dialog | navigation is synchronous by contract; the throw never removes the reference |
| `B13` | display-only file chip | no activation handler and no context-menu trigger are installed; clicking does nothing | `{...interactive ? { onActivate: open } : {}}` — false arm; the same `interactive` guard selects the context menu at `FileReference.tsx:47` | `vendor/dsh-harness/packages/client/ui-reference/src/client/FileReference.tsx:48` | a file mention in a restored transcript rendered with `interactive: false` | `FolderReference` (`FileReference.tsx:69`) is always a plain label |
| `B14` | file rule vs folder rule | typed text with no trailing slash becomes a file chip; with a trailing slash it becomes a folder chip; each rule keeps id `file` / `folder` and `order: 30` | `if (path.endsWith('/') !== folder) continue` | `vendor/dsh-harness/packages/client/ui-reference/src/client/user-text-rules.ts:24` | `@src/index.ts` → file chip; `@src/` → folder chip | a quoted token keeps its punctuation, an unquoted one loses `[.,;:!?，。；：！？]+$` (`user-text-rules.ts:21`); a bare `@` is skipped (`user-text-rules.ts:22`) |
| `B15` | Session row location | current-workspace Sessions show only the age; other Sessions show `location · age`, and a candidate without `cwd` shows the `candidate.noCwd` copy | `candidate.sameWorkspace` — false arm of the ternary at `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:278` | `vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:278` | `@foo` for a Session in a different workspace → `~/other · 3d`; same workspace → `3d` | age comes from the Host session list `updatedAt`, falling back to `candidate.createdAt` (`index.ts:116`); nested `candidate.cwd === undefined` ternary at `index.ts:280` |

Excluded, because no caller can observe a difference: `if (signal.aborted) return []` (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:100`, cancellation plumbing after the menu is torn down); `if (mention === undefined) return []` (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:242`, the same "no rows for that domain" outcome as `B04`); `if (value === undefined) return undefined` (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:296`, `onPick` only receives values this source minted).

## Selection paths

```mermaid
flowchart TD
  E1(["user types `@` in the composer<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:76"])
  P1{"sessions.binding(session.sessionId) === undefined<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:79"}
  P2{"state.openState !== 'open'<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:88"}
  P3{"quoted === true<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:93"}
  P4{"result.ok ? result.value : []<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:92"}
  P5{"if (!drilled) return undefined<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:206"}
  P6{"crumbsFor(query, quoted === true, drilled, t) === undefined<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:103"}
  P7{"summary?.origin === 'subagent' && summary.parentId === session.sessionId<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:109"}
  P15{"candidate.sameWorkspace<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:278"}
  B01["B01 default composite: files, subagents, sessions"]
  B02["B02 unretained Session: menu errors"]
  B03["B03 Session not open: menu errors"]
  B04["B04 one domain failed: zero rows for it"]
  B05["B05 quoted token: files only"]
  B06["B06 no header, rows name the parent"]
  B07["B07 subagent rows first"]
  B15["B15 Session row shows location · age"]
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes: Session half skipped" --> B05
  P3 -- "no" --> P4
  P4 -- "false arm" --> B04
  P4 -- "true arm" --> P5
  P5 -- "yes: no drill, no header" --> B06
  P5 -- "no" --> P6
  P6 -- "=== undefined: rows carry parent" --> B06
  P6 -- "false: breadcrumb header" --> P7
  P7 -- "child" --> B07
  P7 -- "not child" --> P15
  P15 -- "true arm: age only" --> B01
  P15 -- "false arm" --> B15
```

```mermaid
flowchart TD
  E2(["pick a row: click / Enter / Tab<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:132"])
  P8{"value.fileKind === 'directory' && action === 'drill'<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:139"}
  P9{"value.fileKind === 'directory'<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:146"}
  E3(["click an inserted reference chip<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:165"])
  P10{"appearance !== 'file'<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:166"}
  P13{"interactive<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/FileReference.tsx:48"}
  P14{"interactive && failedPath === path<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/FileReference.tsx:50"}
  E4(["conversation scans typed user text<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/user-text-rules.ts:35"])
  P16{"if (path.endsWith('/') !== folder) continue<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/user-text-rules.ts:24"}
  B08["B08 drill: literal text stays, menu open"]
  B09["B09 directory insert: folder chip, label dir/"]
  B10["B10 file insert: file chip, bare label"]
  B11["B11 non-file chip: not handled"]
  B12["B12 preview failure: retry/close modal"]
  B13["B13 display-only chip: no handler"]
  B14["B14 trailing slash picks folder rule, else file rule"]
  S1(["Sidebar preview opens via sidebarRight.openResource<br/>vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:169"])
  E2 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "true arm" --> B09
  P9 -- "false arm" --> B10
  E3 --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P13
  P13 -- "false arm: no onActivate, no context menu" --> B13
  P13 -- "true arm" --> S1
  S1 -- "openFile throws, failedPath set" --> P14
  P14 -- "same path" --> B12
  E4 --> P16
  P16 -- "either arm" --> B14
```

## Invariants and traps

- Discovery order is the menu order: one array of files, then child Sessions, then other Sessions (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:123`). The section copy is attached per row (`index.ts:118`), so replacing the three spreads with a single sort silently regroups the menu.
- Age copy must stay in step with the session list: `relativeTime` is imported from ui-primitives (`index.ts:24`) while the `time.*` bucket words are this plugin's own dictionaries (`locales.ts:15-30`). Editing one without the other makes a Session read two different ages on two surfaces.
- A Session date comes from the Host session list, not the candidate, with `candidate.createdAt` only as the fallback — `summary?.updatedAt ?? candidate.createdAt` (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:116`).
- The visible label is never the serialized form: `ref` and `clipboardText` are the mention (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:148`), and the codec is identity (`clipboardText: ref => ref`, `serialize: ref => Promise.resolve(ref)`, `index.ts:172-175`). Rebuilding identity from `label` breaks the Session mention grammar.
- Both node renderers are installed through one `ctx.slots.inject` generator (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:61`), so a redeclared `conversation.user.text.node` re-runs and rolls back both; a bare `slots.register` throws when the conversation package is absent.
- Preview failure is contained by local state: `openFile` is wrapped in `try/catch` and the reference stays rendered (`vendor/dsh-harness/packages/client/ui-reference/src/client/FileReference.tsx:33-41`). Swallowing the throw without `setFailedPath` would remove the user's only feedback; re-throwing would drop the reference from the transcript.
- `interactive` is the single gate for activation, context menu and the failure modal (`FileReference.tsx:47`, `:48`, `:50`); splitting it lets a display-only chip install a context menu or pop a dialog nobody dismissed.
- Locale keys are a closed set derived from `zh` (`vendor/dsh-harness/packages/client/ui-reference/src/client/locales.ts:34`) and all eight dictionaries are registered together (`index.ts:56`); adding a key to `zh` without the other seven fails the `satisfies Record<keyof typeof en, string>` check in each.
- Not enforced: nothing checks that a Host `ctx.fileReferences` provider is mounted. With none, the source still registers and every file domain result is empty (`B04`), and the browser has no fallback scan (package README).

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/client/ui-reference   # the three package specs: browser-plugin, file-reference, user-text-rules
pnpm run test:gui                                   # client + host GUI suites (inner loop)
pnpm --filter @deepseek-ai/dsh-client-ui-reference bundle   # rebuild lib/client.js before probing a live `dsh web`
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds only JSON dictionaries and `tests/` holds only specs.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-reference`
<!-- study:end -->
