# @deepseek-ai/dsh-ssh

<!-- study:begin -->
## Scope

This package owns the single non-reconnecting OpenSSH session that lets a POSIX Harness host use another POSIX machine's files, processes and sandbox. A caller composes the `ssh` service, awaits `ctx.ssh.ready`, and from then on sends private framed JSON requests (`fs.*`, `process.*`, `terminal.*`, `executable`, `sandbox`, `heartbeat`, `close`) over one SSH master, plus separate TLS-PSK-authenticated forwarded sockets for each program stream. The package also ships the remote helper binary/script (`./helper`) that executes those requests against locally composed `dsh-fs`, `dsh-subprocess` and `dsh-sandbox` providers. What callers get: version-and-digest-verified remote providers, bounded requests, and an outcome that is stated as *unknown* rather than guessed when the transport dies.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| cordis service `ctx.ssh` | profile config `ssh: { host, launch, helper, helperHash, workspace }`; then `ctx.ssh.ready`, `ctx.ssh.request(method, params, schema, signal?, wait?)`, `ctx.ssh.connectStream(endpoint, signal?)`, `ctx.ssh.ptcLaunch`, `ctx.ssh.dispose()` | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:59` |
| remote helper process (`./helper`) | `ssh <host> "<node> --disable-sigusr1 <helper>"` (script) or `ssh <host> "NODE_OPTIONS='--disable-sigusr1' <helper>"` (executable); framed JSON on stdin/stdout | `vendor/dsh-harness/packages/ssh/ssh/src/helper-entry.ts:15` |
| `runSshHelper(transport)` | imported by `helper-entry.ts`; serves one helper process until EOF, signal or lease expiry | `vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:56` |
| `SshRpcPeer` (`./protocol`) | `new SshRpcPeer(input, output, maxFrameBytes, maxPending, handler?).request(method, params, schema, signal?)` | `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:58` |
| `RemoteProcesses` | reached through the helper's `process.prepare`, `process.start`, `process.done`, `process.wait`, `process.terminate`, `terminal.*` methods | `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:90` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | POSIX client gate | plugin load throws `SSH runtime requires a POSIX client`; no `ctx.ssh` service exists, so dependents never initialize | `process.platform !== 'linux' && process.platform !== 'darwin'` (`src/index.ts:90`) | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:90` | the profile is started on win32 | throw in the constructor, not a rejected `ready` |
| `B02` | helper launch kind | remote command line differs: quoted `node --disable-sigusr1 <helper>` (plus optional PTC bootstrap) vs `NODE_OPTIONS='--disable-sigusr1' <helper>` | `case 'node-script':` (`src/index.ts:288`), validated as `z.string().startsWith('/')` at `src/index.ts:94` | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:288` | `launch: { kind: "node-script", node: "/usr/local/bin/node" }` vs `{ kind: "executable" }` | the same kind is re-checked against the helper's answer at `src/index.ts:317` |
| `B03` | handshake digest mismatch | `ready` rejects, `Service.init` rejects, the plugin never becomes ready | `hello.hash !== this.config.helperHash` (`src/index.ts:316`) | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:316` | the installed helper is rebuilt after the config was pinned | same block also refuses `hello.kind` and `hello.bootstrapHash` (`src/index.ts:317`, `src/index.ts:318`) |
| `B04` | bounded request (default) | request settles with a timeout error after `requestTimeoutMs` (default `30_000`, `src/index.ts:67`) unless `wait` is set | `wait ? signal : signal === undefined` (`src/index.ts:140`) | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:140` | `ctx.ssh.request('fs.readText', params, schema)` with no signal | default: `wait=false`; `wait=true` (used for `process.wait`) adds no administrative deadline, and an undefined `signal` means the timeout alone |
| `B05` | disconnect fanout | every pending request rejects with `SSH helper disconnected; remote outcomes and cleanup are unknown`; live streams are destroyed; later calls throw the stored failure | `child.once('close'` (`src/index.ts:308`) | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:308` | the remote sshd session is killed mid-transfer | same `fail()` (`src/index.ts:269`) also runs from rpc `closed` (`:311`), child `error` (`:307`) and a rejected heartbeat (`:323`) |
| `B06` | PTC bootstrap refusal | `ptcLaunch` throws `SSH PTC requires a verified bootstrapPath and bootstrapHash`; fs/Bash consumers are unaffected | `launch.bootstrapPath === undefined` (`src/index.ts:120`) | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:120` | `node-script` deployment configured without `bootstrapPath` | an unready connection throws `SSH helper is not ready` first (`src/index.ts:115`) |
| `B07` | stream path refusal | `connectStream` rejects and no `-L` forwarding rule is left behind | `/[:\r\n\0]/u.test(remote)` (`src/index.ts:161`), together with `!remote.startsWith(\`${hello.root}/\`)` | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:161` | a tampered helper returns `endpoint.path = "/etc/passwd"` | forwards only under the helper's private root; `:` or CR/LF would corrupt the `local:remote` forward spec |
| `B08` | ordinary request budget (default) | the 129th concurrent ordinary request rejects `SSH helper pending request limit reached` | `default: return 'ordinary'` (`src/protocol.ts:29`), budget `maxPending` default `128` (`src/index.ts:68`) | `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:29` | 129 parallel `fs.stat` calls | default request class; counts pending entries only, never active ones |
| `B09` | reserved management capacity | `heartbeat`, `close`, `process.terminate` and `fs.streamClose` are still admitted while the ordinary budget is exhausted | `case 'heartbeat': case 'close': case 'process.terminate': case 'fs.streamClose': return method` (`src/protocol.ts:27`) | `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:27` | terminating a runaway process while 128 requests are stuck | per-class limits at `src/protocol.ts:17`: `heartbeat` 1, `close` 1, `process.terminate` 128, `fs.streamClose` 128 |
| `B10` | typed remote error | rejection is a `RemoteOperationError` whose `code` is the remote provider's error code | `'code' in detail && typeof detail.code === 'string'` (`src/protocol.ts:220`) | `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:220` | remote `fs.stat` on a missing path yields `code === 'FS_NOT_FOUND'` | client side rebuilds it at `src/protocol.ts:203`; absent code stays `undefined` |
| `B11` | unknown helper method (default) | error frame `Unknown SSH helper operation: <method>`; the connection and lease stay alive | `Unknown SSH helper operation` (`src/helper.ts:275`) | `vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:275` | an updated consumer sends `fs.chmod` to a v3 helper | default arm of the dispatch in `runSshHelper`; the `!initialized` guard precedes it (`src/helper.ts:120`) |
| `B12` | whole-text transfer limit | `fs.readText` fails with `FsError` code `FS_TOO_LARGE`; the same file is reachable through `fs.stream` | `bytes > MAX_TEXT_BYTES` (`src/helper.ts:192`), `MAX_TEXT_BYTES = 8 * 1024 * 1024` (`src/helper.ts:23`) | `vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:192` | reading a 9 MiB remote file through `fs.readText` | message tells the caller to use streaming; bytes, not characters, are counted |
| `B13` | process capacity | `process.prepare` rejects `SSH process capacity unavailable` | `this.closing \|\| this.records.size >= this.limit` (`src/helper-processes.ts:113`), `limit` = `SSH_MAX_PROCESS_HANDLES` `128` (`src/helper.ts:62`) | `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:113` | 129 unstarted reservations | unstarted reservations also self-release after `preparationMs` `30_000` (`src/helper-processes.ts:119`) |
| `B14` | terminal vs ordinary launch | a PTY request resolves `{ pid }` and carries raw terminal bytes; an ordinary request resolves `{}` and gets piped stdio | `request.terminal !== undefined` (`src/helper-processes.ts:183`) | `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:183` | `terminal: { terminalType: "xterm", rows: 24, cols: 80 }` | the two arms are mutually exclusive by `spawnSchema.refine` (`src/schemas.ts:85`) |
| `B15` | collected vs piped output | collected mode returns a base64 tail, `totalBytes` and optional spill paths; piped mode streams raw bytes and returns neither | `typeof mode === 'object'` (`src/helper-processes.ts:224`) | `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:224` | `stdio: { stdout: { maxBytes: 65536 }, stderr: "pipe" }` | the helper always spawns with `'pipe'` on the wire (`src/helper-processes.ts:206`); `inherit` is resolved client-side |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.ssh service construction"])
  E2(["ctx.ssh.ready / start()"])
  E3(["ctx.ssh.request(method, ...)"])
  E4(["ctx.ssh.connectStream(endpoint)"])
  E5(["ctx.ssh.ptcLaunch"])
  E6(["SshRpcPeer.request(method, ...)"])
  P1{"process.platform !== 'linux' && process.platform !== 'darwin'<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:90"}
  P2{"case 'node-script':<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:288"}
  P3{"hello.hash !== this.config.helperHash<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:316"}
  P4{"launch.bootstrapPath === undefined<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:120"}
  P5{"wait ? signal : signal === undefined<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:140"}
  P6{"/[:\\r\\n\\0]/u.test(remote)<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:161"}
  P7{"child.once('close'<br/>vendor/dsh-harness/packages/ssh/ssh/src/index.ts:308"}
  P8{"default: return 'ordinary'<br/>vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:29"}
  P9{"case 'heartbeat': case 'close': case 'process.terminate': case 'fs.streamClose': return method<br/>vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:27"}
  P10{"'code' in detail && typeof detail.code === 'string'<br/>vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:220"}
  B01(["B01 POSIX client gate"])
  B02(["B02 helper launch kind"])
  B03(["B03 handshake digest mismatch"])
  B04(["B04 bounded request (default)"])
  B05(["B05 disconnect fanout"])
  B06(["B06 PTC bootstrap refusal"])
  B07(["B07 stream path refusal"])
  B08(["B08 ordinary request budget (default)"])
  B09(["B09 reserved management capacity"])
  B10(["B10 typed remote error"])
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "node-script" --> B02
  P2 -- "executable" --> B02
  E2 --> P3
  P3 -- "mismatch" --> B03
  P3 -- "match" --> P7
  P7 -- "helper closes" --> B05
  E3 --> P5
  P5 -- "wait=false, no signal" --> B04
  P5 -- "wait=true" --> B04
  E4 --> P6
  P6 -- "true" --> B07
  E5 --> P4
  P4 -- "undefined" --> B06
  E6 --> P9
  P9 -- "reserved" --> B09
  E6 --> P8
  P8 -- "otherwise" --> B08
  E6 --> P10
  P10 -- "code present" --> B10
```

```mermaid
flowchart TD
  H1(["helper dispatch: runSshHelper handler"])
  H2(["process.prepare(raw)"])
  H3(["process.start(id)"])
  H4(["fs.readText(target)"])
  Q11{"Unknown SSH helper operation<br/>vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:275"}
  Q12{"bytes > MAX_TEXT_BYTES<br/>vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:192"}
  Q13{"this.closing || this.records.size >= this.limit<br/>vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:113"}
  Q14{"request.terminal !== undefined<br/>vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:183"}
  Q15{"typeof mode === 'object'<br/>vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:224"}
  B11(["B11 unknown helper method (default)"])
  B12(["B12 whole-text transfer limit"])
  B13(["B13 process capacity"])
  B14(["B14 terminal vs ordinary launch"])
  B15(["B15 collected vs piped output"])
  H1 --> Q11
  Q11 -- "no arm matched" --> B11
  H4 --> Q12
  Q12 -- "true" --> B12
  H2 --> Q13
  Q13 -- "closing or full" --> B13
  H3 --> Q14
  Q14 -- "terminal present" --> B14
  Q14 -- "terminal absent" --> Q15
  Q15 -- "object mode" --> B15
```

## Invariants and traps

- No reconnect, no replay: transport loss rejects pending work and permanently stores the failure — `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:308`, `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:122`. A caller that retries must re-create the service.
- A cancelled request keeps its pending credit until the remote reply arrives, so cancellation does not buy headroom — `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:101`.
- A cancelled request's late result is dropped, never delivered — `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:200`.
- The helper handshake is once-only; a second `hello` is refused — `vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:104`.
- `ready` must be awaited before `ptcLaunch`; the getter refuses an unverified connection — `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:115`.
- Each stream endpoint admits exactly one TLS socket; a second `secureConnection` destroys the newcomer and the listener stays closed after the first — `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:437`.
- stdout/stderr are forced to `'pipe'` on the wire even when the client asks differently, so `inherit` can never reach the remote — `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:206`.
- Terminal `shellActivity: true` retains the reservation after root exit instead of recording completion; termination is what releases it — `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:197`, `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:326`.
- The completed-result cache is bounded: the oldest entry is evicted at `limit * 4` — `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:411`. A very late `process.done` after eviction fails as an unknown handle.
- The helper lease is renewed by every `heartbeat`; expiry closes the peer and starts remote cleanup — `vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:87`, interval `leaseMs / 3` at `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:325`.
- `request()` validates only the response locally; request params are the helper's strict schemas, so an extra field is an error from the remote side, not the client — `vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:114`.
- Stream authentication is TLS-PSK for identity, not confidentiality of paths: `checkServerIdentity` is deliberately a no-op because there is no certificate — `vendor/dsh-harness/packages/ssh/ssh/src/stream-security.ts:24`.
- The private directories are `0700` and sockets `0600` — `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:124`, `vendor/dsh-harness/packages/ssh/ssh/src/helper-processes.ts:449`.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/ssh/ssh/tests/protocol.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/ssh/ssh/tests/helper-boundaries.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/ssh/ssh/tests
```

`tests/live.e2e.ts` is not part of the default `.spec.ts` glob: it needs a real SSH host and the e2e config (`pnpm test:e2e`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling consumers `vendor/dsh-harness/packages/ssh/fs-ssh/`, `vendor/dsh-harness/packages/ssh/subprocess-ssh/` and `vendor/dsh-harness/packages/ssh/sandbox-ssh/` are separate units that own their own entry points.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/ssh/ssh`
<!-- study:end -->
