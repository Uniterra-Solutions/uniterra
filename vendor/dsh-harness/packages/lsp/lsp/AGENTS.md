# @deepseek-ai/dsh-lsp

<!-- study:begin -->
## Scope

This package *is* the `ctx.lsp` service: a language-server provider registry plus per-query selection. A backend registers one branded id and an exclusive set of file extensions; a caller submits a normalized `{ operation, filePath, position, workspaceRoot }` request and gets either the one provider that owns that file's final extension (its normalized `locations`/`hover` result, with the mapped `languageId` injected and the abort signal forwarded) or a machine-routed `LspError` code. Nothing else is observable: no process, document, diagnostics, or JSON-RPC surface exists here, and this package alone provides no navigation until a provider and the `dsh-tool-lsp` consumer are mounted.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service method `registerProvider` | `ctx.lsp.registerProvider({ id: LspProviderId('ts'), extensionToLanguage: { '.ts': 'typescript' }, query })` → disposer | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:101` |
| service method `query` | `ctx.lsp.query({ operation: 'goToDefinition', filePath: 'a.ts', position: { line: 0, character: 0 }, workspaceRoot: '/ws' }, signal)` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:154` |
| exported fn `finalExtension` | `finalExtension('src/Foo.TS')` → `'.ts'` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:71` |

