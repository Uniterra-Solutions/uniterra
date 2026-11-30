# directory-picker-browse

<!-- study:begin -->
## Scope

The `browse` half of the `ctx.directoryPicker` seam: a caller (the GUI's in-app directory browser, reached over the `directoryPicker/list` and `directoryPicker/createDirectory` wire verbs) asks for one directory level of the host filesystem and gets back a bounded, name-sorted list of child directories with absolute paths, a `hidden` flag per row, the home anchor, the root-to-target breadcrumb chain, and a `truncated` flag; or asks to create one child directory and gets back its absolute path. Nothing renders on the host display, so this backend is the one that works for remote clients. Every failure is a typed `DirectoryPickerError` from the closed vocabulary `directory-unreadable | directory-exists | directory-create-failed`, and a caller's abort is never dressed as one of them.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service capability (`kind: 'browse'`) | `ctx.get('directoryPicker')!.capability()` → `.list` / `.createDirectory` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:213` |
| browse `list` | `capability.list('/abs/dir', signal)`; `capability.list()` for home | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:217` |
| browse `createDirectory` | `capability.createDirectory('/abs/parent', 'child')` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:299` |
| exported `fullyQualified` | `fullyQualified(path, 'win32')` (platform defaults to `process.platform`) | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:50` |
| exported `boundedInsert` | `boundedInsert(window, candidate, keep)` → eviction happened? | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:76` |
| exported `raceAbort` | `raceAbort(fsOperation, signal)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:108` |
| default class + `Config` | `ctx.plugin(BrowseDirectoryPicker, { maxEntries: 1000 })` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:187` |

`maxEntries` (`z.natural().min(1).default(1000)`, `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:196`) is the only config key; it is read once per `list` as `keep = this.config.maxEntries + 1` (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:233`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default level | listing of the host account's home directory; `path` and `home` both equal `homedir()`, `crumbs` end there | `path ?? home` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:225` | `capability.list()` | default for `list`; `resolve()` runs only after the fence at `:222`, so no `undefined` can reach it |
| `B02` | list fence | rejects `DirectoryPickerError` code `directory-unreadable`, `.path` is the raw wire string (never resolved) | `path !== undefined && !fullyQualified(path)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:222` | `capability.list('projects')` or `list('')` | cross: `fullyQualified` is local at `:50`; consumer projects the code onto `directory-picker/unreadable` (`vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:128`) |
| `B03` | caller abort wins | rejects with the abort reason wrapped in `Error` — never a `DirectoryPickerError`, so the consumer's abort classifier sees it | `if (signal.aborted)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:118` | `list(root, signal)` with `controller.abort(new Error('caller left'))` → rejection `'caller left'` | every await is raced (`:242`, `:255`, `:166`, `:288`) and `list` re-throws before wrapping at `:279`; the no-signal arm `if (signal === undefined) return operation` (`:109`) is not a row — caller observes only the operation's own outcome |
| `B04` | non-enterable dirents skipped | files and other non-directories never appear in `entries` and consume no window slot | `!dirent.isDirectory() && !dirent.isSymbolicLink()` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:259` | `notes.txt` in the listed level: absent from `entries` | a symlink is admitted here and decided later by `B05` |
| `B05` | symlink enterability | symlink-to-directory appears as a normal row; broken or cyclic link yields no row at all | `!enterable && isSymbolicLink` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:162` | `linked` → junction to `projects` appears; `broken` → absent | probe is `(await raceAbort(stat(path), signal)).isDirectory()` (`:166`); failure returns `null` (`:171`), a plain non-directory returns `null` at `:174` |
| `B06` | hidden flag | row returned with `hidden: true`; still counts toward `maxEntries`; host never filters it | `name.startsWith('.')` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:177` | `.hidden-dir` in the level: present, `hidden: true` | POSIX convention only; Windows hidden attribute is not exposed by dirents (README Known Limitations); the client owns visibility |
| `B07` | truncated by eviction | `truncated: true` — more enterable candidates existed beyond the kept window | `boundedInsert(window, candidate, keep)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:261` | 5 000 child dirs with `maxEntries: 1000`: 1 000 rows, `truncated: true` | window bound `keep = this.config.maxEntries + 1` (`:233`, default 1000 at `:196`); `boundedInsert` reports eviction on full-window tail rejection (`:82`) and on `pop` (`:94`) |
| `B08` | in-window cut | exactly `maxEntries` rows and `truncated: true`, with no eviction ever recorded | `entries.length === this.config.maxEntries` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:290` | `maxEntries: 1` over a level with children `a` and `b` → `['a']`, `truncated: true` | precedence: a level of exactly `maxEntries` rows takes the other side and reports `truncated: false`; `evicted` and this cut are OR-ed into one flag (`:283`) |
| `B09` | unreadable level | rejects `DirectoryPickerError` code `directory-unreadable`, `.path` is the resolved target, message `cannot list <target>: <os message>` | `catch (error: unknown)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:277` | `list(join(root, 'no-such-dir'))` | abort is exempted first by `signal?.throwIfAborted()` (`:279`), so `B03` outranks this row |
| `B10` | create fence | rejects code `directory-create-failed`, `.path` is the raw parent string | `!fullyQualified(path)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:302` | `createDirectory('./projects', 'child')` | same fence as `B02`, different code; the Remote controller's schema also refuses bad wire input, direct service consumers hit this line only |
| `B11` | segment fence | rejects code `directory-create-failed`; the error's `.path` is `join(parent, name)`, hence `'.'`/`'..'` report the parent/grandparent, not a child | `name.trim() === '' \|\| name === '.' \|\| name === '..' \|\| /[/\\]/.test(name)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:308` | `createDirectory(root, '..')` → failure whose `path` is `dirname(root)` | created nothing; separator check spans `/` and `\` on every platform \|
| `B12` | existing child | rejects code `directory-exists`, `.path` is the joined target | `typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST'` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:318` | `createDirectory(root, 'projects')` where `projects` exists | `mkdir` is non-recursive (`:315`), so only a same-name child reaches `EEXIST` |
| `B13` | other create failure | rejects code `directory-create-failed` with the OS message | absence of the predicates above (`mkdir` rejects without a `code` of `EEXIST`) | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:321` | `createDirectory(join(root, 'no-such-dir'), 'child')` | default failure of `createDirectory`; a missing parent is a real failure, not a level to invent |
| `B14` | Windows qualification | `true` only for drive-qualified or complete UNC forms; `\foo`, `/foo`, `C:relative`, `\\`, `\\server`, `\\server\` are `false` | `platform === 'win32'` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:51` | `fullyQualified('C:/projects', 'win32')` → `true`; `fullyQualified('/foo', 'win32')` → `false` | the regex at `:52` is the form gate; rooted drive-less forms pass `isAbsolute` yet resolve against the process's current drive \|
| `B15` | POSIX qualification | `true` for any POSIX-absolute path, `false` for `''`, `x/y`, `.` | `posix.isAbsolute(path)` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:53` | `fullyQualified('/home/x', 'linux')` → `true`; `fullyQualified('x/y', 'darwin')` → `false` | default of `fullyQualified` on every non-Windows platform |

## Selection paths

`boundedInsert` and `raceAbort` are entry points but own no separate row: their decisions are the predicates `P8` (`:261`) and `P3` (`:118`) inside the `list` flow.

```mermaid
flowchart TD
  E1(["ctx.directoryPicker.capability().list(path?, signal?)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:217"])
  P1{"path !== undefined && !fullyQualified(path)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:222"}
  P2{"path ?? home<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:225"}
  P3{"if (signal.aborted)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:118"}
  P4{"catch (error: unknown)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:277"}
  P5{"!dirent.isDirectory() && !dirent.isSymbolicLink()<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:259"}
  P6{"!enterable && isSymbolicLink<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:162"}
  P7{"(await raceAbort(stat(path), signal)).isDirectory()<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:166"}
  P8{"boundedInsert(window, candidate, keep)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:261"}
  P9{"entries.length === this.config.maxEntries<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:290"}
  P10{"name.startsWith('.')<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:177"}
  B01["B01 default: home directory"]
  B02["B02 list fence: directory-unreadable"]
  B03["B03 abort reason, unwrapped"]
  B04["B04 non-directory skipped"]
  B05["B05 broken symlink: no row"]
  B06["B06 hidden row, hidden: true"]
  B07["B07 truncated by eviction"]
  B08["B08 in-window cut, truncated: true"]
  B09["B09 unreadable level, directory-unreadable"]
  E2(["ctx.directoryPicker.capability().createDirectory(path, name)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:299"])
  C1{"!fullyQualified(path)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:302"}
  C2{"name.trim() === '' || name === '.' || name === '..' || /[/\\]/.test(name)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:308"}
  C3{"typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST'<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:318"}
  B10["B10 create fence: directory-create-failed"]
  B11["B11 non-segment name: directory-create-failed"]
  B12["B12 existing child: directory-exists"]
  B13["B13 other mkdir failure: directory-create-failed"]
  N2(["created: the joined path is returned<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:316"])
  E3(["fullyQualified(path, platform)<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:50"])
  F1{"platform === 'win32'<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:51"}
  B14["B14 Windows strict forms"]
  B15["B15 posix.isAbsolute default"]
  N1(["listing returned: path, home, crumbs, entries, truncated<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:296"])
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "absent" --> B01
  P2 -- "present" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "rejected" --> B09
  P4 -- "level open" --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P6
  P6 -- "yes" --> P7
  P6 -- "no" --> P8
  P7 -- "false" --> B05
  P7 -- "true" --> P8
  P8 -- "evicted" --> B07
  P8 -- "not evicted" --> P9
  P9 -- "yes" --> B08
  P9 -- "no" --> P10
  P10 -- "yes" --> B06
  P10 -- "no" --> N1
  E2 --> C1
  C1 -- "yes" --> B10
  C1 -- "no" --> C2
  C2 -- "yes" --> B11
  C2 -- "no" --> N2
  C2 -- "mkdir rejects" --> C3
  C3 -- "yes" --> B12
  C3 -- "no" --> B13
  E3 --> F1
  F1 -- "yes" --> B14
  F1 -- "no" --> B15
```

`B07` and `B08` are both listings with `truncated: true`; they are drawn as terminals because each independently decides the flag, and either one alone is enough to make the level incomplete.

## Invariants and traps

- The fully-qualified fence must stay **before** `resolve()` in both primitives (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:222` before `:225`, `:302` before `:305`). Moving `resolve` up silently rebases a wire value under the host cwd (or, on Windows, the current drive) and turns `B02` into a wrong listing.
- The capability object is constructed once as a class field (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:199`) and returned by identity (`:214`): consumers may capture it across calls, so replacing it per call breaks the seam contract.
- `maxEntries` bounds the **complete result** including hidden rows: `keep` is `maxEntries + 1` so one extra slot can prove a cut (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:233`), and a window candidate that turns out non-enterable (broken symlink) is not backfilled from beyond the window (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:284-295`) — an eviction already marks the level truncated, which stays the honest answer.
- Memory stays O(`keep`) for an arbitrarily large level: streaming `opendir`/`read` into a bounded name-sorted window, with an O(1) full-window tail rejection (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:82`) instead of a window scan per candidate.
- The level handle is closed on **every** exit, but the aborted exit must not await the close (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:269-275`): Node queues `close` behind an in-flight read, so awaiting it would chain a departed caller back onto the stall the abort escaped. Abandoned settlements are swallowed (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:112`, `:143`), so an abandoned read cannot surface as an unhandled rejection.
- `mkdir` is called without `recursive` (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:315`): a missing parent is `directory-create-failed` (`B13`), by design — the browser is showing the parent, so inventing levels hides a real failure.
- Row order is `name.localeCompare` order, not directory order (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:82`, `:89`), and the cut keeps the name-sorted head (`B08`).
- An abort outranks every filesystem failure: `signal?.throwIfAborted()` (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:279`) runs inside the `catch` before the `DirectoryPickerError` wrap, and `signal?.throwIfAborted()` (`:287`) gates each probe, so a disconnect never reads as `directory-unreadable`.
- The seam's closed error vocabulary is owned elsewhere (`vendor/dsh-harness/packages/host/directory-picker/src/index.ts:75`); this package only chooses among its three codes. Adding a code here without that union is a wire-visible break — not enforced.
- Not enforced: `hidden` is a POSIX dot-prefix convention only (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:177`); Windows' hidden attribute is invisible to dirents, which is a documented Known Limitation, not a guard.

## Verify

```sh
pnpm exec vitest run packages/host/directory-picker-browse/tests/service.spec.ts
pnpm run typecheck
```

The spec covers this unit's observable branches over a real temporary tree: home default (`B01`), the fence (`B02`, `B10`), abort vs unreadable (`B03`, `B09`), dot rows (`B06`), symlink following and broken links (`B05`), the bound and both truncation routes (`B07`, `B08`), crumbs, `raceAbort`, `boundedInsert`, the Windows qualification table (`B14`, `B15`), and creation/`EEXIST`/segment failures (`B11`, `B12`, `B13`) — `vendor/dsh-harness/packages/host/directory-picker-browse/tests/service.spec.ts:47`.

## Nested package roots

None — this directory is a leaf: one module (`src/index.ts`) owns both browse entry points, and no deeper unit owns an entry point. `locale/` carries only message JSON.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/host/directory-picker-browse`
<!-- study:end -->
