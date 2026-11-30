# @deepseek-ai/dsh-authorization

<!-- study:begin -->
## Scope

`ctx.authorization` is the registry where plugins declare how to obtain a credential that configuration cannot
supply — a sign-in, a pasted code, an account pick — and the lifecycle that runs exactly one such attempt per
credential key at a time. Callers get four things: a list of what can be authorized and whether it is busy, a
`begin()` that reports `{ status: 'authorized' }` only after it watched the flow commit a credential record
during that attempt, `{ status: 'cancelled' }` when the human or the caller withdrew, and a thrown
`AuthorizationError` for everything else; a `cancel(key)` for the transport that has no handle on the first
call's signal; and an `authorization/settled` event for onlookers that did not start the attempt. The seam owns
the conversation and the lifecycle; it owns no protocol and registers no flow of its own.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service `registerFlow` | `ctx.authorization.registerFlow({ key, label, methods, run })` → disposer | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:209` |
| exported service `begin` | `await ctx.authorization.begin({ key, method?, interaction, signal? })` → `AuthorizationOutcome` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:283` |
| exported service `cancel` | `ctx.authorization.cancel(key)` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:261` |
| exported service `list` / `describe` | `ctx.authorization.describe(key)` → `AuthorizationEntry \| undefined` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:231`, `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:240` |
| flow-side `AuthorizationSession.commit` | `await session.commit(record)` inside `run()` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:100` |
| emitted event `authorization/settled` | `ctx.on('authorization/settled', (key, settlement) => …)`, `@mode emit` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:57` |
| exported error `AuthorizationDeclinedError` | `interaction.prompt` rejects with it when the human declines | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:79` |
| default export / namespace | `import AuthorizationService from '@deepseek-ai/dsh-authorization'` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:450` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no flow claims the key | `begin()` throws `AuthorizationError` code `NO_FLOW`; nothing runs and no slot is claimed | `flow === undefined` on `this.flows.get(key)` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:286` | `begin({ key: credentialKey('llm-pi-ai','anthropic'), interaction })` with only the Codex flow registered | default for a key nobody registered; `describe()` answers `undefined` for the same key (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:242`, excluded) |
| `B02` | method defaults to the first | `run()` receives `session.method === flow.methods[0].id` and the attempt continues with it | `request.method ?? flow.methods[0].id` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:289` | `begin({ key, interaction })` against `methods: [{id:'oauth'},{id:'api-key'}]` → `session.method === 'oauth'` | default of the method decision; `methods` is typed non-empty (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:135`), so `[0]` cannot be `undefined` |
| `B03` | method the flow does not offer | `begin()` throws code `UNKNOWN_METHOD`; no slot claimed, flow never invoked | `!flow.methods.some(candidate => candidate.id === method)` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:290` | `begin({ key, method: 'password', interaction })` | checked before the busy-key test, so an unknown method beats `ALREADY_IN_FLIGHT` |
| `B04` | second attempt for a busy key | `begin()` throws code `ALREADY_IN_FLIGHT`; the running attempt is untouched | `this.running.has(key)` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:294` | two `begin({ key, … })` calls while the first awaits a prompt | surfaces can disable the control up front from `describe(key).inFlight` (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:251`, excluded); the slot is released at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:318` before settling |
| `B05` | caller withdrew before begin | resolves `{ status: 'cancelled' }` without ever claiming the slot or calling `run()` | `request.signal?.aborted === true` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:303` | `const c = new AbortController(); c.abort(); await begin({ key, interaction, signal: c.signal })` | validation precedes it: an already-aborted caller naming a bad method still gets `UNKNOWN_METHOD` |
| `B06` | authorized | resolves `{ status: 'authorized' }`; a `credentials/record-updated` for the key was observed during this attempt and the stored record is still configured | absence of the throw arms — `observed.committed` set (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:435`) and `stored.configured` true (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:441`) | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:446` | flow calls `ctx.credentials.modifyRecord(key, …)` inside `run()` and then resolves | the default/success path; `authorized` is never reported from record presence alone |
| `B07` | withdrawal outruns the flow | resolves `{ status: 'cancelled' }` the moment the attempt signal aborts, even if `run()` never checks it; the orphaned run is left to finish | `=== 'withdrawn'` (the `Promise.race([running.then(() => 'ran' as const), withdrawn])` arm) | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:419` | `begin(…)` then `cancel(key)` while `run()` still awaits a long timer → the caller gets `cancelled` immediately | the raced signal listener is armed at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:376`; a record the orphan still commits is accepted as human-authorized |
| `B08` | abort or decline is an outcome | a rejection out of `run()` resolves `{ status: 'cancelled' }` instead of reaching the caller | `signal.aborted \|\| observed.declined` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:429` | the human dismisses a prompt, `interaction.prompt` rejects with `AuthorizationDeclinedError`, the flow rethrows | any other rejection falls through to `throw` at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:430` (no row: it is the absence of this predicate) |
| `B09` | resolved without committing | throws code `NOT_COMMITTED` after the key slot is released; a stale record from an earlier attempt does not count | `!observed.committed` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:435` | re-auth flow that returns without writing; the old record still exists, the attempt is still refused | the flag is set only by the `credentials/record-updated` listener armed at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:386` |
| `B10` | resolved after deleting the record | throws code `NOT_COMMITTED` with the "deleted its credential record" message | `!stored.configured` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:441` | flow calls `ctx.credentials.deleteRecord(key)` and then resolves | the post-run re-read at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:440` is what distinguishes this from `B09` |
| `B11` | commit after the attempt was withdrawn | `session.commit(record)` rejects (the signal's abort reason); no record is written | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:394` | `cancel(key)`, then `await session.commit({ kind: 'grant', payload: { token: 'late' } })` → rejects and `readRecord(key)` is `undefined` | abort is checked before the slot/staleness test at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:396`, so a withdrawn session never reaches the store |
| `B12` | commit from a session that no longer owns the slot | `session.commit()` rejects `AuthorizationError` code `CANCELLED` | `attempt === undefined \|\| attempt.controller.signal !== signal` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:396` | keep the session handed to attempt #1, start attempt #2, then `settled.commit(late)` rejects while #2 runs | this is why the seam compares the per-attempt controller identity, not just key presence |
| `B13` | an admitted commit finishes despite cancellation | attempt resolves `{ status: 'authorized' }` and the record is stored although `cancel()`/abort arrived during the write | `running !== undefined && !running.committing` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:263` | spy on `modifyRecord` to hold after admission, call `cancel(KEY)`, release → `authorized` and the record present | `committing` is set at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:399` before `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:400` and never cleared, so both `cancel()` and the request-signal listener (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:307`) are inert for the rest of the attempt; the negative arm of this guard is the branch |
| `B14` | decline captured at the seam | a prompt decline marks the attempt cancelled even when the flow rewraps the rejection | `error instanceof AuthorizationDeclinedError` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:414` | flow catches the decline and `throw new Error('login failed')` → caller still gets `{ status: 'cancelled' }` | only the human's own rejection class counts; a prompt withdrawn by its own `signal` must reject with something else (`vendor/dsh-harness/packages/credentials/authorization/src/types.ts:73-77`) |
| `B15` | duplicate flow for one key | `registerFlow()` throws code `DUPLICATE_FLOW`; the first flow stays registered | `this.flows.has(flow.key)` | `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:211` | second `registerFlow({ key: KEY, label: 'Other', … })` with a different label | default is registration (disposer returned at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:224`); disposing removes the flow and cancels a running attempt (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:216-221`) |

Excluded, because the caller cannot tell the arms apart: `describe()`'s `undefined` lookup (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:242`) is
the same map read as `B01` on a query that never throws; `inFlight` (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:251`) is the same map read as `B04`;
`cancel()`'s idle-key no-op and its abort arm are `B13`'s two sides; the `authorization/settled` listener
containment (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:339-350`, sync throw and async rejection) only changes whether a warning is logged; a notice the
interaction surface fails to render is dropped at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:405-411` and the attempt continues, which is containment of
a callback the caller itself supplied; `registerFlow` disposal (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:216-221`) is the documented inverse of
registration.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.authorization.begin({ key, method?, interaction, signal? })"])
  E2(["ctx.authorization.registerFlow(flow)"])
  E3(["session.commit(record) inside flow.run()"])
  E4(["ctx.authorization.cancel(key)"])

  P1{"`flow === undefined`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:286"}
  P2{"`request.method ?? flow.methods[0].id`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:289"}
  P3{"`!flow.methods.some(candidate => candidate.id === method)`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:290"}
  P4{"`this.running.has(key)`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:294"}
  P5{"`request.signal?.aborted === true`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:303"}
  P6{"`=== 'withdrawn'`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:419"}
  P7{"`signal.aborted || observed.declined`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:429"}
  P8{"`!observed.committed`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:435"}
  P9{"`!stored.configured`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:441"}
  P10{"`this.flows.has(flow.key)`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:211"}
  P11{"`signal.throwIfAborted()`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:394"}
  P12{"`attempt === undefined || attempt.controller.signal !== signal`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:396"}
  P13{"`running !== undefined && !running.committing`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:263"}
  P14{"`error instanceof AuthorizationDeclinedError`<br/>vendor/dsh-harness/packages/credentials/authorization/src/index.ts:414"}

  B01["B01 NO_FLOW"]
  B02["B02 first method runs"]
  B03["B03 UNKNOWN_METHOD"]
  B04["B04 ALREADY_IN_FLIGHT"]
  B05["B05 cancelled, flow never runs"]
  B06["B06 authorized"]
  B07["B07 cancelled, withdraw wins"]
  B08["B08 cancelled, not thrown"]
  B09["B09 NOT_COMMITTED, no commit seen"]
  B10["B10 NOT_COMMITTED, record deleted"]
  B11["B11 commit rejects after abort"]
  B12["B12 commit rejects CANCELLED"]
  B13["B13 admitted commit survives cancel"]
  B14["B14 decline recorded"]
  B15["B15 DUPLICATE_FLOW"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "method omitted" --> B02
  P2 -- "method named, resolved" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "run resolves" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "yes" --> B10
  P9 -- "no" --> B06

  E2 --> P10
  P10 -- "yes" --> B15
  P10 -- "no" --> X1(["flow registered; disposer returned"])

  E3 --> P11
  P11 -- "aborted" --> B11
  P11 -- "not aborted" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13X(["commit admitted"])
  E3 --> P14
  P14 -- "declined" --> B14
  P14 -- "other rejection" --> Y1(["reaches B07/B08 at the race"])

  E4 --> P13
  P13 -- "yes" --> X2(["attempt aborted; settles cancelled"])
  P13 -- "no, committing" --> B13
```

## Invariants and traps

- The key slot is deleted (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:318`) **before**
  `settle()` fires (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:321`), so a listener that reacts by starting the next attempt is not refused by the one
  that just finished. Swapping those two lines makes the event unusable for chaining.
- `settlement` starts as `'failed'` (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:311`) and is overwritten only by the attempt's own return value; a `throw`
  leaves watchers seeing `failed` while the caller gets the error — `failed` exists only on the event stream, by
  design (`vendor/dsh-harness/packages/credentials/authorization/src/types.ts:67-73`).
