# lsp-stdio

<!-- study:begin -->
## Scope

The generic stdio backend for the `ctx.lsp` capability seam: a deployment's `servers` table becomes a set of registered LSP providers, each of which lazily single-flights one language-server process per canonical workspace, reads the queried file through `ctx.fs` immediately before each query, runs one transient `didOpen` → `textDocument/*` → `didClose` cycle, and normalizes the server's reply into the seam's closed `LspQueryResult` union. Callers get navigation locations or hover text, or a coded `LspError` that says which precondition (filesystem, capability, encoding, protocol, transport) failed; they never see a pool, a queue, or a JSON-RPC frame. The package does not install, catalog, or sandbox servers.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `@deepseek-ai/dsh-lsp-stdio` | loader mounts the plugin with `config.servers`; calls `apply(ctx, config)` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:154` |
| `LspProvider.query` (registered into `ctx.lsp`) | `ctx.lsp.query({ operation, filePath, workspaceRoot, position })`; the seam selects the provider and derives `languageId` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:288` |
| Host helpers (named exports) | `canonicalizeWorkspace(fs, root)` / `readHostSource(fs, filePath, workspace, maxBytes)` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:36`, `vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:82` |
| Protocol helpers (named exports) | `new MessageDecoder(n).push(chunk)`, `normalizeLocations`, `normalizeHover`, `supportsOperation`, `supportsTransientOpen`, `negotiatePositionEncoding` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/framing.ts:50`, `vendor/dsh-harness/packages/lsp/lsp-stdio/src/translate.ts:167` |
| Classes | `new LspInstance(spec, spawner)` / `new LspConnection(spec, spawner, onRequest)` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:46`, `vendor/dsh-harness/packages/lsp/lsp-stdio/src/connection.ts:75` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty servers table | plugin load throws; no provider is ever registered | `entries.length === 0` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:156` | `servers: {}` in `cordis.yml` | the plugin's only load-time refusal on the table itself |
| `B02` | invalid numeric bound | plugin load throws, naming `servers.<id>.<field>`; nothing partially registers | `!Number.isInteger(value) \|\| value < 1 \|\| value > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:232` | `maxDocumentBytes: 0`, or `killGraceMs: 1.5` | byte caps use a second guard, `!Number.isInteger(value) \|\| value < 1` at `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:239`; empty ids throw at `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:171` |
| `B03` | valid table registers providers | one provider per `servers` entry, each reserving its id and every `extensionToLanguage` key on `ctx.lsp` | absence of `B01`/`B02` (every executable resolved first) | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:199` | `servers: { typescript: { command: typescript-language-server, args: ['--stdio'], extensionToLanguage: { '.ts': typescript } } }` | default for entry point 1; a rejected lookup in the `Promise.all` at `...:189` aborts setup and publishes none |
| `B04` | workspace missing | query fails `FsError` `FS_NOT_FOUND`; no process is spawned | `info === undefined` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:55` | `workspaceRoot: '/does/not/exist'` | resolution failures keep their own `FsError` code, `...:47` |
| `B05` | workspace not a directory | query fails `FsError` `FS_NOT_DIRECTORY` | `info.type !== 'directory'` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:58` | `workspaceRoot: '/repo/README.md'` | |
| `B06` | source outside workspace | query fails `LspError` `LSP_FILE_OUTSIDE_WORKSPACE`; the file is not opened by the server | `!fs.contains(workspace.target, target)` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:101` | `filePath: '../sibling/x.ts'` | result *locations* may point outside; only *sources* are contained |
| `B07` | source over the document cap | query fails `FsError` `FS_TOO_LARGE` after reading one chunk past the cap | `bytes > maxDocumentBytes` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:120` | a 5 MB `.ts` file with default cap 4,000,000 | cap default `4000000` (`.../src/index.ts:52`); the read loop breaks at `.../src/host.ts:113` |
| `B08` | caller already cancelled | query rejects with the signal's classified abort reason; no workspace read, no spawn, no queue entry | `signal?.aborted` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:278` | tool call aborted before `ctx.lsp.query` is dispatched | the same guard runs after every await, `.../src/index.ts:301`, `...:304`, `...:310`, `...:336` |
| `B09` | operation not served | query fails `LspError` `LSP_UNSUPPORTED_OPERATION` (message names the operation) | `!supportsOperation(capabilities, request.operation)` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:145` | a server advertising only `hoverProvider`, queried for `goToDefinition` | a missing transient open raises the same code from `!supportsTransientOpen(capabilities.textDocumentSync)` at `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:148` |
| `B10` | non-UTF-16 position encoding | handshake rejects with `LspError` `LSP_UNSUPPORTED_ENCODING`, and the instance is torn down so later queries respawn | `encoding === undefined \|\| encoding === 'utf-16'` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/translate.ts:98` | server answers `initialize` with `positionEncoding: 'utf-8'` | the throw is at `.../src/translate.ts:99`; failure arrives on every query for that workspace only if the handshake failure is not torn down (`.../src/instance.ts:139-144`) |
| `B11` | hover result kind | query resolves `{ kind: 'hover', hover }` where `hover` is normalized text or `null` | `operation === 'hover'` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:238` | `operation: 'hover'` on a server with `hoverProvider` | normalized by `normalizeHover`; `null` payload → `null` (`.../src/translate.ts:206`) |
| `B12` | navigation with no match | query resolves `{ kind: 'locations', locations: [], resolvedWorkspaceUri }` — an empty result is a success, not an error | `payload === null` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/translate.ts:168` | `textDocument/definition` on an undefined symbol | `undefined` payload and malformed entries instead throw `LSP_MALFORMED_RESPONSE` (`.../src/translate.ts:169`, `...:184`) |
| `B13` | navigation result | query resolves `{ kind: 'locations', locations, resolvedWorkspaceUri }` with normalized `Location`/`LocationLink` entries | `queryOutcome.status === 'fulfilled'` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:329` | definition returns `[{ uri, range }]` | default for entry point 2; `resolvedWorkspaceUri` is the canonical workspace URI (`.../src/instance.ts:243`) |
| `B14` | transport failure retried once | the caller's query succeeds transparently on a fresh process, or the original failure surfaces when the retry budget is spent | `!canRetryTransport \|\| !instance.isTransportFailure(queryOutcome.reason)` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:332` | server killed while idle, then the next query | dead instances are disposed and evicted first, `if (instance.dead)` at `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:318`; a second failure throws |
| `B15` | query and teardown both fail | caller gets one error whose `name` and `code` are the query's, with the teardown message appended and both under `cause` | `teardownOutcome?.status === 'rejected'` | `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:323` | definition fails `LSP_SERVER_ERROR` and the child ignores `shutdown` | the combined class keeps `name`/`code` but not the class — route on those, not `instanceof` (`.../src/index.ts:125`) |

