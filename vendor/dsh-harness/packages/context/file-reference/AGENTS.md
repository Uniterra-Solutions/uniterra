# @deepseek-ai/dsh-file-reference

<!-- study:begin -->
## Scope

This seam is the contract behind `@file` completion in host-backed user interfaces. It gives a UI two pure
grammar functions — recognize the `@` token under the cursor, render the prompt spelling for a picked candidate —
and gives a provider one abstract discovery method, `ctx.fileReferences.list(agent, query, signal)`, whose
candidates are path text only. The package owns no filesystem access and reads no file contents: a mention is
ordinary prompt text, so what the model eventually sees depends on a provider (outside this unit) and on the
model calling a filesystem tool. Its callers are UI clients importing `/grammar`, provider plugins extending the
default-exported service class, and the Session Controller Remote adapter.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `activeAtToken(line, cursorCol)` (subpath `./grammar`) | `activeAtToken('@src/tu', 7)` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:26` |
| exported fn `formatFileMention(candidate, preserveQuote)` (subpath `./grammar`) | `formatFileMention({ path: 'src', kind: 'directory' }, false)` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:45` |
| abstract service `ctx.fileReferences.list(agent, query, signal)` (default export) | `ctx.fileReferences.list(agent, query, signal)`; browser: `ctx.remote.fileReferences.list(sessionId, query, signal)` | `vendor/dsh-harness/packages/context/file-reference/src/index.ts:38` |
| constant `FILE_REFERENCE_PROMPT` | provider installs it as a system-prompt section | `vendor/dsh-harness/packages/context/file-reference/src/index.ts:17` |
| type `FileReferenceCandidate` (subpath `./types`) | `{ path: 'src', kind: 'directory' }` — `kind: 'file' \| 'directory'` | `vendor/dsh-harness/packages/context/file-reference/src/types.ts:8` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | quoted `@"…"` token | returns `{ prefix, query, quoted: true }`; the UI replaces `prefix` with the chosen mention and uses `query` as the search text | `(?:^\|\s)(@"([^"]*))$` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:28` | `activeAtToken('read @"docs/design n', 20)` → `{ prefix: '@"docs/design n', query: 'docs/design n', quoted: true }` | tried before `B02` (`:28` before `:32`), so a quoted token never reports a query carrying the quote; closing quote not required while typing |
| `B02` | plain `@path` token | returns `{ prefix, query, quoted: false }`; a bare `@` yields `query: ''` so the UI lists the whole cwd | `(?:^\|\s)(@([^\s]*))$` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:32` | `activeAtToken('@src/tu', 7)` → `{ prefix: '@src/tu', query: 'src/tu', quoted: false }` | the `(?:^\|\s)` anchor is why an email address is not a trigger |
| `B03` | no active token — default | returns `undefined`; the UI shows no completion and leaves editor text untouched | `plain?.[1] === undefined \|\| plain[2] === undefined` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:33` | `activeAtToken('mail a@b.test', 13)` → `undefined` | default; also hit when the line ends with a space after a finished mention |
| `B04` | directory candidate gains a `/` | the candidate is formatted and safety-checked as `dir/`, so a directory mention always ends with a slash and reopens completion below it | `candidate.kind === 'directory'` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:49` | `formatFileMention({ path: 'src', kind: 'directory' }, false)` → `@src/` | this path feeds the reject test at `:50` |
| `B05` | unsafe path rejected | returns `undefined`, so the caller inserts nothing; the candidate is unmentionable | `/[\u0000-\u001f\u007f-\u009f"]/u.test(path)` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:50` | `formatFileMention({ path: 'bad"name.md', kind: 'file' }, false)` → `undefined` | a literal `"` is rejected even though `B06` would quote the path; the grammar has no `\"` escape, so the reject precedes quoting |
| `B06` | quoted mention spelling | returns a string opening `@"`, either `@"docs/design notes.md"` (file, closed) or `@"docs/design notes/` (directory, open) | `preserveQuote \|\| /\s/u.test(path)` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:51` | `formatFileMention({ path: 'README.md', kind: 'file' }, true)` → `@"README.md"` | `preserveQuote=true` quotes a path that needs no quote; whether the quote closes is decided at `:53` |
| `B07` | plain mention — default | returns `@path` with no quotes, e.g. `@src/index.ts` | `!quoted` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:52` | `formatFileMention({ path: 'src/index.ts', kind: 'file' }, false)` → `@src/index.ts` | default path; `quoted` is the boolean computed at `:51` (`preserveQuote` false and no whitespace in `path`) |
| `B08` | quoted directory keeps the quote open | returns an unterminated `@"docs/design notes/` — no trailing `"` — so the editor stays inside the quote and completion descends another level | `candidate.kind === 'directory'` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:53` | `formatFileMention({ path: 'docs/design notes', kind: 'directory' }, false)` → `@"docs/design notes/` | the one place an unbalanced quote is emitted on purpose; callers must not append one |
| `B09` | quoted file closes the quote | returns a balanced `@"docs/design notes.md"` | `candidate.kind === 'directory'` did not match at `:53` — the unconditional final `return` | `vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:54` | `formatFileMention({ path: 'docs/design notes.md', kind: 'file' }, false)` → `@"docs/design notes.md"` | the final `return`; any change here is directly visible in the composer |
| `B10` | service name resolution | a consumer reaching `ctx.fileReferences` gets the mounted provider; the `fileReferences/list` Remote loads only when that name is injected | `super(ctx, 'fileReferences')` | `vendor/dsh-harness/packages/context/file-reference/src/index.ts:28` | mount `@deepseek-ai/dsh-file-reference-local`, then `ctx.fileReferences.list(...)` resolves to its implementation | cross: `dsh-api-session-controller` (`file-references.ts:18` injects `fileReferences`) and `dsh-client-ui-reference`; renaming the service string silently unhooks both |

