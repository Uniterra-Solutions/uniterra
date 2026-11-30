# @deepseek-ai/dsh-session-projection

<!-- study:begin -->
## Scope

This package owns `ctx.sessionProjections`: the merge-extensible client-view type table (`SessionProjectionMap`), the `ProjectionDefinition` unit contract (a pure synchronous `apply` fold plus an optional `wire` view), and the registry that drives every registered unit forward eagerly over committed session events. Callers get whole current values of log-derived per-session state — from `snapshot(session)` for one consistent cut, from `summaryKeys()` plus a key-taking read for list rows, from a `handle.stateOf(session)` reader for host state, and from the `restoreFloor` → `viewCheckpoint` → `restore` / `hydrate` ladder for cold reads off a persisted checkpoint. Domains contribute folds; carriers consume values and the change feed; neither side imports the other.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| registration | `await ctx.sessionProjections.register(definition)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:338` |
| legacy release-by-call | `ctx.sessionProjections.register(definition)()` (deprecated) | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:375` |
| state reader | `handle.stateOf(session)` / `handle.readerFor(session)()` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:438` |
| release | `await handle.dispose()` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:435` |
| live snapshot | `ctx.sessionProjections.snapshot(session, keys?)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:514` |
| summary key set | `ctx.sessionProjections.summaryKeys()` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:570` |
| checkpoint write | `ctx.sessionProjections.checkpoint(session)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:605` |
| cold read ladder | `restoreFloor(rows)` → `viewCheckpoint(rows, keys?)` → `restore(rows, events, baseSeq, header, n)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:637` |
| warm restore | `ctx.sessionProjections.hydrate(session, rows, events, baseSeq)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:769` |
| change feed | `onChanged(listener)` / `onEventChanged(listener)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:473` |
| deprecated reads | `stateOf(session, key)` / `cachedSnapshot(session, keys?)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:456` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid `stateVersion` | registration rejects with `stateVersion must be a non-negative integer`; nothing is installed | `!Number.isSafeInteger(definition.stateVersion) \|\| definition.stateVersion < 0` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:402` | `register({ key: 'todo', stateVersion: -1, … })` | throws before `ctx.effect` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:406`), so no ref is ever taken |
| `B02` | version conflict on a shared key | registration rejects with `already registered at stateVersion …`; the existing registrant keeps serving | `existing.def.stateVersion !== erased.stateVersion` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:414` | key `todo` live at `stateVersion: 1`, a second plugin registers `stateVersion: 2` | thrown inside the effect, so the failed attempt leaves no ref; the same effect also rejects a `summary` mismatch (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:417`) |
| `B03` | fresh unit installed | registration succeeds; the key starts with no cells and `refs === 1`, and the cached summary set is dropped | `existing === undefined \|\| existing.refs === 0` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:409` | the first `register({ key: 'todo', … })` in a process, or a re-register after the previous unit was released | default of `register`; a compatible second registrant instead shares the unit and increments `refs` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:420`) |
| `B04` | final release | the unit leaves event drives, `snapshot`, `viewCheckpoint`, `restore`, `summaryKeys` and `restoreFloor`; its entry stays as a released predecessor | `registration.refs === 0` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:425` | `await handle.dispose()` on the only registration; `snapshot(session).values` no longer has `todo` | `refs` is a count because one definition serves every Session while registrants are per-Session (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:243-248`) |
| `B05` | deprecated registry read of a dead key | returns `undefined` (after one `logger.warn` per key per registry) | `registration === undefined \|\| registration.refs === 0` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:462` | `ctx.sessionProjections.stateOf(session, 'todo')` before any registrant, or after the last dispose | a registered key is materialized for *every* unit first (`materializeCells`, `vendor/dsh-harness/packages/session/session-projection/src/index.ts:819`), then read |
| `B06` | host-only unit omitted | the key never appears in `snapshot().values` | `registration.def.wire === undefined` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:522` | a unit registered without a `wire` block | also skipped by `cachedSnapshot`, `viewCheckpoint`, `restore`'s values and `summaryKeys`; its state is still checkpointed |
| `B07` | snapshot with no key subset | every registered client-visible unit is computed and `asOfSeq` is the Session cursor | `keys === undefined` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:177` | `snapshot(session)` | default of `snapshot`; helper `selectedKeys` at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:176`, called at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:519` |
| `B08` | snapshot with a key subset | only the named units are computed; unselected keys are absent, `asOfSeq` is unchanged | `selected !== undefined && !selected.has(registration.def.key)` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:523` | `snapshot(session, ['todo'])` or `snapshot(session, summaryKeys())` | a `Set` selection is used as-is, a list is copied (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:178`); `asOfSeq` is always `cursorBefore(session.seq)` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:527`) |
| `B09` | unusable checkpoint row | the key is absent from the returned values instead of throwing | `row === undefined \|\| row.ver !== def.stateVersion` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:673` | `viewCheckpoint(rows)` where `rows.todo.ver` is `0` and the live unit is `stateVersion: 1` | zero-I/O rung: absence means "not yet available", never "wrong"; a row whose `val` fails `stateSchema` is also skipped, not thrown (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:675-679`) |
| `B10` | cold restore across a gap | throws `cannot restore from seq …: its checkpoint row is missing, version-mismatched, or beyond the supplied log end; re-read from seq 0` | `!usable && baseSeq > 0` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:731` | `restore(rows, events.slice(cut), cut, header, own)` with `rows.todo` missing and `cut > 0` | the one-below floor from `restoreFloor` makes a shrunk log detectable here; a gap inside the tail also throws (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:745`) |
| `B11` | no live unit to restore | `restoreFloor` returns `undefined`, so the caller skips the stored-log read entirely | `floor === undefined` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:647` | `restoreFloor(rows)` on a registry whose units were all released | default of the ladder when nothing is registered; a matching row contributes `row.seq` and the floor is one below it, a missing or mismatched row pulls the floor to `0` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:642-644`) |
| `B12` | summary exclusion | the key is absent from `summaryKeys()`, so a list row never carries it | `registration.def.wire === undefined \|\| !registration.def.wire.summary` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:580` | `register({ key: 'todos', wire: { summary: false, … } })` | the mark decides the client type, `wire.summary` decides the runtime set; the returned set is `===` across calls until the key table changes (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:571`, invalidated at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:412` and `vendor/dsh-harness/packages/session/session-projection/src/index.ts:426`) |
| `B13` | released unit in a checkpoint | rows include the Session's last cell of a released unit, with a detached `val` | `registration.refs === 0` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:608` | dispose the only `todo` registrant, keep reading through a retained handle, then `checkpoint(session)` — row `todo` is present | otherwise the live cell is materialized at the Session cursor (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:610`) and `val` is `structuredClone(cell.state)` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:615`); a Session with no cell of the key gets no row |
| `B14` | hydrate with a trailing cell | a live cell behind the supplied cut forces a `restore` refold and cell replacement; when every cell is at the cut the cached views are returned with no log work | `current?.observedSeq !== endSeq` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:780` | `hydrate(session, rows, events, baseSeq)` after more events were appended than the cells observed | a cell *ahead* of the restored row is kept, not overwritten (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:808`); the complete-cut path is `vendor/dsh-harness/packages/session/session-projection/src/index.ts:785` |
| `B15` | publication on a view change | `onChanged` fires once per changed unit, then `onEventChanged` once with every changed key of that event | `!Object.is(views[0], views[1])` | `vendor/dsh-harness/packages/session/session-projection/src/index.ts:925` | an event whose `apply` returns a new todo array, then one whose `apply` returns the same state reference — the second publishes nothing | requires a changed state reference first (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:916`); a throw inside the loop still delivers the collected changes to event listeners (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:940-945`); view computation is skipped entirely while no listener is attached (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:888`, `vendor/dsh-harness/packages/session/session-projection/src/index.ts:923`) |

## Selection paths

```mermaid
flowchart TD
  E1(["await ctx.sessionProjections.register(definition)"])
  P1{"!Number.isSafeInteger(definition.stateVersion) || definition.stateVersion < 0<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:402"}
  B01["B01 registration rejects: stateVersion must be a non-negative integer"]
  P3{"existing === undefined || existing.refs === 0<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:409"}
  B03["B03 fresh unit installed, refs 1, summary key set dropped"]
  P2{"existing.def.stateVersion !== erased.stateVersion<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:414"}
  B02["B02 registration rejects: key already registered at another stateVersion"]
  S1["compatible registrant shares the unit: refs += 1 (vendor/dsh-harness/packages/session/session-projection/src/index.ts:420)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> S1

  E2(["await handle.dispose() / fiber disposal"])
  P4{"registration.refs === 0<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:425"}
  B04["B04 unit leaves drives, snapshots and the summary set"]
  S2["refs stay above zero: the unit keeps serving every Session"]
  E2 --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> S2

  E3(["ctx.sessionProjections.stateOf(session, key) (deprecated)"])
  P5{"registration === undefined || registration.refs === 0<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:462"}
  B05["B05 returns undefined"]
  S3["current state of every registered unit materialized first (vendor/dsh-harness/packages/session/session-projection/src/index.ts:819)"]
  E3 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> S3

  E4(["snapshot(session, keys?)"])
  P6{"keys === undefined<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:177"}
  B07["B07 every registered client-visible unit computed"]
  P8{"selected !== undefined && !selected.has(registration.def.key)<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:523"}
  B08["B08 unselected key absent from values"]
  P7{"registration.def.wire === undefined<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:522"}
  B06["B06 host-only unit's key never appears in values"]
  S4["value = viewSchema.parse(wire.view(state)) (vendor/dsh-harness/packages/session/session-projection/src/index.ts:954)"]
  E4 --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P7
  P7 -- "yes" --> B06
  P7 -- "no" --> S4

  E5(["restoreFloor(rows) / viewCheckpoint(rows, keys?) / restore(rows, events, baseSeq, header, n)"])
  P9{"floor === undefined<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:647"}
  B11["B11 no live unit: caller skips the stored-log read"]
  S5["floor = row.seq, minus one when above 0 (vendor/dsh-harness/packages/session/session-projection/src/index.ts:647)"]
  P10{"row === undefined || row.ver !== def.stateVersion<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:673"}
  B09["B09 key absent from viewCheckpoint values"]
  S6["value = viewSchema.parse(wire.view(stateSchema.parse(row.val))) (vendor/dsh-harness/packages/session/session-projection/src/index.ts:680)"]
  P11{"!usable && baseSeq > 0<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:731"}
  B10["B10 restore throws: re-read from seq 0"]
  S7["row seeds the fold and the tail replays from row.seq + 1 (vendor/dsh-harness/packages/session/session-projection/src/index.ts:740-749)"]
  E5 --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> S5
  S5 --> P10
  P10 -- "yes" --> B09
  P10 -- "no" --> S6
  P10 -- "no" --> P11
  P11 -- "yes" --> B10
  P11 -- "no" --> S7

  E6(["summaryKeys()"])
  P12{"registration.def.wire === undefined || !registration.def.wire.summary<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:580"}
  B12["B12 key omitted from the summary set"]
  S8["key carried by every summary read"]
  E6 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> S8

  E7(["checkpoint(session)"])
  P13{"registration.refs === 0<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:608"}
  B13["B13 released unit contributes the Session's last cell"]
  S9["live cell materialized at the Session cursor, val structuredClone'd (vendor/dsh-harness/packages/session/session-projection/src/index.ts:610-615)"]
  E7 --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> S9

  E8(["hydrate(session, rows, events, baseSeq)"])
  P14{"current?.observedSeq !== endSeq<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:780"}
  B14["B14 trailing cell forces restore() and cell replacement"]
  S10["cached views returned at the cut with no log read (vendor/dsh-harness/packages/session/session-projection/src/index.ts:785)"]
  E8 --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> S10

  E9(["session/event -> drive(session, event)"])
  P15{"!Object.is(views[0], views[1])<br/>vendor/dsh-harness/packages/session/session-projection/src/index.ts:925"}
  B15["B15 onChanged per changed unit, then onEventChanged once"]
  S11["no notification for this unit on this event"]
  E9 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> S11
```

## Invariants and traps

- **Unchanged state reference means zero downstream work.** `apply` must return the same reference for events the unit does not own; the drive compares with `Object.is` before touching the view (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:916`) and a new-but-equal object counts as a change.
- **A `wire.view` must reuse its object reference to suppress publication.** The registry compares consecutive raw view results with `Object.is` against `views[0]` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:925`), so a structurally equal new object still emits.
- **Every value crosses `viewSchema.parse` before it leaves the host** — `snapshot` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:954`), `drive`'s notifications (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:927`), `restore` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:750`), `viewCheckpoint` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:680`). A schema failure throws out of the caller's read or out of the committed-event handling; it is not swallowed.
- **Checkpoint `val` is a detached clone**, never the live cell (`structuredClone` at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:615`): the watermark cache is the registry's authoritative mutable state, and state must be plain JSON by the unit contract (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:81`). Mutating a `snapshot` or `stateOf` result corrupts every later frame — "do not mutate the live value" (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:54`).
- **A released key is skipped by every keyed *read* face but not by `checkpoint`.** `snapshot`, `viewCheckpoint`, `restore`, `summaryKeys`, `restoreFloor` and `materializeCells` all `continue` on `refs === 0`; `checkpoint` reads the retained cell (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:608`), and a retained handle read still advances it, so a writer after plugin unload keeps the unit's latest state.
- **Registration is validated before, and inside, one effect.** `stateVersion` is checked before any effect exists (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:402`), so an invalid version owes no release; the key/version/summary checks throw *inside* `ctx.effect` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:406-429`), so a rejected attempt leaves `refs` untouched.
- **Registration rejection is reported, not left unhandled.** The returned thenable's `then`/`catch`/`finally` set `observed` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:357-371`); an unobserved rejection is logged via `setImmediate` only while the owner fiber is `LOADING` or `ACTIVE` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:350-356`). Synchronous `try/catch` around `register` cannot catch it.
- **The returned value is a callable, not a native Promise.** `Object.assign(dispose, promise)` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:375`): `typeof` is `"function"`, `instanceof Promise` is false, calling it releases the registration, and awaiting it yields the handle. Wrap in `Promise.resolve` for any API that treats functions as callbacks.
- **`summaryKeys()` returns a stable instance.** `summaryKeySet ??=` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:571`) is invalidated only on install and on final release (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:412`, `vendor/dsh-harness/packages/session/session-projection/src/index.ts:426`); a consumer may hold it across rows, so it must not be mutated, and a stale reference after a key-table change is the caller's bug.
- **`restore`'s one-below anchor is load-bearing.** `restoreFloor` returns `Math.max(floor - 1, 0)` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:647`); the anchor is what lets an empty tail read detect a log that shrank below a row's watermark instead of serving the row as current (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:719-735`). A caller that reads from `floor + 1` loses that detection.
- **Contiguity is asserted, not assumed, in three places**: `advanceCell` across a missing seq (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:869`, unreachable while Session seqs are contiguous, hence `v8 ignore`), `restore` across a missing seq (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:745`), and `hydrate`'s reuse of cells ahead of the restored row (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:808`).
- **Cells build lazily against the deprecated Session history API.** A Session older than the registration, or a unit registered mid-stream, folds `init` over `session.snapshotEvents()` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:847`) or the prefix slice (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:903`); steady state advances one seq at a time through `session.eventAt` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:866`). Both are `oxlint-disable typescript/no-deprecated` sites — the migration is deferred, not the contract.
- **`stateOf(session, key)` is not a cheap peek.** It calls `materializeCells` first (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:819`), folding every registered unit at the Session cursor and thus moving `checkpoint` watermarks for keys the caller never asked for.
- **The summary mark is type-only.** `SessionProjectionSummaryExcluded<T>` erases to `T` (no runtime symbol); only `wire.summary` exists at runtime, so a map marked `summary: false` with no registration field still appears in `summaryKeys()` — the pairing is documented, not enforced (`vendor/dsh-harness/packages/session/session-projection/src/types.ts:21`, `vendor/dsh-harness/packages/session/session-projection/src/types.ts:31`).
- **`session/created` pre-seeds a cell only for a fresh log.** `if (session.seq !== 0) return` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:298`); a resumed or forked Session is folded on first touch instead, so a checkpoint taken before any read has no row for it.

## Verify

```
# from vendor/dsh-harness
pnpm exec vitest run packages/session/session-projection/tests/registry.spec.ts
pnpm exec vitest run packages/session/session-projection/tests/summary.spec.ts
pnpm exec vitest run packages/session/session-projection
```

`tests/registration-reader.spec.ts` covers the handle/reader contract, `tests/compatibility.spec.ts` the deprecated faces, `tests/registration.type-test.ts` the map/summary typings, and `tests/loader-compatibility.e2e.ts` boots the real Loader — that one is not part of the plain unit run. Typecheck the package through the repository aggregate: `pnpm run typecheck`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` are message catalogs for the registry's own diagnostics and `tests/` is package-level test code, not a unit. The persistent half of the checkpoint contract lives in the sibling member `vendor/dsh-harness/packages/session/session-projection-cache`, which owns the durable rows this package produces.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-projection`
<!-- study:end -->
