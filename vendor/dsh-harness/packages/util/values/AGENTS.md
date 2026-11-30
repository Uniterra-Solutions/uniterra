# dsh-util-values

<!-- study:begin -->
## Scope

Callers import this package to decide whether a value is lossless JSON, to take a detached snapshot of it, to compare two JSON-compatible values, to deep-freeze a published value while leaving live `AbortSignal`s usable, to keep weak-key/strong-value associations, and to read a model tool call's top-level arguments while they are still streaming. Nothing here owns a service, config or lifecycle: the exported surfaces are value operations, except `PartialArguments`, whose instance is the per-call reader a UI row or argument consumer owns and refreshes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `assertNever` | `assertNever(value, context?)` in a closed-union default arm | `vendor/dsh-harness/packages/util/values/src/index.ts:12` |
| `snapshotJsonValue` | `snapshotJsonValue(value)` → detached `JsonValue` or `undefined` | `vendor/dsh-harness/packages/util/values/src/index.ts:157` |
| `isJsonValue` | `isJsonValue(value)` → `boolean` | `vendor/dsh-harness/packages/util/values/src/index.ts:166` |
| `deepEqualJson` | `deepEqualJson(a, b)` → `boolean` | `vendor/dsh-harness/packages/util/values/src/index.ts:176` |
| `deepFreeze` | `deepFreeze(value)` → same value, frozen in place | `vendor/dsh-harness/packages/util/values/src/index.ts:195` |
| `WeakMapWithValues` | `new WeakMapWithValues<Key, Value>()`, `.set/.get/.has/.delete/.clear`, `.values` | `vendor/dsh-harness/packages/util/values/src/index.ts:232` |
| `PartialArguments.EMPTY` | shared sealed view of a call with no arguments | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:78` |
| `PartialArguments.fromText` | `PartialArguments.fromText(argsRaw)` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:85` |
| `PartialArguments.fromObject` | `PartialArguments.fromObject(parsedArgs)` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:97` |
| streaming constructor | `new PartialArguments()` then `append(fragment)` per delta | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:147` |
| `settle` | `view.settle(finalArgsText)` → sealed view | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:160` |
| `refresh` | `view.refresh()` → whether an observed answer changed | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:177` |
| field readers | `keys`, `has`, `complete`, `closed`, `invalid`, `stringLength`, `stringExceeds`, `text`, `textPrefix`, `value`, `isSealed` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:216` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | assertNever context label | throws `Error`; message is `unreachable variant in {context}: {rendered}` with a context, `unreachable variant: {rendered}` without | ``context ? ` in ${context}` : ''`` | `vendor/dsh-harness/packages/util/values/src/index.ts:14` | `assertNever(kind, 'tool dispatch')` → `Error: unreachable variant in tool dispatch: "write"` | default: no `context` argument → no `in …` label; `rendered` falls back to `String(value)` when `JSON.stringify` answers `undefined` (`vendor/dsh-harness/packages/util/values/src/index.ts:13`) |
| `B02` | JSON lossy number rejected | `snapshotJsonValue` → `undefined`, `isJsonValue` → `false` for `NaN`, `Infinity`, `-Infinity` and `-0` | `!Number.isFinite(current) \|\| Object.is(current, -0)` | `vendor/dsh-harness/packages/util/values/src/index.ts:93` | `snapshotJsonValue(-0)` → `undefined`; `snapshotJsonValue(5)` → `5` | `JSON.stringify(-0)` is `"0"`, so `-0` would round-trip lossily; `NaN`/`Infinity` would become `null` |
| `B03` | JSON cycle rejected | `undefined` / `false`; a repeated but acyclic reference is still accepted | `ancestors.has(current)` | `vendor/dsh-harness/packages/util/values/src/index.ts:97` | `const a = {}; a.self = a; isJsonValue(a)` → `false`; `isJsonValue([shared, shared])` → `true` | only the active ancestor chain is tracked: pushed at `vendor/dsh-harness/packages/util/values/src/index.ts:119`, removed when the frame pops at `vendor/dsh-harness/packages/util/values/src/index.ts:127` |
| `B04` | JSON non-plain record rejected | class instances and forged prototypes are rejected; null-prototype records pass | `!hasPlainObjectPrototype(current)` | `vendor/dsh-harness/packages/util/values/src/index.ts:112` | `isJsonValue(new Date())` → `false`; `isJsonValue(Object.create(null))` → `true` | cross-realm prototype test at `vendor/dsh-harness/packages/util/values/src/index.ts:47`; arrays use the sibling check `hasPlainArrayPrototype` (`vendor/dsh-harness/packages/util/values/src/index.ts:99`), and a sparse array or extra own key fails the own-key count check at `vendor/dsh-harness/packages/util/values/src/index.ts:101` |
| `B05` | JSON accepted, detached snapshot | `isJsonValue` → `true`; `snapshotJsonValue` → a copy, not the input reference, answering the same data | `return detach ? root : true` | `vendor/dsh-harness/packages/util/values/src/index.ts:124` | `isJsonValue({a: [1, null, 'x']})` → `true`; `snapshotJsonValue({a: 1}) !== input` | default. Still rejected before acceptance: own symbol or non-enumerable keys (`vendor/dsh-harness/packages/util/values/src/index.ts:56`, called at `vendor/dsh-harness/packages/util/values/src/index.ts:113`), and non-objects such as functions or `undefined` (`vendor/dsh-harness/packages/util/values/src/index.ts:96`) |
| `B06` | deepEqualJson non-object or array mismatch | `false` for two distinct non-objects and for arrays of unequal length | `typeof a !== 'object' \|\| typeof b !== 'object' \|\| a === null \|\| b === null` | `vendor/dsh-harness/packages/util/values/src/index.ts:178` | `deepEqualJson(NaN, NaN)` → `false`; `deepEqualJson([1], [1, 2])` → `false` | identical references short-circuit `true` at `vendor/dsh-harness/packages/util/values/src/index.ts:177`, so `NaN` compared with itself is `false`; default is the structural compare at `vendor/dsh-harness/packages/util/values/src/index.ts:187`, which requires every left key to exist in the right record |
| `B07` | deepFreeze leaves AbortSignal mutable | `AbortSignal` nodes and children reachable only through them stay unfrozen; every other reachable enumerable child is frozen in place and the same reference is returned | `node instanceof AbortSignal` | `vendor/dsh-harness/packages/util/values/src/index.ts:211` | `deepFreeze({ signal: new AbortController().signal })` leaves the signal usable and does not throw on `abort()` | default: `Object.freeze(node)` at `vendor/dsh-harness/packages/util/values/src/index.ts:214` for every other reachable object; non-objects and already-seen nodes are skipped at `vendor/dsh-harness/packages/util/values/src/index.ts:210` and `vendor/dsh-harness/packages/util/values/src/index.ts:212` |
| `B08` | WeakMapWithValues.set replacement | one association per key; `values` drops the replaced value and exposes exactly one retained value per key; returns `this` for chaining | `this.keys.has(key)` | `vendor/dsh-harness/packages/util/values/src/index.ts:263` | `m.set(k, a); m.set(k, b)` → `m.get(k) === b`, `[...m.values]` contains only `b` | setting the identical value returns early at `vendor/dsh-harness/packages/util/values/src/index.ts:265` and leaves `values` untouched; default for a new key appends to insertion order at `vendor/dsh-harness/packages/util/values/src/index.ts:269`; `delete` of an absent key answers `false` at `vendor/dsh-harness/packages/util/values/src/index.ts:279` |
| `B09` | fromObject rejects array and non-object payloads | sealed view with no fields: `keys()` → `[]`, `has`/`complete` → `false`, readers → `undefined`; an array payload is not expanded into index fields | `typeof value === 'object' && value !== null && !Array.isArray(value)` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:99` | `PartialArguments.fromObject([1, 2]).keys()` → `[]`; `PartialArguments.fromObject({a: 1}).value('a')` → `1` | `PartialArguments.EMPTY` is `fromObject({})` at `vendor/dsh-harness/packages/util/values/src/partial-json.ts:78`; the non-object case assigns `{}` and never throws |
| `B10` | append to sealed view throws | throws `Error: PartialArguments: cannot append to a sealed view`; the retained text is unchanged | `this.sealed` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:148` | `PartialArguments.fromText('{}').append(' ')` throws; on an unsealed view `append('')` returns quietly (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:149`) | sealing happens in `fromText` (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:88`), `fromObject` (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:102`) and a matching `settle` (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:169`) |
| `B11` | settle mismatch yields a new view | returns a NEW sealed view over `text`; the receiver stays unsealed and keeps its old fragments and caches | `this.object !== undefined \|\| text.length !== this.#size` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:161` | `const v = new PartialArguments(); v.append('{"a":"old'); v.settle('{"a":"new"}')` → new view; `v.isSealed` stays `false` | a same-length stream whose characters diverge at any fragment also yields a new view (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:164`); default (every fragment matches at its offset): the same instance is sealed, `chunks` collapses to `[text]`, caches are kept (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:167`–`vendor/dsh-harness/packages/util/values/src/partial-json.ts:170`) |
| `B12` | refresh without observed reads | `false` without scanning; the publisher is told nothing changed | `this.#reads.size === 0` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:178` | `const v = new PartialArguments(); v.append('{'); v.refresh()` → `false` | readers register only while unsealed (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:302`, recorded at `vendor/dsh-harness/packages/util/values/src/partial-json.ts:305`), so a read made only after sealing is never compared |
| `B13` | refresh on a sealed view clears its reads | the first `refresh()` after sealing reports pending changes once; every later call answers `false` via `B12` even though the readers still answer | `this.sealed` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:193` | the settlement case asserts `view.refresh()` → `true` then `view.refresh()` → `false` (`vendor/dsh-harness/packages/util/values/tests/partial-json.spec.ts:280`–`:281`) | content answers are compared before completion ones (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:189`–`vendor/dsh-harness/packages/util/values/src/partial-json.ts:191`), so a decoding error cannot suppress a completion update |
| `B14` | string readers vs value reader dispatch | `text`, `stringLength`, `stringExceeds`, `textPrefix` answer `undefined`/`false` for a non-string field; `value` answers `undefined` for a string field and for a value that has not closed | `entry?.kind !== 'string'` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:353` | on `{"n":1,"s":"x"}`: `text('n')` → `undefined`, `value('n')` → `1`, `value('s')` → `undefined`, `text('s')` → `'x'` | length paths carry their own guard at `vendor/dsh-harness/packages/util/values/src/partial-json.ts:340`; object-backed views dispatch on the parsed field at `vendor/dsh-harness/packages/util/values/src/partial-json.ts:389`; `value` also answers `undefined` while open (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:392`) and permanently after a parse failure marks the entry invalid (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:398`) |
| `B15` | escape cut by the stream boundary | a `\uXXXX` escape split across appends is neither counted nor decoded until the remaining hex arrives; `text`/`stringLength` can lag the raw stream by up to five characters | `hex.length < 4 && entry.end < 0` | `vendor/dsh-harness/packages/util/values/src/partial-json.ts:469` | `v.append('{"s":"a\u4e')` → `v.text('s')` is `'a'`; `v.append('2d"}')` → `'a中'`, `stringLength` `2` | same deferral for a lone trailing `\` at the chunk edge (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:463`); a later non-hex character marks the value invalid and keeps only the prefix before it (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:477`) |

## Selection paths

```mermaid
flowchart TD
  E1(["assertNever(value, context?)"]) --> P1{"context ? ` in ${context}` : ''<br/>vendor/dsh-harness/packages/util/values/src/index.ts:14"}
  P1 -- "context given / absent" --> B01["B01 context label in the thrown message"]

  E2(["snapshotJsonValue(value) / isJsonValue(value)"]) --> P2{"!Number.isFinite(current) || Object.is(current, -0)<br/>vendor/dsh-harness/packages/util/values/src/index.ts:93"}
  P2 -- "yes" --> B02["B02 lossy number rejected"]
  P2 -- "no" --> P3{"ancestors.has(current)<br/>vendor/dsh-harness/packages/util/values/src/index.ts:97"}
  P3 -- "yes" --> B03["B03 cycle rejected"]
  P3 -- "no" --> P4{"!hasPlainObjectPrototype(current)<br/>vendor/dsh-harness/packages/util/values/src/index.ts:112"}
  P4 -- "yes" --> B04["B04 non-plain record rejected"]
  P4 -- "no" --> B05["B05 accepted: snapshot or true (default)"]

  E3(["deepEqualJson(a, b)"]) --> P5{"typeof a !== 'object' || typeof b !== 'object' || a === null || b === null<br/>vendor/dsh-harness/packages/util/values/src/index.ts:178"}
  P5 -- "yes" --> B06["B06 non-object or array mismatch is false"]
  P5 -- "no" --> P6["structural compare of own keys<br/>vendor/dsh-harness/packages/util/values/src/index.ts:187"]

  E4(["deepFreeze(value)"]) --> P7{"node instanceof AbortSignal<br/>vendor/dsh-harness/packages/util/values/src/index.ts:211"}
  P7 -- "yes" --> B07["B07 AbortSignal stays mutable"]
  P7 -- "no" --> P8["Object.freeze(node), then children<br/>vendor/dsh-harness/packages/util/values/src/index.ts:214"]

  E5(["new WeakMapWithValues()"]) --> P9{"this.keys.has(key)<br/>vendor/dsh-harness/packages/util/values/src/index.ts:263"}
  P9 -- "yes" --> B08["B08 replaced value leaves .values"]
  P9 -- "no" --> P10["association added, value retained<br/>vendor/dsh-harness/packages/util/values/src/index.ts:269"]
```

```mermaid
flowchart TD
  E6(["PartialArguments.fromObject(value)"]) --> P11{"typeof value === 'object' && value !== null && !Array.isArray(value)<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:99"}
  P11 -- "yes" --> P12["fields read from the parsed object<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:100"]
  P11 -- "no" --> B09["B09 sealed view with no fields"]

  E7(["new PartialArguments().append(fragment)"]) --> P13{"this.sealed<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:148"}
  P13 -- "yes" --> B10["B10 append throws"]
  P13 -- "no" --> P14["fragment retained, nothing scanned<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:150"]

  E8(["view.settle(text)"]) --> P15{"this.object !== undefined || text.length !== this.#size<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:161"}
  P15 -- "yes" --> B11["B11 new sealed view"]
  P15 -- "no" --> P16{"!text.startsWith(chunk, offset)<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:164"}
  P16 -- "yes" --> B11
  P16 -- "no" --> P17["same instance sealed, caches kept<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:169"]

  E9(["view.refresh()"]) --> P18{"this.#reads.size === 0<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:178"}
  P18 -- "yes" --> B12["B12 false, nothing observed"]
  P18 -- "no" --> P19["compare observed answers<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:182"]
  P19 --> P20{"this.sealed<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:193"}
  P20 -- "yes" --> B13["B13 read table cleared after one report"]
  P20 -- "no" --> P21["answers stay observed<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:191"]

  E10(["view.text / stringLength / textPrefix / value"]) --> P22{"entry?.kind !== 'string'<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:353"}
  P22 -- "no, string field" --> P23{"hex.length < 4 && entry.end < 0<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:469"}
  P23 -- "yes" --> B15["B15 incomplete escape not counted"]
  P23 -- "no" --> P24["decoded prefix counted so far<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:481"]
  P22 -- "yes, non-string field" --> B14["B14 string readers answer undefined / value answers undefined"]
  E10 --> P25{"typeof field === 'string' ? undefined : field<br/>vendor/dsh-harness/packages/util/values/src/partial-json.ts:389"}
  P25 -- "string field" --> B14
```

## Invariants and traps

- Snapshot children are written as own data properties via `Object.defineProperty` (`vendor/dsh-harness/packages/util/values/src/index.ts:76`), so a `__proto__` key stays data; a plain assignment would mutate the prototype instead.
- Only the active ancestor chain is tracked (`vendor/dsh-harness/packages/util/values/src/index.ts:119` push, `vendor/dsh-harness/packages/util/values/src/index.ts:127` pop), so two fields may reference the same subobject; a global seen-set would reject valid JSON.
- `deepFreeze` skips every `AbortSignal` (`vendor/dsh-harness/packages/util/values/src/index.ts:211`); "simplifying" it to freeze all objects makes a live signal throw when it is aborted.
- `append` never joins fragments and `settle` compares chunk by chunk (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:162`), so matching text returns the same instance (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:170`); replacing that with joined-string comparison breaks both the allocation and the identity guarantee.
- A read is remembered only while the view is unsealed (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:302`), and a sealed view's read table is cleared after its first refresh (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:193`); a publisher that seals before reading gets one `false` forever.
- `complete()` checks a closing delimiter and `invalid` reports only errors already discovered by indexing or a requested read (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:137`–`vendor/dsh-harness/packages/util/values/src/partial-json.ts:140`); neither validates tool input.
- `LengthReadOptions.step` and `offset` are part of the read identity (`length:${step}:${offset}` at `vendor/dsh-harness/packages/util/values/src/partial-json.ts:247`), so the same field read with two settings is two observed answers.
- `fromObject` silently flattens an array payload to no fields (`vendor/dsh-harness/packages/util/values/src/partial-json.ts:99`); nothing downstream reports the array shape as an error — not enforced elsewhere.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/util/values
pnpm run typecheck
```

Not run by this study (read-only pass); the two spec files are `tests/partial-json.spec.ts` and `tests/weak-map-with-values.spec.ts`, and this package has no build step of its own beyond the workspace `tsc`/`tsdown` artifacts.

## Nested package roots

None — this directory is a leaf; `src/` and `tests/` hold no child package manifest and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/values`
<!-- study:end -->
