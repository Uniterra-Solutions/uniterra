# uniterra-gateway

<!-- study:begin -->
## Scope

The headless backend's record. The `gateway` profile already serves the Web GUI and the agent API through
the same Web surface the desktop uses; this bundle adds the one thing a second frontend needs: a published
address. On the activation that makes the Host ready it writes one owner-only record under the product home
(listening origin, authenticated URL, pid, start time, version, boot injections), registers one
unauthenticated health route that reports whether that pid and start time are still answering, and removes the
record on disposal only when it is still this process's. The CLI reads the record to answer `status`, to
refuse a second gateway, and to hand the desktop shell an address it did not start; the desktop's external-
gateway seam reads the same record. The bundle adds no server, no profile, and no route that changes the Web
application. `scripts/check-cli-lifecycle.mjs` refuses a second writer of the record.

## Entry points

| Entry point          | Invocation                                                                                    | Site                                                        |
| -------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Bundle row           | the `gateway` profile mounts `uniterra-gateway`; the row is disabled without `profileContext` | `packages/uniterra-gateway/cordis.patch.yml:10`             |
| `apply(ctx)`         | the loader activates the row after `webServer` and `connection` exist                         | `packages/uniterra-gateway/src/index.js:62`                 |
| Health route         | `GET /uniterra/gateway/health`                                                                | `packages/uniterra-gateway/src/index.js:81`                 |
| Record writer        | `writeState(target, state)` at settle                                                         | `packages/uniterra-gateway/src/index.js:122`                |
| Record reader/writer | `readState`, `writeState`, `removeStateOf`                                                    | `packages/uniterra-gateway/src/state.js:75`, `:101`, `:122` |

## Branches

| id    | branch                   | behaviour (observable)                                                                                      | trigger (quoted)                                                                         | site                                         | example                                            | notes                                                    |
| ----- | ------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------- |
| `B01` | no profile home          | the plugin returns without a record; a host that mounts the bundle without a profile has nothing to publish | `if (home === undefined \|\| home === '') return;`                                       | `packages/uniterra-gateway/src/index.js:65`  | a hand-built test context without `profileContext` | the row is disabled without `profileContext` too         |
| `B02` | launch fact present      | the version from `launch.json` is recorded and the file is removed                                          | `const launch = JSON.parse(readFileSync(join(home, 'gateway', 'launch.json'), 'utf8'));` | `packages/uniterra-gateway/src/index.js:73`  | `uniterra start` on a fresh home                   | the CLI writes this file (`bin/lib/gateway.mjs:171`)     |
| `B03` | launch fact absent       | the record's version is `0.0.0`; the gateway still publishes                                                | `let version = '0.0.0';`                                                                 | `packages/uniterra-gateway/src/index.js:71`  | `dsh --profile gateway` by hand                    | not a refusal                                            |
| `B04` | health before ready      | the route answers `503 {"status":"starting"}`                                                               | `written === undefined ? { status: 'starting' }`                                         | `packages/uniterra-gateway/src/index.js:86`  | a probe during startup                             | the CLI waits for the record instead                     |
| `B05` | health after ready       | the route answers `200` with pid, start time and version                                                    | `{ status: 'ok', pid: written.pid, … }`                                                  | `packages/uniterra-gateway/src/index.js:88`  | `uniterra status` / `stop`                         | no secret is exposed                                     |
| `B06` | loader settles           | the record is written once the tree settles and the listener has a port                                     | `void loader.await().then(settle, …)`                                                    | `packages/uniterra-gateway/src/index.js:132` | a normal boot                                      | `eventually` waits up to 20 × 50 ms for `getOrigin`      |
| `B07` | no loader                | a hand-built tree settles immediately                                                                       | `if (loader === undefined) void settle();`                                               | `packages/uniterra-gateway/src/index.js:130` | a test composition                                 | the retry loop covers a late bind                        |
| `B08` | no port                  | stderr `the Web listener did not bind a port, so no state was written`; no record                           | `if (origin === undefined) {`                                                            | `packages/uniterra-gateway/src/index.js:100` | a profile without a listener                       | the CLI times out with `gateway-not-ready`               |
| `B09` | injections unusable      | stderr `could not collect boot injections`; no record                                                       | `catch (error) {` around `collectIndexInjections`                                        | `packages/uniterra-gateway/src/index.js:107` | a broken index tap                                 | the desktop seam refuses a record without injections     |
| `B10` | write fails              | stderr `could not publish <path>`; the gateway keeps serving, but no reader can attach                      | `catch (error) {` around `writeState`                                                    | `packages/uniterra-gateway/src/index.js:124` | an unwritable home                                 | the CLI reports `gateway-not-ready`                      |
| `B11` | disposal after a write   | removes the record only when its pid still matches                                                          | `removeStateOf(target, process.pid)`                                                     | `packages/uniterra-gateway/src/index.js:139` | SIGTERM on the gateway                             | a later gateway's record survives                        |
| `B12` | disposal without a write | no removal                                                                                                  | `if (written === undefined) return;`                                                     | `packages/uniterra-gateway/src/index.js:138` | a start that failed before ready                   | the CLI removes a stale record after the process is gone |
| `B13` | unreadable record        | `readState` is `unreadable`, `removeStateOf` removes it because no pid can be trusted                       | `if (read.kind === 'unreadable') {`                                                      | `packages/uniterra-gateway/src/state.js:125` | a torn file                                        | the CLI's stop clears it before starting again           |

