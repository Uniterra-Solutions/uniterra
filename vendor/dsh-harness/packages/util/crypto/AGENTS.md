# dsh-util-crypto

<!-- study:begin -->
## Scope

A stateless, zero-dependency library with two conversions every browser-facing caller shares: a UUID string minted from `crypto.getRandomValues` (not the secure-context-only `crypto.randomUUID`), and canonical base64 for a byte array. The package registers nothing, holds no `ctx`, emits no event and keeps no state — `vendor/dsh-harness/packages/util/crypto/README.md:27` calls it "a library, not a service or plugin" — so a caller's only observable outcomes are the returned string, the thrown `TypeError` when no Web Crypto global exists, and the base64/`''` distinction that `bytesToBase64` preserves for binary uploads.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `randomUUID()` | `import { randomUUID } from '@deepseek-ai/dsh-util-crypto'; const id = randomUUID()` → RFC 9562 v4 UUID | `vendor/dsh-harness/packages/util/crypto/src/index.ts:33` |
| exported fn `bytesToBase64(data)` | `bytesToBase64(bytes)` → base64 text, e.g. an upload body at `vendor/dsh-harness/packages/client/file-upload/src/client/runtime.ts:207` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:20` |
| exported type `Uuid` | `import type { Uuid } from '@deepseek-ai/dsh-util-crypto'` — compile-time only, no runtime branch (its looseness is trap 4) | `vendor/dsh-harness/packages/util/crypto/src/index.ts:13` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | platform random source | a UUID is still minted on a non-secure origin (plain-HTTP LAN page or worker) where `crypto.randomUUID` is absent; with no Web Crypto global at all the call throws `TypeError` out of `getRandomValues` | `globalThis.crypto.getRandomValues(new Uint8Array(16))` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:34` | a `http://192.168.x.x` page; `vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:20` stubs `crypto` down to `{ getRandomValues }` and still gets a v4 id | cross: platform — the predicate is the host's secure-context rule, not a local conditional; the repo-wide lint rule at `vendor/dsh-harness/.oxlintrc.json:66` routes `crypto.randomUUID` callers here, and Node-only `node:crypto` callers are out of scope |
| `B02` | version nibble pinned to 4 | the 13th hex digit of every return is `4`; only 4 of byte 6's bits stay random | `index === 6 ? (byte & 0x0f) \| 0x40` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:37` | `randomUUID()` → `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`, the `4` group locked by `vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:9` | the mask must survive an edit: `0x40 \| byte` would leak random high bits into the version nibble |
| `B03` | RFC 9562 variant bits | the 17th hex digit is `8`, `9`, `a` or `b`; 6 of byte 8's bits stay random | `index === 8 ? (byte & 0x3f) \| 0x80` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:37` | the `[89ab]` group in `vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:9` | same ternary as `B02`; second arm of the `:` chain |
| `B04` | raw byte passthrough | the other 14 bytes reach the string unmodified, so 28 of the 32 hex digits are raw entropy (122 random bits total) | `: byte` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:37` | any `randomUUID()` call, e.g. `const streamId = randomUUID()` at `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:120` | default for every byte whose index is not 6 or 8; the `padStart(2, '0')` at `vendor/dsh-harness/packages/util/crypto/src/index.ts:38` keeps each byte two digits |
| `B05` | empty byte array | returns `''`; `String.fromCharCode` is never called and `btoa` receives an empty string | `offset < data.length` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:23` | `bytesToBase64(new Uint8Array())` → `''` (`vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:33`) | false on the very first loop test at `offset = 0` when `data.length === 0`; a caller sends an empty upload body |
| `B06` | chunked base64 | canonical base64 for any non-empty input, byte-identical across slice boundaries; no `RangeError` at any size because each spread is capped at 32768 arguments | `const chunk = 0x8000` | `vendor/dsh-harness/packages/util/crypto/src/index.ts:22` | `bytesToBase64(new Uint8Array([0, 127, 128, 255]))` → `AH+A/w==` (`vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:34`); `new Uint8Array(0x8001).fill(65)` → `'QUFB'.repeat(10923)` (`vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:35`) | default for every non-empty input; the bound lives in `offset + chunk` at `vendor/dsh-harness/packages/util/crypto/src/index.ts:24`, so the loop re-enters at 32768 |

## Selection paths

