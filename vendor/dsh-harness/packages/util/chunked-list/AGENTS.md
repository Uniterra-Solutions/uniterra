# @deepseek-ai/dsh-chunked-list (`packages/util/chunked-list`)

<!-- study:begin -->
## Scope

A three-function primitive that gives a caller an immutable, append-only list with structural sharing: `appendChunkedList` returns a new head that copies at most one 64-value chunk, `iterateChunkedList` yields the stored values oldest chunk first, and `chunkedListSchema` produces a recursive Zod schema that accepts a list checkpoint from JSON while rejecting empty or oversized chunks, unknown fields, and values the caller's own schema refuses. The caller's observables are the JSON bytes of the returned head (`values`, optional `previous`), the reference identity of older chunks, the iteration order, and the accepted/rejected parse of a checkpoint. The subagent catalog is the current consumer: it persists projection heads through `chunkedListSchema(...).optional()` and appends one event at a time (`vendor/dsh-harness/packages/subagent/subagent/src/catalog.ts:112`, `:136`). The unit stores nothing itself and has no runtime state.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported append | `appendChunkedList(head, value)` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:26` |
| exported iterator | `iterateChunkedList(head)` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:41` |
| exported schema factory | `chunkedListSchema(valueSchema).parse(json)` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:52` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | initial append on an empty list | returned head is `{ values: [value] }` with no `previous` key, so its JSON checkpoint is exactly one chunk | `head === undefined` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:28` | `appendChunkedList(undefined, 'first')` | this ternary is the first disjunct of the guard at `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:27`; the stored `undefined` value is retained, not dropped (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:9-10`) |
| `B02` | chunk rollover | returned head starts a new chunk (`values.length === 1`) and carries `previous` pointing at the full old head, so older values stay reachable through a new node | `head.values.length === CHUNK_CAPACITY` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:27` | appending the 65th value to a list whose head already holds 64 | `CHUNK_CAPACITY = 64` (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:8`); the old head is shared by reference, not copied (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:25-26`) |
| `B03` | tail append in the newest chunk (default) | returned head has one more value in the newest chunk and keeps `previous` at the older chunk, so only one array is copied and earlier heads stay valid | `head === undefined \|\| head.values.length === CHUNK_CAPACITY` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:27` | `appendChunkedList(first, 'second')` where `first` holds one value | default path: the guard is false, so the spread arm at `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:30-33` runs; cost is bounded by one chunk, not by list length |
| `B04` | first chunk still complete | when the copied head has no predecessor, the new node has no `previous` key either, so a checkpoint of a short list is one chunk deep | `head.previous === undefined` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:32` | third append on a fresh list | when it has a predecessor the same ternary sets `previous: head.previous`, preventing a rolled-over chunk from re-pointing at itself (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:32`) |
| `B05` | empty list iterates to nothing | `[...iterateChunkedList(undefined)]` is `[]`; no throw and no values | `chunk !== undefined` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:43` | `iterateChunkedList(undefined)` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:8`) | `undefined` is the empty list; for a defined head this same line is the traversal continuation |
| `B06` | empty chunk rejected | `parse({ values: [] })` throws `ZodError`, so an empty list has no schema-valid encoding | `.min(1)` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:54` | `{ values: [] }` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:48`) | callers must compose `.optional()` to persist an empty list — see `B10` |
| `B07` | oversized chunk rejected | `parse` throws `ZodError` for a chunk of 65 values | `.max(CHUNK_CAPACITY)` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:54` | `{ values: Array.from({ length: 65 }, () => 0) }` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:49`) | same constant as the append rollover (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:8`) |
| `B08` | stored value rejected | `parse` throws `ZodError` naming the failing element path when `valueSchema` refuses a stored value | `z.array(valueSchema)` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:54` | `chunkedListSchema(z.number()).parse({ values: ['invalid'] })` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:50`) | `valueSchema` is caller-owned; the package validates list structure only |
| `B09` | unknown field rejected | `parse` throws `ZodError` for any key besides `values` and `previous`, so a corrupted or newer checkpoint does not silently load | `.strict()` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:56` | `{ values: [0], extra: true }` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:51`) | strictness applies at every nesting level through `B11` |
| `B10` | head chunk without predecessor (default checkpoint) | `parse({ values: [0] })` succeeds and the result has no `previous` property | `previous: schema.optional()` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:55` | `chunkedListSchema(z.number()).parse({ values: [0] })` | the default parse result for any checkpoint that is one chunk deep; the consumer composes `.optional()` on top so the empty list is representable (`vendor/dsh-harness/packages/subagent/subagent/src/catalog.ts:112`) |
| `B11` | nested predecessor validated recursively | a malformed inner chunk fails with a `ZodError` path under `previous`, not just the top-level chunk | `z.lazy(() => z.object({` | `vendor/dsh-harness/packages/util/chunked-list/src/index.ts:53` | `{ values: [0], previous: { values: [1], extra: true } }` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:55`) | every nesting level re-applies `B06`–`B09`; a 130-append list round-trips through JSON parse/stringify (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:37-45`) |

## Selection paths

```mermaid
flowchart TD
  E1["E1 appendChunkedList(head, value)<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:26"]
  E2["E2 iterateChunkedList(head)<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:41"]
  E3["E3 chunkedListSchema(valueSchema).parse(json)<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:52"]
  P1{"head === undefined || head.values.length === CHUNK_CAPACITY<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:27"}
  P2{"head === undefined<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:28"}
  P3{"head.previous === undefined<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:32"}
  P4{"chunk !== undefined<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:43"}
  P5{".strict()<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:56"}
  P6{"values: z.array(valueSchema).min(1).max(CHUNK_CAPACITY)<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:54"}
  P7{"previous: schema.optional()<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:55"}
  P8{"z.lazy(() => z.object({<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:53"}
  B01["B01 initial append on an empty list"]
  B02["B02 chunk rollover"]
  B03["B03 tail append in the newest chunk (default)"]
  B04["B04 first chunk still complete"]
  B05["B05 empty list iterates to nothing"]
  B06["B06 empty chunk rejected"]
  B07["B07 oversized chunk rejected"]
  B08["B08 stored value rejected"]
  B09["B09 unknown field rejected"]
  B10["B10 head chunk without predecessor (default checkpoint)"]
  B11["B11 nested predecessor validated recursively"]
  T1["values yielded oldest chunk first<br/>vendor/dsh-harness/packages/util/chunked-list/src/index.ts:44"]
  E1 --> P1
  P1 -- "yes" --> P2
  P2 -- "yes" --> B01
  P2 -- "no" --> B02
  P1 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> B03
  E2 --> P4
  P4 -- "yes" --> T1
  P4 -- "no" --> B05
  E3 --> P5
  P5 -- "extra key" --> B09
  P5 -- "only values and previous" --> P6
  P6 -- "min(1) fails" --> B06
  P6 -- "max(CHUNK_CAPACITY) fails" --> B07
  P6 -- "valueSchema fails" --> B08
  P6 -- "chunk accepted" --> P7
  P7 -- "absent" --> B10
  P7 -- "present" --> P8
  P8 -- "inner chunk invalid" --> B11
```

## Invariants and traps

- One constant governs both sizes: `CHUNK_CAPACITY = 64` sets append rollover and schema maximum (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:8`, `:54`). Changing it makes previously persisted 64-value checkpoints fail `B07`.
- `undefined` is the empty list, and the schema has no encoding for one (`.min(1)`), so a persisted field must be optional — the catalog does this at `vendor/dsh-harness/packages/subagent/subagent/src/catalog.ts:112`.
- Each append copies only the newest chunk's array (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:31`) and reuses the old head's `previous` (`:32`); mutating a `values` array would corrupt every head built after it. The tests freeze each prefix as it is created (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:18-20`).
- Values are retained by reference, never cloned (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:26-33`); mutating a stored object changes every list version that shares it. The contract is comment-level only — `readonly` on `ChunkedList` (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:15-18`) is a TypeScript declaration, nothing freezes the runtime objects. Not enforced.
- `iterateChunkedList` first collects every chunk pointer into an array, then reverses it (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:42-44`); the full chain is walked twice and the snapshot is taken when iteration starts, so appending to the list after the first `next()` does not extend the iteration.
- Appending after a rollover must not re-point the new node at the full head twice: the `head.previous` spread (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:32`) is what makes `prefixes[65].previous === prefixes[63]`, not `prefixes[64]` (`vendor/dsh-harness/packages/util/chunked-list/tests/chunked-list.spec.ts:26`).
- Checkpoints are recursive (`vendor/dsh-harness/packages/util/chunked-list/src/index.ts:53`), so both `JSON.parse` depth and Zod recursion bound the list length that can be restored; the package states no limit (README "Known Limitations").

## Verify

```
pnpm --dir vendor/dsh-harness vitest run packages/util/chunked-list/tests/chunked-list.spec.ts
pnpm --dir vendor/dsh-harness run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/chunked-list`
<!-- study:end -->
