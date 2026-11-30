# compaction-tool-result-pruner

<!-- study:begin -->
## Scope

A Cordis service plugin that trims oversized tool results without a model call: it measures `text` content in Unicode code points, and for every tool-result surface node above the character budget it appends a replacement `tool/result` (bounded head + `PRUNE_MARKER` + bounded tail, all other event data preserved, the shadowed seq cited through `sourceEventSeqs`) immediately preceded by a `compaction/prune` shadow-price event. The caller gets a rewritten session surface plus a `PruneResult` accounting, or — when `ctx.get('toolResultPruner')` is absent — nothing at all, because `dsh-compaction-basic` calls it opportunistically at its two compaction triggers.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `toolResultPruner` | `new ToolResultPruner(ctx, config)`; read later as `ctx.toolResultPruner` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:59` |
| Plugin row (Loader) | `- name: '@deepseek-ai/dsh-compaction-tool-result-pruner'` with optional `config:` block | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:185` |
| `pruneSession(session)` | `ctx.get('toolResultPruner')?.pruneSession(agent.session)` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:136` |
| `pruneContent(blocks)` | `pruner.pruneContent(original.content)` → `ContentBlock[] \| null` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:83` |
| `measureContent(blocks)` | `pruner.measureContent(blocks)` → code-point count | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:68` |
| `resolveConfig(config)` | `resolveConfig({ thresholdChars: 100, headChars: 20, tailChars: 10 })` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:36` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unknown config key | construction/Loader load rejects with `unknown key "<key>" (allowed: thresholdChars, headChars, tailChars)`; no service registered | `if (!CONFIG_KEYS.has(key))` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:38` | `config: { threshold: 10 }` in `cordis.yml` | runs before every other validation |
| `B02` | `thresholdChars` not a positive integer | rejects with `thresholdChars (<v>) must be a positive integer` | `if (!Number.isInteger(value) \|\| value <= 0)` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:68` | `{ thresholdChars: 0 }` | zero is rejected here, unlike head/tail (B03) |
| `B03` | `headChars` / `tailChars` not a non-negative integer | rejects with `<name> (<v>) must be a non-negative integer` | `if (!Number.isInteger(value) \|\| value < 0)` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:74` | `{ tailChars: 1.5 }` | `0` is accepted; both zero yields the marker alone |
| `B04` | output budget exceeds threshold | rejects with `headChars + marker + tailChars (<n>) must be at most thresholdChars (<m>)`; the config that would make pruning grow a result never loads | `if (emittedChars > resolved.thresholdChars)` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:58` | `{ thresholdChars: 50, headChars: 20, tailChars: 20 }` (marker is 39 code points) | this check is what makes `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:118` unreachable |
| `B05` | defaults for omitted keys | absent keys resolve to `8192` / `4096` / `1024`; caller reads the frozen values via `pruner.config` | `thresholdChars: config.thresholdChars ?? DEFAULTS.thresholdChars,` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:47` | `resolveConfig({})` → `{8192, 4096, 1024}` | default of `resolveConfig` / the constructor |
| `B06` | content within budget | `pruneContent` returns `null`; caller keeps the original blocks and appends nothing | `if (totalChars <= this.config.thresholdChars) return null` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:85` | `[{"type":"text","text":"short"}]` with `thresholdChars: 50` — 5 code points ≤ 50, so `null` | default of `pruneContent`; the boundary is inclusive (`<=`) |
| `B07` | non-text block kept verbatim | the `image` / `reasoning` / `tool-call` block appears in the output at its original relative position, unmodified | `if (block.type !== 'text')` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:94` | `[text(40×'A'), reasoning, text(30×'B'), tool-call, text(30×'C')]` keeps `reasoning` and `tool-call` between the kept head and tail | offload projections on the block survive because the object is reused |
| `B08` | marker inserted once | exactly one `PRUNE_MARKER` appears in the replacement, in the first text block that intersects the removed span | `const marker = intersectsRemoved && !markerInserted ? PRUNE_MARKER : ''` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:105` | two separate over-span text blocks → the marker lands only in the first | if no block intersects, `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:115` throws (v8-ignored, unreachable under B04) |
| `B09` | emptied text block omitted | a text block whose retained prefix+suffix is empty is absent from the returned array, so a caller counting blocks sees fewer | `if (text.length > 0)` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:110` | `thresholdChars: 39, headChars: 0, tailChars: 0` over 100 `'x'` → `[{type:'text',text:PRUNE_MARKER}]` | the block that carried the marker is kept because the marker makes it non-empty |
| `B10` | non-text blocks cost zero | `measureContent` on `[{type:'text',text:'a😀b'}, {type:'reasoning',text:'x'.repeat(9)}]` returns `3`; a result made only of images/reasoning is never pruned | `if (block.type === 'text') chars += codePointLength(block.text)` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:71` | `pruner.measureContent([{type:'reasoning',text:'x'.repeat(2000)}])` → `0` | the char budget is a text budget, not a content budget |
| `B11` | non-tool-result surface node skipped | `pruneSession` leaves `assistant/message`, `user/message`, `step/*` nodes in place and never counts them | `if (event?.type === 'tool/result') candidates.push({ seq, event })` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:142` | a session whose only large node is a 100k-char user message → `{ pruned: [], charsRemoved: 0 }` | the optional chain is v8-ignored: surface seqs are assumed to resolve |
| `B12` | per-result replace or leave alone | over budget: two events appended (`compaction/prune` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:160` then `tool/result` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:165`), the original seq leaves `session.surface.nodes`, `PrunedEntry` added and `charsBefore - charsAfter` accumulated; within budget: node keeps its seq untouched | `if (content === null) continue` | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:150` | results 100×`'A'`, `'short'`, 80×`'C'` with the small budgets → `pruned` has 2 entries, the `'short'` node is unchanged | the quoted guard is the only gate; both sides are observable in `PruneResult` and the surface |
| `B13` | empty pass | second consecutive `pruneSession` returns `{ pruned: [], charsRemoved: 0 }` and appends nothing | no surface node reaches an over-budget text middle | `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:181` | call `pruneSession` twice on the same session; the second call is a no-op | default of `pruneSession`; convergence comes from the surface snapshot at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:138` |

Excluded, because the caller observes nothing: the `if (!markerInserted) throw` and the `charsAfter > this.config.thresholdChars || charsAfter >= totalChars` throw (both `v8 ignore`d at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:114-120`, unreachable once `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:58` accepted the config); `deepFreeze`/`structuredClone` (B05's values are what a caller reads).

## Selection paths

```mermaid
flowchart TD
  E1(["new ToolResultPruner(ctx, config)"])
  E2(["pruneContent(blocks)"])
  E3(["pruneSession(session)"])
  P1{"if (!CONFIG_KEYS.has(key))<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:38"}
  P2{"if (!Number.isInteger(value) || value <= 0)<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:68"}
  P3{"if (!Number.isInteger(value) || value < 0)<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:74"}
  P4{"if (emittedChars > resolved.thresholdChars)<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:58"}
  P5{"config.thresholdChars ?? DEFAULTS.thresholdChars<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:47"}
  P6{"if (totalChars <= this.config.thresholdChars) return null<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:85"}
  P10{"if (block.type === 'text')<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:71"}
  P7{"if (block.type !== 'text')<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:94"}
  P8{"const marker = intersectsRemoved && !markerInserted ? PRUNE_MARKER : ''<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:105"}
  P9{"if (text.length > 0)<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:110"}
  P11{"if (event?.type === 'tool/result')<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:142"}
  P12{"if (content === null) continue<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:150"}
  P13{"no surface node reaches an over-budget text middle<br/>vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:181"}
  B01["B01 unknown config key"]
  B02["B02 thresholdChars invalid"]
  B03["B03 head/tail invalid"]
  B04["B04 output budget over threshold"]
  B05["B05 defaults"]
  B06["B06 within budget"]
  B07["B07 non-text block kept"]
  B08["B08 marker inserted once"]
  B09["B09 emptied block omitted"]
  B10["B10 non-text costs zero"]
  B11["B11 non-tool/result node skipped"]
  B12["B12 replace or leave alone"]
  B13["B13 empty pass"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "key unset" --> B05
  E2 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "no" --> B09
  P9 -- "yes" --> P7
  E3 --> P11
  P11 -- "no, node is another type" --> B11
  P11 -- "yes" --> P12
  P12 -- "no, replaced" --> B12
  P12 -- "yes, skipped" --> P13
  P13 --> B13
```

## Invariants and traps

- **`emittedChars <= thresholdChars` is settled at construction.** `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:55-63` rejects any config whose head + 39-code-point marker + tail exceeds the threshold, so the runtime post-check at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:118` can never fire (it is `v8 ignore`d). A new validation path that accepts a larger emitted budget turns that dead check into a live throw.
- **Slicing is by code point, not UTF-16 unit.** `Array.from(block.text)` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:99` is what stops a retained boundary from splitting a surrogate pair; grapheme clusters can still split.
- **The shadow-price event and its replacement must stay adjacent.** `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:160` appends `compaction/prune`, `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:165` appends the `tool/result` with `surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }` (`vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:169`); the adjacency is the protocol documented at `vendor/dsh-harness/packages/compaction/compaction/src/types.ts:79-81`. An append inserted between them breaks every consumer that pairs by adjacency.
- **The replacement copies all event data, not just the message.** `{...event.data, message}` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:165-167` keeps `turn`, `step`, `isError`, `error`, `meta`, and unknown future fields; `sourceEventSeqs: [seq]` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:170` is what lets replay recover the pre-prune input.
- **One pass is convergent because the surface is snapshotted first.** `[...session.surface.nodes]` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:138` is taken before any append, so a freshly appended replacement is not revisited; that is why the second `pruneSession` returns empty (B13).
- **The instance config is detached and frozen.** `deepFreeze(structuredClone(resolved))` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:64` — mutating the caller's config object after construction cannot change budgets.
- **`thresholdChars` must be ≥ 1 but `headChars`/`tailChars` may be 0** (`vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/config.ts:51-53`); zero-budget configs are legal and emit the marker alone.
- **The budget measures `text` blocks only** (`vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:71`). A tool result dominated by images or reasoning is under budget no matter its real size — not enforced anywhere else.
- **A broken surface is silently skipped, not reported** — `session.eventAt(seq)` at `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/src/index.ts:141` is optional-chained behind a `v8 ignore`; the code assumes every surface seq resolves. Not enforced.

## Verify

```
pnpm vitest run packages/compaction/compaction-tool-result-pruner
pnpm exec tsc -b packages/compaction/compaction-tool-result-pruner/tsconfig.json
```

`vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/tests/tool-result-pruner.spec.ts` covers config rejection (line 109), the within-budget default (line 124), marker/head/tail slicing (line 135), zero budgets (line 172), and the shadow-price adjacency (line 241); `vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner/tests/loader-composition.spec.ts` covers the real Loader path and the config rejection after schema normalization.

## Nested package roots

None — this directory is a leaf; `locale/` holds dictionary JSON only and owns no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/compaction/compaction-tool-result-pruner`
<!-- study:end -->
