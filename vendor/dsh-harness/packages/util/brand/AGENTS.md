# @deepseek-ai/dsh-brand

<!-- study:begin -->
## Scope

`dsh-brand` gives the harness a way to declare a nominal identity on a `string` or `number` without a runtime
tag. Callers get two type aliases and two constructors: `Branded<B>` / `BrandedNumber<B>` make structurally
identical primitives non-interchangeable inside one compilation, and `brandString<T>()` /
`brandNumber<T>()` return the argument unchanged with the brand the caller names. Nothing here validates,
parses, allocates, registers, or persists; the package holds no state and no identity, which is why a value
branded by one installed copy is the same primitive in every other copy. Owning packages (`dsh-llm`'s
`ToolCallId`, `dsh-session`'s `SessionId`, `dsh-jobs`' `JobId`) keep the grammar and range checks; this
directory keeps only the type-level decision.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `brandString` | `brandString<SessionId>('session-1')` → `SessionId`, identical string at runtime | `vendor/dsh-harness/packages/util/brand/src/index.ts:28` |
| exported fn `brandNumber` | `brandNumber<EventOrdinal>(7)` → `EventOrdinal`, identical number at runtime | `vendor/dsh-harness/packages/util/brand/src/index.ts:37` |
| exported type `Branded` | `export type SessionId = Branded<'SessionId'>` | `vendor/dsh-harness/packages/util/brand/src/index.ts:18` |
| exported type `BrandedNumber` | `export type SessionSeq = BrandedNumber<'SessionSeq'>` | `vendor/dsh-harness/packages/util/brand/src/index.ts:21` |
| package entry (bare specifier) | `import { brandString, type Branded } from '@deepseek-ai/dsh-brand'` → built `lib/index.js`, `lib/types/index.d.ts` | `vendor/dsh-harness/packages/util/brand/package.json:16` |

