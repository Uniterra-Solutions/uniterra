# dsh-fs-patch

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-fs-patch` is a pure, filesystem-free text layer: `parsePatch` turns one Codex-style patch
string into an ordered, JSON-serializable list of `add` / `delete` / `update` operations, and `applyHunks`
turns one operation's hunks plus the original text into either the complete new text or a structured match
failure. It never opens a file, resolves a path, or normalizes Unicode; the caller (`dsh-fs-local`,
`dsh-fs-tool`, the Web tool-call model) owns I/O, path resolution, and line-ending conversion. Callers get
back either data or a `PatchParseError` with the original input line, or an `{ ok: false, failure }` that
carries no partial text.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `parsePatch` | `parsePatch(patch: string): PatchOperation[]` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:140` |
| exported fn `applyHunks` | `applyHunks(before: string, hunks: readonly PatchHunk[]): ApplyHunksResult` | `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:65` |
| exported class `PatchParseError` | `catch (error)`: `error instanceof PatchParseError`, `error.lineNumber`, `error.reason` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:21` |
| package export map | `import { applyHunks, parsePatch } from '@deepseek-ai/dsh-fs-patch'` | `vendor/dsh-harness/packages/fs/fs-patch/src/index.ts:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | heredoc wrapper stripped | the three wrapper lines are not patch content; reported `lineNumber`s still count the original input | `['<<EOF', "<<'EOF'", '<<"EOF"'].includes(first.text) && last.text.endsWith('EOF') && lines.length >= 4` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:52` | `<<'EOF'\n*** Begin Patch\n...\n*** End Patch\nEOF` | data shape; the wrapper is dropped before the envelope check at `parse.ts:58` |
| `B02` | envelope rejected | `PatchParseError` `Expected '*** Begin Patch'` at the first line's number | `trim(start.text) !== BEGIN` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:58` | `parsePatch('hello')` | the end side is the same shape: `trim(end.text) !== END` at `parse.ts:61`, reporting `Expected '*** End Patch'` |
| `B03` | add operation | one `{ kind: 'add', path, lineNumber, content }`; `content` is each following `+` line with `\n` appended | `header.startsWith(ADD)` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:155` | `*** Add File: a.txt\n+x\n+y\n` gives `content === 'x\ny\n'` | body arm at `parse.ts:166`: `operation?.kind === 'add' && line.text.startsWith('+')`; an empty added file yields `content: ''` |
| `B04` | delete operation | one `{ kind: 'delete', path, lineNumber }`, no content field | `header.startsWith(DELETE)` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:158` | `*** Delete File: a.txt` | dispatch arm; a body line after it is not consumed and falls to `B07` |
| `B05` | update operation | one `{ kind: 'update', path, lineNumber, hunks: [] }` whose hunks accrue from later lines | `header.startsWith(UPDATE)` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:161` | `*** Update File: a.txt\n-a\n+b` | hunk fields are filled by `B08`, `B09`, `B11`; `moveTo` by `B10` |
| `B06` | environment ID header rejected | `PatchParseError` `Environment ID headers are unsupported; the caller selects the filesystem provider` | `operations.length === 0 && header.startsWith('*** Environment ID:')` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:164` | `*** Begin Patch\n*** Environment ID: local\n*** End Patch` | only before the first operation; the same text after one is ordinary malformed content |
| `B07` | unclassified line rejected (default) | `PatchParseError` `Expected an Add File, Delete File, or Update File header; added content must start with +` | `throw new PatchParseError(line.number, 'Expected an Add File, Delete File, or Update File header; added content must start with +')` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:171` | `*** Begin Patch\nhello\n*** End Patch` | default: no header arm matched and the open operation is neither `add` nor `update` |
| `B08` | hunk split and context anchor | a new hunk is appended; `@@ text` also sets `hunk.context` (search anchor for `B12`), bare `@@` leaves it `undefined` | `text === '@@' \|\| text.startsWith('@@ ')` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:92` | `*** Update File: a.txt\n@@ fn main\n-a\n+b` gives `hunks[0].context === 'fn main'` | the first update line needs no `@@`; it opens an implicit hunk at `parse.ts:123`. An empty previous hunk throws at `parse.ts:102` |
| `B09` | End of File marker | `hunk.isEndOfFile === true` on the preceding hunk; following blank lines are skipped | `text === EOF` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:110` | `*** Update File: a.txt\n-a\n+b\n*** End of File` | the flag narrows the later search to the text tail (`apply.ts:41`); any non-blank non-`@@` line after it throws at `parse.ts:95` |
| `B10` | move destination | `operation.moveTo` set to everything after the prefix; otherwise the field stays absent | `previous === undefined && operation.moveTo === undefined && text.startsWith(MOVE)` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:97` | `*** Update File: a.txt\n*** Move to: b.txt\n-a\n+b` gives `moveTo === 'b.txt'` | only as the first line under the update header; a second `*** Move to:` is body content and fails the prefix check |
| `B11` | content line rejected | `PatchParseError` `Expected a context (' '), added ('+'), removed ('-') line, or '@@'` | `line.text !== '' && prefix !== ' ' && prefix !== '+' && prefix !== '-'` | `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:120` | `*** Update File: a.txt\n*x` | the accepted classes: `prefix === '+'` → `newLines` only (`parse.ts:126`), `prefix === '-'` → `oldLines` only (`parse.ts:127`), space or empty line → both (`parse.ts:128-131`) |
| `B12` | context anchor searched | anchor line located from the running cursor; a miss returns `{ ok: false, failure: { stage: 'context' } }` with the anchor as `pattern` | `hunk.context !== undefined` | `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:72` | `applyHunks('a\nb\n', [{ context: 'zzz', oldLines: [], newLines: ['x'], isEndOfFile: false }])` | on success the cursor moves past the anchor (`apply.ts:78`) before the old-lines search |
| `B13` | pure insertion | `newLines` spliced in at the end of the text, `oldLength: 0`; no search performed | `hunk.oldLines.length === 0` | `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:80` | hunk with `oldLines: []`, `newLines: ['x']` on `'a\n'` gives `after === 'a\nx\n'` | position is `original.length` or the last index when the tail is empty (`apply.ts:81`) |
| `B14` | old lines replaced (default) | the matched range becomes `newLines`; result `{ ok: true, after }` | `seekSequence(original, pattern, lineIndex, hunk.isEndOfFile)` | `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:88` | `applyHunks('hello\n', [{ oldLines: ['hello'], newLines: ['hi'], ... }])` gives `{ ok: true, after: 'hi\n' }` | default: the hunk whose anchor and old lines were located. Which normalization pass matched is not reported |
| `B15` | old lines unmatched | `{ ok: false, failure: { stage: 'oldLines', hunkLineNumber, searchStart, pattern } }`, no partial text | `found === undefined` | `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:94` | `oldLines: ['zzz']` against `'a\n'` | `pattern` is the original `oldLines` even after the sentinel retry (`apply.ts:89-93`); processing stops at the first failing hunk |

