# tool-fs-search

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-tool-fs-search` is the model-facing filesystem discovery suite: one Cordis function plugin that registers the `glob` and `grep` tools, each a bounded, timeout-guarded foreground spawn of the packaged ripgrep binary (`@vscode/ripgrep`). Callers get modification-time-ordered path discovery and line-oriented content search, with three observable budgets: an inline page cap (`globMaxResults` / `grepMaxMatches` + `grepMaxLineBytes`), a raw-stdout cap (`rawOutputMaxBytes`), and a serialized-`presentationMeta` cap (`searchMetaMaxBytes`). Over-cap results keep the inline page and offer a best-effort spill locator for the complete formatted result. Failures are the package-owned `SEARCH_*` codes plus `INVALID_ARGS` from argument validation; the binary ships in the npm dependency, so no host `rg` and no shell layer exist.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | `- name: '@deepseek-ai/dsh-tool-fs-search'` + `config: { sampleOverCapGlobResults: false }` | `vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:129` |
| Model tool `glob` | `glob({ pattern: '**/*.ts', path?: 'src' })`; registered at `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:370` | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:311` |
| Model tool `grep` | `grep({ pattern: 'foo', path?: 'src', include?: '*.ts' })`; registered at `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:344` | `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:276` |
| `tools/post-execute` hook (spill + re-render) | fires once per `glob`/`grep` call, after downstream policies compose | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:372`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:346` |
| Exported library surface | `import { buildGlobCommand, sampleAcrossTopLevel, parseGrepArgs, runRipgrep, SearchError } from '@deepseek-ai/dsh-tool-fs-search'` | `vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:37` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config rejected at load | plugin load throws; neither tool is registered and the loader reports the message | `!Number.isInteger(value) \|\| value < 1` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:115`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:115` | `globMaxResults: 0` in cordis.yml | every cap passes `assertPositiveInteger` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:132-142`); `graceMs` has its own ceiling `resolved.graceMs > MAX_TIMER_DELAY_MS` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:138`); an omitted `sampleOverCapGlobResults` also fails load because it is `z.boolean().required()` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:99`) |
| `B02` | glob args rejected | `isError` result with `INVALID_ARGS`, no spawn happens | `args.pattern.trim().length === 0` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:72`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:72` | `glob({ pattern: '   ' })` | sibling guard `args.path !== undefined && args.path.trim().length === 0` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:73`); whitespace-only pattern is invalid here, unlike `grep` |
| `B03` | glob: no files | text is exactly `No files found` | `paths.length === 0` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:247`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:247` | `glob({ pattern: '*.nomatch' })` | the empty value also arrives from `if (run.noMatches) return { root, paths: [] }` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:357`, rg exit 1) — a successful empty search, never `isError` |
| `B04` | glob within cap | newline-joined path list in modification-time order, no header and no footer | `paths.length <= caps.maxResults` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:250`) with `globMaxResults=100` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:100`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:250` | `glob({ pattern: 'src/*.ts' })` returning 12 paths | default for an under-cap glob; the card page uses the identical rule (`globCardPage`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:270`) |
| `B05` | glob over-cap, head page | first `maxResults` paths plus footer `(Showing N of M paths. Full sorted result stored at: <locator>. <hint>)`, or the `could not be saved` wording | `!caps.sampleOverCapGlobResults` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:251`) with `sampleOverCapGlobResults: false` (required, no default: `vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:99`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:251` | 150 paths with the flag `false` | page built by `formatGlobPage` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:252`); footer text at `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:242` |
| `B06` | glob over-cap, sampled page | paths round-robin across top-level entries, footer `sampled across S of the T top-level entries this pattern matched`, and the tool description says `is sampled across top-level entries` | `caps.sampleOverCapGlobResults` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:320`) with `sampleOverCapGlobResults: true` | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:320` | 150 paths under 6 top-level directories, flag `true` | page from `sampleAcrossTopLevel(...)` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:254`); card page at `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:272`; basis copy at `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:229` |
| `B07` | grep blank pattern | `isError` `INVALID_ARGS`, no spawn | `args.pattern.length === 0` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:91`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:91` | `grep({ pattern: '' })` | whitespace-only is a legal regex and is accepted; `include: ''` is treated as omitted (`const include = args.include === '' ? undefined : args.include`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:93`) |
| `B08` | grep include rejected | `INVALID_ARGS` with a message naming the rule; no spawn | `include.startsWith('!')` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:69`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:69` | `grep({ pattern: 'x', include: '!*.md' })` | blank list rejected at `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:68`; a comma at brace depth 0 at `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:74` (`*.{ts,tsx}` stays legal) |
| `B09` | grep: no matches | text is exactly `No matches found` | `retained.seen === 0` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:231`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:231` | `grep({ pattern: 'zzz' })` | `if (run.noMatches) return { matches: [] }` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:328`) is the rg-exit-1 source of the empty list |
| `B10` | grep within cap | `Found N matches` header, then matches grouped by file as `Line N: <preview>`, no footer | `!retained.truncated` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:222`) with `grepMaxMatches=250` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:101`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:222` | 3 matches | default grep result; the same `retainGrepMatches` pass feeds the card (`vendor/dsh-harness/packages/fs/tool-fs-search/src/presentation.ts:130`) |
| `B11` | grep non-UTF-8 line | that match's preview reads `(line is not valid UTF-8)`; the search still succeeds | `typeof lines.bytes === 'string'` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:158`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:158` | grep matches a line holding an invalid byte | text branch at `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:155`; a record with neither `text` nor `bytes` fails the whole search at `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:161` |
| `B12` | ripgrep exit classification | exit 0 → results; exit 1 → successful empty search; anything else → `SEARCH_INVALID_PATTERN` or `SEARCH_FAILED` | `outcome.exitCode !== 0 && outcome.exitCode !== 1` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:254`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:254` | rg exits 2 on a bad regex | inside `classifyRunFailure`, `regex parse error\|error parsing glob` in stderr → `SEARCH_INVALID_PATTERN` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:127`), otherwise `SEARCH_FAILED` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:130`); the default `noMatches: outcome.exitCode === 1` is at `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:258`; a signal kill is `SEARCH_FAILED` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:251`) |
| `B13` | raw stdout overflow | `SEARCH_RAW_OUTPUT_OVERFLOW`; the partial stream is never parsed | `inlineBytes > rawOutputMaxBytes` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:144`) with `rawOutputMaxBytes=20000000` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:104`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:144` | broad `grep` over a 30 MB tree | the lossy arm reports the same code (`if (!stdout.lossy)` `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:142` → throw `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:152`) |
| `B14` | aborted search | `SEARCH_ABORTED` naming "tool timeout or caller cancellation"; process tree terminated by the seam | `exec.signal.aborted` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:203`) with `timeoutMs=30000` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:107`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:203` | cooperative timeout during a slow traversal | re-checked after spawn (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:229`) and after `handle.done` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:248`) because a static narrowing cannot see `AbortSignal` state |
| `B15` | capped-result spill footer | footer either `Full sorted result stored at: <locator>. <hint>` plus a spill artifact, or `The complete result could not be saved; narrow ... to see more.` | `spillRef !== undefined` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:239`) | `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:239` | 150 glob paths with a spill backend mounted | spill is attempted only for a direct accepted top-level over-cap call (`vendor/dsh-harness/packages/fs/tool-fs-search/src/direct-call.ts:24`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:377`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:351`), and is skipped when there is no session owner (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:362`), no `spillStore` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:367`), or `saveText` rejects (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:379`); grep's twin ternary is `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:223` |

Excluded, because the caller cannot see them:

- `buildGlobCommand`'s directory pruning (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:96-97`) and its 8 KiB argv guard (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:100`) change traversal cost only — the result set, search root, separators, symlink handling and modification-time order stay unchanged.
- `parseRecord` skipping non-`match` records (`vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:147`) — `begin`/`end`/`context`/`summary` framing never becomes a row, so skipping it is indistinguishable from its absence.
- `toWorkdirRelative`'s outside-workdir passthrough (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:277`) is display-only: that path arrives unchanged either way.
- `capMetaBytes` (`vendor/dsh-harness/packages/fs/tool-fs-search/src/presentation.ts:108`) bounds only the card's `meta` payload; the card already reports `truncated` from the inline cap, so no new caller-visible distinction appears.

