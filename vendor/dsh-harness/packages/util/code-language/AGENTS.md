# dsh-util-code-language

<!-- study:begin -->
## Scope

One static table from file extension to syntax-highlighting language, and the two projections over it that every code surface reads: the Client's document Code preview and diff review ask for a grammar id to tokenize, and the Host read tool asks for the short `lang` id it persists with the read card (re-exported as `langFromPath` at `vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:182`). Callers get a language id on a recognized suffix and `undefined` otherwise; the package never tokenizes, never reads file content, and holds no state, so an `undefined` is always rendered as plain text by the consumer.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `languageForPath` | `languageForPath('src/a.ts')` → `'typescript'` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:212` |
| exported fn `readLangHintForPath` | `readLangHintForPath('src/a.ts')` → `'ts'` (Host read tool, persisted `lang`) | `vendor/dsh-harness/packages/util/code-language/src/index.ts:228` |
| exported const `CODE_HIGHLIGHT_EXTENSIONS` | `extensions: CODE_HIGHLIGHT_EXTENSIONS` in a `documentPreviews.register` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:104` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | final segment only | the language comes from the last path segment, so a dotted directory name never decides it | `Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:196` | `/dir.py/plain` → `undefined`; `C:\src\main.rs` → `rust` | both separators; no config key, the table at `:30` is fixed |
| `B02` | absent suffix | `undefined` — the consumer renders plain text and the read tool persists no `lang` | `dot < 0` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:199` | `/etc/hosts` | default for an extensionless path |
| `B03` | case-insensitive resolution | an upper- or mixed-case suffix resolves exactly like the lowercase one | `base.slice(dot + 1).toLowerCase()` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:199` | `C:\path\X.PS1` → `powershell` | |
| `B04` | last dot, leading dot | the suffix is the text after the last dot; a leading dot still separates, so `a.py.bak` is decided by `bak` | `base.lastIndexOf('.')` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:198` | `.env` → `dotenv` | `.gitignore` misses via the table, not via this guard |
| `B05` | table hit | returns the canonical grammar id the Client highlighter tokenizes | `LANGUAGES.get(extension)` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:214` | `src/a.ts` → `typescript` | id must also be a Client grammar alias; otherwise plain text (`vendor/dsh-harness/packages/client/ui-primitives/src/markdown/highlight.ts:199`) |
| `B06` | table miss | `undefined` — plain text, no highlighting, no persisted `lang` | `LANGUAGES.get(extension)` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:214` | `data.unknownext` → `undefined`; `trailingdot.` (empty suffix) → `undefined` | default for a path that has a suffix; certificate and lock suffixes are deliberately unlisted (`:24`) |
| `B07` | persisted override wins | the read hint is the suffix's own recorded id, not the language short name | `READ_LANG_BY_EXTENSION.get(extension) ?? SHORT_BY_LANGUAGE[canonical]` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:232` | `src/a.tsx` → `tsx`, `infra.tf` → `tf`, `build.gradle` → `gradle` | override table is five suffixes (`:114`); these values are byte promises for recorded sessions |
| `B08` | short-name fallback | the read hint is the language's short name, which is not always the grammar id | `SHORT_BY_LANGUAGE[canonical]` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:232` | `build.ps1` → `ps1` (not `powershell`); `README.md` → `md` | right side of the same `??`, reached only when B07 has no entry |
| `B09` | read hint, no suffix | `undefined` — the read card meta carries no `lang`, replay renders plain text | `extension === undefined` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:230` | `readLangHintForPath('/etc/hosts')` → `undefined` | default for an extensionless read path |
| `B10` | read hint, unlisted suffix | `undefined` — same as B09 for a path the table does not know | `canonical === undefined` | `vendor/dsh-harness/packages/util/code-language/src/index.ts:232` | `readLangHintForPath('data.unknownext')` → `undefined`; `foo.constructor` → `undefined` | default for a suffixed read path; `undefined` is returned before either projection is consulted |

## Selection paths

```mermaid
flowchart TD
  E1(["languageForPath(path)<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:212"])
  E2(["readLangHintForPath(path)<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:228"])
  E3(["CODE_HIGHLIGHT_EXTENSIONS<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:104"])
  P1{"Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:196"}
  P2{"dot < 0<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:199"}
  P3{"base.lastIndexOf('.')<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:198"}
  P4{"base.slice(dot + 1).toLowerCase()<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:199"}
  P5{"LANGUAGES.get(extension)<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:214"}
  P6{"extension === undefined<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:230"}
  P7{"canonical === undefined<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:232"}
  P8{"READ_LANG_BY_EXTENSION.get(extension) ?? SHORT_BY_LANGUAGE[canonical]<br/>vendor/dsh-harness/packages/util/code-language/src/index.ts:232"}
  B01["B01 final segment only"]
  B02["B02 absent suffix"]
  B03["B03 case-insensitive"]
  B04["B04 last dot, leading dot"]
  B05["B05 grammar id"]
  B06["B06 table miss"]
  B07["B07 persisted override"]
  B08["B08 short-name fallback"]
  B09["B09 read hint, no suffix"]
  B10["B10 read hint, unlisted suffix"]
  N1["no branch: every recognized suffix once, in table order"]
  E1 --> P1
  P1 -- "separator present: only the final segment is inspected" --> B01
  P1 -- "suffix read from the segment tail" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "segmented; leading dot counts" --> B04
  P3 -- "candidate suffix" --> P4
  P4 -- "lowercased" --> B03
  P4 -- "lookup" --> P5
  P5 -- "hit" --> B05
  P5 -- "miss" --> B06
  E2 --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> P8
  P8 -- "entry present" --> B07
  P8 -- "entry absent" --> B08
  E3 --> N1