## Selection paths

```mermaid
flowchart TD
  E1(["activeAtToken(line, cursorCol)"])
  P28{"(?:^|\s)(@#quot;([^#quot;]*))$<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:28"}
  P32{"(?:^|\s)(@([^\s]*))$<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:32"}
  P33{"plain?.[1] === undefined || plain[2] === undefined<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:33"}
  B01["B01 quoted @#quot;…@#quot; token"]
  B02["B02 plain @path token"]
  B03["B03 no active token — default"]
  E1 --> P28
  P28 -- "match" --> B01
  P28 -- "no match" --> P32
  P32 -- "match" --> P33
  P33 -- "false" --> B02
  P33 -- "true" --> B03

  E2(["formatFileMention(candidate, preserveQuote)"])
  P49{"candidate.kind === 'directory'<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:49"}
  P50{"/[\\u0000-\\u001f\\u007f-\\u009f#quot;]/u.test(path)<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:50"}
  P51{"preserveQuote || /\s/u.test(path)<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:51"}
  P53{"candidate.kind === 'directory'<br/>vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:53"}
  B04["B04 directory path gains /"]
  B05["B05 unsafe path rejected"]
  B06["B06 quoted mention spelling"]
  B07["B07 plain mention — default"]
  B08["B08 quoted directory keeps quote open"]
  B09["B09 quoted file closes the quote"]
  E2 --> P49
  P49 -- "yes" --> B04
  P49 -- "yes" --> P50
  P49 -- "no" --> P50
  P50 -- "match" --> B05
  P50 -- "no match" --> P51
  P51 -- "quoted" --> B06
  P51 -- "quoted" --> P53
  P51 -- "plain" --> B07
  P53 -- "yes" --> B08
  P53 -- "no" --> B09

  E3(["ctx.fileReferences (importer or Remote adapter)"])
  B10["B10 super(ctx, 'fileReferences')<br/>vendor/dsh-harness/packages/context/file-reference/src/index.ts:28"]
  E3 --> B10
```

## Invariants and traps

- `activeAtToken` never validates `cursorCol`: `line.slice(0, cursorCol)` (`vendor/dsh-harness/packages/context/file-reference/src/grammar.ts:27`) clamps a column past the line end but a negative column drops trailing characters — not enforced.
- Both regexes are end-anchored and require `^` or whitespace before the `@` (`grammar.ts:28`, `grammar.ts:32`), so text after the cursor can never extend the query; `activeAtToken('done @src/x" next', 17)` is `undefined` because the line ends in a non-`@` token.
- `prefix` is the full replacement range for the editor, `query` is only the search text (`grammar.ts:11`–`14`): a caller that replaces `query` instead of `prefix` leaves a stray `@`.
- The unsafe-path reject runs before quoting (`grammar.ts:50` before `:51`), so a path containing `"` is unmentionable even though `B06` could quote it; adding a `\"` escape is not available to this grammar.
- `B08` intentionally emits an unbalanced `@"…` (`grammar.ts:53`); appending the closing quote breaks the descend-another-level behaviour the client relies on (`vendor/dsh-harness/packages/client/ui-reference/src/client/index.ts:216`).
- `src/types.ts` must stay type-only (`vendor/dsh-harness/packages/context/file-reference/src/types.ts:1`–`5`); the `./types` export maps to compiled output of that file (`package.json:26`–`28`) so Remote clients can import it without Host runtime code.
- `FILE_REFERENCE_PROMPT` is model-visible prompt text (`vendor/dsh-harness/packages/context/file-reference/src/index.ts:17`): editing it changes the request prefix and KV cache. Its install condition (`ctx.tools.get('read', agent) === undefined ? '' : FILE_REFERENCE_PROMPT`, `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:74`) is owned by the provider, not by this unit — cross: `dsh-file-reference-local`.
- The seam provides no default implementation: with no provider mounted, nothing in this package yields an empty candidate list, contrary to the README's "empty completion surface" (`vendor/dsh-harness/packages/context/file-reference/README.md:28`); the Session Controller instead fails to inject `fileReferences` and the Remote does not load — not enforced.

## Verify

```
pnpm vitest run packages/context/file-reference/tests/service.spec.ts
pnpm vitest run packages/context/file-reference-local/tests/search.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling
`vendor/dsh-harness/packages/context/file-reference-local/` owns the provider entry point and its own AGENTS.md.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/context/file-reference`
<!-- study:end -->
