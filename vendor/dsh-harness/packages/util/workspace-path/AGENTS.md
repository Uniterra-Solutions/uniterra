# dsh-util-workspace-path

<!-- study:begin -->
## Scope

Browser-safe, filesystem-free spelling layer shared by Workspace-facing client and controller packages: given a
path string and (optionally) a Session workspace root, the caller gets back the same file named for a different
audience — a Host-facing absolute path, a Workspace-relative display path, a `~`-abbreviated display path, a
leading directory plus a final segment, a `dsh-resource://file/…` address, or an authenticated
`api/file?path=…` URL. Every decision is lexical: it recognizes POSIX, Windows-drive and UNC spellings and never
touches a filesystem. The unit also owns the `dsh-resource://file/…` grammar and its parser, so a caller that
builds an address and a caller that reads one back both go through this directory.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `isAbsoluteWorkspacePath` | `isAbsoluteWorkspacePath('C:/x/y.txt')` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:17` |
| `resolveWorkspacePath` | `resolveWorkspacePath(cwd, path)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:27` |
| `abbreviateHomePath` | `abbreviateHomePath(path, home?)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:42` |
| `workspaceTitleOf` | `workspaceTitleOf('/a/b/')` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:58` |
| `pathPartsOf` | `pathPartsOf('/a/b.txt')` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:73` |
| `fileAddressFor` | `fileAddressFor(sessionId, cwd, path)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:92` |
| `relativizeToCwd` | `relativizeToCwd(text, cwd)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:107` |
| `fileMediaUrl` | `fileMediaUrl(base, path)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:120` |
| `sessionFileAddress` | `sessionFileAddress(sessionId, path)` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:65` |
| `absoluteFileAddress` | `absoluteFileAddress('/a/b.txt')` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:76` |
| `parseFileAddress` | `parseFileAddress(address)` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:89` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | absolute classification | returns `true` for a POSIX absolute, a Windows drive path or a UNC path; `false` (Workspace-relative) otherwise | `path.startsWith('/') \|\| isWindowsStylePath(path)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:18` | `isAbsoluteWorkspacePath('C:/x/y.txt')` → `true` | default is `false`; the drive/UNC spelling is `isWindowsStylePath` at `.../src/index.ts:9` |
| `B02` | resolve: absolute passthrough | returns `path` byte for byte, no joining, no separator rewrite | `isAbsoluteWorkspacePath(path)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:28` | `resolveWorkspacePath('/ws', '/etc/hosts')` → `/etc/hosts` | the same unchanged return happens when no workspace root is known: `cwd === undefined \|\| cwd === ''` (`.../src/index.ts:29`) |
| `B03` | resolve: join onto cwd | returns `<cwd-with-trailing-separators-trimmed><sep><path-with-leading-./-dropped>`; `\` for a Windows root, otherwise `/` | ``isWindowsStylePath(cwd) && cwd.includes('\\') ? '\\' : '/'`` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:30` | `resolveWorkspacePath('/home/me/ws/', './src/a.ts')` → `/home/me/ws/src/a.ts` | default path of this entry point; the leading-`./` strip is `path.replace(/^(?:\.?[/\\])+/, '')` at `.../src/index.ts:32` |
| `B04` | abbreviate: unchanged | returns `path` as given — no `~`, no trimming | `home === undefined \|\| home === ''` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:43` | `abbreviateHomePath('/home/ys/notes.txt')` → `/home/ys/notes.txt` | default path of this entry point; also unchanged for a Windows spelling of either argument (`.../src/index.ts:44`), a home of `/` (`.../src/index.ts:46`), and any path outside the home (`.../src/index.ts:49`) |
| `B05` | abbreviate: under home | returns `~` plus the remainder, so the display form starts with `~/` | ``path.startsWith(`${root}/`)`` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:48` | `abbreviateHomePath('/home/ys/notes.txt', '/home/ys')` → `~/notes.txt` | the home itself (trailing slashes ignored) returns exactly `~`: `path.replace(/\/+$/, '') === root` (`.../src/index.ts:47`) |
| `B06` | workspace title | returns the final non-empty segment; a separator-only path returns the empty string | `Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:60` | `workspaceTitleOf('/a/b/')` → `b`; `workspaceTitleOf('/')` → `''` | default path is the segment after the last separator; trailing separators are dropped first (`.../src/index.ts:59`) |
| `B07` | path split: separator-only | returns `{ directory: '', name: path }` — the whole input is the name, separators included | `trimmed === ''` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:75` | `pathPartsOf('/')` → `{ directory: '', name: '/' }` | default path is the split at the last `/` or `\`, with the directory slice keeping its separator (`.../src/index.ts:76`) |
| `B08` | address: session-relative | returns `dsh-resource://file/session/<id>/<relative path>`; a path inside the root is made relative, the root itself yields an empty trailing path | `!isAbsoluteWorkspacePath(normalized)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:94` | `fileAddressFor('s1', '/ws', 'src/a.ts')` → `dsh-resource://file/session/s1/src/a.ts` | inside-root slice at `.../src/index.ts:97`; exact root returns the address with an empty path (`.../src/index.ts:96`) |
| `B09` | address: absolute kept | returns `dsh-resource://file/session/<id>/<absolute path>`, keeping the leading `/`; an unknown root forces this form | `cwd === undefined ? '' : cwd.replace(/\\/g, '/').replace(/\/+$/, '')` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:95` | `fileAddressFor('s1', undefined, '/etc/hosts')` → `dsh-resource://file/session/s1//etc/hosts` | default path of this entry point, reached from `.../src/index.ts:98`; the empty `root` disables both relative tests |
| `B10` | relativize for display | returns the path with the workspace root and one separator removed; unchanged when it is not rooted there | ``text.startsWith(`${root}/`) \|\| text.startsWith(`${root}\\`)`` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:110` | `relativizeToCwd('/ws/src/a.ts', '/ws')` → `src/a.ts` | default is `text` unchanged when `cwd === undefined \|\| cwd === ''` (`.../src/index.ts:108`) or when the prefix does not match (`.../src/index.ts:111`) |
| `B11` | media URL: reject | returns `undefined` instead of a URL for a non-HTTP(S)/non-`dsh-app://app/` base, a relative path, a network-path prefix, or a control character | `(!/^https?:/u.test(base) && !base.startsWith('dsh-app://app/')) \|\| !isAbsoluteWorkspacePath(path)` | `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:121` | `fileMediaUrl('ftp://x/', '/a.txt')` → `undefined` | network-prefix and control-character rejections are the next clause (`.../src/index.ts:122`); default is `api/file?path=…` on the given base (`.../src/index.ts:123`) |
| `B12` | absolute address: UNC | returns `dsh-resource://file/absolute//server/share/…` — one empty first segment preserved | `normalized.startsWith('//')` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:78` | `absoluteFileAddress('\\\\server\\share\\x.txt')` → `dsh-resource://file/absolute//server/share/x.txt` | default is the leading `/` dropped and no empty segment (`.../src/file-address.ts:79`); drive and POSIX forms are the other arms of `.../src/file-address.ts:80` |
| `B13` | parse: session scope | returns `{ scope: 'session', sessionId, path }` with every segment decoded; an id-less or path-less session address returns `undefined` | `scope === 'session'` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:94` | `parseFileAddress('dsh-resource://file/session/s1/a%20b.txt')` → `{ scope: 'session', sessionId: 's1', path: 'a b.txt' }` | the reject is `id === undefined \|\| id === '' \|\| segments.length === 0` (`.../src/file-address.ts:96`); leading `/` stays in `path` |
| `B14` | parse: absolute scope | returns `{ scope: 'absolute', path }` — a drive segment keeps no leading `/`, a UNC address keeps `//`, any other absolute path gets its `/` back | `scope === 'absolute'` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:99` | `parseFileAddress('dsh-resource://file/absolute/C:/x/y.txt')` → `{ scope: 'absolute', path: 'C:/x/y.txt' }` | drive test `isDriveSegment(segments[0])` (`.../src/file-address.ts:105`); UNC detection `rest[0] === '' && rest.length > 1` (`.../src/file-address.ts:101`) |
| `B15` | parse: not an address | returns `undefined` for a wrong prefix, an unknown scope, an empty path, or a malformed percent escape — it never throws | `!address.startsWith(FILE_ADDRESS_PREFIX)` | `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:91` | `parseFileAddress('dsh-resource://dir/s1/a.txt')` → `undefined` | default path of this entry point; the other rejects are `.../src/file-address.ts:103`, `.../src/file-address.ts:107`, and the `URIError` catch at `.../src/file-address.ts:108` |