## Selection paths

```mermaid
flowchart TD
  E1(["gateway profile mounts uniterra-gateway<br/>cordis.patch.yml:10"])
  P1{"profileContext.home?<br/>index.js:63"}
  P2{"launch.json readable?<br/>index.js:72"}
  P3{"webServer and connection present?<br/>index.js:98"}
  P4{"getOrigin within 1 s?<br/>index.js:99"}
  P5{"collectIndexInjections returns?<br/>index.js:106"}
  P6{"writeState succeeds?<br/>index.js:122"}
  B01["B01 no home: nothing published"]
  B02["B02 version from launch.json"]
  B03["B03 version 0.0.0"]
  B08["B08 no port: no record"]
  B09["B09 no injections: no record"]
  B10["B10 write failed: no record"]
  B06["B06 record published"]
  B11["B11 disposal removes the record if it is ours"]
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03
  B02 --> P3
  B03 --> P3
  P3 -- "no" --> B01
  P3 -- "yes" --> P4
  P4 -- "no" --> B08
  P4 -- "yes" --> P5
  P5 -- "no" --> B09
  P5 -- "yes" --> P6
  P6 -- "no" --> B10
  P6 -- "yes" --> B06
  B06 --> B11
```

The health route and disposal, which the first graph leaves at its edges.

```mermaid
flowchart TD
  E2(["health route or disposal runs"])
  P7{"a record has been written?<br/>index.js:86"}
  P8{"the record is readable?<br/>state.js:80"}
  P9{"a loader exists?<br/>index.js:129"}
  B04["B04 health before ready: 503 starting"]
  B05["B05 health after ready: 200 pid/start/version"]
  B07["B07 no loader: settle immediately"]
  B12["B12 disposal before a write: no removal"]
  B13["B13 unreadable record: removed because no pid can be trusted"]
  E2 --> P7
  P7 -- "no" --> B04
  P7 -- "yes" --> B05
  E2 --> P9
  P9 -- "no" --> B07
  E2 --> P8
  P8 -- "unreadable" --> B13
  E2 --> B12
```

## Invariants and traps

- **The record is written only after the tree settles and the listener binds.** `settle` runs on
  `loader.await()`; `getOrigin()` throws before `listen` (`packages/uniterra-gateway/src/index.js:99`). A
  record written earlier would name a port nothing answers on.
- **The record is owner-only.** The directory is `0700` and the file `0600`; the launch URL in it
  authenticates its holder (`packages/uniterra-gateway/src/state.js:101`–`:111`). The write is a temporary
  plus a rename, so a reader never sees a torn record.
- **Disposal is conditional on pid.** A gateway that is torn down after a later one started must not delete the
  later record (`removeStateOf`, `packages/uniterra-gateway/src/state.js:131`).
- **The health route is the only unauthenticated surface, and it carries no secret.** It returns pid, start
  time and version — all already in the owner-only record — and exists so the CLI can refuse a reused pid
  before signalling. Adding an origin, token or URL to it leaks what the file mode protects.
- **The plugin does not read `process.env`.** The environment bundle owns ambient reads
  (`scripts/check-runtime-environment.mjs`); this bundle takes its home from `profileContext` and its
  version from the launch fact.

## Verify

```sh
node --check packages/uniterra-gateway/src/index.js packages/uniterra-gateway/src/state.js
/opt/homebrew/bin/node --test packages/uniterra-gateway/src/state.test.mjs
# a real boot:
DSH_HOME=/tmp/uniterra-gw-test ./bin/uniterra start
curl -s http://127.0.0.1:<port>/uniterra/gateway/health
DSH_HOME=/tmp/uniterra-gw-test ./bin/uniterra stop
```

The 2026-12-03 verification started the gateway on a scratch home, read the record, answered the health
route for the recorded pid, stopped it through the CLI, and confirmed the record was gone.

## Nested package roots

None — `src/index.js` and `src/state.js` are the whole package; `state.test.mjs` is a test, not an entry.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`, written 2026-12-03 for the
  gateway-split change; every citation was read from the working tree.
- unit: `packages/uniterra-gateway` — the `gateway` profile's record writer.
- by: the gateway-split change.
<!-- study:end -->
