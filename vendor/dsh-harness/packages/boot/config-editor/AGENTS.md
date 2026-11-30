# @deepseek-ai/dsh-config-editor

<!-- study:begin -->
## Scope

This package is the persistence seam for plugin configuration: the `configEditor` service lists the profile-owned entries a settings surface may address (`entries()`), reports each one's inherited and profile-owned values (`configuration()`), and writes a complete raw config back into the active profile's patch YAML in `edit()`, then asks the Loader to reconcile it. Only the profile patch named by `profileContext.patchPath` is ever written; bundle layers, the home patch and command-line overlays are read for precedence and never edited. The unit owns no configuration fields of its own and exports no plugin function.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `configEditor` (default export `ConfigEditor`) | a cordis.yml row `- id: config-editor` / `name: '@deepseek-ai/dsh-config-editor'`, inside a profile app that provides `loader` and `profileContext` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:26` (class), `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:27` (`inject`), `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:156` (default export) |
| `entries()` | `ctx.configEditor.entries()` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:39` |
| `configuration()` | `ctx.configEditor.configuration()` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:49` |
| `edit(entry, change)` | `ctx.configEditor.edit(entry, (raw, inherited) => next)` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:87` |
| `documentPath` | `ctx.configEditor.documentPath` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:34` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | entry listed | the entry appears in `entries()`, so a settings surface can address it by id and `edit()` accepts it | `entry.parent.tree.ctx.fiber.entry?.id === 'include'` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:40` | a plugin row under the profile's root `include` entry (created at `vendor/dsh-harness/packages/boot/app-boot/src/index.ts:795`) | cross: `@deepseek-ai/cordis-plugin-loader` owns the entry tree; a parent tree with no `fiber.entry` takes the `no` arm |
| `B02` | duplicate id omitted | neither entry carrying a repeated `id` is listed, so no patch row can be addressed for that id | `counts.get(entry.options.id) === 1` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:43` | two loader entries with id `first` (bundle insert plus profile insert) → both omitted | the count is per `entry.options.id` across the whole Loader |
| `B03` | entry outside the root Include omitted; empty list is the default | the entry never appears in `entries()`; when nothing passes, `entries()` returns `[]` and nothing is editable | `entry.parent.tree.ctx.fiber.entry?.id === 'include'` (`no` arm) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:40` | a host mounting the service without the profile's root `include` tree sees no editable entries | default path of `entries()` |
| `B04` | override present: inherited recomposed | `configuration()` returns `inherited` composed from the layers with only this entry's own profile `config` key removed, so a form shows the values beneath the override | `overridden.has(entry.options.id)` (`yes` arm); `overridden` is built by `patch.insert === undefined && Object.hasOwn(patch, 'config')` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:54` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:63` | bundle supplies `ordinary: 'fixed'`; profile row `{ id: 'first', config: { ordinary: 'fixed', count: 8 } }` → inherited `{ ordinary: 'fixed' }` | an own key overrides even when its value is `undefined` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:53`); `override` is the last profile row carrying `config` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:66-68`), whose layer order `@deepseek-ai/dsh-app-boot` owns |
| `B05` | no override: shared composition | `configuration()` returns `inherited` = first-wins composition of the profile layers plus the profile patch; `{}` when no layer configures the id | `overridden.has(entry.options.id)` (`no` arm) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:63` | a freshly installed `config-editor` has no `config:` row → `inherited: {}` | default path of `configuration()`; `?? {}` fallbacks at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:65` and `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:79`; composition itself is `@deepseek-ai/dsh-app-boot`'s `composeEntries` |
| `B06` | group rows expanded | entries declared inside a group row's `config` array are addressable ids and contribute their config to composition; without the recursion a child's inherited value is `{}` | `row.group && Array.isArray(row.config)` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:22` | `{ id: 'group', group: true, config: [{ id: 'nested', name: 'cordis:probe', config: { count: 4 } }] }` → `nested` appears in `configuration()` | also used by the effective-config check in `edit` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:137`); `group` is a `@deepseek-ai/cordis-plugin-loader` `EntryOptions` field |
| `B07` | inherited base keeps inserts and other entries | for an overriding entry only its own non-insert profile patch loses `config`; `insert` rows and other entries' overrides still shape the inherited base | `patch.id !== entry.options.id \|\| patch.insert !== undefined` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:74` | profile patch `{ insert: [{ id: 'inserted', config: { count: 3 } }] }` stays in `first`'s inherited base | one extra `composeEntries` call per overriding entry |
| `B08` | entry gone before the write | `edit` rejects with `Configuration entry is no longer available`; the patch file is untouched | `!this.entries().includes(entry) \|\| entry.fiber === undefined` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:94` | `entry.parent.remove('first')` after a form was read → the next edit rejects | also fires for an entry whose plugin never loaded (no `fiber`); the check is object identity, not id equality |
| `B09` | entry replaced during reconcile | `edit` rejects with `Configuration entry changed during reload`; the patch file is untouched | `!this.entries().includes(entry)` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:97` | an external bundle edit removes the entry while the file lock is held → the second check rejects | runs after `reconcileProfilePatches` re-reads the profile (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:96`) |
| `B10` | plugin no longer active | `edit` rejects with `Configuration plugin is no longer active`; the patch file is untouched | `fiber.state !== FiberState.ACTIVE` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:102` | an external row `- id: first` with `disabled: true` disables the entry and its fiber leaves `ACTIVE` | cross: `@deepseek-ai/cordis` owns `FiberState` |
| `B11` | candidate rejected by the plugin schema | `edit` rejects with the plugin's validation error before the document is read or written | `fiber.resolveConfig(next)` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:103`, documented `@throws {ValidationError}` at `vendor/dsh-harness/vendor/cordis/src/fiber.ts:674` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:103` | `change` returns `{ count: 'x' }` where the plugin's `Config` requires a number | cross: the plugin's own schema decides; `resolveConfig` validates without publishing |
| `B12` | missing patch file | the edit starts from the empty sequence `[]\n` and its write creates the patch file with mode `0o600` | `(error as NodeJS.ErrnoException).code !== 'ENOENT'` (`no` arm) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:107` | first edit in a profile whose patch file does not exist | `before = '[]\n'` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:108`; the flow continues to parsing |
| `B13` | unreadable patch file | `edit` rejects with the read error; the atomic write never runs | `(error as NodeJS.ErrnoException).code !== 'ENOENT'` (`yes` arm) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:107` | `EACCES` on the profile patch | covered by `packages/settings/settings/tests/editor-failures.spec.ts` |
| `B14` | malformed patch YAML | `edit` rejects with the YAML parse error; nothing is written | `document.errors[0] !== undefined` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:113` | patch file containing `- id: [` | |
| `B15` | patch root not a sequence | `edit` rejects with `Profile patch must be a YAML sequence`; nothing is written | `!isSeq(document.contents)` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:114` | patch file containing `{}` | |
| `B16` | reset to inherited | every matching row loses its `config` key, and a row left with only `id`/`name` is deleted from the document | `isDeepStrictEqual(next, inherited)` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:119` | settings reset on `{ id: first, name: cordis:probe, config: {…} }` leaves `{ id: first, name: cordis:probe }`; a bare `{ id, config }` row is removed (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:124`) | a value equal to the inherited base is never pinned |
| `B17` | append row | a new `{ id, name, config }` row is appended to the end of the document | `index < 0`, where `index` is the last item whose `id` matches, has no `insert`, and whose `name` matches or is absent (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:116-118`) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:126` | empty patch `[]` plus an edit of `default-model` → a `{ id: default-model, name: cordis:model, config: … }` row is appended | a same-id row with a different `name` does not match, so a second row is appended |
| `B18` | replace config in place | the matched row's `config` value is replaced; its other keys and the rest of the document survive | `else` of `B17` (`index >= 0`) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:127` | editing `count` on an existing `first` row keeps its `name` and sibling keys | |
| `B19` | `!!js` expressions preserved | a map node `{ __jsExpr: <string> }` is written back as a `!!js` tagged scalar; ordinary nodes are left as written | `node.items.length !== 1 \|\| typeof node.get('__jsExpr') !== 'string'` (`no` arm) | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:129` | `ordinary: !!js "'expression-value'"` survives an edit of `count` | the `yes` arm is the early `return`; the custom tag is registered at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:110-112` |
| `B20` | higher layer shadows the write | `edit` rejects with `Configuration for "<id>" is overridden by a home patch or command-line overlay`; the file is untouched | `!isDeepStrictEqual(effective?.config ?? {}, next)` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:138` | a home patch sets `default-model.model: home`; the profile edit asks for `profile` → rejected | cross: `@deepseek-ai/dsh-app-boot`'s `readProfilePatches` adds the home patch and `profileContext.overlays` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:78-79`) |
| `B21` | reconciliation fails after the write | the previous document is rewritten, the previous patches are reloaded, then the original error is rethrown | `catch (error)` around `reconcileProfilePatches(…)` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:143` | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:144` | the plugin's `apply` throws `activation refused` for the new config → the patch file is restored byte for byte | rollback writes `before` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:145`) then reloads `beforePatches` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:146`); a `writeFileAtomic` failure at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:141` propagates before this catch |
| `B22` | committed | the document is atomically replaced and the Loader is reconciled for the changed id only | none of `B08`–`B21` fires — the default path | `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:141` | editing `count` on an active entry updates that row's `config` and reloads the plugin without remounting | default path of `edit()`; the whole document is re-serialized in block style (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:115`) |

