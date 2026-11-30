# @deepseek-ai/dsh-output-retention

<!-- study:begin -->
## Scope

Callers get a bounded slice of their own output plus an honest account of what was dropped, for model-facing tool results. `ItemRetainer` bounds ordered logical units (grep matches, glob entries, web sources) with a head window; `TextRetainer` bounds byte streams (bash stdout/stderr, fetched bodies) with a `head`, `tail` or `headTail` window, and guarantees the returned text carries no replacement character introduced by the cut and no lone surrogate. `describeOmitted` / `formatRetentionNotice` own only the standardized omission clause; the tool supplies recovery wording. `truncateWithoutSplittingSurrogatePair` caps a preview by UTF-16 code units. The library is not a cordis service: it takes no `ctx`, registers nothing and emits no events — grouping, line numbering, exit codes, spill files and provider failures stay in the consuming tool (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:7-20`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported class `ItemRetainer` | `new ItemRetainer({ kind: 'head', maxItems })`, then `push(item)` per unit, then `finish()` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:146` |
| exported class `TextRetainer` | `new TextRetainer({ kind: 'head' \| 'tail' \| 'headTail', … })`, then `push(chunk)`, then `finish()` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:247` |
| exported fn `describeOmitted` | `describeOmitted(omitted, unit)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:412` |
| exported fn `formatRetentionNotice` | `formatRetentionNotice(notice, recovery)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:436` |
| exported fn `truncateWithoutSplittingSurrogatePair` | `truncateWithoutSplittingSurrogatePair(text, maxChars)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:456` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | item kept under the cap | `push()` returns `{ kept: true, truncated: false }` and the unit lands in `finish().items` | `this.items.length < this.maxItems` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:168` | `new ItemRetainer({kind:'head',maxItems:3})`, push `1`, push `2`, `finish()` → `{items:[1,2],truncated:false,seen:2,kept:2,omitted:{kind:'none'}}` | default path of `ItemRetainer`; `truncated` cannot be `true` here (items only grow, cap fixed — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:169-171`) |
| `B02` | unit dropped past the cap | `push()` returns `{ kept: false, truncated: true }`, the unit is absent from `items`, and the omitted counter grows | `this.items.length < this.maxItems` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:168` | `maxItems: 1`, push `'a'`, `'b'`, `'c'` → `finish()` gives `{items:['a'],seen:3,kept:1,omitted:{kind:'exact',count:2}}` | the false arm of the same guard; the counter increment is `vendor/dsh-harness/packages/util/output-retention/src/index.ts:174`, so the count is exact only if the caller keeps draining |
| `B03` | finish reports the omission | `finish()` returns `truncated: true` with `omitted: { kind: 'exact', count }`, else `truncated: false` with `{ kind: 'none' }` and `seen`/`kept` for a notice formatter | `this.omittedCount > 0` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:187` | `maxItems: 0`, push `'a'` → `{items:[],truncated:true,seen:1,kept:0,omitted:{kind:'exact',count:1}}` | `kept` is surfaced explicitly so the caller need not re-count (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:62-67`) |
| `B04` | text strategy `head` | only the first `maxBytes` bytes survive; `finish().text` is a prefix and no suffix is retained | `case 'head':` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:259` | `new TextRetainer({kind:'head',maxBytes:5})`, push `'abc'`, `'de'`, `'fgh'` → text `'abcde'`, omitted `3` | sets `prefixCap = maxBytes`, `suffixCap = 0` (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:261-262`); no default arm — `strategy.kind` is a closed union |
| `B05` | text strategy `tail` | only the final `maxBytes` bytes survive; `finish().text` is a suffix, earlier whole chunks are dropped | `case 'tail':` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:264` | `new TextRetainer({kind:'tail',maxBytes:4})`, push `'hello'`, `'world'` → text `'orld'`, omitted `6` | `prefixCap = 0`, `suffixCap = maxBytes` (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:265-267`); requires reading to the end |
| `B06` | text strategy `headTail` | `finish().text` is prefix immediately followed by suffix; the middle is omitted and counted | `case 'headTail':` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:269` | `new TextRetainer({kind:'headTail',headBytes:3,tailBytes:3})`, push `'abcdefghij'` → text `'abchij'`, omitted `4` | both caps set (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:270-273`); `'abcdef'` (6 bytes) yields omitted `0` |
| `B07` | invalid budget rejected at construction | the constructor throws `Error("<name> must be a non-negative integer")` — no retainer is created | `!Number.isInteger(value) \|\| value < 0` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:131` | `new ItemRetainer({kind:'head',maxItems:-1})` throws; `new TextRetainer({kind:'headTail',headBytes:2,tailBytes:1.1})` throws on `tailBytes` | name is `maxItems` / `maxBytes` / `headBytes` / `tailBytes` from the call sites (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:154`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:260`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:265`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:270-271`); `0` is legal |
| `B08` | chunk not fully kept | `push()` returns `kept: false` when any byte of this chunk is dropped — a chunk straddling a cap counts as not kept | `this.omittedAt(this.total) > this.omittedAt(before)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:330` | `new TextRetainer({kind:'head',maxBytes:4})`, push `'ab'`, push `'cde'` → `{kept:false,truncated:true}` though `text` is `'abcd'` | `kept` is per-chunk, not cumulative: the partially-kept chunk still contributes bytes to `text` |
| `B09` | nothing dropped yet | every `push()` returns `{ kept: true, truncated: false }` and `finish()` returns `{ kind: 'none' }` with `omittedBytes.count` absent | `this.omittedAt(this.total) > 0` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:333` | `new TextRetainer({kind:'tail',maxBytes:100})`, push `'short'` → `{kept:true,truncated:false}`, text `'short'` | default path of `TextRetainer`: the false arm of both `push` predicates while `total ≤ prefixCap + suffixCap` |
| `B10` | a real gap makes two cuts | each side is trimmed to a UTF-8 boundary and decoded separately, so no replacement char appears at either cut | `budgetOmitted > 0` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:365` | `{kind:'headTail',headBytes:2,tailBytes:2}` over `'a€€b'` → `text` contains no `�` and starts `'a'`, ends `'b'` | trimming is `trimTrailingPartialUtf8` (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:211`) and `trimLeadingContinuationUtf8` (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:228`) |
| `B11` | omitted count is post-trim | `omittedBytes.count` equals `total − bytes actually returned`, i.e. it includes bytes dropped by the UTF-8 boundary trim | `omitted > 0` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:377` | `{kind:'head',maxBytes:2}` over `'a€b'` (5 bytes) → text `'a'`, omitted `4`, not the budget's `3` | the count is computed from `keptPrefix.length + keptSuffix.length` (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:376`), never from the budget |
| `B12` | omission clause wording | `exact` → `Omitted N <unit>.`; `unknown` → `More <unit> were omitted.` (no count); `none` → `''` | `switch (omitted.kind)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:413` | `describeOmitted({kind:'exact',count:3},'items')` → `'Omitted 3 items.'`; `({kind:'unknown'},'lines')` → `'More lines were omitted.'` | arms at `vendor/dsh-harness/packages/util/output-retention/src/index.ts:414` (`none`, default → `''`), `vendor/dsh-harness/packages/util/output-retention/src/index.ts:416`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:418`; the retainers themselves never return `unknown` (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:36-38`) |
| `B13` | notice footer joined | the standardized clause and the tool's recovery sentence are joined with one space; an empty half is dropped, so either half alone is returned as-is and both empty give `''` | `.filter(part => part.length > 0)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:441` | `formatRetentionNotice({…,omitted:{kind:'exact',count:25}}, ({kept}) => "Results capped at 100. …")` → `'Omitted 25 items. Results capped at 100. …'` | `recovery` receives the whole `RetentionNotice`, including a pair `limit` for `headTail`; the library never supplies recovery words (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:423-435`) |
| `B14` | text within the char cap | the input is returned unchanged (same string, no copy, no trim) | `text.length <= maxChars` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:457` | `truncateWithoutSplittingSurrogatePair('abc', 3)` → `'abc'` | default path of this entry point; `maxChars: 0` and `''` return `''` |
| `B15` | cut inside a surrogate pair | one code unit is dropped, so the result is one UTF-16 unit shorter than `maxChars` and never ends in a lone high surrogate | `/[\uD800-\uDBFF]$/.test(capped)` | `vendor/dsh-harness/packages/util/output-retention/src/index.ts:459` | `truncateWithoutSplittingSurrogatePair('ab😀cd', 3)` → `'ab'`; `('😀😀', 3)` → `'😀'` | a lone surrogate already present in `text` is not repaired; a strict JSON reader rejects it in a durable Session log (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:445-455`) |

