# @deepseek-ai/dsh-host-frontend-static

<!-- study:begin -->
## Scope

This directory is the SPA dist server for the Web shell: it claims the webserver's single fallback seat and decides what a caller gets for every path no named route matches. It renders the built `index.html` at the dist root and at the configured index path (after Connection's browser authentication, for the browser Peer or for the Peer an in-process read names), serves every other file inside the dist root as public bytes with a minimal MIME table and weak-ETag revalidation, rejects path traversal with 403, and answers a missing or non-file target with an empty 404 — never a broad SPA fallback. It owns no routing, authentication, or injection: Connection owns the token/cookie/401/303 decision, the webserver owns the 405 and 400 guards, the fallback seat, and the index taps this package calls.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported function plugin `apply` | a `cordis.yml` row `- name: '@deepseek-ai/dsh-host-frontend-static'` with `config.distIndex`; requires `webServer` and `connection` (`inject`) | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:133` |
| webserver fallback seat (HTTP) | every HTTP request no named route matches: `GET /`, `GET /index.html`, `GET /app.js`, `HEAD /app.js`, `POST /app.js`, `/..%2f..%2fetc%2fpasswd`, `/missing.js` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:152` |
| in-process read | `ctx.webServer.readResource(request, peer)` routes the same resource with a Peer and skips browser authentication | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:159` |
| ESM exports | `import { name, inject, Config, apply } from '@deepseek-ai/dsh-host-frontend-static'` (function plugin — no default export) | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:28` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | index entry rendered | `200`, `text/html; charset=utf-8`, body is the raw `index.html` through `renderIndex` (structured injection rows, then raw taps) for `peer ?? ctx.connection.browserPeer`, with one `<base href="./">` after the first head tag; no cache headers | `target === distRoot \|\| target === distIndex` and `admitted` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:106` | `GET /` with the launch cookie: the shell HTML arrives with its preload rows and one base | render at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:163`-`:164`; the render Peer is the browser Peer Connection admitted (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:175`); base ordering asserted at `vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:169`-`:172` |
| `B02` | asset served (default of the non-index arm) | `200` with the file's bytes, `content-type` from the table, `cache-control: no-cache` and a weak ETag — the only arm that also serves `.html` files that are not the configured index | `} else {` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:111` | `GET /app.js` → `text/javascript; charset=utf-8`, body `export {}` | default: `preview.html` is an asset, so it gets cache headers and no injections (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:297`-`:303`) |
| `B03` | traversal rejected | empty `403`; no file above the dist root is read | `target !== distRoot && !target.startsWith(distRoot + sep)` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:102` | `GET /..%2f..%2fetc%2fpasswd` | `sep`, not `/`, so a Windows backslash subpath is not mistaken for traversal (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:99`-`:101`); the dist root itself is allowed |
| `B04` | revalidated | empty `304` carrying the same weak ETag and `cache-control: no-cache`, body not read again | `request.headers.get('if-none-match') === cache.etag` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:115` | `GET /app.js` with `if-none-match: W/"<sha1-base64url>"` | the ETag is `W/"` + SHA-1 of the bytes (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:114`), so a rebuild under the same name revalidates to `200` with a new ETag (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:290`-`:294`); an in-process read revalidates identically (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:287`) |
| `B05` | unknown extension | `200` with `content-type: application/octet-stream` | `MIME[extname(target)] ?? 'application/octet-stream'` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:116` | `GET /blob.bin` → `application/octet-stream` | the table is deliberately minimal (`vendor/dsh-harness/packages/host/frontend-static/README.md:108`); `.gz` is served as its own bytes, never a `Content-Encoding` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:55`-`:58`) |
| `B06` | missing target (default of the resource) | empty `404`, no `content-type`, for GET and HEAD alike | `!STATIC_MISS_CODES.has((error as NodeJS.ErrnoException).code)` (`no` arm) | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:121` | `GET /missing.js` (`ENOENT`), `GET /empty` (`EISDIR`), `GET /app.js/child` (`ENOTDIR`), and a missing configured index at `/` and `/index.html` | default: an absent or non-file path is a miss, not the shell; the set is `ENOENT`, `EISDIR`, `ENOTDIR` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:61`-`:65`) |
| `B07` | other filesystem failure | not a 404: over HTTP the request becomes `400` at the webserver's last-resort guard, and an in-process read rejects instead of returning | `if (!STATIC_MISS_CODES.has((error as NodeJS.ErrnoException).code)) throw error` (`throw` arm) | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:121` | `EACCES` on a dist file; `GET /bad%00path` → `400` (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:222`) | a malformed `%` escape throws at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:98`, before the `try`, and reaches the same 400 / rejection (the guard is `vendor/dsh-harness/packages/host/webserver/src/index.ts:549`-`:556`); in-process `read('/bad%00path')` rejects (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:267`) |
| `B08` | other method | `405` with `allow: GET, HEAD`; the request body is never read and this package's resource never runs | `if (req.method !== 'GET' && req.method !== 'HEAD') {` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:676` | `POST /app.js` → `405` | cross: guard owned by the webserver before the fallback owner is called (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:152` is the local registration); the in-process twin is `vendor/dsh-harness/packages/host/webserver/src/index.ts:501` |
| `B09` | index admission refused | the response Connection wrote: by default `401` `text/plain` with `dsh web authentication required; reopen the URL printed by dsh web.`, or `303` + `location: ./` + `set-cookie` when the URL carries the process token as its sole query; the index bytes are not read | `admitted ? undefined : new Response(body, { status, headers })` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:150` | `GET /` with no cookie → `401`; `GET /?token=…` → `303` with `location: ./` (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:113`-`:129`) | cross: `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:263` owns the predicate and the status/body; the local call site is `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:143`. Non-index assets never reach it, so they stay public |
| `B10` | in-process read, no browser auth | the index is served for the supplied Peer with no cookie or token, and the Peer's injection rows are rendered | `peer === undefined ? authorizeIndex(request) : undefined` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:159` | `webServer.readResource(new Request('http://reader.invalid/index.html'), reader)` → `200` with the reader's row | cross: the caller (the webserver) admits the reader, documented at `vendor/dsh-harness/packages/host/webserver/src/index.ts:489`-`:498`; a Peer reaches the render through `peer ?? ctx.connection.browserPeer` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:163`), so HTTP always renders for the shared browser Peer |
| `B11` | index without a head tag | the served document carries no `<base href="./">`, so the shell's app-relative references and the injected rows resolve against the request URL instead of the mount | `/<head(?:\s[^>]*)?>/i` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:164` | an `index.html` whose first element is `<body>` (the spec fixture starts with `<head></head>`, which matches) | the splice is a `.replace`, not a guard: a missing or differently-cased head tag is silent, and only the first head tag is touched. The splice runs after `renderIndex`, which is what puts the base ahead of injected rows |
| `B12` | seat already claimed | the plugin row fails to load with `webserver: fallback already registered`; the existing fallback owner keeps serving | `if (this.fallback !== undefined) {` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:478` | a composition mounting two fallback owners, or a second row of this plugin | cross: throw at `vendor/dsh-harness/packages/host/webserver/src/index.ts:479`; local call site `ctx.webServer.registerFallback` at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:152`, wrapped in `ctx.effect` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:166`) so disposal frees the seat |
| `B13` | `distIndex` missing | the plugin row fails to load (required string), so no seat is claimed and unmatched requests fall to the webserver's `404` | `distIndex: z.string().required()` | `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:40` | a `cordis.yml` row with `config: {}` or a non-string value | the dist root is derived, not configured: `dirname(distIndex)` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:135`), so this one key places both the fence and the index |

Excluded, because the caller cannot tell which way they went: `bytesBody` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:68`-`:75`, only avoids a copy — the bytes are the same); the `MIME` table's individual entries (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:45`-`:59`, data behind `B05`); `createHash` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:114`, the basis of `B04`'s ETag); the `ctx.effect` label string (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:166`); `name`/`inject` (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:28`, `:31`, load-time wiring). Also not a row: the `HEAD` suffix `if (request.method === 'HEAD')` at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:124` returns the same status and headers the content branch above already computed and only drops the body, so it is an invariant (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:124`) rather than a selection that changes anything else — every row above describes a GET response and, for HEAD, that same response without a body (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:140`-`:144`, `:177`-`:181`).

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml row for @deepseek-ai/dsh-host-frontend-static<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:133"])
  E2(["HTTP request: no named route matches<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:152"])
  E3(["ctx.webServer.readResource(request, peer)<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:500"])

  E1 --> P0{"distIndex: z.string().required()<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:40"}
  P0 -- "absent or not a string" --> B13["B13 distIndex missing: row fails to load"]
  P0 -- "string" --> P1{"if (this.fallback !== undefined) {<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:478"}
  P1 -- "yes: seat taken" --> B12["B12 seat already claimed throws"]
  P1 -- "no: seat free" --> D0["ctx.effect(() => ctx.webServer.registerFallback({<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:152"]

  E2 --> P2{"if (req.method !== 'GET' && req.method !== 'HEAD') {<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:676"}
  P2 -- "yes: other method" --> B08["B08 405 Allow: GET, HEAD"]
  P2 -- "no" --> P3{"target !== distRoot && !target.startsWith(distRoot + sep)<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:102"}
  P3 -- "yes: outside the dist root" --> B03["B03 403 traversal"]
  P3 -- "no: inside the dist root" --> P4{"target === distRoot || target === distIndex<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:106"}
  P4 -- "no: any other path" --> D3{"body = await readFile(target)<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:112"}
  P4 -- "yes: index entry" --> P9{"peer === undefined ? authorizeIndex(request) : undefined<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:159"}
  P9 -- "no: a Peer came with the read" --> B10["B10 in-process read, no browser auth"]
  P9 -- "yes: no Peer (HTTP)" --> P5{"admitted ? undefined : new Response(body, { status, headers })<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:150"}
  P5 -- "no: refused" --> B09["B09 index admission refused"]
  P5 -- "yes: admitted" --> D2{"body = renderIndex(await readFile(distIndex, 'utf8'))<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:109"}
  D2 -- "rejects" --> P6{"!STATIC_MISS_CODES.has((error as NodeJS.ErrnoException).code)<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:121"}
  D2 -- "resolves" --> D4{"html => ctx.webServer.renderIndex(html, peer ?? ctx.connection.browserPeer)<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:163"}
  D4 -- "rendered" --> PR{"/<head(?:\s[^>]*)?>/i<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:164"}
  PR -- "head tag matched" --> B01["B01 index entry rendered"]
  PR -- "no head tag" --> B11["B11 index rendered without a base"]
  D3 -- "rejects" --> P6
  D3 -- "resolves" --> P7{"request.headers.get('if-none-match') === cache.etag<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:115"}
  P7 -- "matches" --> B04["B04 304 revalidated"]
  P7 -- "differs" --> P8{"MIME[extname(target)] ?? 'application/octet-stream'<br/>vendor/dsh-harness/packages/host/frontend-static/src/index.ts:116"}
  P8 -- "extension in the table" --> B02["B02 asset served (default)"]
  P8 -- "no entry: octet-stream" --> B05["B05 unknown extension"]
  P6 -- "throw arm: other filesystem error" --> B07["B07 filesystem error rethrown"]
  P6 -- "no arm: ENOENT, EISDIR, ENOTDIR" --> B06["B06 empty 404 (default)"]

  E3 --> P9
```

## Invariants and traps

- The traversal fence compares against `distRoot + sep` and allows `target === distRoot`; replacing `sep` with `'/'` rejects every legitimate subpath on Windows, and dropping the equality arm breaks `/` — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:102` (rationale `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:99`-`:101`).
- Only the exact `distIndex` path and the dist root render as index; another `.html` in the dist is a plain asset, so it gets cache headers, no injections and no base — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:106`, `:116` (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:297`-`:303`).
- Index responses carry no cache headers while every other file carries `cache-control: no-cache` plus a weak SHA-1 ETag — the index headers object is built separately at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:110` and must not gain `...cache`; the ETag is recomputed from the bytes on every request, so a rebuilt file under the same name invalidates the browser copy (`vendor/dsh-harness/packages/host/frontend-static/src/index.ts:114`, `vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:145`-`:146`, `:290`-`:294`).
- `<base href="./">` is spliced after `renderIndex`, which is what places it ahead of structured injection rows and `tapIndex` markup; splicing before the render would put injected preloads ahead of it and change how the shell resolves app-relative URLs — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:163`-`:164` (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:169`-`:172`).
- The splice is a `.replace` keyed on `/<head(?:\s[^>]*)?>/i`: an index without a lower-case-or-attributed head tag silently ships without the base, and only the first head tag is touched — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:164`, not enforced.
- `authorizeIndex` runs only when `peer === undefined`; an in-process read is admitted by its caller and is never re-checked for cookie or token, so adding an unconditional `authorizeIndex` would make every `readResource` fail — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:159` (webserver contract `vendor/dsh-harness/packages/host/webserver/src/index.ts:489`-`:498`).
- The seat is single-owner in the webserver and effect-scoped here: `registerFallback` throws for a second owner, and disposing this plugin's fiber frees the seat, after which unmatched requests are webserver 404s and the seat is claimable again — `vendor/dsh-harness/packages/host/webserver/src/index.ts:478`-`:482`, `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:152`, `:166` (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:226`-`:230`).
- `distRoot` is `dirname(distIndex)`; there is no second root key, so `distIndex` alone moves both the served index and the fence, and a `distIndex` outside the intended dist exposes that directory — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:135`.
- HEAD reuses the GET status and headers with no body (the webserver's writer drops the body), so a new header must be set on `headers`, not on the GET-only response at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:125` — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:124` (`vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:140`-`:144`).
- Reads are per request with no in-memory cache: `readFile` runs on every hit, which is what lets a live rebuild appear on the next fetch — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:109`, `:112`.
- Only `ENOENT`, `EISDIR` and `ENOTDIR` become 404; everything else, including a malformed `%` escape thrown at `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:98` before the `try`, leaves `serveStatic` and becomes a webserver 400 or a rejected in-process read — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:61`-`:65`, `:121` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:549`-`:556`).
- The `MIME` table is the whole content-type contract for assets; an extension nobody listed is `application/octet-stream`, which is a declared limitation rather than an error — `vendor/dsh-harness/packages/host/frontend-static/src/index.ts:116`, `vendor/dsh-harness/packages/host/frontend-static/README.md:108`.

## Verify

```
pnpm exec vitest run packages/host/frontend-static
pnpm exec tsc -b packages/host/frontend-static/tsconfig.json
```

The spec is a REAL-composition boot (a test-only `cordis.yml` through the vendored Loader mounting credentials-local, host-webserver, client-connection and this plugin) and observes only the HTTP surface plus `readResource` — `vendor/dsh-harness/packages/host/frontend-static/tests/frontend-static.spec.ts:1`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/packages/host/frontend-static/tests/` holds the package's own REAL-composition spec, not a unit, and `locale/*.json` is exported for consumers but read by no code here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/host/frontend-static`
<!-- study:end -->