Excluded decision sites: `entries.some(entry => !overridden.has(entry.options.id))` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:56` — a composition short-circuit whose values are identical, because the composed map is only read for entries without an override, so only work differs; the `hmr === undefined` wrapper at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:152` — it selects serialization, not an outcome (same guards, same document bytes, same errors), and the nested-transaction rejection is `@deepseek-ai/dsh-hmr`'s (`vendor/dsh-harness/packages/boot/hmr/src/index.ts:268`); `documentPath` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:34` — a pure delegation to `profileContext.patchPath`; `entry.options.config ?? {}` at `vendor/dsh-harness/packages/boot/config-editor/src/index.ts:98` — the empty raw config handed to the caller's own `change` callback, whose return value is what the edit persists.

## Selection paths

Read path: `entries()` and `configuration()` share one predicate chain because `configuration()` iterates `entries()`. `B01` is a row-bearing state the flow continues past, so the inheritance predicates stay reachable.

```mermaid
flowchart TD
  E1(["ctx.configEditor.entries()"])
  E2(["ctx.configEditor.configuration()"])
  P1{"entry.parent.tree.ctx.fiber.entry?.id === 'include'<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:40"}
  P2{"counts.get(entry.options.id) === 1<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:43"}
  P3{"row.group && Array.isArray(row.config)<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:22"}
  P4{"overridden.has(entry.options.id)<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:63"}
  P5{"patch.id !== entry.options.id &#124;&#124; patch.insert !== undefined<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:74"}
  B01["B01 entry listed"]
  B02["B02 omitted: duplicate id"]
  B03["B03 omitted: not under the root Include, empty list when none pass"]
  B04["B04 inherited recomposed without this entry's own config"]
  B05["B05 inherited from the shared composition"]
  B06["B06 group child rows enumerated"]
  B07["B07 insert and other-entry patches keep config in the inherited base"]
  E1 --> P1
  E2 --> P1
  P1 -- "yes" --> P2
  P1 -- "no" --> B03
  P2 -- "yes" --> B01
  P2 -- "no" --> B02
  B01 -- "then, per listed entry" --> P3
  P3 -- "yes" --> B06
  P3 -- "no" --> P4
  P4 -- "yes" --> P5
  P4 -- "no" --> B05
  P5 -- "yes: another entry or an insert keeps its config" --> B07
  P5 -- "no: this entry's own patch is stripped" --> B04
```