The four source entry points have no conditional in them: `src/index.ts` is 39 lines, two
`return value as T` statements and two type aliases. The "default path" of each is therefore the only path,
and rows `B01`, `B03`, `B05`, `B06` are those defaults.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `brandString` identity cast (default) | the returned string is the argument (`toBe` passes), statically typed as the named brand; no validation, allocation, or lookup runs | `return value as T` (`vendor/dsh-harness/packages/util/brand/src/index.ts:29`) and `T extends Branded<string>` (`vendor/dsh-harness/packages/util/brand/src/index.ts:28`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:29` | `brandString<SessionId>('session-1')` → `'session-1'` typed `SessionId` | default path; every consumer call in the tree passes the type argument explicitly, e.g. `vendor/dsh-harness/packages/core/session/src/types.ts:29` |
| `B02` | pre-branded string admitted | a value already carrying a string brand is accepted and re-returned under the requested brand; the caller sees a successful rebrand with no diagnostic | `value: string \| T` (`vendor/dsh-harness/packages/util/brand/src/index.ts:28`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:28` | `brandString<SessionId>(someToolCallId)` compiles and returns the same string | admission is the primitive, not the brand: a foreign brand is not rejected here; the rejection lives at consuming parameters that expect `SessionId` |
| `B03` | `brandNumber` identity cast (default) | the returned number is the argument; no integer, finite, non-negative, or range check — `NaN` and fractions brand as successfully as `7` | `return value as T` (`vendor/dsh-harness/packages/util/brand/src/index.ts:38`) and `T extends BrandedNumber<string>` (`vendor/dsh-harness/packages/util/brand/src/index.ts:37`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:38` | `brandNumber<EventOrdinal>(7)` → `7`, asserted by `expect(value).toBe(7)` at `vendor/dsh-harness/packages/util/brand/tests/brand.spec.ts:10` | default path; the owning package owns range/positivity, per `vendor/dsh-harness/packages/util/brand/README.md:54` |
| `B04` | pre-branded number admitted | an already-branded number is returned under the requested brand unchanged; a foreign numeric brand is not rejected | `value: number \| T` (`vendor/dsh-harness/packages/util/brand/src/index.ts:37`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:37` | `brandNumber<SessionSeq>(existingLogOffset)` compiles | same admission shape as `B02`, for the numeric primitive |
| `B05` | string brand is nominal only | a `Branded<'X'>` value is assignable where `string` is expected, and a plain `string` is not assignable to the brand; `JSON`, `===`, template literals and wire transport see an ordinary string | `string & { readonly [BRAND]: B }` (`vendor/dsh-harness/packages/util/brand/src/index.ts:18`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:18` | `const s: string = sessionId` compiles; `const id: SessionId = 'session-1'` is a type error | default (and only) shape for `Branded`; uniqueness comes from the brand *name* `B`, so two packages declaring `Branded<'SessionId'>` get mutually assignable types — see Invariants |
| `B06` | number brand, arithmetic unbrands | a `BrandedNumber<'X'>` is assignable where `number` is expected; arithmetic and comparison behave as plain numbers, and an arithmetic result has type `number` that the owner must brand again | `number & { readonly [BRAND]: B }` (`vendor/dsh-harness/packages/util/brand/src/index.ts:21`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:21` | `const next = seq + 1` has type `number`, not `SessionSeq` | default (and only) shape for `BrandedNumber`; the re-admission rule is stated at `vendor/dsh-harness/packages/util/brand/README.md:54` |
| `B07` | brand key is type-only | the brand never exists at runtime — no symbol, tag, or prototype is emitted — so a branded value from one installed copy is interchangeable with another copy's, and a value read back from JSON or a session log is a plain primitive that must be branded again | `declare const BRAND: unique symbol` (`vendor/dsh-harness/packages/util/brand/src/index.ts:15`) | `vendor/dsh-harness/packages/util/brand/src/index.ts:15` | `JSON.parse(JSON.stringify(sessionId))` yields `string`, not `SessionId` | `declare` with no initializer is erased by `tsc`, which is what makes duplicate installs safe (`vendor/dsh-harness/packages/util/brand/README.md:78`); a runtime symbol or a registry would break that |

Conditionals deliberately not given a row: `src/index.ts` contains no `if`, `match`, ternary, optional
field, or loop, so the inventory is the whole public surface. Also excluded: logging and caching (neither
exists — the file has no imports and no module-level state); the `as T` casts are the mechanism of `B01`/`B03`
and produce no second outcome; the `@deepseek-ai/cordis` peer declaration
(`vendor/dsh-harness/packages/util/brand/package.json:33`) is imported nowhere in `src`, so it changes
install-resolution warnings only, never a caller's value; and the `./src/*` source subpath export
(`vendor/dsh-harness/packages/util/brand/package.json:21`) is unused in the tree — a search for `dsh-brand/src`
across `packages/`, `apps/` and `scripts/` returns nothing, and the unit test imports `../src/index.ts`
relatively (`vendor/dsh-harness/packages/util/brand/tests/brand.spec.ts:2`).

## Selection paths

```mermaid
flowchart TD
  E1(["brandString<SessionId>('session-1')"])
  E2(["brandNumber<EventOrdinal>(7)"])
  E3(["type SessionId = Branded<'SessionId'>"])
  E4(["type SessionSeq = BrandedNumber<'SessionSeq'>"])
  P1{"value: string | T<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:28"}
  P2{"return value as T<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:29"}
  P3{"value: number | T<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:37"}
  P4{"return value as T<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:38"}
  P5{"string & { readonly [BRAND]: B }<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:18"}
  P6{"number & { readonly [BRAND]: B }<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:21"}
  P7{"declare const BRAND: unique symbol<br/>vendor/dsh-harness/packages/util/brand/src/index.ts:15"}
  B01["B01 brandString default: identical string, branded"]
  B02["B02 foreign or same string brand accepted"]
  B03["B03 brandNumber default: identical number, no range check"]
  B04["B04 foreign or same number brand accepted"]
  B05["B05 string brand: nominal key only"]
  B06["B06 number brand: arithmetic unbrands"]
  B07["B07 brand key erased at runtime"]
  E1 --> P1
  P1 -- "plain string" --> P2
  P2 --> B01
  P1 -- "already-branded string" --> B02
  E2 --> P3
  P3 -- "plain number" --> P4
  P4 --> B03
  P3 -- "already-branded number" --> B04
  E3 --> P5
  P5 -- "brand type declared" --> B05
  P5 -- "key is a declared symbol, not a value" --> P7
  P7 --> B07
  E4 --> P6
  P6 --> B06
```

## Invariants and traps

- The cast is the only gate. No grammar, length, range, integer, or non-empty check exists anywhere in this
  directory; a caller that brands unvalidated input ships the invalid value with the brand attached
  (`vendor/dsh-harness/packages/util/brand/src/index.ts:29`, `:38`). The README puts the obligation on the
  owning package (`vendor/dsh-harness/packages/util/brand/README.md:40`, `:54`).
- A brand is identified by its name string, not by a declaration: the intersection is structural, so
  `Branded<'SessionId'>` declared in two different packages is one type, and no package can reserve or revoke
  a name (`vendor/dsh-harness/packages/util/brand/src/index.ts:18`) — not enforced.
- The constructors' parameters are `string | T` / `number | T`, so a foreign brand or an unbranded primitive
  always passes; these functions are not overload guards, and consumers rely on them only after their own
  parsing (`vendor/dsh-harness/packages/util/brand/src/index.ts:28`, `:37`).
- The brand exists only in the type space: `declare const BRAND: unique symbol` has no initializer, so no
  symbol, property, or prototype is emitted and two installations agree on values
  (`vendor/dsh-harness/packages/util/brand/src/index.ts:15`). Adding a runtime symbol, a `Symbol.for` key, or a
  constructor identity would make duplicate installs disagree.
- Serialization drops the brand silently: a session-log or JSON round-trip returns a plain `string`/`number`,
  so the reader must re-brand. Nothing in this package can detect the loss — not enforced.
- Zero runtime dependencies and no module-level state: `src/index.ts` has no imports, and the package's only
  manifest dependency is the `@deepseek-ai/cordis` peer (`vendor/dsh-harness/packages/util/brand/package.json:33`)
  that nothing in `src` uses.
- Owned ids wrap these helpers rather than exposing `brandString` directly (`ToolCallId(id: string): ToolCallId`
  at `vendor/dsh-harness/packages/llm/llm/src/brand.ts:38`), which is what lets an owner add validation later
  without touching call sites.

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/util/brand/tests   # tests/brand.spec.ts: numeric identity + compile-time type assertion
pnpm run typecheck                               # the two type aliases are only observable to the compiler
pnpm run build:artifacts                         # tsc emits lib/types, tsdown bundles lib/index.js
```

The unit spec covers `brandNumber` only (`vendor/dsh-harness/packages/util/brand/tests/brand.spec.ts:8`);
`brandString` and the duplicate-install claim are exercised indirectly by consumers, not by a test here.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds one module, `tests/` holds
one spec, and every brand used in the harness is declared under its owning package
(`vendor/dsh-harness/packages/llm/llm/src/brand.ts:16`, `vendor/dsh-harness/packages/core/session/src/types.ts:29`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/brand`
<!-- study:end -->
