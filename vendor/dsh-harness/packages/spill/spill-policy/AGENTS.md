# @deepseek-ai/dsh-spill-policy

<!-- study:begin -->
## Scope

Bounds the token cost of one accepted tool result before the model sees it. When the estimated cost of a text/image result exceeds `maxInlineTokens`, the policy saves the complete formatted content to the spill store and replaces the result with an ordered head/tail preview plus a notice carrying the recovery locator; every failure along that path (no spill backend, no session owner, no image pricing, no readable image path, notice larger than the cap) leaves the original content visible instead. Text may be split mid-block, images never are, and the choice of which results are affected is itself a decision surface: `read` results, blocked decisions, value replacements, non-text/image blocks, and under-budget content pass through untouched.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `ctx.plugin(SpillPolicy, { maxInlineTokens })` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:49` |
| Event `tools/post-execute` (waterfall, `{ prepend: true }`) | fires for every accepted tool result; `next()` runs first | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:134` |
| Event `tools/ptc-dispatch-log` (waterfall, `{ prepend: true }`) | fires for each PTC sub-call log copy | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:153` |
| Exported `retainContent()` | `retainContent(content, budget, price)` | `vendor/dsh-harness/packages/spill/spill-policy/src/retention.ts:48` |
| Exported `formatSpillNotice()` | `formatSpillNotice(omitted, ref, images)` from `@deepseek-ai/dsh-spill-policy/notice` | `vendor/dsh-harness/packages/spill/spill-policy/src/notice.ts:21` |
| Exported `hasSpillNotice()` | `hasSpillNotice(text)` from `@deepseek-ai/dsh-spill-policy/notice` | `vendor/dsh-harness/packages/spill/spill-policy/src/notice.ts:45` |

Default arms: `B01` for `apply` (no listener is registered at all), `B04` for `tools/post-execute` (the arm nearly every result takes), `B11` for `tools/ptc-dispatch-log`, `B12` for `retainContent` (when total content exceeds the budget, the boundary block is either truncated text or a whole image), and the no-image clause at `vendor/dsh-harness/packages/spill/spill-policy/src/notice.ts:23` for `formatSpillNotice`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | retention disabled | no listener is registered; every result and dispatch log reaches the model byte-identical, no spill file is written | `cap === undefined` — config `maxInlineTokens` omitted (default) | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:51` | `ctx.plugin(SpillPolicy, {})` | default for `apply`; `package.json` declares no default value |
| `B02` | invalid cap | plugin load throws, the harness fails loud instead of bounding at a nonsense cap | `!Number.isSafeInteger(cap) \|\| cap < 0` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:52` | `{ maxInlineTokens: 1.5 }` or `{ maxInlineTokens: -1 }` | both reject in `tests/spill-policy.spec.ts:154-159`; the cap `0` is accepted |
| `B03` | unsupported block types | content is returned unchanged, no spill file, no preview | `!retainable(content)` (`content.every(block => block.type === 'text' \|\| block.type === 'image')`, `src/index.ts:39`) | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:95` | `[{type:'text',…},{type:'reasoning',…}]` with `maxInlineTokens: 5` | one foreign block anywhere disables retention for the whole result |
| `B04` | under budget | content returned unchanged, no spill file | `content.reduce((total, block) => total + price(block), 0) <= maxTokens` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:99` | `maxInlineTokens: 1000` with `tiny` | default for `tools/post-execute`; exact equality still passes through |
| `B05` | notice larger than cap | original content stays inline, a warning is logged, the model gets no locator | `price(worstNotice) > maxTokens` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:114` | `maxInlineTokens: 4` with body `xxxxx` | thrown into the `catch` at `src/index.ts:128-131`; reached after the spill save, so the file exists but is unreferenced |
| `B06` | notice-only replacement | the model receives a single text block: the omission notice and locator, no preview | `retained.head.length + retained.tail.length === 0` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:117` | body whose framing cost exceeds the whole remaining budget (`tests/retention.spec.ts:45`) | default of `retainContent` when nothing fits; `src/retention.ts:98-103` produces the empty ends |
| `B07` | image without recovery route | original content stays inline; an unreadable path is never substituted | `access === undefined` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:86` | image block with no `attachments` or `fs` service loaded | same failure at `src/index.ts:67` (`calculator === undefined`, no image pricing on the route) and `src/index.ts:101`/`:103`; all are caught at `src/index.ts:128` |
| `B08` | decision not retainable | the upstream decision is returned untouched: blocked, value-replaced, and `read` results are never bounded | `decision.kind !== 'accept' \|\| Object.hasOwn(decision, 'value') \|\| exec.name === 'read'` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:136` | a `read` result of 100 KB with `maxInlineTokens: 64` | a decision carrying a `value` owns its content; `read` is excluded so spilling cannot feed on itself |
| `B09` | text-only nested sub-call | the forwarded content and the program value are unbounded; only the async dispatch-log copy is bounded | `exec.parent !== undefined && !hasImages` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:140` | PTC sub-call returning 100 KB of text | derives to `B11`; image-bearing sub-results take the synchronous path instead |
| `B10` | all images omitted from a nested result | the retained text plus notice is appended as an extra user message (`source: { kind: 'ptc-mode' }`), so the model still learns the path | `exec.parent !== undefined && !result.isError && hasImages && !retained.some(block => block.type === 'image')` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:144` | PTC sub-call with two images under a cap that drops both | also fires when the replacement is notice-only; failed sub-calls get no extra message |
| `B11` | dispatch log copy | the bounded copy is logged; when bounding declines or fails, the unbounded content is logged | `?? content` | `vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:155` | `tools/ptc-dispatch-log` for a text-only sub-call | default for `tools/ptc-dispatch-log`; label `'dispatch'` is what the spill ref records |
| `B12` | block at the retained boundary | text is truncated to the remaining budget; an image is dropped whole and its leftover budget is lost | `block.type === 'text'` | `vendor/dsh-harness/packages/spill/spill-policy/src/retention.ts:68` | head budget 40 with a first image costing 50 → empty head | reached only when `cost <= remaining` fails (`src/retention.ts:62`, `:82`); default of `retainContent` |
| `B13` | surrogate pair preserved | a preview never contains half a UTF-16 pair; the cut moves one code unit | `previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff` | `vendor/dsh-harness/packages/spill/spill-policy/src/retention.ts:20` | emoji repeated until the budget cuts inside a pair | enforced for both ends by the `tail ? 1 : -1` step at `src/retention.ts:21` |
| `B14` | image-count clause in the notice | the notice text gains ` Omitted N images.` before the locator | `images > 0` | `vendor/dsh-harness/packages/spill/spill-policy/src/notice.ts:22` | `formatSpillNotice({kind:'exact',count:100}, ref, 2)` | `images` defaults to `0`; consumers persist this spelling |
| `B15` | persisted notice recognized | client cards (`terminal-card-model`, `inspection-details-model`) treat the text as a spill notice instead of raw output | `candidate.startsWith(OPEN) && location >= 0` | `vendor/dsh-harness/packages/spill/spill-policy/src/notice.ts:52` | text ending `(Omitted 12 bytes. Full formatted result stored at: /spill/x.txt. Use read.)` | default `false` at `src/notice.ts:46` when the text does not end in `)`; recognition is a text convention, not provenance (`src/notice.ts:41-42`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(SpillPolicy, { maxInlineTokens })<br/>src/index.ts:49"])
  P1{"cap === undefined<br/>vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:51"}
  P2{"!Number.isSafeInteger(cap) || cap < 0<br/>src/index.ts:52"}
  E2(["tools/post-execute (exec, result, next)<br/>src/index.ts:134"])
  P3{"decision.kind !== 'accept' || Object.hasOwn(decision, 'value') || exec.name === 'read'<br/>src/index.ts:136"}
  P4{"exec.parent !== undefined && !hasImages<br/>src/index.ts:140"}
  P5{"!retainable(content)<br/>src/index.ts:95"}
  P6{"content.reduce((total, block) => total + price(block), 0) <= maxTokens<br/>src/index.ts:99"}
  P7{"access === undefined<br/>src/index.ts:86"}
  P8{"price(worstNotice) > maxTokens<br/>src/index.ts:114"}
  P9{"retained.head.length + retained.tail.length === 0<br/>src/index.ts:117"}
  P10{"exec.parent !== undefined && !result.isError && hasImages && !retained.some(block => block.type === 'image')<br/>src/index.ts:144"}
  E6(["tools/ptc-dispatch-log (dispatch, next)<br/>src/index.ts:153"])
  P11{"bound(dispatch.exec, content, dispatch.name, dispatch.subCallId, 'dispatch') ?? content<br/>src/index.ts:155"}
  B01["B01 retention disabled"]
  B02["B02 load fails"]
  B08["B08 decision untouched"]
  B09["B09 log copy only"]
  B03["B03 unsupported blocks"]
  B04["B04 under budget"]
  B07["B07 image without route"]
  B05["B05 notice larger than cap"]
  B06["B06 notice-only"]
  B10["B10 extra user message"]
  B11["B11 dispatch-log copy"]
  N1["bounded preview + notice"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> E2
  E2 --> P3
  P3 -- "yes" --> B08
  P3 -- "no" --> P4
  P4 -- "yes" --> B09
  P4 -- "no" --> P5
  P5 -- "yes" --> B03
  P5 -- "no" --> P6
  P6 -- "yes" --> B04
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B05
  P8 -- "no" --> P9
  P9 -- "yes" --> B06
  P9 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> N1
  E6 --> P11
  P11 -- "undefined" --> B11
  P11 -- "ContentBlock[]" --> N6["bounded copy logged"]
```