Excluded, because the caller cannot route on them: inbound server-notification dispatch (`.../src/connection.ts:271`, ignored by design), the response-write catch (`.../src/connection.ts:268`), and framing header caps (`.../src/framing.ts:65`, `...:75`) which reach the caller only through the generic fatal-close path.

## Selection paths

```mermaid
flowchart TD
  E1(["loader mounts @deepseek-ai/dsh-lsp-stdio<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:154"])
  P1{"entries.length === 0<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:156"}
  P2{"!Number.isInteger(value) || value < 1 || value > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:232"}
  B01["B01 load fails: servers must contain at least one server"]
  B02["B02 load fails: invalid bound for that provider id"]
  B03["B03 one provider per entry registered on ctx.lsp"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03
```

```mermaid
flowchart TD
  E2(["ctx.lsp.query({ operation, filePath, workspaceRoot, position })<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:288"])
  P1{"info === undefined<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:55"}
  P2{"info.type !== 'directory'<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:58"}
  P3{"!fs.contains(workspace.target, target)<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:101"}
  P4{"bytes > maxDocumentBytes<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/host.ts:120"}
  P5{"signal?.aborted<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:278"}
  P6{"!supportsOperation(capabilities, request.operation)<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:145"}
  P7{"encoding === undefined || encoding === 'utf-16'<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/translate.ts:98"}
  P8{"queryOutcome.status === 'fulfilled'<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:329"}
  P9{"operation === 'hover'<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:238"}
  P10{"payload === null<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/translate.ts:168"}
  P11{"teardownOutcome?.status === 'rejected'<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:323"}
  P12{"!canRetryTransport || !instance.isTransportFailure(queryOutcome.reason)<br/>vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:332"}
  B04["B04 FS_NOT_FOUND"]
  B05["B05 FS_NOT_DIRECTORY"]
  B06["B06 LSP_FILE_OUTSIDE_WORKSPACE"]
  B07["B07 FS_TOO_LARGE"]
  B08["B08 aborted before I/O"]
  B09["B09 LSP_UNSUPPORTED_OPERATION"]
  B10["B10 LSP_UNSUPPORTED_ENCODING"]
  B11["B11 kind hover"]
  B12["B12 locations empty"]
  B13["B13 kind locations"]
  B14["B14 transport failure retried once"]
  B15["B15 query and teardown both failed"]
  E2 --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "yes" --> B06
  P3 -- "no" --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "no" --> B10
  P7 -- "yes" --> P8
  P8 -- "yes" --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "yes" --> B12
  P10 -- "no" --> B13
  P8 -- "no" --> P11
  P11 -- "yes" --> B15
  P11 -- "no" --> P12
  P12 -- "guard holds: throw; else one retry" --> B14
```