## Selection paths

```mermaid
flowchart TD
  E1(["new ItemRetainer({kind:'head',maxItems}) + push()"])
  E2(["new TextRetainer({kind:...}) + push()"])
  E3(["describeOmitted(omitted, unit)"])
  E4(["formatRetentionNotice(notice, recovery)"])
  E5(["truncateWithoutSplittingSurrogatePair(text, maxChars)"])

  P1{"this.items.length < this.maxItems<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:168"}
  P2{"this.omittedCount > 0<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:187"}
  PS{"switch (strategy.kind)<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:258"}
  PA{"!Number.isInteger(value) || value < 0<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:131"}
  P3{"this.omittedAt(this.total) > this.omittedAt(before)<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:330"}
  P4{"this.omittedAt(this.total) > 0<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:333"}
  P5{"budgetOmitted > 0<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:365"}
  P6{"omitted > 0<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:377"}
  P7{"switch (omitted.kind)<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:413"}
  P8{"part.length > 0<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:441"}
  P9{"text.length <= maxChars<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:457"}
  P10{"/[\uD800-\uDBFF]$/.test(capped)<br/>vendor/dsh-harness/packages/util/output-retention/src/index.ts:459"}

  B01["B01 unit kept"]
  B02["B02 unit dropped past cap"]
  B03["B03 finish reports exact omission"]
  B04["B04 head prefix only"]
  B05["B05 tail suffix only"]
  B06["B06 headTail keeps both"]
  B07["B07 throws invalid budget"]
  B08["B08 chunk not fully kept"]
  B09["B09 nothing dropped yet"]
  B10["B10 gap trims each side"]
  B11["B11 count is post-trim"]
  B12["B12 omission clause wording"]
  B13["B13 footer halves joined"]
  B14["B14 text returned unchanged"]
  B15["B15 drop unpaired high surrogate"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E1 --> P2
  P2 -- "yes" --> B03
  E2 --> PS
  PS -- "'head'" --> B04
  PS -- "'tail'" --> B05
  PS -- "'headTail'" --> B06
  E2 --> PA
  PA -- "yes" --> B07
  E2 --> P3
  P3 -- "yes" --> B08
  P3 -- "no" --> P4
  P4 -- "no" --> B09
  E2 --> P5
  P5 -- "yes" --> B10
  E2 --> P6
  P6 -- "yes" --> B11
  E3 --> P7
  P7 -- "'exact'" --> B12
  P7 -- "'unknown'" --> B12
  P7 -- "'none'" --> B12
  E4 --> P8
  P8 -- "either half non-empty" --> B13
  E5 --> P9
  P9 -- "yes" --> B14
  P9 -- "no" --> P10
  P10 -- "yes" --> B15
```

