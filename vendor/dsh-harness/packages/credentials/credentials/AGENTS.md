# @deepseek-ai/dsh-credentials

<!-- study:begin -->
## Scope

This directory is the Service Definition half of the credential capability seam. A caller gets three things: runtime brand constructors and probes for the two disjoint key spaces (`CredentialRef`, a POSIX environment-variable name; `CredentialKey`, `<scope>/<id>` where scope is the owning plugin's registered name), the abstract `ctx.credentials` service over both spaces, and a contained event fan-out (`credentials/reference-updated`, `credentials/record-updated`) that providers call after a committed write. It owns no values, no storage and no fallback layers: `resolve`/`describe`/`set`/`unset`/`readRecord`/… are abstract, so the provider half of every one of those calls is implemented in sibling packages such as `vendor/dsh-harness/packages/credentials/credentials-local/` and is not in this unit. What *is* decided here is only key grammar: which strings brand, which throw, and how a notification survives a listener that throws.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `credentialRef` | `credentialRef('DEEPSEEK_API_KEY')` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:29` |
| exported fn `isCredentialRefName` | `isCredentialRefName('DEEPSEEK_API_KEY')` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:45` |
| exported fn `credentialKey` | `credentialKey('llm-pi-ai', 'openai-codex')` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:69` |
| exported fn `isCredentialKeySegment` | `isCredentialKeySegment('z.ai')` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:58` |
| exported fn `parseCredentialKey` | `parseCredentialKey('llm-pi-ai/openai-codex')` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:85` |
| exported fns `credentialKeyScope`, `credentialKeyId` | `credentialKeyScope(entry.key)` over `listRecords()` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:101` |
| default export `CredentialProvider` (Cordis Service Definition mounting `ctx.credentials`) | `ctx.plugin(MyProvider)` then `await ctx.credentials.resolve(ref)` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:171` |
| protected `notifyUpdated`, `notifyRecordUpdated` (provider authors) | called inside a provider after the write commits | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:266` |
| events `credentials/reference-updated`, `credentials/record-updated` | `ctx.on('credentials/reference-updated', ref => …)` | `vendor/dsh-harness/packages/credentials/credentials/src/types.ts:88` |
| subpath `@deepseek-ai/dsh-credentials/types` (Client-safe surface) | `import type { CredentialRef } from '@deepseek-ai/dsh-credentials/types'` | `vendor/dsh-harness/packages/credentials/credentials/src/types.ts:1` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | reference accepted | returns the branded name unchanged; no throw | `REF_PATTERN.test(value)` true, `/^[A-Za-z_][A-Za-z0-9_]*$/` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:19` | `credentialRef('DEEPSEEK_API_KEY')` → `'DEEPSEEK_API_KEY'` | default of `credentialRef`; the guard that applies it is `src/index.ts:30` |
| `B02` | reference rejected | `TypeError` quoting the offending value and the pattern; nothing branded | `if (!isCredentialRefName(value)) {` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:30` | `credentialRef('WITH-DASH')` | rejects `''`, `9LEADING`, `WITH SPACE`, `ns:key` too |
| `B03` | reference-name probe | boolean; a foreign name reads as "not set" instead of throwing | `return REF_PATTERN.test(value)` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:46` | `isCredentialRefName('ns:key')` → `false` | for ambient discovery: ask, do not catch |
| `B04` | key accepted | returns branded `<scope>/<id>` | `KEY_SEGMENT_PATTERN.test(segment)` true for both segments, `/^[a-z][a-z0-9-]*$/` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:22` | `credentialKey('llm-pi-ai', 'openai-codex')` → `'llm-pi-ai/openai-codex'` | default of `credentialKey`; applied at `src/index.ts:71` |
| `B05` | key segment rejected | `TypeError` naming the first failing segment (`scope` before `id`) | `if (!KEY_SEGMENT_PATTERN.test(segment)) {` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:71` | `credentialKey('My_Proxy', 'x')` | a message shows *which* segment, so scope/id failures are distinguishable |
| `B06` | key-segment probe | boolean; `UPPER`, `z.ai`, `9leading`, `a/b` answer `false` | `return KEY_SEGMENT_PATTERN.test(value)` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:59` | `isCredentialKeySegment('z.ai')` → `false` | consumers guard before building a key (`llm-pi-ai` login path) |
| `B07` | stored key rejected for arity | `TypeError` `must be "<scope>/<id>"`; nothing branded, no segment check runs | `if (segments.length !== 2 \|\| scope === undefined \|\| id === undefined) {` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:88` | `parseCredentialKey('a/b/c')` | a trailing `/` also lands here, not in `B05` |
| `B08` | stored key parsed | branded key after both segments re-validate | `segments.length !== 2 \|\| scope === undefined \|\| id === undefined` false | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:91` | `parseCredentialKey('llm-pi-ai/openai-codex')` | default of `parseCredentialKey`; delegates to `credentialKey`, so `B05` still fires per segment |
| `B09` | reference-change notification | every listener of `credentials/reference-updated` receives `ref`; record listeners never run | `this.fanOut('credentials/reference-updated', ref)` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:267` | `set(REF, 'sk-live')` then `unset(REF)` → two events | `set` and `unset` both emit; an absent `unset` does not |
| `B10` | record-change notification | every listener of `credentials/record-updated` receives `key` | `this.fanOut('credentials/record-updated', key)` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:276` | `modifyRecord(key, …)` that wrote → one event | separate event because the two key grammars are disjoint; a `mutate` returning `undefined` writes nothing |
| `B11` | async listener rejection contained | rejection is logged via `ctx.logger.warn`; the operation that notified still resolves, and later listeners still run | `if (returned != null && typeof (returned as PromiseLike<unknown>).then === 'function') {` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:288` | listener `async () => { throw new Error('ui down') }` | containment depends on the listener *returning* the promise; a void async listener's rejection is not contained |
| `B12` | sync listener throw contained | loop continues, the throw never reaches the caller | `} catch (error) {` | `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:293` | listener `() => { throw new Error('x') }` | the durable write already committed, so success must not flip |

Excluded, because no caller can tell: the stop of `credentialKeyScope`/`credentialKeyId` at the `/` is a pure slice with no branch; the `then`-false arm of `B11`'s check attaches nothing (no row, noted in `B11`); every abstract method's branch is provider-owned and lives in `credentials-local`, not here.

## Selection paths

```mermaid
flowchart TD
  E1(["credentialRef(value)"])
  E2(["isCredentialRefName(value)"])
  E3(["credentialKey(scope, id)"])
  E4(["isCredentialKeySegment(value)"])
  E5(["parseCredentialKey(value)"])
  E6(["notifyUpdated(ref) / notifyRecordUpdated(key)"])
  FAN(["fanOut(event, subject) per listener<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:283"])

  P1{"REF_PATTERN.test(value)<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:30"}
  P2{"KEY_SEGMENT_PATTERN.test(segment)<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:71"}
  P3{"segments.length !== 2 #124;#124; scope === undefined #124;#124; id === undefined<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:88"}
  P4{"returned != null && typeof ...then === 'function'<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:288"}
  P5{"catch (error)<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:293"}
  P6{"event literal at the call site<br/>vendor/dsh-harness/packages/credentials/credentials/src/index.ts:267 / :276"}

  B01["B01 reference accepted (default)"]
  B02["B02 reference rejected"]
  B03["B03 reference-name probe"]
  B04["B04 key accepted (default)"]
  B05["B05 key segment rejected"]
  B06["B06 key-segment probe"]
  B07["B07 stored key rejected for arity"]
  B08["B08 stored key parsed (default)"]
  B09["B09 reference-change notification"]
  B10["B10 record-change notification"]
  B11["B11 async listener rejection contained"]
  B12["B12 sync listener throw contained"]
  N0["no containment attached"]

  E1 --> P1
  P1 -- "true" --> B01
  P1 -- "false, isCredentialRefName(value)<br/>src/index.ts:30" --> B02
  E2 -- "REF_PATTERN.test(value)<br/>src/index.ts:46" --> B03
  E3 --> P2
  P2 -- "true, both segments" --> B04
  P2 -- "false" --> B05
  E4 -- "KEY_SEGMENT_PATTERN.test(value)<br/>src/index.ts:59" --> B06
  E5 --> P3
  P3 -- "true" --> B07
  P3 -- "false" --> B08
  B08 -. "delegates to credentialKey" .-> P2
  E6 --> P6
  E6 --> FAN
  P6 -- "'credentials/reference-updated'" --> B09
  P6 -- "'credentials/record-updated'" --> B10
  FAN --> P5
  P5 -- "threw" --> B12
  P5 -- "did not throw" --> P4
  P4 -- "thenable" --> B11
  P4 -- "otherwise" --> N0
```

## Invariants and traps

- **A brand is the only proof of key grammar.** `credentialKeyScope`/`credentialKeyId` slice at `key.indexOf('/')` with no check, so a cast string (`'raw' as CredentialKey`, which a JSON/durable read could produce) yields scope `'ra'` and id `'raw'` — enforced only by the comment at `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:102`, not by code at `:104`.
- **The two grammars must stay disjoint.** `CredentialRef` allows no `/` (`src/index.ts:19`) and a key always has exactly one (`src/index.ts:75`); that disjointness is what lets two events on one payload channel stay unambiguous (`src/types.ts:90-100`). Widening either regex breaks it.
- **An empty stored value is absent everywhere.** Stated in the class doc (`vendor/dsh-harness/packages/credentials/credentials/src/index.ts:160`) but not enforced here: providers must skip `''` in `resolve` and report `configured: false` in `describe` (`vendor/dsh-harness/packages/credentials/credentials/tests/memory.ts:28`), while `set('')` is refused by the provider, not the seam (`tests/memory.ts:44`). Not enforced.
- **Record presence *is* the fact.** `configured` must never be derived from `key`/`env`: an `ApiKeyRecord` carrying neither states confirmed ambient auth (`src/types.ts:37-44`, `src/index.ts:130-135`). `grant` payloads are opaque and returned exactly as written (`src/types.ts:52-57`).
- **Notify only after the write commits.** `notifyUpdated`/`notifyRecordUpdated` are for after `set`/`unset`/`modifyRecord`/`deleteRecord`/observed external edit (`src/index.ts:258-265`); calling them before the durable write makes an uncommitted change look done. Not enforced by this class.
- **Fan-out never rethrows.** Removing the `try`/`catch` or the attached rejection handler at `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:285-296` turns a broken UI listener into a failed credential write for the caller.
- **The service name is fixed at `super(ctx, 'credentials')`** (`src/index.ts:173`); disposing the mounting fiber removes `ctx.credentials` (`tests/credentials.spec.ts:77-83`), so a consumer holding the service across a dispose holds a detached object.
- **`src/types.ts` is types-only** (a packages/-wide rule): importing a runtime value from it would drag the Client-safe surface into the Host runtime, and the two façade exports (`./`, `./types`) would stop agreeing.

## Verify

```
pnpm exec vitest run packages/credentials/credentials/tests/credentials.spec.ts
pnpm run typecheck
```

The spec exercises the brands and the whole seam through the in-memory provider in `tests/memory.ts`; both are the cheapest proof that a grammar edit did not change rejection behaviour.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The provider half is a sibling, not a child: `vendor/dsh-harness/packages/credentials/credentials-local/` (and `…/authorization/`) implement `ctx.credentials` and own every value, layer and storage branch.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/credentials/credentials`
<!-- study:end -->
