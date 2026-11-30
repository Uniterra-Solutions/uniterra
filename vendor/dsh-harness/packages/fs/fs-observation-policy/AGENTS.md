# @deepseek-ai/dsh-fs-observation-policy (`packages/fs/fs-observation-policy`)

<!-- study:begin -->
## Scope

An event-only filesystem policy that turns `fs/*` waterfall events into guarded mutation intents: a session
that has not read a target can only create it, a session that read it can replace it only at the observed
version, and edits/deletes require an authoritative present observation. Callers are `dsh-tool-fs` (read,
write, edit, apply_patch, delete, move) and the deployments that compose it; they observe the plugin as the
intent object the provider then enforces, or as an `FsError` (`FS_NOT_OBSERVED`, `FS_NOT_FOUND`) that
`dsh-tool-fs` normalizes for the model. It registers no service, reads no config, and performs no filesystem
I/O of its own — its entire state is a per-`apply()` weak owner→target observation map, dropped on disposal.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin mount | `ctx.plugin(FsPolicy)` / cordis row `@deepseek-ai/dsh-fs-observation-policy` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:115` |
| `fs/write-intent` listener | `ctx.waterfall('fs/write-intent', target, actor, next)` from `writeText` (also move destination) | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:128` |
| `fs/edit-intent` listener | `ctx.waterfall('fs/edit-intent', target, actor, next)` from `editText`, `apply_patch`, move source | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:131` |
| `fs/delete-intent` listener | `ctx.waterfall('fs/delete-intent', target, actor, next)` from `deleteFile` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:133` |
| `fs/observed` recorder | `ctx.emit('fs/observed', target, { kind: 'present', version } \| { kind: 'absent' }, actor)` after a read | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:138` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | write over an observed target | resolve `{ kind: 'replaceIfVersion', version }`; the provider atomically replaces only while the file still has that version, else the tool fails with `FS_STALE_VERSION` | `prior?.kind === 'present'` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:68` | `ctx.emit('fs/observed', a.txt, { kind: 'present', version: 'v7' }, exec)` then `writeIntent(a.txt, exec)` → `{ kind: 'replaceIfVersion', version: 'v7' }` | the atomic compare is provider-owned (`vendor/dsh-harness/packages/fs/fs/src/types.ts:118-121`); observation comes from `B09` |
| `B02` | write without an observation (default) | resolve `{ kind: 'createIfAbsent' }`: a missing file is created, an existing file is rejected by the provider with `FS_NOT_OBSERVED` | `prior?.kind === 'present'` is false — the `:` arm at `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:70`, taken for an unseen target, a confirmed-absent one, or a no-owner actor (`owner ? this.get(owner, target.targetKey) : undefined`, `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:67`) | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:67` | a resumed session calls `write` on an existing file it never read → `FS_NOT_OBSERVED`, normalized by `dsh-tool-fs` to `cannot modify "<path>": file has not been read — read the file, then retry` | default of `fs/write-intent`; confirmed absence and "never seen" collapse to the same intent — reading a deleted path is what authorizes recreation; `cross: dsh-fs` owns the existing-file rejection |
| `B03` | edit of an unobserved target | the waterfall promise rejects with `FsError` code `FS_NOT_OBSERVED`, message `edit requires reading "<path>" first` | `!owner \|\| prior === undefined` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:90` | `editIntent(a.txt, ownerExec({}))` with no prior `fs/observed` | message built at `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:91`; `!owner` covers an `undefined` actor and `{ agent: {} }` (no `agent.session`) |
| `B04` | edit of a target observed absent | promise rejects with `FsError` code `FS_NOT_FOUND`, message `cannot edit "<path>": not found` | `prior.kind === 'absent'` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:93` | read a path that did not exist, then `edit` it | absence authorizes a guarded create (`B02`) but never an edit |
| `B05` | edit over a present observation (default) | resolve `{ version }` — the CAS basis the provider checks — so the edit commits or fails with `FS_STALE_VERSION` | `!owner \|\| prior === undefined` and `prior.kind === 'absent'` are both false, falling through to `return { version: prior.version }` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:96` | `ctx.emit('fs/observed', a.txt, { kind: 'present', version: 'v3' }, exec)` then `editIntent(a.txt, exec)` → `{ version: 'v3' }` | default of `fs/edit-intent`; shared check is `requirePresent` (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:87`) |
| `B06` | delete of an unobserved target | promise rejects with `FsError` code `FS_NOT_OBSERVED`, message `delete requires reading "<path>" first` | `!owner \|\| prior === undefined` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:90` | delete a source in a session that never read it | same shared predicate as `B03`, reached through `deleteIntent` (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:83`); only the `verb` differs |
| `B07` | delete of a target observed absent | promise rejects with `FsError` code `FS_NOT_FOUND`, message `cannot delete "<path>": not found` | `prior.kind === 'absent'` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:93` | read a path that was already gone, then `delete` it | `B04`'s predicate with `verb = 'delete'` |
| `B08` | delete over a present observation (default) | resolve `{ version }` for the provider's CAS delete, else `FS_STALE_VERSION` | `!owner \|\| prior === undefined` and `prior.kind === 'absent'` are both false, falling through to `return { version: prior.version }` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:96` | `ctx.emit('fs/observed', a, { kind: 'present', version: 'v7' }, actor)` then `deleteIntent(a, actor)` → `{ version: 'v7' }` | default of `fs/delete-intent` |
| `B09` | observation recorded | later decisions for the same owner + `targetKey` flip to `B01`/`B05`/`B08`; a write or edit observation also refreshes the basis, so the next edit needs no re-read | `if (owner) this.set(owner, target.targetKey, observation)` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:102` | read at `v0`, then `write` → `replaceIfVersion v0`; then the write's observation at `v1` lets a second `edit` guard against `v1` | default of `fs/observed` whenever the actor carries an `agent.session`; owner is that session (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:40`), an opaque `WeakMap` key — sessions do not share authority |
| `B10` | observation dropped (no owner) | nothing is recorded, so the emitted observation changes no later decision: the next edit still fails `FS_NOT_OBSERVED` and the next write still resolves `createIfAbsent` | `if (owner) this.set(owner, target.targetKey, observation)` does not run — `(actor as FsObservationActor \| undefined)?.agent?.session` is `undefined` (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:40`) | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:102` | `ctx.emit('fs/observed', a.txt, present('v0'), undefined)` then `editIntent(a.txt, ownerExec({}))` → `FS_NOT_OBSERVED` | actor `undefined`, `{}`, and `{ agent: {} }` all take this; a non-agent caller can never satisfy the policy (`vendor/dsh-harness/packages/fs/fs-observation-policy/README.md:129`) |
| `B11` | disposal releases everything | all recorded observations are cleared and the four listeners are removed; a later `ctx.waterfall` reaches the caller's `next()` default (`undefined` = unguarded mutation) | `ctx.effect(() => () => {` | `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:118` | `await fiber.dispose()`, re-mount, then `editIntent` with the same owner → `FS_NOT_OBSERVED`; with no re-mount the waterfall resolves `undefined` | teardown registered as an effect (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:122`); HMR safety, not a data predicate |

Conditionals deliberately not given a row: the per-owner map allocation `if (!byTarget)` (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:49`) is internal cache creation with no outcome beyond `B09`; the `this.observed.get(owner)?.get(targetKey)` lookups (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:43-45`) only read the record `B09` writes; the `owner ? this.get(owner, target.targetKey) : undefined` ternary (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:67`) has no separate outcome — its `undefined` arm is `B02` and its `!owner` reflection is `B03`/`B06`/`B10`; `Promise.resolve().then(() => gate.writeIntent(target, actor))` (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:128-133`) is how an `FsError` becomes a rejection, recorded as an invariant below.

## Selection paths

```mermaid
flowchart TD
  E1([waterfall fs/write-intent: writeText, move destination]) --> P1{"prior?.kind === 'present'<br/>vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:68"}
  P1 -- "yes" --> B01["B01 replaceIfVersion at observed version"]
  P1 -- "no" --> B02["B02 createIfAbsent (default)"]
  E2([waterfall fs/edit-intent: editText, apply_patch, move source]) --> P2{"!owner || prior === undefined<br/>vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:90"}
  P2 -- "yes" --> B03["B03 edit FS_NOT_OBSERVED"]
  P2 -- "no" --> P3{"prior.kind === 'absent'<br/>vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:93"}
  P3 -- "yes" --> B04["B04 edit FS_NOT_FOUND"]
  P3 -- "no" --> B05["B05 edit at observed version (default)"]
  E3([waterfall fs/delete-intent: deleteFile]) --> P4{"requirePresent(..., 'delete'): !owner || prior === undefined<br/>vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:90"}
  P4 -- "yes" --> B06["B06 delete FS_NOT_OBSERVED"]
  P4 -- "no" --> P5{"prior.kind === 'absent'<br/>vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:93"}
  P5 -- "yes" --> B07["B07 delete FS_NOT_FOUND"]
  P5 -- "no" --> B08["B08 delete at observed version (default)"]
  E4([emit fs/observed after a read]) --> P6{"if (owner) this.set(owner, target.targetKey, observation)<br/>vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:102"}
  P6 -- "owner = agent.session" --> B09["B09 observation recorded"]
  P6 -- "no owner" --> B10["B10 observation dropped"]
  E5([dispose the plugin fiber]) --> B11["B11 state cleared, listeners removed"]
```

## Invariants and traps

- The intent listeners never call `next()`: the `fs/*` slot is single-decider and first-wins by registration order,
  so a policy registered after this one is dead code, and a policy that must run first must register before it —
  enforced at `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:128`, `:131`, `:133`.
- Observed state is keyed by owner *object identity* (`agent.session`) and then `targetKey`; two sessions sharing a
  path never share authority, and the weak owner key lets a collected session free its record — enforced at
  `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:28`, `:40`.
- `fs/observed` must stay synchronous and non-throwing: `emit` does not await promises and the mutation has already
  committed — enforced at `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:135-140`; the event's
  own contract at `vendor/dsh-harness/packages/fs/fs/src/index.ts:85-87`.
- The three intent listeners wrap their decision in `Promise.resolve().then`, so an `FsError` rejects the waterfall
  promise instead of escaping synchronously through the dispatch — enforced at
  `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:128`, `:131`, `:133`.
- Disposal drops every observation (`gate.clear()`) and removes all four listeners, so a reloaded plugin starts
  clean and a disposed one falls through to `next()` — enforced at
  `vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:118-123`.
- No persistence and no service: the state is in-process only, so a resumed session must re-read every target —
  not enforced (`vendor/dsh-harness/packages/fs/fs-observation-policy/src/index.ts:28`).
- Authorization is version freshness, not view completeness: any windowed read authorizes a full-file overwrite of
  an unchanged file — not enforced (`vendor/dsh-harness/packages/fs/fs-observation-policy/README.md:131`).
- The shipped base profile mounts this plugin with `disabled: true`, so out of the box the bare provider stays
  unguarded — `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:294`.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/fs/fs-observation-policy/tests/policy.spec.ts
pnpm run typecheck
```

The spec needs no filesystem provider: it drives the waterfalls with `ctx.waterfall(...)` over a bare default thunk
(`vendor/dsh-harness/packages/fs/fs-observation-policy/tests/policy.spec.ts:18`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/fs/fs-observation-policy`
<!-- study:end -->
