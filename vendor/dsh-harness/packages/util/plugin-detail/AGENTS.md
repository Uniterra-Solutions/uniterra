# plugin-detail

<!-- study:begin -->
## Scope

A stateless library that decides what a plugin page shows: the Markdown detail document (a locale `meta.detail` file, otherwise the package README), the image destinations a document writes, and the read-only file sources those reads go through (a local package directory, or published npm versions on public CDNs). Callers get either a decoded document `{ origin, path, markdown }`, a resolved image `{ path, mediaType }`, a bounded file's bytes, or a `DetailFailure` whose `reason` they map to a UI or HTTP status; this directory owns the selection order, the size and containment limits, and the failure kinds, and owns no `ctx`, registration, or state ([README.md](README.md#document-order) states the same order).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported `readPackageDocument` | `readPackageDocument(files, dir, languages, maxBytes, signal)` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:99` |
| exported `languageChain` | `languageChain('zh-CN')` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:16` |
| exported `markdownOf` | `markdownOf(bytes)` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:73` |
| exported `detailImage` | `detailImage(document, authored)` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:127` |
| exported `detailImageResponse` | `detailImageResponse(outcome, cacheControl)` | `vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:23` |
| exported `localFiles` | `localFiles(root, revision)` → `DetailFiles.read` / `.readme` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:115` |
| exported `npmFiles` | `npmFiles(name, version, sources, options)` → `DetailFiles.read` / `.readme` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:261` |
| exported `fetchBody` | `fetchBody(url, maxBytes, signal, options)` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:179` |
| exported `readmeByName` / `readmeName` / `README_NAMES` | `readmeByName(read, dir, maxBytes, signal, names?)` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:94` |
| exported `npmFileSourceOrder` / `NPM_FILE_SOURCES` / `encodePath` / `joinPath` | `npmFileSourceOrder(configured, preferred?)` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:232` |
| class `DetailFailure` (every source throws it) | `error instanceof DetailFailure` → `error.reason` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:11` |
| package entry re-export | `import { readPackageDocument, detailImage } from '@deepseek-ai/dsh-plugin-detail'` | `vendor/dsh-harness/packages/util/plugin-detail/src/index.ts:7` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | locale document | caller gets `{ origin: 'locale', path, markdown }` for the file `meta.detail` named | `if (detail !== undefined)` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:103` | `locale/zh.json` = `{"meta":{"detail":"guide/DETAIL.md"}}` with chain `['zh','en']` → `{origin:'locale', path:'guide/DETAIL.md'}` | the first language of the chain that declares one wins; the README is not read |
| `B02` | named detail file missing | rejects `DetailFailure` `invalid`, never falls back to the README | `if (bytes === undefined)` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:106` | `locale/en.json` names `guide/missing.md` and the source has no such file → `invalid`, message `guide/missing.md, named by meta.detail, does not exist` | cross: `bytes` comes from the caller's `DetailFiles.read` |
| `B03` | README, or nothing | caller gets `{ origin: 'readme', path, markdown }`, or `undefined` when the directory has no README | `return readme === undefined ? undefined : { origin: 'readme', path: readme.path, markdown: markdownOf(readme.bytes) }` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:110` | package with only `README.md` → `{origin:'readme'}`; package with neither locale detail nor README → `undefined` | default; cross: `files.readme` owns the README name order |
| `B04` | malformed locale file | rejects `DetailFailure` `invalid` with the JSON parser's message and the locale path | `catch (error)` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:56` | `locale/zh.json` containing `{` → `invalid`, message starts with `locale/zh.json: ` | the parse that throws is at `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:55` |
| `B05` | invalid `meta.detail` | rejects `DetailFailure` `invalid` (`must be a relative path inside the package`, or `must name a Markdown file`) | `if (value.includes('\\') \|\| /^[A-Za-z][A-Za-z\d+.-]*:/u.test(value) \|\| value.split('/').some(segment => segment === '' \|\| segment === '.' \|\| segment === '..'))` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:35` | `meta.detail` = `../secret.md` → `invalid`; a value not ending `.md`/`.markdown` fails the same way at `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:38` | `if (value === undefined)` (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:32`) is the no-`detail` case and moves to the next language |
| `B06` | language id rejected | a plain `Error` (`Not a language id: …`), not a `DetailFailure`, so the caller's error mapping differs | `if (!LANGUAGE_ID.test(id))` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:18` | `languageChain('../x')` → `Error: Not a language id: ../x` | `LANGUAGE_ID` is `/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u` after `toLowerCase()` (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:8`); `plugin-manager` maps it to `plugin-manager/invalid-language` |
| `B07` | image destination resolved | caller gets `{ path, mediaType }` for PNG, JPEG, GIF, WebP, AVIF, SVG; `undefined` for any other extension | `return mediaType === undefined ? undefined : { path, mediaType }` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:139` | `detailImage('docs/GUIDE.md', 'img/shot.png')` → `{path:'docs/img/shot.png', mediaType:'image/png'}`; `'img/shot.bmp'` → `undefined` | a leading `/` resolves against the files root instead (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:136`); query and fragment are stripped at `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:130` |
| `B08` | escaping image destination | `undefined` — no path, no failure | `if (path === '.' \|\| path.startsWith('../') \|\| path === '..' \|\| posix.isAbsolute(path))` | `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:137` | `detailImage('GUIDE.md', '../../etc/passwd.png')` → `undefined` | a backslash or NUL byte is refused earlier at `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:135`, a malformed percent escape at `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:131` |
| `B09` | image response | `200` with `Content-Type` of the media type, the bytes, and `Cache-Control: cacheControl` | `typeof outcome === 'object'` | `vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:24` | `detailImageResponse({bytes, mediaType:'image/png'}, 'public, max-age=60')` → `200`, `image/png`, `public, max-age=60` | every response also carries `nosniff` and the sandbox CSP (`vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:33`) |
| `B10` | failure response | the reason's status (`413`/`502`/`403`/`503`/`400`), the reason string as `text/plain` body, `Cache-Control: no-store` | `'too-large': 413, 'network': 502, 'denied': 403, 'git-unavailable': 503, 'invalid': 400,` | `vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:12` | `detailImageResponse('too-large', 'public, max-age=60')` → `413`, body `too-large`, `no-store` | the lookup arm is `[FAILURE_STATUS[outcome], outcome, undefined]` at `vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:27` |
| `B11` | no image | `404` with body `not found` and `Cache-Control: no-store` | `outcome === undefined` | `vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:27` | `detailImageResponse(undefined, 'public, max-age=60')` → `404 not found`, no-store | default of the route helper; `invalid` also answers a malformed request |
| `B12` | local path outside the package | reads as absent (`undefined`), not as a failure | `if (inside === '' \|\| inside === '..' \|\| inside.startsWith(`..${sep}`))` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:124` | symlink `pkg/link.md` → `../outside.md`; `files.read('link.md', 100, signal)` → `undefined` | the root is realpath'd first (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:121`); a directory also reads absent (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:126`) |
| `B13` | size limit | rejects `DetailFailure` `too-large` (`… exceeds N bytes`) | `if (info.size > maxBytes) throw tooLarge(path, maxBytes)` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:127` | 20-byte `pkg/big.md` with `maxBytes` 10 → rejects `{reason:'too-large'}` | remote reads hit the same reason from `content-length` (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:203`) and from the streamed size (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:212`) |
| `B14` | non-2xx fetch | caller gets `{ ok: false, status }` and the body is cancelled, instead of a throw | `if (!answer.ok)` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:199` | `fetchBody('https://a.example/missing', 10, signal, options)` → `{ok:false, status:404}` | a same-origin redirect is followed up to `MAX_REDIRECTS = 3` (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:168`), so a loop ends here with `302`; a 2xx returns `{ ok: true, bytes }` |
| `B15` | npm 404 vs other CDN | `404` from a CDN reads as `undefined` (the package has no such file) and stops the chain; any other status, or a `network` failure, asks the next CDN | `if (body.status === 404) return undefined` | `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:271` | jsDelivr offline, unpkg `502`, npmmirror `200` for `docs/A B.md` → the body from npmmirror | a non-`network` `DetailFailure` (`too-large`) rethrows at `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:274`; all sources exhausted → `DetailFailure` `network` at `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:278` |

