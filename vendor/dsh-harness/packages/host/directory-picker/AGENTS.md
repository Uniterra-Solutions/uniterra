# @deepseek-ai/dsh-host-directory-picker

<!-- study:begin -->
## Scope

This directory is the Service Definition of the `ctx.directoryPicker` capability seam: it decides what an operator's directory pick looks like to every consumer — a `native` interaction (one OS chooser, resolves a path or `null`) or a `browse` interaction (list one level, create one child) — and it owns the closed `DirectoryPickerError` vocabulary that browse failures travel in. Backends register themselves as the service; consumers switch on `capability().kind`. It implements no picking, no listing and no filesystem access: those live in the sibling backend packages, so a composition without a backend has no picker at all.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| abstract service `DirectoryPicker` | subclass it and `ctx.plugin(Subclass)`; the subclass registers as `ctx.directoryPicker` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:103` |
| `capability()` | `ctx.directoryPicker.capability()` returns the discriminated capability consumers switch on | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:112` |
| `DirectoryPickerError` | `new DirectoryPickerError(code, path, message)`, thrown by browse primitives, caught by consumers | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:84` |
| types subpath `./types` | `import type { DirectoryListing } from '@deepseek-ai/dsh-host-directory-picker/types'` | `vendor/dsh-harness/packages/host/directory-picker/src/types.ts:21` |
| default export | `import DirectoryPicker from '@deepseek-ai/dsh-host-directory-picker'` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:115` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | native capability | the consumer presents an OS chooser; `pick(signal)` resolves the chosen absolute path or `null` on operator cancel | `kind: 'native'` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:21` | a desktop host composes `@deepseek-ai/dsh-host-directory-picker-native` | cross: the `null`-on-cancel arm belongs to `host/directory-picker-native`; the wire verb `pick` requires this exact `kind` (`packages/api/workspace-controller/src/directory-picker.ts:56`) |
| `B02` | browse capability | the consumer presents an in-app browser and can call `list(path?, signal?)` and `createDirectory(path, name)`; `path` absent lists the home directory | `kind: 'browse'` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:36` | a remote client composes `@deepseek-ai/dsh-host-directory-picker-browse` and the GUI calls `list(undefined)` for the first level | cross: `list`/`createDirectory` wire verbs require this `kind` (`packages/api/workspace-controller/src/directory-picker.ts:73`, `:97`) |
| `B03` | unknown capability kind (default) | the picking affordance is hidden rather than the flow failing; on the wire a verb needing an absent kind is refused with `directory-picker/unavailable` carrying the served `capability` | `DirectoryPickerCapabilities[keyof DirectoryPickerCapabilities]` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:72` | a third-party backend declaration-merges `{ kind: 'remote' }`; a consumer switch written against two kinds has no arm for it | default: documented at `src/index.ts:9-10` ("hide the picking affordance rather than fail"); the refusal guard is owned by `packages/api/workspace-controller/src/directory-picker.ts:111` |
| `B04` | target unreadable | `list`/`createDirectory` reject; the consumer maps `code` to `directory-picker/unreadable` with the subject `path`, and a relative path is such a failure rather than being rebased under the host cwd | `'directory-unreadable'` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:75` | `list('relative/dir')`, or a directory the host account cannot open | cross: thrown by `host/directory-picker-browse` (`vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:223`, `:280`); projection at `packages/api/workspace-controller/src/directory-picker.ts:128` |
| `B05` | child already exists | `createDirectory` rejects; the consumer maps `code` to `directory-picker/exists` and can report "already exists" with the subject path | `'directory-exists'` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:75` | `createDirectory('/home/u', 'notes')` when `/home/u/notes` exists | cross: thrown at `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:319`; projection at `packages/api/workspace-controller/src/directory-picker.ts:129` |
| `B06` | creation failed | `createDirectory` rejects; the consumer maps `code` to `directory-picker/create-failed`, which is either an unqualified parent or any other filesystem error | `'directory-create-failed'` | `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:75` | `createDirectory('tmp', 'x')`, or an `EACCES` on the parent | cross: thrown at `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:303`, `:309`, `:321`; projection at `packages/api/workspace-controller/src/directory-picker.ts:130` |
| `B07` | duplicate registration | the second backend fails to load with `service "directoryPicker" has been registered at <…>`; the first implementation stays served | `if (this.store[key]) {` | `vendor/dsh-harness/vendor/cordis/src/reflect.ts:303` | a `cordis.yml` composing both `directory-picker-native` and `directory-picker-browse` | throw at `reflect.ts:304`; local call site: `super(ctx, 'directoryPicker')` at `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:105`; documented at `src/index.ts:98-100`; regression test `tests/seam.spec.ts:17` |
| `B08` | truncated level | the returned `DirectoryListing` carries `truncated: true`, and `entries` is only the name-sorted head, so the client must render a "more children exist" state instead of an empty or complete list | `if (boundedInsert(window, candidate, keep)) evicted = true` | `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:261` | a directory with more child directories than the backend bound (default 1000) | the field is this seam's contract (`src/types.ts:38`); bound config `maxEntries` default `1000` at `vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:196` |