- `observed.committed` is set exclusively by the `credentials/record-updated` listener armed at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:386-388` and
  torn down in `finally` at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:433`. A credentialed store that writes without emitting that event turns every
  successful attempt into `NOT_COMMITTED`; a missed `unwatch()` would let a later attempt's write count as this
  one's. `cross: packages/credentials/credentials` owns the event and the store.
- `attempt.committing = true` is set at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:399` *before* `await this.ctx.credentials.modifyRecord(...)` at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:400`,
  and is never reset, so cancellation cannot interrupt a write that was already admitted. Both the `cancel()` guard
  (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:263`) and the request-signal listener (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:307`) read that flag.
- The abort check precedes the staleness check inside `commit` (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:394` before `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:396`): a withdrawn session rejects
  with the signal's abort reason, a superseded-once-live session with `CANCELLED`. Reordering changes the error
  type a flow catches.
- `flow.methods` is typed as a non-empty tuple (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:135`), which is the only reason `flow.methods[0].id`
  at `vendor/dsh-harness/packages/credentials/authorization/src/index.ts:289` needs no guard. Widening it to `readonly AuthorizationMethod[]` makes `B02` throw on an empty list.
- One flow per key is load-bearing, not bureaucratic (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:200-208`): two flows for one key would each write the
  record in their own format, and the recorded reader of the losing format breaks.
- The prompt wrapper records a decline for *any* `AuthorizationDeclinedError`, including one a surface throws for a
  prompt it withdrew itself (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:413-416`); the contract that only a human's "no" may use that class is not enforced
  by this package.
- A surface's `notify` throwing is swallowed at the seam (`vendor/dsh-harness/packages/credentials/authorization/src/index.ts:405-411`) — a flow cannot learn that its notice was lost,
  and no return value tells it.

## Verify

```
pnpm --filter @deepseek-ai/dsh-authorization exec vitest run tests/authorization.spec.ts
pnpm --filter @deepseek-ai/dsh-authorization run typecheck
```

`tests/memory.ts` is an in-memory `CredentialProvider` double whose `modifyRecord` emits
`credentials/record-updated` (`vendor/dsh-harness/packages/credentials/authorization/tests/memory.ts:62`); a double without that emit reproduces `B09` for every flow.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` are message catalogs and
`tests/` holds the suite and its credentials double, not units.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/credentials/authorization`
<!-- study:end -->
