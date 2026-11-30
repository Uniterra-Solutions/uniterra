# @deepseek-ai/dsh-spill

<!-- study:begin -->
## Scope

This package is the Service Definition for spill storage: it contributes one cordis service seat, `ctx.spillStore`, and the vocabulary that crosses it — a subclass implements `saveText(input)` and every caller gets back `{ locator, bytes, retrievalHint }` or a rejected promise. It stores nothing itself, owns no retention or result-replacement policy, and exposes no retrieval or search operation; the shipped backend is the sibling `@deepseek-ai/dsh-spill-local` and the decision to spill is the sibling `@deepseek-ai/dsh-spill-policy`. A caller notices this package only through the availability of `ctx.spillStore` and the three fields of `SpillRef`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service registration (backend plugin load) | `await ctx.plugin(MySpillStore)` | `vendor/dsh-harness/packages/spill/spill/src/index.ts:45` |
| Save text | `await ctx.spillStore.saveText({ owner, source, suggestedName, content })` | `vendor/dsh-harness/packages/spill/spill/src/index.ts:55` |
| Optional discovery | `ctx.get('spillStore')` → `SpillStore \| undefined` | `vendor/dsh-harness/packages/spill/spill/src/index.ts:25` |
| Locator brand (value export) | `SpillLocator(backendString)` | `vendor/dsh-harness/packages/spill/spill/src/types.ts:26` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | registers as `ctx.spillStore` | the loading fiber and its descendants resolve `ctx.spillStore` to the implementation; the name is fixed, so a subclass cannot rename the seat | `super(ctx, 'spillStore')` | `vendor/dsh-harness/packages/spill/spill/src/index.ts:47` | `await ctx.plugin(StubStore)` then `ctx.spillStore.saveText(request('hello'))` (`vendor/dsh-harness/packages/spill/spill/tests/service.spec.ts:41`) | default; the base constructor takes only `ctx` (`vendor/dsh-harness/packages/spill/spill/src/index.ts:46`), so there is no writable name or config key |
| `B02` | second backend rejected | the second `ctx.plugin()` rejects with `service "spillStore" has been registered at` plus the owning fiber name; a composition mounting two backends fails at load instead of silently overruling the first | `if (this.store[key]) {` | `vendor/dsh-harness/vendor/cordis/src/reflect.ts:303` | `await expect(ctx.plugin(StubStore)).rejects.toThrow()` on a context that already loaded it (`vendor/dsh-harness/packages/spill/spill/tests/service.spec.ts:50`) | cross: cordis; local call site is `vendor/dsh-harness/packages/spill/spill/src/index.ts:47` → `ctx.reflect.provide` |
| `B03` | unload releases the service | after `fiber.dispose()`, `ctx.get('spillStore')` is `undefined` and a different backend can register in the same context | `if (this.store[impl.isolate] === impl) delete this.store[impl.isolate]` | `vendor/dsh-harness/vendor/cordis/src/reflect.ts:312` | `const fiber = await ctx.plugin(StubStore); await fiber.dispose()` then `ctx.spillStore` is gone (`vendor/dsh-harness/packages/spill/spill/tests/service.spec.ts:55`) | cross: cordis; registration and release are the one fiber effect created at `vendor/dsh-harness/vendor/cordis/src/reflect.ts:292` |
| `B04` | no backend mounted | discovery returns `undefined`, so the reading consumer must degrade; `dsh-spill-policy` then throws internally (`no ctx.spillStore backend loaded`) and its outer catch keeps the inline content | `if (!impl) return` | `vendor/dsh-harness/vendor/cordis/src/reflect.ts:254` | a profile that loads `dsh-spill-policy` with `maxInlineTokens` but no `dsh-spill-local` | default of discovery; cross: cordis + spill-policy (`vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:102`); the `ctx.spillStore` property form throws at read time instead (see traps) |
| `B05` | save resolves with the artifact triple | the caller receives `locator`, the exact UTF-8 `bytes` of the full content, and a model-facing `retrievalHint`; a consumer renders the locator together with the hint | `abstract saveText(input: SaveTextSpill): Promise<SpillRef>` | `vendor/dsh-harness/packages/spill/spill/src/index.ts:55` | `saveText` on `web_fetch` text returns a path locator and `bytes: 5` for `'hello'` (`vendor/dsh-harness/packages/spill/spill/tests/service.spec.ts:43`) | default of the save entry point; the seam holds no predicate here — the resolve/reject decision belongs to the backend (`vendor/dsh-harness/packages/spill/spill-local/src/index.ts:149`) |

Excluded, because no caller can tell them apart:

- **`SpillSource` arm choice** — the union arms `kind: 'tool'` and `kind: 'session-reference'` (`vendor/dsh-harness/packages/spill/spill/src/types.ts:47`, `vendor/dsh-harness/packages/spill/spill/src/types.ts:55`) are descriptive only: the shipped backend reads `owner`, `suggestedName` and `content` and never `source` (`vendor/dsh-harness/packages/spill/spill-local/src/index.ts:150`), so neither arm changes a file, a locator, or a hint today.
- **`saveText` rejection** — not a predicate anywhere: the backend propagates the filesystem error and the consumers own degradation (`vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:128`, `vendor/dsh-harness/packages/context/session-reference/src/spill.ts:42`). Recorded as a contract in traps, not as a row.
- **`SpillLocator()` validation** — no predicate at all; the cast accepts every string (`vendor/dsh-harness/packages/spill/spill/src/types.ts:27`).

