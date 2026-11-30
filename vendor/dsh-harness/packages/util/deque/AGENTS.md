# @deepseek-ai/dsh-deque

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-deque` is the zero-dependency FIFO queue that Host and browser packages use for in-process backlogs that persist across asynchronous work. Callers get a `Deque<T>` whose `pushBack`, `pushFront`, `popFront`, `clear` and `size` keep FIFO order with amortized constant-time end operations, release removed element references immediately, and keep vacant backing storage bounded. The package owns entry order and backing-array lifecycle only; wake-up, capacity limits, backpressure and failure handling stay with each consumer (README.md:12, README.md:93).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported class `Deque<T>` | `import { Deque } from '@deepseek-ai/dsh-deque'` / `new Deque<T>()` | `vendor/dsh-harness/packages/util/deque/src/index.ts:13` |
| `pushBack(value)` | `deque.pushBack(item)` | `vendor/dsh-harness/packages/util/deque/src/index.ts:27` |
| `pushFront(value)` | `deque.pushFront(item)` | `vendor/dsh-harness/packages/util/deque/src/index.ts:38` |
| `popFront()` | `deque.popFront()` — returns `T \| undefined` | `vendor/dsh-harness/packages/util/deque/src/index.ts:51` |
| `clear()` | `deque.clear()` | `vendor/dsh-harness/packages/util/deque/src/index.ts:63` |
| `size` getter | `deque.size` — read before every drain, e.g. `while (deque.size > 0) deque.popFront()` | `vendor/dsh-harness/packages/util/deque/src/index.ts:19` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty `popFront` | returns `undefined`, `size` stays `0`, no compaction runs | `if (this.count === 0) return undefined` (`vendor/dsh-harness/packages/util/deque/src/index.ts:52`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:52` | `new Deque<number>().popFront()` → `undefined` | ambiguous with a stored `undefined`; consumers disambiguate with `size > 0` (`vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:479`) or not at all (`vendor/dsh-harness/packages/api/workspace-files/src/changes.ts:152`) |
| `B02` | `popFront` removes oldest | returns the FIFO-oldest entry, its slot is cleared in place before compaction, `size` decrements by one | `if (this.count === 0) return undefined` → `const value = this.buffer[this.head] as T` (`vendor/dsh-harness/packages/util/deque/src/index.ts:52`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:53` | `pushBack(1)`, `pushBack(2)`, `popFront()` → `1` | default for `popFront`; `this.buffer[this.head] = undefined` at :54 releases the reference before `compact()` at :58 |
| `B03` | `pushBack` appends | the new entry becomes the last one, `size` increments, the call never rejects | `tail < this.buffer.length ? tail : tail - this.buffer.length` (`vendor/dsh-harness/packages/util/deque/src/index.ts:30`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:30` | `pushBack('a')` on an empty deque, then `popFront()` → `'a'` | default for `pushBack`; wrapped tail lands at index 0 and FIFO order survives the wrap (`vendor/dsh-harness/packages/util/deque/tests/deque.spec.ts:33`) |
| `B04` | `pushFront` prepends | the new entry becomes the head, so the next `popFront()` returns it before every existing entry | `this.head === 0 ? this.buffer.length - 1 : this.head - 1` (`vendor/dsh-harness/packages/util/deque/src/index.ts:40`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:40` | `pushBack(3)`, `pushFront(2)`, `pushFront(1)` → pops `1, 2, 3` (`vendor/dsh-harness/packages/util/deque/tests/deque.spec.ts:24`) | default for `pushFront`; head at index 0 wraps to the last slot |
| `B05` | growth at full capacity | the insert proceeds and backing storage doubles; no capacity error and no dropped entry | `if (this.count < this.buffer.length) return` (`vendor/dsh-harness/packages/util/deque/src/index.ts:70`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:70` | the 17th `pushBack` on a 16-slot deque doubles storage to 32 | cross: called from both push paths (`src/index.ts:28`, `src/index.ts:39`); growth is unbounded, capacity policy is the consumer's (README.md:93) |
| `B06` | shrink at quarter full | backing storage halves, never below 16 slots; live entries keep FIFO order (references copied, `head` reset to 0) | `this.buffer.length > MIN_CAPACITY && this.count <= this.buffer.length / 4` (`vendor/dsh-harness/packages/util/deque/src/index.ts:79`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:79` | push 32, pop 24 → `count` 8 ≤ 32/4 → storage 16 (`vendor/dsh-harness/packages/util/deque/tests/deque.spec.ts:48`) | `MIN_CAPACITY = 16` (`src/index.ts:6`); only `popFront` reaches it (`src/index.ts:58`) |
| `B07` | drained to empty | `head` resets to 0 but grown storage is retained: memory stays at the peak size of the burst | `if (this.count === 0)` (`vendor/dsh-harness/packages/util/deque/src/index.ts:75`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:75` | push 1024, then `popFront()` all 1024 → the 1024-slot array is still the backing storage | the early `return` at :77 skips the shrink guard at :79, so only `clear()` (B08) releases peak storage |
| `B08` | `clear()` | backing storage is replaced by a fresh 16-slot array, every retained reference is dropped, `size` is 0 and the deque stays usable | `this.buffer = new Array<T \| undefined>(MIN_CAPACITY)` (`vendor/dsh-harness/packages/util/deque/src/index.ts:64`) | `vendor/dsh-harness/packages/util/deque/src/index.ts:64` | `clear()` after a 64-entry burst → `popFront()` → `undefined`, storage length 16 (`vendor/dsh-harness/packages/util/deque/tests/deque.spec.ts:74`) | unconditional — no predicate; the only way to release peak storage after a full drain (B07) |

Excluded, because the caller cannot tell which way they went: the tail/head wrap index arithmetic itself (B03/B04 rows record the order outcome, not the slot), the `resize` copy loop (`src/index.ts:87`), and the `head` reset inside `resize` (`src/index.ts:93`). The `size` getter (`src/index.ts:19`) has no decision.

## Selection paths

```mermaid
flowchart TD
  E1(["import { Deque } from '@deepseek-ai/dsh-deque'"])
  E2(["deque.pushBack(v) / deque.pushFront(v)"])
  P1{"if (this.count < this.buffer.length) return<br/>vendor/dsh-harness/packages/util/deque/src/index.ts:70"}
  B03["B03 pushBack appends (default)"]
  B04["B04 pushFront prepends (default)"]
  B05["B05 growth at full capacity"]
  E3(["deque.popFront()"])
  P4{"if (this.count === 0) return undefined<br/>vendor/dsh-harness/packages/util/deque/src/index.ts:52"}
  B01["B01 empty popFront returns undefined"]
  B02["B02 popFront removes oldest (default)"]
  E4(["drain loop: while (deque.size > 0) deque.popFront()"])
  P5{"if (this.count === 0)<br/>vendor/dsh-harness/packages/util/deque/src/index.ts:75"}
  B07["B07 drained to empty retains storage"]
  P6{"this.buffer.length > MIN_CAPACITY && this.count <= this.buffer.length / 4<br/>vendor/dsh-harness/packages/util/deque/src/index.ts:79"}
  B06["B06 shrink at quarter full"]
  T1(["backing storage unchanged"])
  E5(["deque.clear()"])
  B08["B08 clear releases storage"]
  E1 --> E2
  E2 --> P1
  P1 -- "true" --> B03
  P1 -- "true" --> B04
  P1 -- "false" --> B05
  E3 --> P4
  P4 -- "true" --> B01
  P4 -- "false" --> B02
  E4 --> P5
  P5 -- "true" --> B07
  P5 -- "false" --> P6
  P6 -- "true" --> B06
  P6 -- "false" --> T1
  E5 --> B08
```

## Invariants and traps

- `popFront()` returns `undefined` for an empty deque and for a stored `undefined` element; the only discriminator is `size` — stated at `vendor/dsh-harness/packages/util/deque/src/index.ts:47` and exercised at `vendor/dsh-harness/packages/util/deque/tests/deque.spec.ts:86`. A `Deque<undefined>` consumer that trusts the return value cannot detect an empty queue.
- Removal clears the slot before compaction (`vendor/dsh-harness/packages/util/deque/src/index.ts:54`), so no element reference outlives its removal; the backing array does outlive it after a full drain (B07), so peak memory is the burst size until `clear()` (B08).
- `ensureCapacity()` is called before the tail/head index is computed (`vendor/dsh-harness/packages/util/deque/src/index.ts:28`, `:39`); swapping those two statements would compute an index past the array or overwrite a live entry.
- `resize` sets `head = 0` (`vendor/dsh-harness/packages/util/deque/src/index.ts:93`), so no caller-visible cursor survives a growth or a shrink; order, not index, is the contract.
- `MIN_CAPACITY = 16` is a module constant with no constructor argument (`vendor/dsh-harness/packages/util/deque/src/index.ts:6`, `:13`) — storage floor is not configurable, and neither is any queue limit.
- There is no synchronization and no consumer wake-up: one writer/one drainer per instance on a single thread is assumed, not enforced (README.md:12).
- The package declares `@deepseek-ai/cordis` as a peer dependency (`vendor/dsh-harness/packages/util/deque/package.json:33`) but imports nothing: `src/index.ts` has no imports at all.

## Verify

```
pnpm vitest run packages/util/deque/tests/deque.spec.ts
pnpm run test:coverage -- packages/util/deque/tests/deque.spec.ts   # per-file 100% gate on src/index.ts
pnpm run typecheck
pnpm exec tsx packages/util/deque/benchmarks/drain.ts               # backlog-drain timing, prints one JSON line per size
```

## Nested package roots

None — this directory is a leaf; `benchmarks/` and `tests/` carry no `package.json`, and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/deque`
<!-- study:end -->