```mermaid
flowchart TD
  E3(["retainContent(content, budget, price)<br/>src/retention.ts:48"])
  R1{"cost <= remaining<br/>vendor/dsh-harness/packages/spill/spill-policy/src/retention.ts:62"}
  R2{"block.type === 'text'<br/>src/retention.ts:68"}
  R3{"previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff<br/>src/retention.ts:20"}
  B12["B12 text truncated at the budget"]
  B13["B13 surrogate pair preserved"]
  N2["block retained whole"]
  E3 --> R1
  R1 -- "yes" --> N2
  N2 --> R1
  R1 -- "no" --> R2
  R2 -- "no" --> N3["image omitted whole; leftover budget lost"]
  R2 -- "yes" --> R3
  R3 -- "yes" --> B13
  R3 -- "no" --> B12
  E4(["formatSpillNotice(omitted, ref, images)<br/>src/notice.ts:21"])
  F1{"images > 0<br/>src/notice.ts:22"}
  B14["B14 image-count clause"]
  E4 --> F1
  F1 -- "yes" --> B14
  F1 -- "no" --> N4["no image clause"]
  E5(["hasSpillNotice(text)<br/>src/notice.ts:45"])
  G1{"text.endsWith(CLOSE)<br/>src/notice.ts:46"}
  G2{"candidate.startsWith(OPEN) && location >= 0<br/>src/notice.ts:52"}
  B15["B15 notice recognized"]
  E5 --> G1
  G1 -- "no" --> N5["false"]
  G1 -- "yes" --> G2
  G2 -- "yes" --> B15
  G2 -- "no" --> N5
```