`sessionFileAddress` has no row: it is a single template expression with no conditional — the only callers-visible
difference is the `\`-to-`/` rewrite and the leading-`./` strip at
`vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:66`, which every session address inherits.

## Selection paths

```mermaid
flowchart TD
  E1(["isAbsoluteWorkspacePath(path)"])
  E2(["resolveWorkspacePath(cwd, path)"])
  E3(["abbreviateHomePath(path, home?)"])
  E4(["workspaceTitleOf(path)"])
  E5(["pathPartsOf(path)"])
  E6(["fileAddressFor(sessionId, cwd, path)"])
  E7(["relativizeToCwd(text, cwd)"])
  E8(["fileMediaUrl(base, path)"])
  E9(["absoluteFileAddress(path)"])
  E10(["parseFileAddress(address)"])

  E1 --> B01["B01 absolute vs relative — `path.startsWith('/') || isWindowsStylePath(path)`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:18"]
  E2 --> D2{"isAbsoluteWorkspacePath(path)<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:28"}
  D2 -- "yes" --> B02["B02 absolute passthrough"]
  D2 -- "no" --> B03["B03 join onto cwd — `isWindowsStylePath(cwd) && cwd.includes('\\\\') ? '\\\\' : '/'`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:30"]
  E3 --> D3{"home === undefined || home === ''<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:43"}
  D3 -- "yes" --> B04["B04 unchanged"]
  D3 -- "no" --> B05["B05 under home — `path.startsWith(`${root}/`)`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:48"]
  E4 --> B06["B06 final segment — `Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\\\'))`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:60"]
  E5 --> B07["B07 separator-only — `trimmed === ''`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:75"]
  E6 --> D6{"!isAbsoluteWorkspacePath(normalized)<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:94"}
  D6 -- "yes" --> B08["B08 session-relative"]
  D6 -- "no" --> B09["B09 absolute kept — `cwd === undefined ? '' : cwd.replace(/\\\\/g, '/').replace(/\\\\/+$/, '')`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:95"]
  E7 --> B10["B10 strip workspace root — `text.startsWith(`${root}/`) || text.startsWith(`${root}\\\\`)`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:110"]
  E8 --> B11["B11 reject to undefined — `(!/^https?:/u.test(base) && !base.startsWith('dsh-app://app/')) || !isAbsoluteWorkspacePath(path)`<br/>vendor/dsh-harness/packages/util/workspace-path/src/index.ts:121"]
  E9 --> B12["B12 UNC — `normalized.startsWith('//')`<br/>vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:78"]
  E10 --> D10{"scope === 'session'<br/>vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:94"}
  D10 -- "yes" --> B13["B13 session scope"]
  D10 -- "no" --> D11{"scope === 'absolute'<br/>vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:99"}
  D11 -- "yes" --> B14["B14 absolute scope"]
  D11 -- "no" --> B15["B15 undefined — `!address.startsWith(FILE_ADDRESS_PREFIX)`<br/>vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:91"]