Edit admission and document shaping. `B12` is a row-bearing state (the edit continues with `[]`), so the parse and row-selection predicates stay reachable.

```mermaid
flowchart TD
  E3(["ctx.configEditor.edit(entry, change)"])
  P6{"!this.entries().includes(entry) &#124;&#124; entry.fiber === undefined<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:94"}
  P7{"!this.entries().includes(entry)<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:97"}
  P8{"fiber.state !== FiberState.ACTIVE<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:102"}
  P9{"fiber.resolveConfig(next) raises ValidationError<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:103"}
  P10{"(error as NodeJS.ErrnoException).code !== 'ENOENT'<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:107"}
  P11{"document.errors[0] !== undefined<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:113"}
  P12{"!isSeq(document.contents)<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:114"}
  P13{"isDeepStrictEqual(next, inherited)<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:119"}
  P14{"index &lt; 0<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:126"}
  B08["B08 reject: entry no longer available"]
  B09["B09 reject: entry changed during reload"]
  B10["B10 reject: plugin no longer active"]
  B11["B11 reject: candidate fails the plugin schema"]
  B12["B12 missing patch file: start from []"]
  B13["B13 reject: patch file unreadable"]
  B14["B14 reject: malformed patch YAML"]
  B15["B15 reject: patch root is not a sequence"]
  B16["B16 reset to inherited: config keys removed, empty rows deleted"]
  B17["B17 append a new profile row"]
  B18["B18 replace the matched row's config"]
  E3 --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 -- "yes" --> B10
  P8 -- "no" --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "yes: other read error" --> B13
  P10 -- "no: ENOENT" --> B12
  P10 -- "read succeeded" --> P11
  B12 -- "parse the empty sequence" --> P11
  P11 -- "yes" --> B14
  P11 -- "no" --> P12
  P12 -- "yes" --> B15
  P12 -- "no" --> P13
  P13 -- "yes" --> B16
  P13 -- "no" --> P14
  P14 -- "yes" --> B17
  P14 -- "no" --> B18
```