## Selection paths

Graph A draws the `glob` entry point and the spawn/exit/failure chain both tools share; Graph B draws `grep` and the capped-result spill handoff. Every branch id appears once.

```mermaid
flowchart TD
  E1(["cordis.yml plugin load"]) --> P1{"!Number.isInteger(value) || value < 1<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:115"}
  P1 -- "true" --> B01["B01 config rejected at load"]
  P1 -- "false" --> E2(["glob({ pattern, path? }) tool call"])
  E2 --> P2{"args.pattern.trim().length === 0<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:72"}
  P2 -- "true" --> B02["B02 glob args rejected (INVALID_ARGS)"]
  P2 -- "false" --> P14{"exec.signal.aborted<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:203"}
  P14 -- "true" --> B14["B14 SEARCH_ABORTED"]
  P14 -- "false" --> R(["spawnRipgrep(ctx.subprocess, ...) + handle.done"])
  R --> P12{"outcome.exitCode !== 0 && outcome.exitCode !== 1<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:254"}
  P12 -- "true" --> B12["B12 SEARCH_INVALID_PATTERN or SEARCH_FAILED"]
  P12 -- "false" --> P13{"inlineBytes > rawOutputMaxBytes<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:144"}
  P13 -- "true" --> B13["B13 SEARCH_RAW_OUTPUT_OVERFLOW"]
  P13 -- "false" --> P3{"paths.length === 0<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:247"}
  P3 -- "true" --> B03["B03 glob: No files found"]
  P3 -- "false" --> P4{"paths.length <= caps.maxResults<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:250"}
  P4 -- "true" --> B04["B04 glob page shown whole"]
  P4 -- "false" --> P5{"!caps.sampleOverCapGlobResults<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:251"}
  P5 -- "true" --> B05["B05 head page + footer"]
  P5 -- "false, flag set" --> B06["B06 sampled page + footer<br/>caps.sampleOverCapGlobResults<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:320"]
```

