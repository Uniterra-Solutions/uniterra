# webworker-runtime

<!-- study:begin -->
## Scope

This package is the browser-only deployment of the harness: it runs the whole Cordis tree inside one dedicated Web Worker and gives the page an HTTP-shaped view of it over `postMessage`. A caller gets four things — a worker bundle that boots a profile from a packed image (`./worker`), a page half that performs the pre-Cordis handshake and installs `__DSH_TRANSPORT__` (`./client`), the tunnel that translates frames into real webserver routes, Gateway streams and privileged API calls (`TunnelServer`), and the platform layer the tree runs on (in-memory VFS, CommonJS loader over the image, `node:*` proxies, shell process runner). Nothing here serves a real socket: the "server" is the host application's `node:http` listener captured by the fake `node:http`, so trust fences and byte limits are the webserver's own code, not a re-implementation.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `./worker` bundle — message handler | `worker.postMessage({ t: 'init', image, overlays })` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:37` |
| `TunnelServer.handleMessage` (exported from `.`) | `new TunnelServer({ port, requestListener }).handleMessage(frame)` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:254` |
| `createWorkerHost` / `startWorkerHost` (exported from `.`) | `await startWorkerHost({ image, staticModules, requestListener })` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker-host.ts:477` |
| `connectWorkerHost` (exported from `./client`) | `await connectWorkerHost(worker, { image, overlays })` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/index.ts:147` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | shell-role worker | this worker runs exactly one shell command and closes; no image is mounted, no Cordis tree boots, no tunnel exists | `if (host === undefined && isShellStartFrame(data))` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:42` | the shell's process runner spawns a worker and posts one `ShellStartFrame` carrying `cwd` and `env` | role is decided by the first frame only; later frames belong to `runShellProcess`'s own listener |
| `B02` | init frame boots the host | the worker builds the assembly, replays the frames it queued, and starts fetching and booting the image; requests then get real answers | `if (host === undefined && data !== null && typeof data === 'object' && data.t === 'init')` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:51` | `{ t: 'init', image: '/image.tar.gz', overlays: [] }` | non-string `image` or non-string-array `overlays` throws out of the listener (`worker.ts:52`, `worker.ts:55`) |
| `B03` | pre-init frames queue | the caller gets no answer yet; the frame is replayed into the host in arrival order once `init` arrives | `if (host === undefined)` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:78` | a `req` frame that races the page's own `init` frame | default path of the worker entry; a shell-role worker drops its later frames instead (`worker.ts:82`) |
| `B04` | boot/assets glue routes | `GET /__boot__` answers the JSON injection table; `GET /__assets__` answers a tar of every package asset; any other method gets `405` with `allow: GET` | `path === '/__boot__'` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:427` | the page's first two requests after the handshake | `/__assets__` is the sibling arm at `tunnel.ts:428`; both throw if the tree is not serving yet (`tunnel.ts:509`) |
| `B05` | direct API lane | a unary `/api` call goes straight to the Connection fetch handler, skipping the route table and its 401/403 retry | `this.unaryApiLane === 'direct' \|\| this.privilegedMethods?.has(method) === true` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:475` | `createWorkerHost({ privilegedMethods: new Set(['session.list']) })`, then `POST /api/session.list` | `method` is the path with `/api/` stripped (`tunnel.ts:474`); `unaryApiLane` defaults to `'route'` (`tunnel.ts:247`) |
| `B06` | refusal retried on direct lane | the route lane's 401/403 answer is discarded before any frame reaches the page and the direct lane's answer stands in | `outcome.status === 401 \|\| outcome.status === 403` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:491` | page-owned worker calling an API method the loopback trust fence refuses | decided at the first buffered frame (`tunnel.ts:487`), so even a streaming refusal body is swapped |
| `B07` | default: real route table | the request is fed through the captured webserver listener and its head/chunk/end frames answer the page, fences and byte limits intact | no glue route matched, so the fallthrough at `tunnel.ts:430` runs | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:430` | `GET /assets/index.js` | default path; `host` is overwritten with `SYNTHETIC_HOST` so the trust fence cannot be forged (`tunnel.ts:418`); the listener is awaited on first use (`tunnel.ts:442`) |
| `B08` | worker-local stream | `stream-open` is served as a decode-in-worker Gateway stream: `stream-item` frames, then `stream-end`, or `stream-error{kind:'remote'}` on Host failure | `if (frame.t === 'stream-open') void this.serveStream(frame)` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:344` | `POST /api/typert.stream` issued through `tunnel.open(endpoint, payload, signal, uplink)` | uplink items that arrive before or during serving buffer in `TunnelUplink` (`tunnel.ts:280`); an `abort` frame drops the uplink (`tunnel.ts:272`) |
| `B09` | failure refusal | every queued and every later request answers `503` `text/plain` with the rendered reason; streams answer `stream-error{kind:'carrier'}` | `if (this.failure !== undefined) {  this.refuse(frame, this.failure); return }` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:279` | an image with no `config/vfs-manifest.json`, so `readImageManifest` throws and `start` calls `tunnel.fail` | cross: `start` owns the refusal text (`worker-host.ts:284`); rendering is `describeFailure` (`tunnel.ts:48`) |
| `B10` | page handshake with default image | the page requests `image.tar.gz` beside itself, installs `__DSH_TRANSPORT__` and `__DSH_FILE_UPLOAD__`, then executes the injection table | `options?.image ?? IMAGE_FILE_NAME` | `vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/index.ts:155` | `connectWorkerHost(new Worker(bundleUrl))` with no options | default of the `./client` face; `bootReadyGate()` holds other entries until the handshake settles or rejects (`client/index.ts:89`, `client/index.ts:172`) |

## Selection paths

```mermaid
flowchart TD
  E1(["message event on the ./worker bundle<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:37"])
  P1{"host === undefined && isShellStartFrame(data)<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:42"}
  P2{"data !== null && typeof data === 'object' && data.t === 'init'<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:51"}
  P3{"host === undefined<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:78"}
  B01["B01 shell-role worker"]
  B02["B02 init frame boots the host"]
  B03["B03 pre-init frames queue"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
```

```mermaid
flowchart TD
  E2(["TunnelServer.handleMessage(frame)<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:254"])
  E3(["connectWorkerHost(worker, options)<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/index.ts:147"])
  PF{"this.failure !== undefined<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:279"}
  PS{"frame.t === 'stream-open'<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:344"}
  PB{"path === '/__boot__'<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:427"}
  PA{"path.startsWith(`${API_PREFIX}/`)<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:429"}
  PD{"this.unaryApiLane === 'direct' || this.privilegedMethods?.has(method) === true<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:475"}
  PR{"outcome.status === 401 || outcome.status === 403<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:491"}
  PC{"options?.image ?? IMAGE_FILE_NAME<br/>vendor/dsh-harness/packages/experimental/webworker-runtime/src/client/index.ts:155"}
  B04["B04 boot/assets glue routes"]
  B05["B05 direct API lane"]
  B06["B06 refusal retried on direct lane"]
  B07["B07 default: real route table"]
  B08["B08 worker-local stream"]
  B09["B09 failure refusal"]
  B10["B10 page handshake with default image"]
  E2 --> PF
  PF -- "yes" --> B09
  PF -- "no" --> PS
  PS -- "yes" --> B08
  PS -- "no" --> PB
  PB -- "yes" --> B04
  PB -- "no" --> PA
  PA -- "no" --> B07
  PA -- "yes" --> PD
  PD -- "yes" --> B05
  PD -- "no" --> PR
  PR -- "yes" --> B06
  PR -- "no" --> B07
  E3 --> PC
  PC -- "unset" --> B10
```

## Invariants and traps

- `toTransferable` slices the underlying `ArrayBuffer`, not the view: the fs bridge hands VFS reads over as `Buffer` views into the whole mounted image, and `bytes.slice().buffer` would post the entire image as one body — enforced at `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:78`.
- The API trust fence reads the `host` header, and `pathFrame` overwrites it with `SYNTHETIC_HOST` (`127.0.0.1`) on every routed request — the page cannot forge an authority — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:418`, constant at `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:32`.
- The 401/403 retry is decided at the first buffered frame and only then flushed to the real sink; a lane that emits chunks before a head can never be retried — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:487` and `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:496`.
- `createWorkerHost` is synchronous on purpose so `handleMessage` exists before boot; frames that arrive before `serve()` queue in arrival order and only `serve()` or `fail()` drains them, so a queue left undrained hangs the page — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:281` and `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:295`.
- An `abort` frame must also evict the request from the boot queue; otherwise `serve()` runs a request its caller gave up on — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/transport/tunnel.ts:275`.
- `setActiveVfs` and `setActiveModuleLoader` are module-level slots, and `requireActiveVfs` / `requireActiveModuleLoader` throw when unset; mounting twice silently rebinds every `node:fs` and `createRequire` caller in the worker — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/storage/active.ts:24`, `vendor/dsh-harness/packages/experimental/webworker-runtime/src/module-system/module-loader.ts:469`.
- `prepareProfile` writes `'[]\n'` over the image's `cordis.yml` before boot; that clobbered file is what makes the effective patch list the image's own — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker-host.ts:442`.
- The log exporter declares `{ default: 2 }` because cordis's scale counts up with verbosity (ERROR 0, WARN 2); an exporter with no level silently drops every `warn`, which is the failure this sink exists to surface — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker-host.ts:335`.
- `worker.ts` imports `./worker-host.ts` directly rather than the package barrel, so the pack-time transform and its `acorn` dependency stay out of the worker bundle — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:13`.
- `installAsyncContextHooks` must run before `installTimerGlobals` so the timer wrappers close over the patched platform — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/worker.ts:29`.
- Overlay entries must stay under `IMAGE_OVERLAY_DIRECTORIES` with no empty, `.` or `..` segment, so an overlay cannot shadow module code or the lowering manifest — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/storage/memory.ts:1173`.
- A module body that still carries import/export syntax makes the loader fail with "rebuild the image": the worker has no transform, so an image packed by anything else cannot be recovered at load — `vendor/dsh-harness/packages/experimental/webworker-runtime/src/module-system/module-loader.ts:406` (not enforced for the packer: the pack-time path is `lowerModuleSource`, `vendor/dsh-harness/packages/experimental/webworker-runtime/src/compile/transform.ts`).

## Verify

```
pnpm run typecheck
pnpm vitest run vendor/dsh-harness/packages/experimental/webworker-runtime/tests/transport/tunnel-server.spec.ts
pnpm vitest run vendor/dsh-harness/packages/experimental/webworker-runtime/tests
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/webworker-runtime/src/node/` | owns the whole Node-compatibility layer: the static module table `createNodeBuiltins` and the replaced-prefix proxies, each shim a behaviour a caller observes | 2 |
| `vendor/dsh-harness/packages/experimental/webworker-runtime/src/shell/` | owns the shell process protocol `isShellStartFrame` / `runShellProcess`, which is the body of `B01` | 2 |
| `vendor/dsh-harness/packages/experimental/webworker-runtime/src/storage/` | owns `MemoryVfs`, image and overlay mounting, lazy archives and the tar parser — `B09`'s most common cause lives here | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/webworker-runtime`
<!-- study:end -->
