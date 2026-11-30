# @deepseek-ai/dsh-client-hmr

<!-- study:begin -->
## Scope

The transport that keeps an already-open Web page's plugin graph in sync with the Host and swaps rebuilt browser
bundles into that page without a reload. The Node half owns two things: a stat-poll over every graph row's stamped
`lib/client.js` (polling by design — network mounts deliver no inotify events) that reports each completed generation
through `clientModules.rebuilt(id)`, and the `/plugins/events` SSE channel that broadcasts `graph` and `rebuilt`
frames. The browser half (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts`, the package's `./client` export) consumes that channel and hands
both frame kinds to the shared entry controller (`ctx.modules.entries`), which owns reconciliation and reload
semantics. The Web composition always mounts it as row `client-hmr`
(`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:222`); it stays idle until a rebuild watcher actually
rewrites a bundle. The model sees nothing from this package.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin, Node half (`apply`, `Config`, `name`, `inject`) | loader row `id: client-hmr`, `name: '@deepseek-ai/dsh-client-hmr'`, optional `config: { pollIntervalMs }` | `vendor/dsh-harness/packages/client/hmr/src/index.ts:68` |
| HTTP `GET /plugins/events` | `GET /plugins/events` with `accept: text/event-stream` on the Host Web server (also `HEAD`) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:181` |
| Cordis plugin, browser half (`apply`, `inject`) | the browser loads the `./client` export as the `modules` service consumer; `dsh.client.inject` names `@deepseek-ai/dsh-client-modules` (informational) | `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:49` |
| Exported fn `parsePluginsEventFrame` | `import { parsePluginsEventFrame } from '@deepseek-ai/dsh-client-hmr/src/events.ts'` (the `./src/*` export) | `vendor/dsh-harness/packages/client/hmr/src/events.ts:26` |
| Exported consts `EVENTS_ENDPOINT`, `EVENTS_ROUTE` | `EVENTS_ENDPOINT` from the package root; `EVENTS_ROUTE` from `/src/events.ts` | `vendor/dsh-harness/packages/client/hmr/src/events.ts:44` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | install drift | a `rebuilt` frame is broadcast right after mount, so the page swaps a bundle nobody edited while this mount was running | `!sameBundleStat(current, watch)` — yes arm; config `pollIntervalMs=500` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:36`) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:105` | a bundle rewritten between the module host's startup read and the watch installation | the host captured the baseline before reading the bytes, so only a mismatch crosses into publication (`vendor/dsh-harness/packages/client/hmr/src/index.ts:103`) |
| `B02` | idle tick | nothing is published: no `rebuilt` frame, no page swap | `!watch.dirty && sameBundleStat(current, watch)` — yes arm, `continue`; config `pollIntervalMs=500` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:36`) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:118` | a Host nobody edits for two poll intervals | default path of the poll; `dirty` is set at `vendor/dsh-harness/packages/client/hmr/src/index.ts:81`, `:99`, `:114` |
| `B03` | changed tick | `clientModules.rebuilt(id)` runs, a `rebuilt` frame reaches every open page, and that plugin is re-executed with fresh state | `!watch.dirty && sameBundleStat(current, watch)` — no arm; falls through to `publish(id, watch, current)` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:122`) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:118` | `writeFileSync(bundle, 'v2-longer')` between two ticks | a rewrite that keeps mtime and size still differs in ctime, and one that restores all three still publishes because `dirty` survived |
| `B04` | vanished bundle | the notice is retried on the next tick, so a build that raced a rename still reaches the page | `code === 'ENOENT'` — yes arm | `vendor/dsh-harness/packages/client/hmr/src/index.ts:80` | `clientModules.rebuilt(id)` throwing `{ code: 'ENOENT' }` because the stamped bundle was renamed away | cross: `@deepseek-ai/dsh-client-modules` throws it; the baseline is not advanced (the writes at `vendor/dsh-harness/packages/client/hmr/src/index.ts:86-89` are skipped), which is what preserves the retry |
| `B05` | row without a baseline | the row is never watched: no stat poll, no `rebuilt` frame for it | `watch !== undefined` — no arm (`rows.set` skipped) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:132` | a graph row whose `artifactBaseline(id)` answers `undefined` (a map-only row) | cross: `@deepseek-ai/dsh-client-modules` decides whether a row has a bundle baseline (`vendor/dsh-harness/packages/client/modules/src/index.ts:763`) |
| `B06` | row removed or path moved | the watch is dropped; later writes to the old path publish nothing, and a moved path is watched again from a fresh baseline | `rows.get(id)?.path === watch.path` — no arm (`watched.delete(id)` at `vendor/dsh-harness/packages/client/hmr/src/index.ts:136`, reinstall at `:139`) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:135` | the graph loses a row (or the row's `clientPath` changes) and `onGraphChanged` fires | a reinstall re-enters the B01 comparison with the new baseline |
| `B07` | refused method | `405` with an empty body; no connection is registered and no stream headers are written | `req.method !== 'GET' && req.method !== 'HEAD'` — yes arm | `vendor/dsh-harness/packages/client/hmr/src/index.ts:187` | `curl -X POST http://127.0.0.1:<port>/plugins/events` | cross: `@deepseek-ai/dsh-host-webserver` matches named routes ahead of its carrier method gate, so this handler owns the 405 (`vendor/dsh-harness/packages/client/hmr/src/index.ts:185`) |
| `B08` | event stream | `200 text/event-stream`, then `: connected`, then the full current graph, then one `graph` frame per graph change and one `rebuilt` frame per rebuild | `req.method !== 'GET' && req.method !== 'HEAD'` — no arm (`connect(res)` at `vendor/dsh-harness/packages/client/hmr/src/index.ts:192`) | `vendor/dsh-harness/packages/client/hmr/src/index.ts:187` | `curl -N -H 'accept: text/event-stream' http://127.0.0.1:<port>/plugins/events` | default; `HEAD` also opens a stream, whose body Node discards; first frame is the current graph (`vendor/dsh-harness/packages/client/hmr/src/index.ts:176`) |
| `B09` | shell transport | frames are read from `plugins/events` through the shell's `fetch` (the worker preview's tunnel) instead of `EventSource` | `transport?.fetch !== undefined` — yes arm | `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:76` | a page whose shell sets `window.__DSH_TRANSPORT__ = { fetch }` | the request is `GET plugins/events` with `accept: text/event-stream` plus the plugin's `AbortSignal` (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:31`); read failures are `B11` |
| `B10` | EventSource | the browser opens a native `EventSource('plugins/events')`, closed on dispose | `transport?.fetch !== undefined` — no arm | `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:76` | the served Web app, which installs no `__DSH_TRANSPORT__` | default |
| `B11` | unusable stream | no frame is delivered; the failure is reported through `ctx.logger.error` and the channel stays down until the page reloads | `!response.ok \|\| response.body === null` — yes arm (`throw` at `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:33`) | `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:32` | the shell tunnel answering `404`, or `200` with no body | the closed-while-live counterpart is `!signal.aborted` (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:41`); an abort during dispose is silent (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:79`) |
| `B12` | unparseable frame | the frame is dropped with a warning and the stream keeps running | `} catch {` — the `JSON.parse(data)` failure arm | `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:61` | an SSE line `data: {` | wire boundary: malformed transport frames are dropped loudly, never repaired |
| `B13` | non-object payload | `{ kind: 'invalid' }`; the receiver warns and drops it | `typeof value !== 'object' \|\| value === null` — yes arm | `vendor/dsh-harness/packages/client/hmr/src/events.ts:27` | `parsePluginsEventFrame(null)` or `parsePluginsEventFrame([])` | the drop site is `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:67` |
| `B14` | rebuilt frame | `{ kind: 'frame', frame: { type: 'rebuilt', id, rev } }`; the controller reloads that plugin | `typeof record.id === 'string' && typeof record.rev === 'string'` — yes arm | `vendor/dsh-harness/packages/client/hmr/src/events.ts:31` | `{ type: 'rebuilt', id: 'a', rev: 'r1' }` | cross: `@deepseek-ai/dsh-client-modules` owns `entries.reload(id, rev)` (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:54`) |
| `B15` | incomplete rebuilt | `{ kind: 'invalid' }`; warned about and dropped | `typeof record.id === 'string' && typeof record.rev === 'string'` — no arm (`: { kind: 'invalid' }` at `vendor/dsh-harness/packages/client/hmr/src/events.ts:33`) | `vendor/dsh-harness/packages/client/hmr/src/events.ts:31` | `{ type: 'rebuilt', id: 'plugin' }` | a `rebuilt` frame with only one of the two strings is not accepted |
| `B16` | graph frame | `{ kind: 'frame', frame: { type: 'graph', graph } }`; the controller reconciles the whole entry graph | `typeof record.graph === 'object' && record.graph !== null` — yes arm | `vendor/dsh-harness/packages/client/hmr/src/events.ts:35` | `{ type: 'graph', graph: { rev: 'r', entries: [], batches: [] } }` | cross: `@deepseek-ai/dsh-client-modules` parses the graph itself; this envelope check only rejects a non-object (`vendor/dsh-harness/packages/client/hmr/src/events.ts:22`) |
| `B17` | missing graph body | `{ kind: 'invalid' }`; dropped | `typeof record.graph === 'object' && record.graph !== null` — no arm (`: { kind: 'invalid' }` at `vendor/dsh-harness/packages/client/hmr/src/events.ts:37`) | `vendor/dsh-harness/packages/client/hmr/src/events.ts:35` | `{ type: 'graph', graph: null }` | |
| `B18` | unknown frame type | `{ kind: 'unknown' }`; the receiver ignores it silently — no log, no controller call | `typeof record.type === 'string'` — yes arm of the `default` | `vendor/dsh-harness/packages/client/hmr/src/events.ts:39` | `{ type: 'future', payload: true }` | forward compatibility: a newer Host must not make an older page log |
| `B19` | untyped payload | `{ kind: 'invalid' }` | `typeof record.type === 'string'` — no arm | `vendor/dsh-harness/packages/client/hmr/src/events.ts:39` | `{}` or `{ type: 42 }` | default path of the parser: nothing matches `switch (record.type)` |

Excluded, because the caller cannot tell: `ctx.logger.warn` on a non-ENOENT stat or notify failure
(`vendor/dsh-harness/packages/client/hmr/src/index.ts:84`, `:100`, `:115`) is diagnostics only, and the reachable
state it reports is already `B03`/`B04`; the `sameBundleStat` three-field conjunction
(`vendor/dsh-harness/packages/client/hmr/src/index.ts:58`) is one predicate, split no further than `B02`; the
`dirty: false` initializer (`vendor/dsh-harness/packages/client/hmr/src/index.ts:93`) only feeds `B03`/`B04`;
`res.on('close')` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:177`) and the two effect cleanups
(`vendor/dsh-harness/packages/client/hmr/src/index.ts:151`, `:200`) are resource hygiene; `if (done) break`
(`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:38`) is a loop exit; `void run.catch(...)`
(`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:55`) is containment whose failure mode is stated in
`B14`/`B16`; the `for (const res of connections)` fan-outs (`vendor/dsh-harness/packages/client/hmr/src/index.ts:163`,
`:198`) write to whichever connections the caller opened; and the `inject` arrays
(`vendor/dsh-harness/packages/client/hmr/src/index.ts:27`, `vendor/dsh-harness/packages/client/hmr/src/client/index.ts:13`)
are Cordis wiring, not a runtime decision.

## Selection paths

Three blocks: the Node half plus the route it registers (one plugin, two effects), the browser half's channel
choice, and the decode path shared by `receive` and `parsePluginsEventFrame`. In block 1 the quiet arms feed the
poll predicate, because a watch kept or installed without drift is only observable on a later tick — the direct
`E2` path is the row's conjunction, the arms through `P5` are "and then the tick decides".

```mermaid
flowchart TD
  E1(["mount plugin id client-hmr: initial sync + onGraphChanged"])
  E2(["pollIntervalMs tick (500ms default)"])
  E3(["GET /plugins/events"])
  P1{"watch !== undefined<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:132"}
  P2{"!watched.has(id)<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:139"}
  P3{"!sameBundleStat(current, watch)<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:105"}
  P4{"rows.get(id)?.path === watch.path<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:135"}
  P5{"!watch.dirty && sameBundleStat(current, watch)<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:118"}
  P6{"code === 'ENOENT'<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:80"}
  P7{"req.method !== 'GET' && req.method !== 'HEAD'<br/>vendor/dsh-harness/packages/client/hmr/src/index.ts:187"}
  B01["B01 install drift: rebuilt published at watch install"]
  B02["B02 idle tick: nothing published (default)"]
  B03["B03 changed tick: rebuilt published, baseline advanced"]
  B04["B04 rebuilt threw ENOENT: baseline kept, retried"]
  B05["B05 row without a bundle baseline: not watched"]
  B06["B06 row removed or path moved: watch dropped"]
  B07["B07 non-GET or HEAD-less method: 405, no stream"]
  B08["B08 GET or HEAD: 200 stream + current graph (default)"]
  E1 --> P1
  P1 -- "no" --> B05
  P1 -- "yes" --> P2
  P2 -- "yes" --> P3
  P2 -- "no" --> P4
  P3 -- "yes" --> B01
  P3 -- "no, quiet" --> P5
  P4 -- "no" --> B06
  P4 -- "yes, kept" --> P5
  E2 --> P5
  P5 -- "yes" --> B02
  P5 -- "no" --> P6
  P6 -- "yes" --> B04
  P6 -- "no" --> B03
  E3 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B08
```

```mermaid
flowchart TD
  E4(["apply() browser half: open the events channel"])
  P8{"transport?.fetch !== undefined<br/>vendor/dsh-harness/packages/client/hmr/src/client/index.ts:76"}
  P9{"!response.ok || response.body === null<br/>vendor/dsh-harness/packages/client/hmr/src/client/index.ts:32"}
  B09["B09 shell fetch stream: frames arrive through the tunnel"]
  B10["B10 native EventSource (default)"]
  B11["B11 refused, bodyless, or closed while active: error, no frames"]
  E4 --> P8
  P8 -- "no" --> B10
  P8 -- "yes" --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> B09
```

```mermaid
flowchart TD
  E5(["one SSE data payload: receive(data)"])
  P10{"JSON.parse(data) throws<br/>vendor/dsh-harness/packages/client/hmr/src/client/index.ts:61"}
  P11{"typeof value !== 'object' || value === null<br/>vendor/dsh-harness/packages/client/hmr/src/events.ts:27"}
  P12{"case 'rebuilt' of switch (record.type)<br/>vendor/dsh-harness/packages/client/hmr/src/events.ts:30"}
  P13{"typeof record.id === 'string' && typeof record.rev === 'string'<br/>vendor/dsh-harness/packages/client/hmr/src/events.ts:31"}
  P14{"case 'graph' of switch (record.type)<br/>vendor/dsh-harness/packages/client/hmr/src/events.ts:34"}
  P15{"typeof record.graph === 'object' && record.graph !== null<br/>vendor/dsh-harness/packages/client/hmr/src/events.ts:35"}
  P16{"typeof record.type === 'string'<br/>vendor/dsh-harness/packages/client/hmr/src/events.ts:39"}
  B12["B12 unparseable data: dropped with a warning"]
  B13["B13 invalid: payload is not an object"]
  B14["B14 rebuilt frame: entries.reload(id, rev)"]
  B15["B15 invalid: rebuilt lacks a string id or rev"]
  B16["B16 graph frame: entries.sync(graph) in a microtask"]
  B17["B17 invalid: graph is null or not an object"]
  B18["B18 unknown type: ignored silently"]
  B19["B19 invalid: type missing or not a string (default)"]
  E5 --> P10
  P10 -- "throws" --> B12
  P10 -- "parses" --> P11
  P11 -- "yes" --> B13
  P11 -- "no" --> P12
  P12 -- "yes" --> P13
  P12 -- "no" --> P14
  P13 -- "yes" --> B14
  P13 -- "no" --> B15
  P14 -- "yes" --> P15
  P14 -- "no" --> P16
  P15 -- "yes" --> B16
  P15 -- "no" --> B17
  P16 -- "yes" --> B18
  P16 -- "no" --> B19
```

## Invariants and traps

- The baseline is advanced only after `clientModules.rebuilt(id)` returns or throws a non-ENOENT error
  (`vendor/dsh-harness/packages/client/hmr/src/index.ts:86`); the ENOENT arm returns first (`:82`), so that edge is
  the only thing that makes a vanished bundle retry instead of silently desynchronizing the page.
- The stat is read before publication, never after (`vendor/dsh-harness/packages/client/hmr/src/index.ts:112`,
  rationale at `:119`): a write landing during the read then differs on the next tick, and the preset's
  post-chunk stamp supplies the final change.
- A freshly installed watch compares against the module host's pre-read baseline (`vendor/dsh-harness/packages/client/hmr/src/index.ts:103`), not a fresh
  one; replacing it with `statSync` at install time deletes `B01` and loses edits made during startup.
- `watchRow` marks `dirty` when the bundle is absent (`vendor/dsh-harness/packages/client/hmr/src/index.ts:99`) and the poller does the same (`:114`);
  `B02` skips only when both `dirty` is false and the stat matches — `dirty` alone must force a publish, or a
  reappearing file with restored mtime and size would never reload.
- The interval is `unref()`ed (`vendor/dsh-harness/packages/client/hmr/src/index.ts:150`) so the poll never holds the Host process open, and teardown
  clears it, unsubscribes both listeners and drops the map (`vendor/dsh-harness/packages/client/hmr/src/index.ts:151`) — a leftover timer becomes a leak
  in every test that mounts the plugin.
- One `kind: 'exact'` route on `EVENTS_ENDPOINT` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:181`) is the whole channel; the handler owns the
  405 because named routes match ahead of the carrier's method gate (`vendor/dsh-harness/packages/client/hmr/src/index.ts:185`).
- A connection's first data frame is always the current full graph, written after `connections.add(res)`
  (`vendor/dsh-harness/packages/client/hmr/src/index.ts:175`); nothing is replayed to a connection that missed an earlier frame, and `: connected` (`:174`)
  is a comment line the parser skips.
- Disposal destroys every open connection after unsubscribing and disposing the route (`vendor/dsh-harness/packages/client/hmr/src/index.ts:200`), and
  the per-connection `close` listener (`:177`) keeps the set from retaining dead responses.
- `EVENTS_ROUTE` is document-relative (`vendor/dsh-harness/packages/client/hmr/src/events.ts:50`); the browser half must never build the absolute
  `/plugins/events`, because shells serve the page under a subpath. Not enforced by any check.
- Space and types are shared, trust is not: the browser validates every frame at its JSON parse point
  (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:66`), and the graph's own shape is the controller's business, not this envelope's
  (`vendor/dsh-harness/packages/client/hmr/src/events.ts:22`).