```

## Invariants and traps

- Extension lookup must stay on a `Map`; an object lookup would return an `Object.prototype` member for `foo.constructor` and hand a non-string language to the highlighter — enforced at `vendor/dsh-harness/packages/util/code-language/src/index.ts:100`.
- The `[extension, language]` pairs must be unique across languages: `new Map` silently lets the later language win a duplicated suffix, so adding `md` to a second language steals it from `markdown` with no failing test (the uniqueness test only proves the exported list has no repeats) — enforced at `vendor/dsh-harness/packages/util/code-language/src/index.ts:100`.
- `SHORT_BY_LANGUAGE` must keep exactly the keys of `LANGUAGE_EXTENSIONS`; a missing key makes `readLangHintForPath` return `undefined` for a suffix `languageForPath` resolves — enforced only by `vendor/dsh-harness/packages/util/code-language/tests/code-language.spec.ts:149`.
- The five persisted ids `tsx`, `jsx`, `tf`, `tfvars`, `gradle` are compatibility promises for recorded sessions: changing them changes replayed read cards — enforced at `vendor/dsh-harness/packages/util/code-language/src/index.ts:114`.
- A returned grammar id is only usable if the Client highlighter aliases it and has the grammar; a new short name in this table must be aliased there too — not enforced here, the consumer owns it (`vendor/dsh-harness/packages/client/ui-primitives/src/markdown/highlight.ts:195`).
- Every extension in `CODE_HIGHLIGHT_EXTENSIONS` is also a key of the canonical table by construction, so a preview registry that claims a suffix can never claim one `languageForPath` returns `undefined` for — enforced by `vendor/dsh-harness/packages/util/code-language/src/index.ts:104`.

## Verify

```
pnpm exec vitest run packages/util/code-language/tests/code-language.spec.ts
pnpm exec vitest run packages/fs/tool-fs/tests/read-render.spec.ts -t langFromPath
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/` holds only `index.ts`, and `tests/` is a spec.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/code-language`
<!-- study:end -->