```mermaid
flowchart TD
  E1(["randomUUID()<br/>vendor/dsh-harness/packages/util/crypto/src/index.ts:33"])
  E2(["bytesToBase64(data)<br/>vendor/dsh-harness/packages/util/crypto/src/index.ts:20"])
  B01["B01 platform random source"]
  P1{"index === 6 ? (byte & 0x0f) | 0x40<br/>vendor/dsh-harness/packages/util/crypto/src/index.ts:37"}
  P2{"index === 8 ? (byte & 0x3f) | 0x80<br/>vendor/dsh-harness/packages/util/crypto/src/index.ts:37"}
  B02["B02 version nibble pinned to 4"]
  B03["B03 RFC 9562 variant bits"]
  B04["B04 raw byte passthrough"]
  P3{"offset < data.length<br/>vendor/dsh-harness/packages/util/crypto/src/index.ts:23"}
  B05["B05 empty byte array"]
  B06["B06 chunked base64"]
  E1 --> B01
  E1 --> P1
  P1 -- "yes: byte 6" --> B02
  P1 -- "no: next test" --> P2
  P2 -- "yes: byte 8" --> B03
  P2 -- "no: bytes 0-5, 7, 9-15" --> B04
  E2 --> P3
  P3 -- "false at offset 0: nothing to encode" --> B05
  P3 -- "true: slice bounded by const chunk = 0x8000 at vendor/dsh-harness/packages/util/crypto/src/index.ts:22" --> B06
```

## Invariants and traps

- Never re-implement `randomUUID` on `crypto.randomUUID`: the whole reason this package exists is that browsers withhold that method outside secure contexts, so reintroducing it turns a working plain-HTTP LAN preview into a `TypeError` — enforced at `vendor/dsh-harness/packages/util/crypto/src/index.ts:34`, banned for every caller by `vendor/dsh-harness/.oxlintrc.json:66`, and locked by `vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:20`.
- The masks in the pinning ternary are the contract: `(byte & 0x0f) | 0x40` and `(byte & 0x3f) | 0x80` each keep their random low bits, so the version and variant nibbles are the only forced digits — enforced at `vendor/dsh-harness/packages/util/crypto/src/index.ts:37`.
- The returned layout is 8-4-4-4-12 lowercase hex, and consumers read it positionally: `vendor/dsh-harness/packages/interaction/commands/src/index.ts:272` does `randomUUID().slice(0, 8)` as an instance token — enforced at `vendor/dsh-harness/packages/util/crypto/src/index.ts:40`.
- `Uuid` is `${string}-${string}-${string}-${string}-${string}`, a four-dash test only: `'a-b-c-d-e'` is assignable, so a variable typed `Uuid` proves nothing about hex case or 36-char length, and the only validation in the repo is the spec's regex — enforced at `vendor/dsh-harness/packages/util/crypto/src/index.ts:13`, regex at `vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:9`.
- Each call draws fresh bytes: there is no cache, no dedupe and no collision detection, so uniqueness is the 122-bit probabilistic guarantee of v4 and an accidental memoisation here would silently hand two callers the same request id — not enforced (`vendor/dsh-harness/packages/util/crypto/README.md:58` records the limitation).
- `bytesToBase64` must keep the 32768-byte slice bound; spreading the whole array into `String.fromCharCode` throws `RangeError: Maximum call stack size exceeded` past the engine's argument limit, and the callers are file and CDP-chunk uploads — enforced at `vendor/dsh-harness/packages/util/crypto/src/index.ts:22` and `vendor/dsh-harness/packages/util/crypto/src/index.ts:24`.
- Bytes are copied as Latin-1 code units, so `btoa` is byte-exact for values above 127; routing the bytes through `TextDecoder('utf-8')` would re-encode them and corrupt binary payloads — locked by the `AH+A/w==` expectation at `vendor/dsh-harness/packages/util/crypto/tests/uuid.spec.ts:34`.
- The package is on the Client inline-safe list, so the module is bundled into browser builds; a Node-only import added here breaks the Client bundle rather than a Node test — enforced at `vendor/dsh-harness/packages/client/tsdown.client.ts:85`.

## Verify

```
pnpm exec vitest run packages/util/crypto/tests/uuid.spec.ts
pnpm run lint
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/` holds only `index.ts`; `tests/` holds one spec.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/crypto`
<!-- study:end -->