Excluded, because nothing a caller observes changes: `DirectoryPickerError`'s constructor body (`src/index.ts:84-87`) only stamps `name` (the delivered `code`/`path` arms are rows `B04`-`B06`); the Context declaration merge (`src/index.ts:90-94`) is compile-time; and the capability object identity (a backend returning a cached object) is a stability promise, not a branch.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.directoryPicker.capability()<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:112"])
  E2(["ctx.plugin(Subclass)<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:105"])
  E3(["list(path?) / createDirectory(path, name) rejects<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:49"])
  E4(["DirectoryListing returned by list()<br/>vendor/dsh-harness/packages/host/directory-picker/src/types.ts:21"])

  E1 --> P1{"kind: 'native'<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:21"}
  P1 -- "this kind" --> B01["B01 native capability"]
  P1 -- "other kind" --> P2{"kind: 'browse'<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:36"}
  P2 -- "this kind" --> B02["B02 browse capability"]
  P2 -- "neither: merged kind" --> B03["B03 unknown capability kind (default)"]

  E2 --> P3{"if (this.store[key]) {<br/>vendor/dsh-harness/vendor/cordis/src/reflect.ts:303"}
  P3 -- "yes: name taken" --> B07["B07 duplicate registration"]
  P3 -- "no: free name" --> D1["service registered as ctx.directoryPicker<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:105"]

  E3 --> P4{"'directory-unreadable' | 'directory-exists' | 'directory-create-failed'<br/>vendor/dsh-harness/packages/host/directory-picker/src/index.ts:75"}
  P4 -- "directory-unreadable" --> B04["B04 target unreadable"]
  P4 -- "directory-exists" --> B05["B05 child already exists"]
  P4 -- "directory-create-failed" --> B06["B06 creation failed"]
  P4 -- "not a DirectoryPickerError" --> D2["consumer's instanceof misses; mapped to a generic failure<br/>vendor/dsh-harness/packages/api/workspace-controller/src/directory-picker.ts:148"]

  E4 --> P5{"if (boundedInsert(window, candidate, keep)) evicted = true<br/>vendor/dsh-harness/packages/host/directory-picker-browse/src/index.ts:261"}
  P5 -- "yes" --> B08["B08 truncated level"]
  P5 -- "no: complete level" --> D3["truncated: false, every child listed<br/>vendor/dsh-harness/packages/host/directory-picker/src/types.ts:38"]
```

## Invariants and traps

- The capability object must be stable for the service lifetime because consumers may capture it across calls; a backend returning a fresh object per `capability()` silently breaks those captures — documented, not enforced beyond the prompt is abstract (`vendor/dsh-harness/packages/host/directory-picker/src/index.ts:100-101`, `:112`).
- `DirectoryPickerCapabilities` is merge-extensible, so `DirectoryPickerCapability` is not a closed two-arm union; a consumer `switch` must fall through a documented default and must not `assertNever` on it — enforced only by the map type at `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:66-72`.
- A declaration-merged entry's `kind` literal must equal its map key; nothing checks that at runtime, so a mismatch makes `capability().kind` unreachable through the keyed map — `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:63-64`, not enforced.
- One implementation per context is enforced by Cordis' service store, not by this package: the second registration throws and the first keeps serving (`vendor/dsh-harness/vendor/cordis/src/reflect.ts:303`).
- The service name is baked into `super(ctx, 'directoryPicker')` at construction, so every subclass without its own constructor name override registers the same name; the Context augmentation that types `ctx.directoryPicker` must stay in sync with that literal — `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:92`, `:105`.
- `src/types.ts` is types only and must not reach a Host-only symbol, or the Client compilation face stops matching the Host-emitted signatures — `vendor/dsh-harness/packages/host/directory-picker/src/types.ts:3-6`.
- Browse primitives abort semantics are contract, not local code: `list` must stop a stalled scan on abort and reject with the abort reason, and `pick`'s abort terminates the chooser — `vendor/dsh-harness/packages/host/directory-picker/src/index.ts:24`, `:40-42`.
- A `DirectoryListing` crumb's `hidden` is always `false` and its root carries the full absolute path as `name`; clients render crumbs verbatim, so dropping either property would make a breadcrumb unrenderable — `vendor/dsh-harness/packages/host/directory-picker/src/types.ts:13`, `:28`.

## Verify

```
pnpm exec vitest run packages/host/directory-picker
pnpm exec tsc -b packages/host/directory-picker/tsconfig.json
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` holds the seam's own registration spec; the backends that implement `native` and `browse` are sibling package roots (`packages/host/directory-picker-native`, `packages/host/directory-picker-browse`, `packages/host/directory-picker-auto`), each its own unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/host/directory-picker`
<!-- study:end -->