## Selection paths

```mermaid
flowchart TD
  E1(["await ctx.plugin(MySpillStore)"])
  P1{"super(ctx, 'spillStore')<br/>vendor/dsh-harness/packages/spill/spill/src/index.ts:47"}
  P2{"if (this.store[key]) {<br/>vendor/dsh-harness/vendor/cordis/src/reflect.ts:303"}
  B01["B01 registers as ctx.spillStore"]
  B02["B02 second backend rejected"]
  E2(["await ctx.spillStore.saveText(input)"])
  B05["B05 saveText resolves with SpillRef"]
  E3(["ctx.get('spillStore')"])
  P3{"if (!impl) return<br/>vendor/dsh-harness/vendor/cordis/src/reflect.ts:254"}
  B04["B04 no backend mounted"]
  E4(["await fiber.dispose()"])
  B03["B03 unload releases the service"]
  E1 --> P1 --> P2
  P2 -- "store empty" --> B01
  P2 -- "store occupied" --> B02
  B01 --> E2 --> B05
  B01 --> E3 --> P3
  P3 -- "impl found" --> B05
  P3 -- "no impl" --> B04
  E4 --> B03
  B03 --> E3
```

## Invariants and traps

- **One backend per context.** The seat name lives in the base constructor, not in a field or `Config`, so a deployment cannot mount a local and a remote backend side by side in one context — enforced at `vendor/dsh-harness/packages/spill/spill/src/index.ts:47` and refused at `vendor/dsh-harness/vendor/cordis/src/reflect.ts:303`.
- **Registration happens in the base constructor**, before any subclass field initializer runs; a subclass that throws while constructing leaves its provision to the loading fiber's teardown (`vendor/dsh-harness/vendor/cordis/src/reflect.ts:292`).
- **`ctx.spillStore` is typed non-optional but is absent at runtime until a backend loads.** The module augmentation declares `spillStore: SpillStore` (`vendor/dsh-harness/packages/spill/spill/src/index.ts:25`) while the property read throws `cannot get property "spillStore" without inject` (`vendor/dsh-harness/vendor/cordis/src/reflect.ts:152`). Optional consumers use `ctx.get('spillStore')`, as `dsh-spill-policy` does (`vendor/dsh-harness/packages/spill/spill-policy/src/index.ts:102`).
- **`SpillLocator` is a no-op brand.** Any string is a valid locator, including an empty one (`vendor/dsh-harness/packages/spill/spill/src/types.ts:26`); consumers must render it with `retrievalHint` and never parse it (`vendor/dsh-harness/packages/spill/spill/src/types.ts:16`).
- **Full content and exact bytes are promised here, enforced only in backends.** The seam documents full verbatim content and the exact byte length (`vendor/dsh-harness/packages/spill/spill/src/index.ts:36`) but nothing validates them; `dsh-spill-local` passes `content` straight through and recomputes `Buffer.byteLength(..., 'utf8')` (`vendor/dsh-harness/packages/spill/spill-local/src/store.ts:130`) — not enforced at this layer.
- **`suggestedName` is a hint, never a path, and the locator must not equal it.** Only the backend sanitizes and disambiguates (`vendor/dsh-harness/packages/spill/spill-local/src/store.ts:110`); the rule is prose in the type (`vendor/dsh-harness/packages/spill/spill/src/types.ts:67`) and in the service doc (`vendor/dsh-harness/packages/spill/spill/src/index.ts:39`) — not enforced.
- **`src/types.ts` is not types-only.** It exports a runtime function `SpillLocator` (`vendor/dsh-harness/packages/spill/spill/src/types.ts:26`) and `src/index.ts:20` re-exports it as a value, so the file emits JS despite living under the types-only filename.
- **Forked sessions inherit locators without re-owning them.** A spill after a fork uses the child session id, and the inherited artifacts are not copied (`vendor/dsh-harness/packages/spill/spill/src/types.ts:33`) — a backend contract, not enforced here.

## Verify

Run from `vendor/dsh-harness/`:

```
pnpm vitest run packages/spill/spill/tests/service.spec.ts
pnpm run typecheck
```

The spec pins the seam contract only — registration, duplicate refusal, disposal (`vendor/dsh-harness/packages/spill/spill/tests/service.spec.ts:38`); storage behaviour is verified in the sibling `packages/spill/spill-local/tests/`.

## Nested package roots

None — this directory is a leaf: no deeper unit owns an entry point. `../spill-local/` and `../spill-policy/` are siblings (the backend and the spill decision), each a separate unit that owns its own rows; they are not restated here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/spill/spill`
<!-- study:end -->