## Invariants and traps

- The exact `omitted.count` exists only because the caller keeps pushing after the cap: a caller that stops at `maxItems` gets `{ kind: 'none' }` while the upstream had more — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:174` (counter) with `vendor/dsh-harness/packages/util/output-retention/src/index.ts:187` (report). Not enforced by the type system; `seen` is "observed", not "total upstream" (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:56-61`).
- `truncated` means "the retainer dropped otherwise-available content because of a budget", never "the upstream was incomplete". Provider errors, permission failures and skipped binaries must not be folded in — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:11-15` and `vendor/dsh-harness/packages/util/output-retention/src/index.ts:187`; `Omitted` has no `unknown` producer inside this package (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:36-43`).
- Report omission against the bytes actually returned, not against the budget: `const omitted = this.total - keptPrefix.length - keptSuffix.length` — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:376`. Deriving it from `omittedAt` instead overstates the retained text by the boundary-trim bytes.
- When nothing is omitted the prefix and suffix are adjacent slices of one stream, so they must be concatenated and decoded once; trimming or decoding the halves separately corrupts a codepoint that spans the artificial `head|tail` split — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:364-370` (regression: `vendor/dsh-harness/packages/util/output-retention/tests/output-retention.spec.ts:149-161`).
- The suffix accumulator stays bounded only because whole head chunks are dropped while `this.suffixHeld - head.length >= this.suffixCap` — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:306` — and the leading excess of an oversized single chunk is sliced off at `vendor/dsh-harness/packages/util/output-retention/src/index.ts:319-323`. Loosening either to a strict `>` makes a large stream retain bytes it will never return.
- The module-level `decoder` is non-fatal (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:200-201`): genuinely malformed interior bytes become `U+FFFD` by design, and the UTF-8 trimmers deliberately leave a stray continuation run or an invalid lead byte untouched (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:216`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:220`) rather than inventing a partial sequence.
- Both `switch`es are exhaustive over closed unions with no `default` arm (`vendor/dsh-harness/packages/util/output-retention/src/index.ts:258`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:413`). Adding a `strategy.kind` or `Omitted.kind` variant must add an arm at compile time; there is no runtime fallback.
- `ItemRetainer.finish()` returns the live `items` array, not a copy — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:189`. A caller that mutates the result mutates retainer state.
- `finish()` is not idempotent-safe to call before pushing stops, and `push()` after `finish()` keeps mutating `seen`/`omittedCount`; the retainers hold one accumulation per instance and no reset — `vendor/dsh-harness/packages/util/output-retention/src/index.ts:146-198`, `vendor/dsh-harness/packages/util/output-retention/src/index.ts:247-387`. Not enforced.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/util/output-retention/tests/output-retention.spec.ts
pnpm run typecheck   # exhaustiveness of the two switches plus strict narrowing
```

Cheapest first; the spec is the behavior contract for every row above (reported, not run by this study — the tree is a read-only snapshot).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/index.ts` is the whole surface (`package.json` exports `.` → `./lib/index.js`, types `./lib/types/index.d.ts`), and `tests/output-retention.spec.ts` is a package-level suite, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/output-retention`
<!-- study:end -->