Commit phase of the same `edit()` call: the candidate document is built, `visit()` rewrites `__jsExpr` nodes, the effective config is checked, then the atomic write and the Loader reconciliation decide between commit, rejection and rollback. `B19` applies per node, so it is a row-bearing state the flow continues past, not an exit.

```mermaid
flowchart TD
  E4(["edit(): candidate document built"])
  P15{"node.items.length !== 1 &#124;&#124; typeof node.get('__jsExpr') !== 'string'<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:129"}
  P16{"!isDeepStrictEqual(effective?.config ?? {}, next)<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:138"}
  P17{"reconcileProfilePatches raises, catch at :144<br/>vendor/dsh-harness/packages/boot/config-editor/src/index.ts:143"}
  B19["B19 __jsExpr map rewritten as a !!js scalar"]
  B20["B20 reject: overridden by a home patch or command-line overlay"]
  B21["B21 rollback: previous document and patches restored, error rethrown"]
  B22["B22 committed: document atomically replaced, Loader reconciled"]
  E4 --> P15
  P15 -- "yes: ordinary node kept as written" --> P16
  P15 -- "no: single-key __jsExpr map" --> B19
  B19 -- "remaining nodes" --> P16
  P16 -- "yes" --> B20
  P16 -- "no" --> P17
  P17 -- "yes" --> B21
  P17 -- "no" --> B22
```

## Invariants and traps

- Every edit holds the profile manifest lock for the whole read-reconcile-write (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:93`), so two edits to different entries serialize on `package.json`, not on the patch file.
- `fiber.resolveConfig(next)` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:103`) validates without publishing (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:676`), which is why a rejection at any later line needs no config rollback — only `B21` restores state, and only the file.
- The precedence check recomposes `patches` through `readProfilePatches` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:136`), which re-adds the home patch and `profileContext.overlays` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:78-79`); dropping that call would make `B20` silently unreachable and let the write be lost.
- The reset comparison is against the recomposed inherited base (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:99` and `:119`), not the current raw config: writing a value equal to the base deletes the key instead of pinning it.
- Row identity for an in-place update is `id`, absence of `insert`, and `name` equal or absent (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:116-118`); a row with a different `name` is not updated, so the document can hold two rows for one id and `configuration()` reads the last (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:66`).
- Every write uses mode `0o600` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:141`, rollback at `:145`): rewriting an existing world-readable patch narrows it.
- `document.contents.flow = false` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:115`) re-serializes the entire patch file in block style; comments and `!!js` tags survive, flow-style formatting does not.
- The `customTags` + `visit` pair (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:110-133`) round-trips `!!js`, but a plain single-key map `{ __jsExpr: "…" }` in a patch is reinterpreted as an expression (`B19`) — user data of that shape cannot be persisted.
- `current`, `inherited` and `override` are `structuredClone`d (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:65-68`, `:98`), so mutating a returned `inherited` must not change Loader state; `configuration()` reads the files on every call and caches nothing.
- `edit()` accepts only the exact `Entry` object returned by `entries()` (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:94`); passing a re-resolved entry with the same id but a new object takes `B08`.
- `B03` means an app that mounts the service outside the profile's root `include` tree gets an empty editable set; nothing rejects the mount, the filter simply returns nothing — not enforced.

## Verify

Run from `vendor/dsh-harness`:

```
pnpm exec vitest run packages/settings/settings/tests/configuration.spec.ts packages/settings/settings/tests/configuration-inheritance.spec.ts packages/settings/settings/tests/editor-failures.spec.ts
pnpm run typecheck
```

This package has no `tests/` directory of its own: those suites mount the service inside a real profile fixture and are the only place `edit()`, `entries()` and `configuration()` are exercised.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/` contains only `index.ts`.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/config-editor`
<!-- study:end -->