## Invariants and traps

- The replacement is bounded *after* reserving the notice and gap: `reserved = price(GAP) + price({ type: 'text', text: '\n\n' + worstNotice.text })` (`vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:113`), and retention gets `Math.max(0, maxTokens - reserved)` (`:115`). Retaining first and reserving after silently overshoots the cap.
- The spill save precedes the notice-size check (`:104` before `:114`): a result that ends up keeping its inline content has still written a spill file, and that file is unreferenced. Anything that moves the check earlier changes the store's contents, not just the model's view.
- Two image facts are fatal, not best-effort: a missing image token calculator (`:67`) and a missing readable attachment path (`:86`) both throw. Because `pricing()` is called at `:98`, before the budget comparison at `:99`, a route without `imageRequestPricing` fails even an in-budget image result — the model still sees the original content, but a warning is logged on every such call.
- `fullText` writes the *executor's* readable image path, not the host path (`path => fs.processPathFromHostPath(path)`, `:85`), so the model can `read` the spilled file and then `read_image`.
- Adjacent text blocks are merged into one (`:121-126`), because adjacent text has one framing cost. Emitting a separate block costs tokens the budget did not reserve.
- Images are indivisible by construction: the truncation arms fire only for `block.type === 'text'` (`vendor/dsh-harness/packages/spill/spill-policy/src/retention.ts:68`, `:88`), so an image that does not fit is dropped whole and its remaining budget is lost. Partial image retention would need a new code path, not a tweak.
- Head takes `Math.ceil(budget / 2)` and tail `Math.floor(budget / 2)` (`src/retention.ts:58`, `:75`); the `last === first` slice at `:78-79` is what stops the two ends from duplicating the same text. Removing it duplicates content and inflates `omittedBytes` `< 0`.
- `formatSpillNotice` and `hasSpillNotice` are coupled through the constant `EXACT_OMISSION = describeOmitted({ kind: 'exact', count: 0 }, 'bytes')` (`vendor/dsh-harness/packages/spill/spill-policy/src/notice.ts:10-12`): `hasSpillNotice` parses the count position out of that string. Changing the producer's spelling silently breaks consumer recognition.
- Recognition is a text convention, not authentication — `hasSpillNotice` identifies the final notice in persisted text, not tool-output origin (`src/notice.ts:41-42`). Trusting it as provenance is out of scope for this module.
- `retainContent`'s public contract requires `price` to be monotonic in retained length (`src/retention.ts:42`); `fitText` binary-searches on that assumption (`:27-36`). A non-monotonic price yields a wrong cut, not an error.
- The plugin's exports are a namespace: `name` / `inject` / `Config` / `apply` with no default export (`src/index.ts:32-35`, `:49`) — a default export would make the Loader drop `inject`.

## Verify

```
pnpm vitest run packages/spill/spill-policy/tests/retention.spec.ts
pnpm vitest run packages/spill/spill-policy/tests/notice.spec.ts
pnpm vitest run packages/spill/spill-policy/tests/spill-policy.spec.ts
pnpm vitest run packages/spill/spill-policy/tests/multimodal.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `dsh-spill` (`saveText`), `dsh-output-retention` (`describeOmitted`), `dsh-llm`, `dsh-attachment`, `dsh-fs` and `dsh-token-meter` are sibling dependencies, not nested units.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573 HEAD -- vendor/dsh-harness/packages/spill/spill-policy`
<!-- study:end -->