Rows deliberately not carried: the `*** End Patch` arm (`parse.ts:152`) is the envelope close of `B02`;
`Update for '...' requires at least one hunk` (`parse.ts:78`), content after the end marker (`parse.ts:149`),
the empty-pattern early return (`apply.ts:38`), and the trailing-empty-line retry (`apply.ts:89`) are recorded
under Invariants because each is an invariant of the surrounding flow rather than a caller-visible choice.

## Selection paths

```mermaid
flowchart TD
  E1(["parsePatch(patch)<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:140"])
  W{"last.text.endsWith('EOF') && lines.length >= 4<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:52"}
  EN{"trim(start.text) !== BEGIN<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:58"}
  AD{"header.startsWith(ADD)<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:155"}
  DE{"header.startsWith(DELETE)<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:158"}
  UP{"header.startsWith(UPDATE)<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:161"}
  EI{"operations.length === 0 && header.startsWith('*** Environment ID:')<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:164"}
  OP{"operation?.kind === 'update'<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:168"}
  MV{"previous === undefined && operation.moveTo === undefined && text.startsWith(MOVE)<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:97"}
  MK{"text === '@@' || text.startsWith('@@ ')<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:92"}
  EOF{"text === EOF<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:110"}
  PF{"line.text !== '' && prefix !== ' ' && prefix !== '+' && prefix !== '-'<br/>vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:120"}
  NEXT(["next input line"])
  B01["B01 heredoc wrapper stripped"]
  B02["B02 envelope rejected"]
  B03["B03 add operation"]
  B04["B04 delete operation"]
  B05["B05 update operation"]
  B06["B06 environment ID rejected"]
  B07["B07 unclassified line rejected (default)"]
  B08["B08 hunk split and context anchor"]
  B09["B09 End of File marker"]
  B10["B10 move destination"]
  B11["B11 content line rejected"]
  E1 --> W
  W -- "yes" --> B01
  W -- "no" --> EN
  B01 --> EN
  EN -- "yes" --> B02
  EN -- "no" --> AD
  AD -- "yes" --> B03
  AD -- "no" --> DE
  DE -- "yes" --> B04
  DE -- "no" --> UP
  UP -- "yes" --> B05
  UP -- "no" --> EI
  EI -- "yes" --> B06
  EI -- "no" --> OP
  OP -- "no" --> B07
  OP -- "yes" --> MV
  MV -- "yes" --> B10
  MV -- "no" --> MK
  MK -- "yes" --> B08
  MK -- "no" --> EOF
  EOF -- "yes" --> B09
  EOF -- "no" --> PF
  PF -- "yes" --> B11
  PF -- "no" --> NEXT
  NEXT --> AD
```