## Invariants and traps

- Source is read inside the per-workspace queue but before any instance exists, so an invalid source never leaves an idle process pooled — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:307`.
- One provider instance per canonical workspace key; an instance is looked up only through `instanceFor` and evicted only if the slot still holds it — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:357`, `...:369`.
- The queue tail follows the prior work, not the abortable view, and never rejects — a cancelled caller must not deserialize later queries — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:348`.
- Registration is all-or-nothing: every `resolveExecutable` settles before any `registerProvider`, and registry conflicts unwind the disposers in reverse — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:169`, `...:204`.
- Disposal removes every `ctx.lsp` route *before* tearing down processes, so a draining provider sees no new query — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:209`.
- Every query is transient: `didOpen` at version 1 with the complete text, and `didClose` is skipped only for a dead/disposed instance — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:158`, `...:174`.
- `processId: null` at `initialize`: the server may live in another PID namespace or machine and must not monitor the harness — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:115`.
- `findReferences` always sends `includeDeclaration: true`; the caller has no flag to change it — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:197`.
- Teardown is bounded then unbounded on purpose: `shutdownTimeoutMs` caps graceful `shutdown`/`exit`, then `forceTerminate` awaits process close and the whole managed range with no timer — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:290`, `...:313`.
- A `$/cancelRequest` the server does not acknowledge within `killGraceMs` terminates the instance; a longer-lived request must not overlap the next query's document lifecycle — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/instance.ts:218`, `...:229`.
- Timer budgets must be `>= 1` because `deadline` treats `<= 0` as the internal no-timeout sentinel — enforced at load in `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:220`.
- `killGraceMs` is also the subprocess spec's `graceMs` (SIGTERM→SIGKILL window and post-exit pipe drain) — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/connection.ts:111`.
- The stderr tail is the diagnostic contract: bounded collect, no spill, surfaced only in the exit message — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/connection.ts:109`, `...:325`.
- No `fs/observed` event is emitted for a query source: the read is invisible and only the LSP result reaches the model — not enforced here (README claim; no call site in this unit).
- `LspQueryTeardownError` preserves `name` and `code` but not the class — consumers must route on `name`/`code`, never `instanceof` — `vendor/dsh-harness/packages/lsp/lsp-stdio/src/index.ts:125`.

## Verify

Run from `vendor/dsh-harness`:

```
pnpm vitest run packages/lsp/lsp-stdio/tests/framing.spec.ts packages/lsp/lsp-stdio/tests/translate.spec.ts
pnpm vitest run packages/lsp/lsp-stdio/tests
pnpm run typecheck
```

`packages/lsp/lsp-stdio/tests/typescript-server.e2e.ts` and `built-lib.e2e.ts` exercise a real `typescript-language-server` and the built `lib/`; they are not part of the unit gate.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `locale/` holds message catalogs, not a package.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/lsp/lsp-stdio`
<!-- study:end -->