```

## Invariants and traps

- **Every helper is lexical.** No function here reads the filesystem or canonicalizes `.`/`..`; `resolveWorkspacePath` joins strings and `parseFileAddress` deliberately does not resolve dot segments — enforced by the sole import here being another module of this package (`vendor/dsh-harness/packages/util/workspace-path/src/index.ts:5`) and stated at `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:84`.
- **Leading `/` survives a session address.** `sessionFileAddress` normalizes `\` and strips only `./`, so `/etc/hosts` becomes `dsh-resource://file/session/s//etc/hosts` with two slashes — the strip pattern is `path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')` at `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:66`.
- **`:` stays literal in addresses** so a Windows drive reads as written; every other segment is component-encoded — `encodeSegment` at `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:46`.
- **A malformed escape never throws.** Decoding happens inside one `try` whose `catch` returns `undefined` (`decodeURIComponent` raises `URIError`) — `vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:108`.
- **`fileAddressFor` always returns a session-scoped address.** Only `absoluteFileAddress` builds the Session-less `absolute/…` form, and the Host cannot authorize a read through it — the branch that keeps the absolute path is still a `session` address, `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:98`.
- **UNC round trip depends on the empty first segment.** `absoluteFileAddress` emits one (`vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:80`) and the parser only re-reads it when more segments follow (`vendor/dsh-harness/packages/util/workspace-path/src/file-address.ts:101`); an `absolute//` with nothing behind it parses as `undefined`.
- **Trailing separators are dropped before naming**, so a directory path names itself rather than returning `''` — `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:59` and `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:74`.
- **`resolveWorkspacePath` rewrites separators but does not validate them**: a POSIX-rooted `cwd` with `path` carrying `\` is joined with `/` and the backslashes are kept verbatim in the result — `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:33`. Not enforced; callers pass native spellings.
- **`fileMediaUrl` trusts the path it is given**: percent signs are preserved, so an already-encoded Markdown URL must be decoded by the owner before the call — the URL is built at `vendor/dsh-harness/packages/util/workspace-path/src/index.ts:123` with no re-encoding of `%`.

## Verify

```
pnpm exec vitest run vendor/dsh-harness/packages/util/workspace-path/tests
pnpm run typecheck                       # only when an exported signature or type union changed
pnpm run test:coverage                   # CI gate: per-file 100% on packages/*/*/src
```

The three spec files are `vendor/dsh-harness/packages/util/workspace-path/tests/index.spec.ts`,
`.../tests/file-address.spec.ts` and `.../tests/file-media-url.spec.ts`; each branch above has at least one case
there.

## Nested package roots

None — this directory is a leaf; `src/` holds `index.ts` and `file-address.ts`, and no deeper unit owns an entry
point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e925731 HEAD -- vendor/dsh-harness/packages/util/workspace-path`
<!-- study:end -->