```mermaid
flowchart TD
  E2(["applyHunks(before, hunks)<br/>vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:65"])
  CT{"hunk.context !== undefined<br/>vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:72"}
  IN{"hunk.oldLines.length === 0<br/>vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:80"}
  FD{"found === undefined<br/>vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:94"}
  B12["B12 context anchor searched"]
  B13["B13 pure insertion"]
  B14["B14 old lines replaced (default)"]
  B15["B15 old lines unmatched"]
  E2 --> CT
  CT -- "yes" --> B12
  CT -- "no" --> IN
  B12 --> IN
  IN -- "yes" --> B13
  IN -- "no" --> FD
  FD -- "no" --> B14
  FD -- "yes" --> B15
```

## Invariants and traps

- Every successful `applyHunks` result ends in exactly one LF, including text that had none; the trailing empty
  split element is popped before matching and re-added after — enforced at `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:67` and `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:114`.
- Hunks apply in patch order because the search cursor only moves forward (`lineIndex = found + 1` at
  `apply.ts:78`, `lineIndex = found + pattern.length` at `apply.ts:101`); reordering hunks changes the result.
- `isEndOfFile` overrides the cursor: `const first = eof ? last : start` (`vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:41`) searches only the tail candidate, so an EOF hunk matches at the end even when an identical run appears earlier.
- Matching escalates through four passes — identity, right-trim, left+right trim, punctuation normalization
  (dashes, curly quotes, non-breaking spaces) — at `vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:29`; the
  pass that matched is not part of the result, so a caller cannot report fuzzy matches.
- A failed search retries once without a trailing empty old/new line, and the failure still reports the original
  `oldLines` — `apply.ts:89` and `apply.ts:97`; the retry is what lets a patch written for a
  final-newline-terminated file match text without one.
- Replacements are sorted stably by `start` and spliced in reverse (`vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:105`), which is the only reason two insertions at the same source index keep patch order.
- Every parsed hunk is non-empty: `parse.ts:78` (update with no hunks), `parse.ts:102` (empty hunk before a new
  `@@`), `parse.ts:112` (empty hunk before `*** End of File`). A hunk that only carries a `@@` anchor is a parse
  error, not an empty update.
- Text after `*** End Patch` must be blank or absent — `vendor/dsh-harness/packages/fs/fs-patch/src/parse.ts:149`; the check is skipped for the final line, which is how the closing marker itself survives.
- Line trimming follows Unicode `White_Space` (`parse.ts:18`), so U+0085 and U+3000 count as whitespace while BOM
  (U+FEFF) does not; a trailing CR is stripped from every line except the last (`parse.ts:65`).
- Paths are never resolved, validated, deduplicated, or Unicode-normalized — `types.ts:1`; repeated paths come back
  as repeated operations in input order, and the caller decides what a duplicate means.
- `seekSequence` returns `start` for an empty pattern (`vendor/dsh-harness/packages/fs/fs-patch/src/apply.ts:38`);
  neither call site can reach it (`[hunk.context]` is always length 1, empty `oldLines` is diverted by `B13`) —
  unreachable guard.

## Verify

```
pnpm exec vitest run packages/fs/fs-patch/tests
pnpm run test
pnpm run typecheck
```

`pnpm run typecheck` covers the unchanged export surface that `dsh-fs-local`, `dsh-fs-tool`, and
`dsh-client-ui-tool` compile against.

## Nested package roots

None — this directory is a leaf; `src/parse.ts`, `src/apply.ts`, and `src/types.ts` are modules of one entry
point set, and `tests/` holds no runtime entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/fs/fs-patch`
<!-- study:end -->