```mermaid
flowchart TD
  E3(["grep({ pattern, path?, include? }) tool call"]) --> P7{"args.pattern.length === 0<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:91"}
  P7 -- "true" --> B07["B07 grep args rejected (INVALID_ARGS)"]
  P7 -- "false" --> P8{"include.startsWith('!')<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:69"}
  P8 -- "true" --> B08["B08 grep include rejected (INVALID_ARGS)"]
  P8 -- "false" --> R2(["runRipgrep(...) + parseGrepMatches(stdout)"])
  R2 --> P11{"typeof lines.bytes === 'string'<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:158"}
  P11 -- "true" --> B11["B11 placeholder line preview"]
  P11 -- "false" --> P9{"retained.seen === 0<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:231"}
  P9 -- "true" --> B09["B09 grep: No matches found"]
  P9 -- "false" --> P10{"!retained.truncated<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:222"}
  P10 -- "true" --> B10["B10 Found N matches, grouped body"]
  P10 -- "false, over cap" --> B15["B15 footer names the locator or reports the unsaved complete result<br/>spillRef !== undefined<br/>vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:239"]
```

## Invariants and traps

- Every model-controlled value is one plain argv element and the search target rides behind `--` — no shell layer exists — enforced at `vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:120` and `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:116`; a leading-dash pattern or path can never be read as a flag.
- Raw `rg` stdout is parsed only when it is complete: a lossy read throws instead of producing a silently partial result (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:142`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:152`). Do not "recover" the partial stream.
- `rg` exit 1 is success with zero results, not an error (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:258`); turning it into `isError` would make every empty search look like a failure.
- The formatted-result spill is best-effort by contract: a missing session owner, a missing backend, or a rejected `saveText` logs a warning and leaves the inline page (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:362`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:367`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:379`). Search success must never become `isError` because storage is unavailable.
- Model text and the search card consume one shared retention pass (`retainGrepMatches` / `retainGlobPaths`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:317`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:332`), so they cannot disagree about which matches survived; capping at only one of the two render paths breaks that.
- `presentationMeta` is capped independently and deliberately (`vendor/dsh-harness/packages/fs/tool-fs-search/src/presentation.ts:108`): `dsh-spill-policy` shrinks `content` but never `meta`, and `meta` is persisted with the session log and re-sent on every request. A single oversize item is kept rather than emptied.
- Both tools declare `isConcurrencySafe: () => true` because a search records no file observation and over-cap spilling runs in model-ordered post-execute (`vendor/dsh-harness/packages/fs/tool-fs-search/src/glob.ts:337`, `vendor/dsh-harness/packages/fs/tool-fs-search/src/grep.ts:297`). Moving spill into `execute` would make concurrent calls race on the spill artifact.
- `--no-config` is prepended by the shared ripgrep library at the spawn call (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:211`), so a host `RIPGREP_CONFIG_PATH` cannot inject `--pre` and execute an arbitrary preprocessor per matched file.
- Display paths are workdir-relative only inside the workdir; anything outside passes through absolute (`vendor/dsh-harness/packages/fs/tool-fs-search/src/search-core.ts:277`). Follow-up-`read`-ability depends on the workdir and the filesystem root being the same workspace — documented at `vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:21-24` and not runtime-validated.
- `sampleOverCapGlobResults` is required with no default (`vendor/dsh-harness/packages/fs/tool-fs-search/src/index.ts:99`): an omitted key fails load instead of silently choosing an over-cap ordering contract.

## Verify

Change is exercised through a fake subprocess and fake spill backend first — no host `rg` needed:

```
pnpm vitest run packages/fs/tool-fs-search/tests/tools.spec.ts
pnpm vitest run packages/fs/tool-fs-search/tests
pnpm run typecheck
```

The full directory adds `integration.spec.ts` (real packaged `rg`), `presentation.spec.ts`, `rg-path.spec.ts`, `load-path.spec.ts`. `tests/glob-native.perf.ts` is a threshold-free Native diagnostic; it needs `pnpm run build` and the README recipe, and is not a gate.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/fs/tool-fs-search`
<!-- study:end -->