## Selection paths

```mermaid
flowchart TD
  E1(["readPackageDocument(files, dir, languages, maxBytes, signal)"])
  E2(["languageChain(language)"])
  E3(["detailImage(document, authored)"])
  P1{"catch (error)<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:56"}
  P2["if (value.includes('\\') || /^[A-Za-z][A-Za-z\d+.-]*:/u.test(value) || value.split('/').some(segment => segment === '' || segment === '.' || segment === '..')<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:35"]
  P3{"if (detail !== undefined)<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:103"}
  P4{"if (bytes === undefined)<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:106"}
  P5{"readme === undefined<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:110"}
  P6{"if (!LANGUAGE_ID.test(id))<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:18"}
  P7{"mediaType === undefined<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:139"}
  P8{"if (path === '.' || path.startsWith('../') || path === '..' || posix.isAbsolute(path))<br/>vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:137"}
  B01["B01 locale document selected"]
  B02["B02 named detail file missing"]
  B03["B03 README or undefined"]
  B04["B04 malformed locale JSON"]
  B05["B05 invalid meta.detail"]
  B06["B06 language id rejected"]
  B07["B07 image resolved or undefined by extension"]
  B08["B08 escaping image destination"]
  D1(["lower-case id, each shorter prefix, then en"])
  E1 --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "yes" --> P4
  P3 -- "no (or no locale file declares one)" --> P5
  P4 -- "yes" --> B02
  P4 -- "no" --> B01
  P5 -- "README found" --> B03
  P5 -- "readme === undefined" --> B03
  E2 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> D1
  E3 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P7
  P7 -- "mediaType === undefined" --> B07
  P7 -- "supported extension" --> B07
```