- `entries.sync(graph)` is deferred to a microtask while `entries.reload(id, rev)` starts immediately
  (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:52`); a rejection of either is logged and does not stop the stream (`:55`).
- Unknown frame types are silent but invalid known frames warn (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:67`); an added Host frame
  type must not make old pages log, and a malformed known frame must not pass as unknown.
- The two halves bind different services: `inject = ['clientModules', 'webServer']` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:27`) and
  `inject = ['modules']` (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:13`); the fiber stays PENDING — no timeout — until they exist.
- `pollIntervalMs` is declared `.step(1).min(1).default(500)` (`vendor/dsh-harness/packages/client/hmr/src/index.ts:36`) and read as a cast at `:70`;
  the cast is only sound because the schema fills the default, so a hand-constructed config without the field
  makes `setInterval` fire at zero.
- Reload is coarse by contract: the bundle is re-executed and the plugin remounts with fresh state, React state is
  lost, and a failed replacement never restores the previous bundle (README `## Known Limitations and Deferred
  Work`). Not enforced by this unit.

## Verify

Run from `vendor/dsh-harness`.

```
pnpm vitest run packages/client/hmr/tests/events.client.spec.ts   # wire parser, milliseconds
pnpm vitest run packages/client/hmr                              # this unit's three suites
pnpm exec tsc -b packages/client/hmr                             # typecheck + referenced build faces
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/client/` is the same workspace
member's browser face behind the `./client` export, not a package root: it has no manifest of its own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/hmr`
<!-- study:end -->
