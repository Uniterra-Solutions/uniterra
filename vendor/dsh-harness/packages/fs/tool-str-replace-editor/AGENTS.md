# tool-str-replace-editor

<!-- study:begin -->
## Scope

This package is one function-plugin (`name` / `inject` / `Config` / `apply`) that registers a single model-facing tool, `str_replace_editor`, over the injected `ctx.fs` service. A caller gets four commands — `view`, `create`, `str_replace`, `insert` — that only ever operate on absolute paths: views return one-based numbered text (or a two-level directory listing) clipped at `maxOutputChars`, and every mutation runs the mounted fs policy waterfall plus the per-call sandbox policy before writing. It owns no backend and no policy; its caller-observable behaviour is the tool result string, the typed `FsError` / `ToolArgsError` it raises, the `fs/observed` record it emits, and the tool-call card it presents. It is opt-in for custom compositions and is not offered as an optional bundle (`vendor/dsh-harness/packages/fs/tool-str-replace-editor/README.md:28`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported plugin `apply` (Cordis function plugin) | `- name: '@deepseek-ai/dsh-tool-str-replace-editor'` in `cordis.yml`, or `ctx.plugin(module, { maxOutputChars?, description? })` with the module that exports `name`/`inject`/`Config`/`apply` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:525` |
| model tool `str_replace_editor` | tool executor → `execute(args, exec)` with `{ command, path, file_text?, insert_line?, new_str?, old_str?, view_range? }` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:477` |
| tool registration | `ctx.tools.register(defineTool({ name: 'str_replace_editor', … }))` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:434` |
| presentation hook `presentCall` | tool executor / Web cards rendering a call | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:503` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | view a file | numbered content, 6-wide right-aligned one-based line numbers, tabs untouched; `view_range` narrows the window | `case 'view':` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:479` | `view /repo/sample.txt` with `view_range=[2, -1]` → lines 2…4, prompt says `with view_range=[2, -1]` | directory case is `B02`; tail slice at `:176`; `presentCall` returns a `generic`/`read` card `:392` |
| `B02` | view a directory | two-level listing of non-hidden entries, `d`/`f` prefixes, path-sorted | `info.type === 'directory'` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:227` | `view /repo` → `d\t/repo` then `f\t/repo/a.txt` | filters `.`-prefixed, `node_modules`, `__pycache__` (`:197`); `view_range` with a directory is rejected (`:229`) |
| `B03` | create | file written, result `New file created successfully at: <path>` | `case 'create':` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:481` | `create /repo/new.txt` with `file_text: "hi"` | `fs/write-intent` waterfall result is passed through as the intent (`:257`, `:265`); card is `diff` with `oldText: null` (`:399`) |
| `B04` | str_replace | one literal replacement applied, result `The file <path> has been edited successfully.` | `case 'str_replace':` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:483` | `str_replace /repo/a.txt` with `old_str: "two"`, `new_str: "TWO"` | `fs/edit-intent` waterfall runs first (`:294`); card is `diff` (`:406`) |
| `B05` | insert | lines spliced after the zero-based boundary, same confirmation string | `case 'insert':` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:492` | `insert /repo/a.txt` with `insert_line: 1`, `new_str: "between"` | `insert_line` outside `[0, lines.length]` is a `ToolArgsError` (`:354`); card is `generic`/`edit` with line `insert_line + 1` (`:425`) |
| `B06` | default configuration (apply default path) | tool registers with `maxOutputChars = 16000` and the built-in description | `config.maxOutputChars ?? 16_000` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:527` | `cordis.yml` entry with no `config` block | default for the `apply` entry point; invalid values throw at load (`:530`, `:533`) |
| `B07` | default command (tool default path) | no command handler runs; the call fails with `INVALID_ARGS` and `"command" must be one of ["view","create","str_replace","insert"]` | `enum: ['view', 'create', 'str_replace', 'insert']` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:441` | `{ "command": "delete", "path": "/repo/a.txt" }` | default for the tool entry point; the `execute` switch has no default arm, so the schema is the only guard — enforced by `defineTool` before the handler (`vendor/dsh-harness/packages/core/tools/src/schema.ts:600`, enum predicate `vendor/dsh-harness/packages/core/tools/src/json-schema.ts:477`) |
| `B08` | relative path refused | `INVALID_ARGS`, message `The path <p> is not an absolute path, it should start with \`/\`. Maybe you meant /<p>?` | `!isAbsolute(path)` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:96` | `view` with `path: "a.txt"` | after the empty-path check `:95` |
| `B09` | missing target | `FS_NOT_FOUND` with `does not exist. Please provide a valid path.`, and an absence record is emitted first | `info === undefined` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:109` | `view /repo/missing.txt`, then `create /repo/missing.txt` succeeds through the policy's guarded-create flow | side effect: `ctx.emit('fs/observed', target, { kind: 'absent' }, exec)` at `:110`; test `a failed view records absence …` |
| `B10` | mutation on a directory | `FS_NOT_REGULAR_FILE`, message that only `view` accepts directories | `info.type === 'directory' && command !== 'view'` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:116` | `str_replace /repo/dir` with `old_str: "x"` | command is `str_replace`, `insert`, or `create`; `view` never reaches this check |
| `B11` | clipped view | only the first `maxOutputChars` code units are returned, followed by the `<response clipped>` note | `content.length <= maxOutputChars` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:35` | 40 000-char file with default config → 16 000-char prefix + note | applies to file views and directory listings (`:184`, `:214`); truncation never splits a surrogate pair (`:37`) |
| `B12` | create over an existing path | `FS_ALREADY_EXISTS`, target untouched | `await ctx.fs.stat(target, exec.signal) !== undefined` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:256` | `create /repo/sample.txt` when the file exists | a file appearing after this stat surfaces `FS_NOT_OBSERVED` from the guarded write and is remapped to `FS_ALREADY_EXISTS` at `:274` (test `reports a file created after the absence check …`) |
| `B13` | str_replace without a match | `FS_EDIT_NOT_FOUND`, message `did not appear verbatim`, file untouched | `offset === undefined` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:304` | `str_replace /repo/a.txt` with `old_str: "absent"` | `old_str` must be non-empty (`:295`, `:132`); empty `old_str` is `INVALID_ARGS` |
| `B14` | str_replace with several matches | `FS_AMBIGUOUS_EDIT`, message lists every matching line number, file untouched | `offsets.length > 1` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:310` | file `same same`, `old_str: "same"` → `in lines [1, 1]` | match offsets come from non-overlapping `indexOf` scans (`:44`) |
| `B15` | `new_str: null` on str_replace | `INVALID_ARGS`; deleting requires omitting `new_str` | `newStr === null` | `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:289` | `str_replace` with `old_str: "two"`, `new_str: null` | omission becomes `''` at `:296`, which deletes the match; the model description states the rule (`:26`) |

## Selection paths

```mermaid
flowchart TD
  E0(["apply(ctx, config) plugin load"]) --> PCFG{"config.maxOutputChars ?? 16_000<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:527"}
  PCFG --> B06["B06 register with defaults"]

  E1(["tool call str_replace_editor"]) --> P0{"enum: ['view', 'create', 'str_replace', 'insert']<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:441"}
  P0 -- "not in enum" --> B07["B07 INVALID_ARGS before execute"]
  P0 -- "view" --> P1{"case 'view':<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:479"}
  P1 --> P2{"info.type === 'directory'<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:227"}
  P2 -- "yes" --> B02["B02 directory listing"]
  P2 -- "no" --> B01["B01 numbered file content"]
  P0 -- "create" --> P3{"case 'create':<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:481"}
  P3 --> P4{"await ctx.fs.stat(target, exec.signal) !== undefined<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:256"}
  P4 -- "yes" --> B12["B12 FS_ALREADY_EXISTS"]
  P4 -- "no" --> B03["B03 file created"]
  P0 -- "str_replace" --> P5{"case 'str_replace':<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:483"}
  P5 --> P6{"newStr === null<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:289"}
  P6 -- "yes" --> B15["B15 new_str null rejected"]
  P6 -- "no" --> P7{"offset === undefined<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:304"}
  P7 -- "yes" --> B13["B13 FS_EDIT_NOT_FOUND"]
  P7 -- "no" --> P8{"offsets.length > 1<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:310"}
  P8 -- "yes" --> B14["B14 FS_AMBIGUOUS_EDIT"]
  P8 -- "no" --> B04["B04 replaced"]
  P0 -- "insert" --> P9{"case 'insert':<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:492"}
  P9 --> B05["B05 lines inserted"]
```

```mermaid
flowchart TD
  E2(["every command resolves its path"]) --> P10{"!isAbsolute(path)<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:96"}
  P10 -- "yes" --> B08["B08 relative path refused"]
  P10 -- "no" --> P11{"info === undefined<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:109"}
  P11 -- "yes" --> B09["B09 FS_NOT_FOUND + absence recorded"]
  P11 -- "no" --> P12{"info.type === 'directory' && command !== 'view'<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:116"}
  P12 -- "yes" --> B10["B10 FS_NOT_REGULAR_FILE"]
  P12 -- "no" --> H1(["command handler B01-B05"])

  E3(["rendered view text"]) --> P13{"content.length <= maxOutputChars<br/>vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:35"}
  P13 -- "yes" --> H2(["returned as-is"])
  P13 -- "no" --> B11["B11 clipped + response note"]
```

## Invariants and traps

- Every successful mutation emits `fs/observed` with the post-write version **after** `writeText` resolves and **before** the confirmation string is returned — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:277`, `:331`, `:373`. A failed write emits nothing.
- `statExisting` records absence (`{ kind: 'absent' }`) before throwing `FS_NOT_FOUND`, so a later `create` can clear the mounted policy's guarded-create check; absence still never authorizes `str_replace`/`insert`, which require a present, versioned observation — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:110`.
- Policy precedence on edits: when `fs/edit-intent` returns a guard, its `version` is the compare-and-swap basis; otherwise the freshly observed `info.version` is — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:322-326` (and `:364-366` for insert). Trap: the returned `intent.kind` is discarded and replaced with `replaceIfVersion`, so a policy that answers `createIfAbsent` is silently downgraded.
- `mapError` rewrites only `FS_SANDBOX_DENIED` into the model marker `[sandbox: file access denied under <mode> mode]` and rethrows every other error unchanged — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:84-86`. Trap: it dereferences `(policy as SandboxExecutionPolicy).mode` without a guard, so a sandbox denial received while `ctx.fs.sandboxMode === undefined` throws a `TypeError` instead of an `FsError` — not enforced.
- Plugin load fails loud when the mounted fs confines but no `sandboxPolicy` service is composed — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:72-73`; likewise for `maxOutputChars` that is not a positive safe integer (`:530`) and a blank `description` (`:533`). Because `apply` uses `??`, a composed `0` or `''` reaches the rejection instead of being defaulted.
- `str_replace` rejects `new_str: null` but treats omitted `new_str` as `''` (delete) — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:289` and `:296`; the model-facing description at `:26` states the same rule, so changing one without the other breaks the contract.
- Insertion is a spline over `before.split('\n')`: boundary `insert_line` is validated against `[0, lines.length]` **after** the read (`:354`), the inserted text starts after that boundary, and no trailing newline is added — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:359-363`; the presented line is the one-based `Math.max(1, insert_line + 1)` (`:425`).
- Views and replacements never re-encode content: `formatFileView` only prefixes each line (`padStart(6)`), and `str_replace` writes `before.slice(0, offset) + newValue + before.slice(offset + oldValue.length)` — `vendor/dsh-harness/packages/fs/tool-str-replace-editor/src/index.ts:182`, `:321`. Tabs and CRLF-adjacent text outside the match survive byte-for-byte.
- The directory listing stops at depth 2 via `depth < 2` (`:202`) and filters entries at `:197-199`; both the filter and the depth cap are model-visible content decisions, not logging.

## Verify

Cheapest first; none of these are run by this study (vendored read-only snapshot).

```sh
# from vendor/dsh-harness (pnpm workspace, node >= 24.9)
pnpm exec vitest run packages/fs/tool-str-replace-editor/tests/tools.spec.ts
pnpm run typecheck -- --filter @deepseek-ai/dsh-tool-str-replace-editor   # or the repo-wide typecheck
pnpm run test:coverage   # CI gate is per-file 100% on packages/*/*/src
```

## Nested package roots

None — this directory is a leaf; `src/index.ts` is the whole implementation and no deeper unit owns an entry point. `locale/*.json` are plugin-catalog metadata (`meta.title`, `meta.description`) consumed by the plugin listing, not an executable entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/fs/tool-str-replace-editor`
<!-- study:end -->