```mermaid
flowchart TD
  E4(["detailImageResponse(outcome, cacheControl)"])
  E5(["localFiles(root, revision).read(path, maxBytes, signal)"])
  E6(["fetchBody(url, maxBytes, signal, options)"])
  E7(["npmFiles(name, version, sources, options).read(path, maxBytes, signal)"])
  P9{"typeof outcome === 'object'<br/>vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:24"}
  P10{"'too-large': 413, 'network': 502, 'denied': 403, 'git-unavailable': 503, 'invalid': 400,<br/>vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:12"}
  P11{"outcome === undefined<br/>vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:27"}
  P12["if (inside === '' || inside === '..' || inside.startsWith(`..${sep}`))<br/>vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:124"]
  P13{"if (info.size > maxBytes) throw tooLarge(path, maxBytes)<br/>vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:127"}
  P14{"if (!answer.ok)<br/>vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:199"}
  P15{"if (body.status === 404) return undefined<br/>vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:271"}
  B09["B09 image answer 200 with cacheControl"]
  B10["B10 failure reason to status, no-store"]
  B11["B11 no image, 404 not found"]
  B12["B12 local path outside root reads absent"]
  B13["B13 over maxBytes, too-large"]
  B14["B14 non-2xx, ok:false with status"]
  B15["B15 npm 404 undefined, else next CDN"]
  D2(["regular file inside root, bytes"])
  D3(["2xx within maxBytes, ok:true with bytes"])
  D4(["next CDN, or network when all fail"])
  E4 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> P10
  P10 --> B10
  E5 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> D2
  E6 --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> D3
  E7 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> D4
```

## Invariants and traps

- The alternate-case locale name is a fallback only for a *missing* file: `if (bytes === undefined) continue` (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:52`) tries `locale/zh-CN.json` after `locale/zh-cn.json`, but a lower-case file that exists and declares no `meta.detail` hits `break` immediately (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:61`), so the upper-case variant of the same language is never read.
- Selection fails loud: a malformed locale JSON, an invalid `meta.detail`, and a missing named file all throw `invalid` and are never answered with the README (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:57`, `vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:106`).
- `detailPath` is the validator behind `meta.detail` but is **not** exported from the package entry (`vendor/dsh-harness/packages/util/plugin-detail/src/index.ts:11`), so the only way to reach its rules is through `readPackageDocument`; widening the export makes its four `invalid` messages public.
- A document-relative image destination may climb directories inside the files root and is rejected only when the normalized path leaves it (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:136`), so `'../img/x.png'` from `docs/GUIDE.md` resolves to `img/x.png` and is served.
- Only a `200` carries the caller's `cacheControl`; `404` and every failure are `no-store` (`vendor/dsh-harness/packages/util/plugin-detail/src/response.ts:32`), which is what keeps a transient `network` failure from being cached by a client.
- `localFiles.read` realpaths both the root and the target and compares with `relative`, so a symlink out of the package reads as absent rather than as a failure (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:121`).
- Cancellation wins over the failure kind: a rejected `fetch` calls `signal.throwIfAborted()` and `options.lifetime.throwIfAborted()` before wrapping, so a disposed service rejects with its own reason, not with `DetailFailure` `network` (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:188`).
- `fetchBody` follows a redirect only within the original URL's origin; a cross-origin or unparsable `location`, or a missing one, stops the loop and returns the `3xx` as `{ ok: false, status }` (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:193`).
- The two sources' `key`s are `local:<root>@<revision>` (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:117`) and `npm:<name>@<version>` (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:263`); the interface promises two sources with the same key read the same bytes, so a cache keyed on it survives a reinstall only because `revision` is in it.
- `markdownOf` strips one leading UTF-8 BOM and one leading YAML front matter block, never a later one (`vendor/dsh-harness/packages/util/plugin-detail/src/document.ts:74`).
- `README_NAMES` order is only a ranking: `readmeName` matches `^readme(?:\.md|\.markdown)?$` case-insensitively and breaks ties by code-unit order (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:56`, `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:78`).
- A preferred npm CDN that is not configured is ignored, and a configured one not in `preferred` keeps its configured order (`vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:233`).
- `npmFiles` assumes `sources` is non-empty ("never empty", `vendor/dsh-harness/packages/util/plugin-detail/src/files.ts:257`); an empty array falls through to `DetailFailure` `network` with an empty message — not enforced at runtime.
- `src/types.ts` is types only; its `DetailFailureReason` union is the closed set every failure and every HTTP status in this package is keyed by (`vendor/dsh-harness/packages/util/plugin-detail/src/types.ts:9`).

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/util/plugin-detail/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/` holds four modules (`document`, `files`, `response`, `types`) behind one package entry, and `tests/` owns no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/plugin-detail`
<!-- study:end -->
