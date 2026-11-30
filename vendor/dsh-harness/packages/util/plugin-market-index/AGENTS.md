# plugin-market-index

<!-- study:begin -->
## Scope

This is the executable rule set for format 1 of the plugin market index, the single JSON document that lists installable DSH bundles. A caller hands in an already-parsed JSON value plus the absolute URL the document was fetched from, and gets back either a normalized `MarketIndex` (unknown members dropped, absent metadata groups and lists filled, relative icons absolute, each plugin's `versions` in descending SemVer precedence) or a `MarketIndexError` naming the JSON path of the first violated rule. `marketInstallTarget()` turns one validated version into the pinned pnpm install spec. There is no service, no state, and no I/O: validation is the whole product, and every caller-visible difference is either a field value in the returned index or the `path`/`reason` of the thrown error. Index readers (`packages/boot/plugin-market`) and index generators (`apps/plugin-market-generator`) share it, so a rule relaxed here changes both what DSH will accept from the network and what a generator may publish.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `parseMarketIndex` | `parseMarketIndex(value: unknown, indexUrl: string)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:303` |
| exported fn `marketInstallTarget` | `marketInstallTarget(name, version)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:329` |
| error class `MarketIndexError` | `new MarketIndexError(path, reason)` / `catch (e) if (e instanceof MarketIndexError)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:17` |
| exported const `MAX_INLINE_ICON_BYTES` | `MAX_INLINE_ICON_BYTES` (32 KiB) | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:42` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | validated index returned | the caller gets `MarketIndex` with `format: 1`, resolved icons, filled metadata groups and `versions` sorted by `semver.rcompare`; unknown members are dropped | `format: 1` in the returned literal | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:319` | `parseMarketIndex({ format: 1, title: 'x', plugins: [] }, 'https://m.example/index.json')` | default: reached when no guard throws |
| `B02` | invalid index URL | throws `MarketIndexError` with `path === '$'` and `reason` naming the URL, before any document field is read | `!URL.canParse(indexUrl)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:304` | `parseMarketIndex({}, 'index.json')` | caller's own URL bug, not the document's; relative icons cannot resolve without it |
| `B03` | wrong format version | throws at `$.format` with `must be 1` | `object.format !== 1` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:307` | `{ format: 2, title: 'x', plugins: [] }` | the only version gate; no downgrade or forward-compatible arm exists |
| `B04` | duplicate plugin name | throws at `$.plugins[n].name` with `duplicates <name>` | `names.has(parsed.name)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:313` | two plugins both named `dsh-foo` | check runs after the whole plugin is validated, so the error path points at the second plugin |
| `B05` | npm source | `version.source` keeps optional `registry`; `marketInstallTarget` later yields `name@version` | `case 'npm': {` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:197` | `{ "type": "npm", "registry": "https://r.example/" }` | dispatch on `switch (object.type)` at `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:196` |
| `B06` | git source | `version.source` carries canonical `https` `url`, 40-hex `commit`, optional `path`; violations of any of the three throw at that JSON path | `case 'git': {` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:201` | `{ "type": "git", "url": "https://github.com/o/r", "commit": "<40 hex>", "path": "packages/a" }` | `commit` must be lowercase (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:203`); `url` rejects credentials, query, fragment, tarballs, and <2 path segments |
| `B07` | unknown source type | throws at `<path>.type` with `must be "npm" or "git"` | `default: return fail(\`${path}.type\`, 'must be "npm" or "git"')` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:207` | `{ "type": "tarball", "url": "https://x/y.tgz" }` | default arm of the source dispatch |
| `B08` | versions list validated and ordered | caller receives a non-empty `versions` array with unique exact SemVer strings, sorted descending; empty list or repeated version throws | `!Array.isArray(value) \|\| value.length === 0` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:259` | `versions: []` throws; `["1.0.0","1.1.0"]` comes back as `["1.1.0","1.0.0"]` | duplicate check `seen.has(entry.version)` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:264`), sort `semver.rcompare` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:268`); consumers rely on `versions[0]` being newest |
| `B09` | inline `data:` icon | icon stays the literal data URL; over-cap payload throws with the KiB limit in `reason` | `bytes > MAX_INLINE_ICON_BYTES` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:229` | a 40 KiB base64 PNG | gate `text.startsWith('data:')` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:224`); only svg/png/jpeg/webp base64 admitted, cap exported as `MAX_INLINE_ICON_BYTES` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:42`) |
| `B10` | relative icon resolved | `icon` becomes an absolute `href`; a reference resolving to a foreign non-https origin throws `must resolve to https or the index origin` | `resolved.protocol !== 'https:' && (resolved.origin === 'null' \|\| resolved.origin !== indexUrl.origin)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:239` | `icon: 'a.png'` with a `file:///srv/index.json` index URL | resolution base is `indexUrl`, so the index must be served to use relative icons |
| `B11` | absent or null metadata normalized | absent `metadata` object, null fields, and null sort values become unavailable: groups default to `{}`, lists to `[]`, `category` omitted; numeric `0` is kept as a measured value | `object[key] === null ? undefined : optional(object, key, path, read)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:118` | `{ "metadata": { "sortKeys": { "stars": 0, "score": null } } }` → `{ stars: 0 }` | null-sort skip at `sortValue === null` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:137`); group defaults `?? {}` at `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:103`–`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:105` |
| `B12` | localized text | `title`/`description` accept a bare string or a language map; a map without `en` throws `must contain en`, and a bad language key throws at that key's path | `!Object.hasOwn(text, 'en')` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:73` | `{ "title": { "zh": "市场" } }` throws; `{ "title": "Market" }` passes | string shorthand at `typeof value === 'string'` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:66`); `$.title` is mandatory, plugin `title`/`description` optional |
| `B13` | undeclared metadata id | `category`, `labels[]` and `sortKeys` keys must exist in `$.metadata`; otherwise throws `references undeclared id "<id>"` at that path | `!Object.hasOwn(declared, id)` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:111` | `metadata: { category: 'tools' }` with no `$.metadata.categories.tools` | ids are compared as own keys, so `__proto__` stays an ordinary key (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:79`) |
| `B14` | install target for npm | returns `{ spec: '<name>@<version>' }` plus `registry` only when the version names one | `from.type === 'npm'` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:331` | `marketInstallTarget('@s/dsh-foo', { version: '1.2.3', source: { type: 'npm', registry: 'https://r.example/' } })` → `{ spec: '@s/dsh-foo@1.2.3', registry: 'https://r.example/' }` | registry is absent rather than defaulted, so the installing client's config wins |
| `B15` | install target for git | returns `{ spec: 'git+<url>.git#<commit>' }`, appending `&path:/<path>` when a package directory is named | `from.url.endsWith('.git')` | `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:332` | `{ type: 'git', url: 'https://gitlab.example/g/s/r.git', commit, path: 'packages/a' }` → `git+https://gitlab.example/g/s/r.git#<commit>&path:/packages/a` | default arm of the `if (from.type === 'npm')` split; `.git` is appended only when missing (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:332`), spec built at `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:333`; no `registry` key is returned |

Excluded, because the observable is the same `MarketIndexError` with a different `path`/`reason` and no caller decision differs: `engines.dsh` rejecting `range.startsWith('workspace:')` or a non-SemVer range (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:215`), the `COMMIT` shape (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:203`), `publishTimestamp` range (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:248`), `packagePath` `.`/`..` segments (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:181`), `gitUrl` canonicality and tarball suffixes (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:172`), duplicate labels (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:130`), empty declaration ids (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:85`), non-object/non-string roots (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:52`, `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:57`), and `homepage` keeping query or fragment where `repository.url` rejects them (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:157` vs `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:166`). Logging, caching and defensive guards: none exist in this package.

## Selection paths

```mermaid
flowchart TD
  E1(["parseMarketIndex(value, indexUrl)"])
  E2(["marketInstallTarget(name, version)"])
  P_URL{"!URL.canParse(indexUrl)<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:304"}
  P_FMT{"object.format !== 1<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:307"}
  P_DUP{"names.has(parsed.name)<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:313"}
  P_INSTALL{"from.type === 'npm'<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:331"}
  B01["B01 validated index returned"]
  B02["B02 invalid index URL"]
  B03["B03 wrong format version"]
  B04["B04 duplicate plugin name"]
  B14["B14 install target for npm"]
  B15["B15 install target for git"]
  E1 --> P_URL
  P_URL -- "no" --> P_FMT
  P_URL -- "yes" --> B02
  P_FMT -- "no" --> P_DUP
  P_FMT -- "yes" --> B03
  P_DUP -- "no" --> B01
  P_DUP -- "yes" --> B04
  E2 --> P_INSTALL
  P_INSTALL -- "yes" --> B14
  P_INSTALL -- "no" --> B15
```

```mermaid
flowchart TD
  E1(["parseMarketIndex: one plugin, one version"])
  P_VER{"!Array.isArray(value) || value.length === 0<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:259"}
  P_META{"object[key] === null ? undefined : optional(object, key, path, read)<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:118"}
  P_ICON{"text.startsWith('data:')<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:224"}
  P_CAP{"bytes > MAX_INLINE_ICON_BYTES<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:229"}
  P_ORIGIN{"resolved.protocol !== 'https:' && (resolved.origin === 'null' || resolved.origin !== indexUrl.origin)<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:239"}
  P_EN{"!Object.hasOwn(text, 'en')<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:73"}
  P_DECL{"!Object.hasOwn(declared, id)<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:111"}
  P_SRC{"switch (object.type)<br/>vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:196"}
  B05["B05 npm source"]
  B06["B06 git source"]
  B07["B07 unknown source type"]
  B08["B08 versions validated and ordered"]
  B09["B09 inline data: icon"]
  B10["B10 relative icon resolved"]
  B11["B11 absent or null metadata normalized"]
  B12["B12 localized text"]
  B13["B13 undeclared metadata id"]
  E1 --> P_VER
  P_VER -- "yes" --> B08
  P_VER -- "no" --> P_META
  P_META -- "yes" --> B11
  P_META -- "no" --> P_ICON
  P_ICON -- "yes" --> P_CAP
  P_CAP -- "yes" --> B09
  P_CAP -- "no" --> P_ORIGIN
  P_ICON -- "no" --> P_ORIGIN
  P_ORIGIN -- "yes" --> B10
  P_ORIGIN -- "no" --> P_EN
  P_EN -- "yes" --> B12
  P_EN -- "no" --> P_DECL
  P_DECL -- "yes" --> B13
  P_DECL -- "no" --> P_SRC
  P_SRC -- "case 'npm'" --> B05
  P_SRC -- "case 'git'" --> B06
  P_SRC -- "default" --> B07
```

## Invariants and traps

- Every failure is the *first* violation in document order, so a fix-then-retry loop reports one rule at a time; reordering the checks in `parseMarketIndex` changes which `path` a caller sees — enforced by the single `for`/`map` sweep at `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:311`–`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:316`.
- `versions` is returned newest-first, unconditionally: `parsed.sort((left, right) => semver.rcompare(...))` (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:268`). `packages/boot/plugin-market` reads the first entry for the default install version (`vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:484`), so removing the sort silently ships an old version.
- Ids from JSON become object keys through `Object.defineProperty` (`own`, `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:78`), which is what keeps `__proto__` an ordinary key; replacing it with `record[key] = value` reintroduces prototype pollution for category, label, and sort-key maps.
- Icon resolution is relative to `indexUrl`, and only `https:` or the index's own origin is accepted (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:239`); a `file://` index therefore cannot take relative icons, and a plain-http CDN icon is rejected.
- `MAX_INLINE_ICON_BYTES` is 32 KiB *decoded* (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:42`), computed by length arithmetic including `=` padding (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:228`); the generator imports the constant to pre-check artwork (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:14`), so the number is a publishing budget, not just a validation detail.
- `marketInstallTarget` never defaults a registry (`{ spec, registry }` omits the key when the version names none, `vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:331`); adding a default there would override the installing client's configured registry.
- The Git spec pins a commit, never a branch or tag (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:333`); `path:` is pnpm's parameter appended after `#<commit>` with `&`, and the format is asserted in `vendor/dsh-harness/packages/util/plugin-market-index/tests/plugin-market-index.spec.ts:306`.
- Bounding the document is the caller's job — no size or depth limit is enforced here (README `## Known Limitations and Deferred Work`) — not enforced.

## Verify

```
pnpm run test          # vitest; the suite for this unit is packages/util/plugin-market-index/tests/plugin-market-index.spec.ts
pnpm run typecheck
```

Read-only here; nothing in this study was executed.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only `index.ts` (validator and install-spec builder) and `types.ts` (types only, per `vendor/dsh-harness/packages/AGENTS.md`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/plugin-market-index`
<!-- study:end -->
