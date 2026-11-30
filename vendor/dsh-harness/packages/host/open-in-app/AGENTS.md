# @deepseek-ai/dsh-host-open-in-app

<!-- study:begin -->
## Scope

The host half of "Open In": it answers three browser-facing HTTP routes that tell the Web client which catalog applications this machine can actually open a workspace directory with, serve one application's icon, and launch one application on one absolute directory. The catalog is a compile-time whitelist; every offered entry is backed by a launcher this host verifiably holds (a `.app` bundle, an executable on disk, or a PATH resolution), resolved once per plugin life. Every route first asks the composition's `connection` service for a trust rejection, so the Host/Origin fence and browser authentication gate all catalog, icon, and launch results. Launch is detached and credential-scrubbed; the caller's only feedback is the HTTP status the route returns.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | mount `@deepseek-ai/dsh-host-open-in-app` with `probeTimeoutMs` / `iconTimeoutMs` / `launchWatchMs` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:138` |
| HTTP `GET /open-in-app/apps` | `GET /open-in-app/apps` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:193` |
| HTTP `GET /open-in-app/icon/<id>` (prefix route) | `GET /open-in-app/icon/cursor` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:206` |
| HTTP `POST /open-in-app/open` | `POST /open-in-app/open` body `{"app":"cursor","path":"/w"}` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:241` |

Route paths are constants in the browser-safe `./shared` subpath (`vendor/dsh-harness/packages/host/open-in-app/src/shared.ts:11`, `:17`, `:23`), imported by both this package and `dsh-client-ui-open-in-app`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | trust fence refusal / admission | admitted requests reach the route body; a rejection ends the response with an empty `401` or `403` and no route code runs | `if (rejection === undefined) return false` — the quoted line is the admission test, its false arm is the refusal (`connectionOf(ctx).requestRejection(req)`, previous line) | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:187` | browser with a valid login cookie: admitted; same URL from a foreign `Host` header: `403` empty | gate at `index.ts:197`, `:210`, `:245`; cross: `dsh-client-connection` owns the predicate (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:130` `if (!this.isTrusted(request)) return { rejection: 403 }`, `:131` `401`) |
| `B02` | wrong method | `405` with an `allow` header naming the one supported method, JSON never produced | `if (req.method !== 'GET') {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:198` | `POST /open-in-app/apps` → `405`, `allow: GET`; `GET /open-in-app/open` → `405`, `allow: POST` | same predicate at `index.ts:211` (icon, `GET`) and `index.ts:246` (open, `POST`); header set at `index.ts:100` |
| `B03` | apps payload from the single resolution | `200` `{"apps":[...]}`: the resolved map's keys in catalog order, `cache-control: no-store` | `resolutions ??= resolveOpenInAppApps(config.probeTimeoutMs, catalogInternals())` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:157` | second `GET /open-in-app/apps` after installing a new editor: unchanged list | the default path of the apps route (`index.ts:202`); one pass per plugin life, so an install appears only after restart; config `probeTimeoutMs` required, `1..600_000` (`boundedMs`, `index.ts:70`) |
| `B04` | SSH launch | `200` `{"apps":[]}` and no probing at all; every icon and launch for an id answers as unavailable | `if (resolved.ssh) {` | `vendor/dsh-harness/packages/host/open-in-app/src/resolver.ts:651` | process layer carries `SSH_CONNECTION` → `{"apps":[]}`, the Web header hides Open In | cross: `dsh-launch-environment` owns the fact, read once at `index.ts:139`; the per-entry path returns `null` the same way (`resolver.ts:616`), so `refreshResolution` cannot resurrect an entry; an unsupported platform drops every entry through the spec lookup (`resolver.ts:451`); the fact comes from the inherited process layer, so project/user `.env` values cannot set it |
| `B05` | display-gated CLI launcher | the entry is absent from the apps list even though its executable is on PATH; a later `POST /open-in-app/open` for it answers `400 unknown or unavailable app` | `if (locator.requiresDesktop === true && !canOpenNativePath({` | `vendor/dsh-harness/packages/host/open-in-app/src/resolver.ts:507` | Linux host with no `DISPLAY`/`WAYLAND_DISPLAY`: `filemanager` (`xdg-open`) missing from `{"apps":[...]}` | only `desktopCli('xdg-open')` sets the flag (`vendor/dsh-harness/packages/host/open-in-app/src/catalog.ts:202`); cross: `dsh-native-command`'s `canOpenNativePath` owns the display test |
| `B06` | icon served | `200` with `content-type: image/png` or `image/svg+xml`, `cache-control: public, max-age=3600`, extracted bytes as the body | `const app = OPEN_IN_APP_CATALOG.find(entry => entry.id === id)` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:219` | `GET /open-in-app/icon/cursor` → `200 image/png` | the default path of the icon route; needs a resolved entry (`index.ts:224`) and a non-null extraction (`index.ts:229`); headers at `index.ts:234-237`; extraction cached per id (`index.ts:159-167`) |
| `B07` | icon not available | `404` with `{"code":"not-found","message":"no icon for <id>"}` — one body shape for three different misses | `if (app === undefined) {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:220` | `GET /open-in-app/icon/nonesuch` → `404` | the id not being in the catalog (`:220`), no resolved entry (`:225`), and extraction returning null (`:230`) all emit the same `noIcon()` body (`:218`); the browser renders a generic glyph |
| `B08` | media type refused | `415` with `{"code":"unsupported-media-type","message":"content-type must be application/json"}`; the body is never read | `if (essence !== 'application/json') {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:253` | `POST /open-in-app/open` with `content-type: multipart/form-data` → `415` | essence is the header before `;`, trimmed and lower-cased (`index.ts:252`); a missing header stringifies to `'undefined'`, so it is `415` too |
| `B09` | body over the ceiling | `413` with `{"code":"payload-too-large","message":"request body is too large"}`; the rest of the socket is drained, not cut | `if (size > MAX_BODY_BYTES) {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:113` | `POST /open-in-app/open` with an 80 KiB JSON body → `413` | ceiling `const MAX_BODY_BYTES = 64 * 1024` (`index.ts:89`); `readBoundedBody` returns null and drains with `req.resume()` (`index.ts:115`); the null is answered at `index.ts:265` |
| `B10` | malformed body | `400` with `{"code":"bad-request","message":"request body must be JSON with string \"app\" and \"path\""}` | `if (parsed === null) {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:270` | body `{"app":7,"path":"/tmp"}`, `null`, `7`, or `not json` → `400` | parse failure, non-object, and non-string fields collapse to null in `parseOpenBody` (`index.ts:134`, `JSON.parse` at `:127`) |
| `B11` | unknown or unavailable app | `400` with `{"code":"bad-request","message":"unknown or unavailable app: <id>"}`; nothing is launched | `if (app === undefined \|\| resolved === undefined) {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:276` | `{"app":"vscode","path":"/tmp/w"}` on a host without VS Code → `400` | one arm for "not in the catalog" and "resolved away" (`B04`, `B05`, `B15`), so the message is identical; lookup at `index.ts:274-275` |
| `B12` | relative or empty path | `400` with `{"code":"bad-request","message":"path must be an absolute directory path"}` | `if (parsed.path === '' \|\| !isAbsolute(parsed.path)) {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:280` | `{"app":"cursor","path":"relative/dir"}` → `400`, no `stat` | the empty-string arm exists because `''` would otherwise reach the `stat` and answer `404` (`index.ts:286`) |
| `B13` | path is not a directory | `404` with `{"code":"not-found","message":"directory does not exist: <path>"}` | `if (!directory) {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:291` | `{"app":"cursor","path":"/w/missing"}` → `404` | `directory` is `stat().isDirectory()`; any `stat` rejection (ENOENT and EACCES alike) collapses to `false` (`index.ts:287-290`), so an unreadable directory is indistinguishable from a missing one |
| `B14` | launch accepted | `200` `{"ok":true}` — the only success body on the open route | `if (outcome === 'launched') {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:304` | `{"app":"finder","path":"/w"}` on macOS → `200 {"ok":true}` | the default path of the open route; `launched` means "did not fail inside `launchWatchMs`", not "app exited" (`resolver.ts:90`), and the child is unrefed (`resolver.ts:87`) |
| `B15` | stale launcher refresh | the one entry is re-resolved and the launch retried once: `502` `{"code":"launch-failed","message":"failed to launch <id>"}` when the fresh launcher also fails or no longer resolves, `200 {"ok":true}` when it launches; a dropped id disappears from the next `GET /open-in-app/apps` and its icon becomes `404` | `if (outcome === 'missing') {` | `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:296` | uninstall Cursor, then `POST /open-in-app/open {"app":"cursor",...}` → retry once, then `502`, and `{"apps":[...]}` no longer lists `cursor` | `refreshResolution` deletes the icon cache entry (`index.ts:176`) and removes the id from the map when nothing proves it (`index.ts:178`); the retry reuses `launchWatchMs`; `missing` is classified from `ENOENT` only (`resolver.ts:676`), and a fallback launcher that vanishes yields `missing` too (`resolver.ts:759`) |

Excluded as internal, each changing only which helper runs: the locator-kind dispatch and first-verified-wins loop (`resolver.ts:468`, `:629-632`), the fallback launcher for Xcode (`resolver.ts:755-759`), the per-locator verification chains (`resolver.ts:482-591`), registry parsing (`resolver.ts:274`), and the icon extraction strategies (`icons.ts:150-160`) — their caller-visible effect is already the content of `B03`, `B06`, `B14`, `B15`.

## Selection paths

```mermaid
flowchart TD
  E1(["GET /open-in-app/apps"])
  E2(["GET /open-in-app/icon/<id>"])
  E3(["POST /open-in-app/open"])
  FA{"if (rejection === undefined) return false<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:187"}
  FB{"if (rejection === undefined) return false<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:187"}
  FC{"if (rejection === undefined) return false<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:187"}
  MA{"if (req.method !== 'GET') {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:198"}
  MB{"if (req.method !== 'GET') {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:211"}
  MC{"if (req.method !== 'POST') {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:246"}
  S1{"if (resolved.ssh) {<br/>vendor/dsh-harness/packages/host/open-in-app/src/resolver.ts:651"}
  S2{"if (locator.requiresDesktop === true && !canOpenNativePath({<br/>vendor/dsh-harness/packages/host/open-in-app/src/resolver.ts:507"}
  IC{"const app = OPEN_IN_APP_CATALOG.find(entry => entry.id === id)<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:219"}
  C{"if (essence !== 'application/json') {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:253"}
  SZ{"if (size > MAX_BODY_BYTES) {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:113"}
  P{"if (parsed === null) {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:270"}
  A{"if (app === undefined || resolved === undefined) {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:276"}
  AB{"if (parsed.path === '' || !isAbsolute(parsed.path)) {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:280"}
  DIR{"if (!directory) {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:291"}
  OUT{"if (outcome === 'missing') {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:296"}
  L{"if (outcome === 'launched') {<br/>vendor/dsh-harness/packages/host/open-in-app/src/index.ts:304"}
  B01["B01 fence: 401/403 empty body"]
  B02["B02 wrong method: 405 + allow"]
  B03["B03 apps payload: 200 {apps:[...keys]}"]
  B04["B04 SSH: 200 {apps:[]}"]
  B05["B05 no display: entry omitted"]
  B06["B06 icon served: 200 image bytes"]
  B07["B07 icon miss: 404 not-found"]
  B08["B08 media type: 415"]
  B09["B09 oversized body: 413"]
  B10["B10 malformed body: 400"]
  B11["B11 unknown/unavailable app: 400"]
  B12["B12 relative/empty path: 400"]
  B13["B13 not a directory: 404"]
  B14["B14 launch accepted: 200 {ok:true}"]
  B15["B15 stale launcher: retry once, then 502 or 200"]
  E1 --> FA
  E2 --> FB
  E3 --> FC
  FA -- "no" --> B01
  FB -- "no" --> B01
  FC -- "no" --> B01
  FA -- "yes (admitted)" --> MA
  FB -- "yes (admitted)" --> MB
  FC -- "yes (admitted)" --> MC
  MA -- "yes" --> B02
  MB -- "yes" --> B02
  MC -- "yes" --> B02
  MA -- "no" --> S1
  MB -- "no" --> IC
  S1 -- "yes (SSH)" --> B04
  S1 -- "no" --> S2
  S2 -- "yes (headless)" --> B05
  S2 -- "no" --> B03
  IC -- "found" --> B06
  IC -- "undefined" --> B07
  MC -- "no" --> C
  C -- "yes" --> B08
  C -- "no" --> SZ
  SZ -- "yes" --> B09
  SZ -- "no" --> P
  P -- "yes" --> B10
  P -- "no" --> A
  A -- "yes" --> B11
  A -- "no" --> AB
  AB -- "yes" --> B12
  AB -- "no" --> DIR
  DIR -- "yes" --> B13
  DIR -- "no" --> OUT
  OUT -- "yes (refresh, retry once)" --> B15
  OUT -- "no" --> L
  L -- "yes" --> B14
  L -- "no" --> B15
```

## Invariants and traps

- **The fence runs before any route logic, body read, or resolution.** Each handler is `if (rejected(req, res)) return` as its first statement (`index.ts:197`, `:210`, `:245`); moving any check above it exposes catalog and launch results unauthenticated.
- **The apps route and the open route read the same map.** `availability()` returns the single memoized promise (`index.ts:156-157`), so a listed id has a verified launcher and a launch can only fail through `B15`'s in-place refresh.
- **A missing `resolveExecutable` must fail loud.** `resolveInternals` throws at `resolver.ts:138` rather than defaulting to a function that resolves nothing; the plugin supplies the subprocess capability at `index.ts:143`.
- **The icon cache must be invalidated before the entry is replaced.** `refreshResolution` deletes `icons` for the id (`index.ts:176`) before writing the fresh launch, or the old icon outlives the old launcher.
- **The body ceiling counts received bytes and the socket is drained** (`index.ts:112-115`), so the `413` is a readable response and not a connection reset.
- **`launched` means "survived the watch window".** The child is `unref()`ed and never killed (`resolver.ts:87`, `:90`); `launchWatchMs` bounds the request's wait, not the application's life (`index.ts:63-66`).
- **Launched applications never inherit harness credentials.** The child environment is `scrubbedParentEnv()` overlaid with adapter entries only (`resolver.ts:80`).
- **Routes are registrations.** All three go through `ctx.effect(...)` (`index.ts:193`, `:206`, `:241`), so disposing the fiber removes the routes.
- **Not enforced:** nothing checks that a deployed browser bundle's `./shared` route constants match this host's; a stale bundle simply `404`s (`vendor/dsh-harness/packages/host/open-in-app/src/shared.ts:11`).

## Verify

```
pnpm vitest run packages/host/open-in-app/tests/host-routes.spec.ts   # run from vendor/dsh-harness
pnpm vitest run packages/host/open-in-app
```

`host-routes.spec.ts` boots the real WebServer through the vendored Loader with a stub `connection` and stubbed host commands (`vendor/dsh-harness/packages/host/open-in-app/tests/host-routes.spec.ts:51`), and asserts every status above; `resolver.spec.ts` and `icons.spec.ts` cover the locator and extraction paths; `launch-detached.spec.ts` covers the watch-window settlement.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/host/open-in-app`
<!-- study:end -->