`LspError` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:51`) is exported and callers route on its `code`, but it makes no decision: it forwards `message`/`code`/`options` to `HarnessError` and sets `name`, so it earns no row. `LspProviderId()` (`vendor/dsh-harness/packages/lsp/lsp/src/brand.ts:19`) makes no decision either — it brands without validating; the empty-id check lives in `registerProvider`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty provider id | `registerProvider` throws `LspError` `LSP_INVALID_PROVIDER`; nothing is reserved | `if (id.trim() === '')` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:105` | `id: LspProviderId('  ')` with `{ '.ts': 'typescript' }` | whitespace-only ids are rejected, and the brand factory does not reject them |
| `B02` | provider id already reserved | throws `LSP_CONFLICT`; the earlier provider keeps its routes | `if (this.providerIds.has(id))` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:108` | register `'ts'` twice, second with `{ '.tsx': 'typescriptreact' }` | checked before any extension work, so a duplicate id never leaks routes |
| `B03` | no extension mappings | throws `LSP_INVALID_PROVIDER` | `if (entries.length === 0)` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:113` | `extensionToLanguage: {}` | a provider cannot register as id-only |
| `B04` | malformed extension key | throws `LSP_INVALID_PROVIDER`; the *raw* key appears in `message` | `if (!EXTENSION_PATTERN.test(ext))` + pattern `/^\.[^./\\]+$/` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:81`) | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:122` | `{ '.tar.gz': 'archive' }` — compound extensions are rejected | cross: the key is normalized first by `normalizeExtension` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:164`) |
| `B05` | empty language id | throws `LSP_INVALID_PROVIDER` naming the normalized extension | `if (languageId.trim() === '')` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:125` | `{ '.ts': '  ' }` | a route always has a usable `languageId` |
| `B06` | extension mapped twice by one provider | throws `LSP_INVALID_PROVIDER` | `if (pending.has(ext))` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:128` | `{ '.ts': 'typescript', TS: 'ts2' }` — case folding collides | cross: the collision is created by `normalizeExtension` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:164`); checked before `B07` |
| `B07` | extension owned by another provider | throws `LSP_CONFLICT`; the whole registration publishes nothing, including its non-conflicting extensions | `if (this.routes.has(ext))` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:134` | `'ts'` owns `.ts`; `'py-ts'` claims `{ '.py': 'python', '.ts': 'x' }` → `.py` stays unowned | atomic: the conflict scan runs over every pending key before commit |
| `B08` | registration committed | the id and every normalized extension become routable; a synchronous disposer is returned | `this.providerIds.add(id)` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:142` | register `{ '.ts': 'typescript' }`, then `query('a.ts')` reaches the provider | default path of `registerProvider`: every guard above passed; commit and disposer are one `ctx.effect` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:141`) |
| `B09` | registration released | every extension route and the id are cleared; later queries throw `LSP_UNAVAILABLE`, and the id is registrable again | `this.routes.delete(ext)` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:146` | register `{ '.ts': 'typescript', '.tsx': 'typescriptreact' }`, call the disposer, `query('a.ts')` → `LSP_UNAVAILABLE` | state machine: fires on the returned disposer or on disposal of the registering fiber (`vendor/dsh-harness/packages/lsp/lsp/tests/lsp.spec.ts:170`) |
| `B10` | provider selected | that provider's `query` runs with the caller's request plus the mapped `languageId`; the abort signal is forwarded by identity; the result is returned verbatim | `const route = this.routes.get(finalExtension(request.filePath))` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:155` | `.ts` mapped to `'typescript'` → `provider.seen[0].languageId === 'typescript'` | selection reads the route table only, never registration order |
| `B11` | no provider for the file | throws `LspError` `LSP_UNAVAILABLE`; no provider is called | `if (route === undefined)` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:156` | only `.ts` registered; `query('a.py')` | default path of `query` |
| `B12` | extensionless name | returns `''`, which no route can match, so a query on that file takes `B11` | `if (dot <= 0) return ''` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:76` | `finalExtension('.bashrc')` → `''`; `finalExtension('Makefile')` → `''` | default path of `finalExtension`; no registration can claim `''` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:81`) |
| `B13` | only the last dot segment survives | the returned key starts at the final dot, so compound names lose their leading part | `const dot = base.lastIndexOf('.')` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:74` | `finalExtension('a/b/foo.d.ts')` → `'.ts'` | makes `.d.ts` indistinguishable from `.ts` for routing |
| `B14` | separator-agnostic base | a Windows-style path yields the same key as the POSIX form of the same name | `const base = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:73` | `finalExtension('C:\proj\Main.CS')` → `'.cs'` | both `/` and `\` are separators (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:72`) \|
| `B15` | lowercased key | an uppercase extension routes to the lowercase registration | `return base.slice(dot).toLowerCase()` | `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:77` | `finalExtension('src/Foo.TS')` → `'.ts'` | pairs with `normalizeExtension` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:164`); the two case foldings must stay equal |

Excluded, because unobservable: `LspError`'s constructor (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:57`) only forwards to `HarnessError` and renames; the `providerIds` set is read solely by `B02` and is not itself a caller-visible outcome; the per-extension loop iterations in `B04`–`B06` change only which extension name appears in the thrown `message`, not which error code the caller routes on.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.lsp.registerProvider(provider)"])
  E2(["ctx.lsp.query(request, signal)"])
  E3(["finalExtension(filePath)"])
  P1{"if (id.trim() === '')<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:105"}
  P2{"if (this.providerIds.has(id))<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:108"}
  P3{"if (entries.length === 0)<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:113"}
  P4{"if (!EXTENSION_PATTERN.test(ext))<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:122"}
  P5{"if (languageId.trim() === '')<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:125"}
  P6{"if (pending.has(ext))<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:128"}
  P7{"if (this.routes.has(ext))<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:134"}
  P8{"this.providerIds.add(id)<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:142"}
  P9{"this.routes.delete(ext)<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:146"}
  B01["B01 empty provider id"]
  B02["B02 duplicate provider id"]
  B03["B03 no extension mappings"]
  B04["B04 malformed extension key"]
  B05["B05 empty language id"]
  B06["B06 extension mapped twice"]
  B07["B07 extension owned elsewhere"]
  B08["B08 registration committed"]
  B09["B09 registration released"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 --> B08
  P8 -- "disposer()" --> P9
  P9 -- "sweep" --> B09

  Q1{"const route = this.routes.get(finalExtension(request.filePath))<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:155"}
  Q2{"if (route === undefined)<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:156"}
  B10["B10 provider selected"]
  B11["B11 no provider for the file"]
  E2 --> Q1
  Q1 -- "hit" --> B10
  Q1 -- "miss" --> Q2
  Q2 -- "yes" --> B11

  F1{"const base = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:73"}
  F2{"const dot = base.lastIndexOf('.')<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:74"}
  F3{"if (dot <= 0) return ''<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:76"}
  F4{"return base.slice(dot).toLowerCase()<br/>vendor/dsh-harness/packages/lsp/lsp/src/index.ts:77"}
  B12["B12 extensionless name"]
  B13["B13 last dot segment"]
  B14["B14 separator-agnostic base"]
  B15["B15 lowercased key"]
  E3 --> F1
  F1 -- "either separator" --> B14
  F1 --> F2
  F2 -- "multi-dot name" --> B13
  F2 --> F3
  F3 -- "yes" --> B12
  F3 -- "no" --> F4
  F4 --> B15
```

## Invariants and traps

- **Validation precedes every mutation.** No throw path has touched `providerIds` or `routes`; publication happens only inside the `ctx.effect` body after all seven guards — enforced at `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:141`.
- **A registration is one reservation.** Disposal clears the id (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:145`) *and* every extension of that provider (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:146`) in one disposer, so a later query for any of them is `LSP_UNAVAILABLE` and the id is free again.
- **The disposer cannot be awaited.** `registerProvider` returns `() => void dispose()` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:151`); the effect's `Promise<void>` is discarded, so callers must not treat teardown as asynchronous — there is no completion signal.
- **Registration keys and query keys are normalized by two different functions** (`normalizeExtension` at `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:164`, `finalExtension` at `vendor/dsh-harness/packages/lsp/lsp/src/index.ts:71`). Both lowercase and both use the leading dot; any asymmetry silently makes a registration unreachable — not enforced by a shared helper.
- **`''` is unmatchable.** `finalExtension` returns it for dotfiles and extensionless names (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:76`), and `EXTENSION_PATTERN` refuses to register a key without a dot and a character (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:81`), so such files always take `B11`.
- **`languageId` never participates in selection**; it is injected into the provider request after the route is chosen (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:159`) and documented on `LspProviderQuery` (`vendor/dsh-harness/packages/lsp/lsp/src/types.ts:54`).
- **The result is opaque to the seam.** `LspQueryResult` is a closed two-arm union (`vendor/dsh-harness/packages/lsp/lsp/src/types.ts:85`), but `query` returns the provider's value verbatim without inspecting `kind`, `locations`, or `resolvedWorkspaceUri` — consumers must relativize with `resolvedWorkspaceUri`, never by parsing `workspaceRoot`.
- **The operation union is compile-time only.** `query` does not validate `request.operation` (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:159`); an untyped caller's `'rename'` reaches the provider unchanged — not enforced.
- **Exclusive extension ownership makes selection order-independent** because a second claim throws at registration (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:134`) rather than shadowing the first route.
- **The branded id carries no validation.** `LspProviderId()` returns the string unchanged (`vendor/dsh-harness/packages/lsp/lsp/src/brand.ts:19`); only `registerProvider` rejects an empty id (`vendor/dsh-harness/packages/lsp/lsp/src/index.ts:105`).

## Verify

```
pnpm vitest run packages/lsp/lsp/tests/lsp.spec.ts
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `locale/*.json` and `README.i18n.yaml` are exported dictionaries with no decisions; `src/types.ts` is types only.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/lsp/lsp`
<!-- study:end -->
