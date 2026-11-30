# `@deepseek-ai/dsh-plugin-market-generator`

<!-- study:begin -->
## Scope

A plain list of npm package names and https Git repository URLs becomes one validated format-1 `index.json` plus the icons too large to inline. The unit owns which package versions and which repository directories get listed, the `engines.dsh` compatibility range each version carries, every display field of the highest listed version (`title`, `description`, `icon`, `author`, `homepage`, `repository`, `metadata.keywords`), the optional `github_stars` and `npm_weekly_downloads` sort keys, the 0/1/2 exit status, and the result cache that lets a transient outage keep a source's previous plugins. It reads tarballs and Git objects without a working tree and never runs package code. `package.json` declares no `bin`/`main`/`exports`; the caller-facing surface is the `start` script, and the module exports are reached by path from this package's own tests.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| CLI (no `bin` field; `scripts.start = tsx src/bin.ts`) | `pnpm --filter @deepseek-ai/dsh-plugin-market-generator start -- --input <list> --output <index.json> --title <text> [options]` | `vendor/dsh-harness/apps/plugin-market-generator/src/bin.ts:4` |
| exported `main(argv)` | `await main(['--input', 'plugins.txt', '--output', 'site/index.json', '--title', 'Market'])` → process exit status | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:101` |
| exported `generate(options)` | `await generate({ sources, cacheDir, registry, recordRegistry, title, description?, githubToken?, inlineIconBytes, limits, concurrency, warn, gitTransports? })` → `{ index, icons, failures }` | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:334` |
| exported `parseSources(text)` | `parseSources(readFileSync(input, 'utf8'))` → `Source[]` in file order | `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:23` |
| exported `readDisplayMetadata(files, manifest, options)` | `readDisplayMetadata(files, manifest, { inlineBytes, warn })` → `{ display, iconFile? }` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:205` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | help | the option list and the exit-status paragraph on stdout; exit 0 | `error.code === 'commander.helpDisplayed' ? 0 : 2` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:108` | `start -- --help` | `-h, --help` at `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:58`; the only arm that returns 0 out of the parse `try` |
| `B02` | usage error | commander's usage error plus `(run with --help for usage)` on stderr; exit 2 | same ternary — no arm; option parsers throw `InvalidArgumentError` when `!Number.isInteger(parsed) \|\| parsed < 1 \|\| (max !== undefined && parsed > max)` (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:38`) | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:108` | `start -- --inline-icon-bytes 40000` | default 16384, ceiling `MAX_INLINE_ICON_BYTES` = 32768 (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:54`–`:55`), cross: `@deepseek-ai/dsh-plugin-market-index` owns that ceiling (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:42`); every other flag default is in `:52`–`:57` |
| `B03` | run error | one line (`(error as Error).message`, no stack) on stderr; exit 2 | `} catch (error) {` around `run(options)` → `return 2`; the `!(error instanceof CommanderError)` guard is the parse-side counterpart (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:107`) | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:112` | `--input missing.txt` | also reached by an invalid `--registry` URL (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:69`) and by the final `parseMarketIndex` rejecting the assembled index (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:375`) |
| `B04` | every source read | `wrote\|unchanged <output>: N plugin(s), 0 failed source(s)`; exit 0 | `result.failures.length === 0 ? 0 : 1` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:93` | a list whose every package and repository is reachable | default of the CLI; the wording is `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:92` |
| `B05` | failed source | same line with `M failed source(s)`; exit 1 even when the cached result kept every plugin | same ternary — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:93` | one registry answers HTTP 503 after a successful earlier run | offline fallback is not success: `failures` is filled at `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:347` |
| `B06` | default cache | results, `last/`, and icon bytes under `<input dir>/.plugin-market-cache` | `options.cache === undefined ? join(dirname(input), '.plugin-market-cache') : resolve(base, options.cache)` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:73` | no `--cache` with `plugins.txt` in the repository root | default documented at `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:52`; keeps the cache out of the published output directory |
| `B07` | explicit cache | the same trees under `--cache <dir>`, resolved against the invocation base | same ternary — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:73` | `start -- --cache /tmp/pm-cache` | an absolute `--cache` wins over `base` through `resolve` |
| `B08` | output untouched | the index file is not rewritten (mtime kept) and stdout says `unchanged` | `existsSync(file) && readFileSync(file).equals(bytes)` → `return false` | `vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:14` | a second run with identical upstream data and no metrics | covers every `writeIfChanged` call: index, cache records, icon copies |
| `B09` | output rewritten | bytes written to `${file}.tmp-${process.pid}-…` and renamed into place, so a reader never sees a partial file; stdout says `wrote` | same predicate — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:14` | `--title` changed between two runs | temp-file name at `vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:16`, `renameSync` at `:18` |
| `B10` | stale icon deleted | a generated icon no longer referenced by the new index is removed from `<output dir>/icons/` | `GENERATED_ICON.test(name) && !result.icons.has(\`icons/${name}\`) && lstatSync(file).isFile()` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:88` | drop a package whose plugin had an oversized icon | `GENERATED_ICON` = `/^[0-9a-f]{16}\.(?:svg\|png\|jpg\|jpeg\|webp)$/u` (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:15`) |
| `B11` | other icons entry kept | every other name in `icons/` (hand-added files, subdirectories, non-matching spellings) survives | same conjunction — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:88` | a hand-placed `icons/logo.svg` | the cleanup is deliberately narrow; broadening it deletes user assets |
| `B12` | invocation base | relative `--input`, `--output`, and `--cache` resolve against the directory pnpm was run in | `process.env.INIT_CWD ?? process.cwd()` — left operand present | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:66` | `pnpm --filter @deepseek-ai/dsh-plugin-market-generator start -- --input plugins.txt` from the repository root finds `./plugins.txt` | pnpm sets `INIT_CWD`; without it the package directory would be the base, per the comment at `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:65` |
| `B13` | process base | the same paths resolve against the process cwd | same expression — right operand (`process.cwd()`) | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:66` | `node --import tsx src/bin.ts --input plugins.txt` run from another directory | the default when `INIT_CWD` is unset |
| `B14` | custom registry recorded | every npm version carries `source.registry`, so the index is self-contained | `registry !== PUBLIC_NPM_REGISTRY` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:75` | `--registry https://npm.example.com/` | consumed at `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:173`; the URL is normalised to end in `/` at `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:69` |
| `B15` | public registry implicit | no `registry` field; clients use the public registry by default | same comparison — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:75` | the default `--registry https://registry.npmjs.org/` | `PUBLIC_NPM_REGISTRY` is `vendor/dsh-harness/apps/plugin-market-generator/src/fetchers.ts:20`; also the gate for `npm_weekly_downloads` (`B38`) |
| `B16` | npm source | the registry document decides the versions; one plugin entry per package | `source.kind === 'npm' ? await readNpm(source, options, cache) : await readGit(source, options, cache)` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:340` | `@deepseek-ai/dsh-plugin-market-index` | only the tarball of the highest listed version is downloaded (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:189`) |
| `B17` | git source | refs and tags decide the versions; one entry per bundle package directory | same ternary — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:340` | `https://github.com/author/dsh-plugin` | transports default to `['https', 'ssh']` (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:216`); tests add `file` |
| `B18` | failure, last result kept | the source's previously cached plugins stay in the index; warning `…; keeping the last successful result`; `failures` grows so the CLI exits 1 | `last === undefined ? message : \`${message}; keeping the last successful result\`` — no arm; entry is `return last ?? []` (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:349`) | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:348` | registry 503 after an earlier successful run | `last` comes from `cache.plugins(lastFile)` (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:346`); the `last/` key includes `source.line`, so re-spelling a URL loses the fallback |
| `B19` | failure, source omitted | the source contributes nothing; only the warning remains | same ternary — yes arm (`last === undefined`) | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:348` | first run against an unreachable repository | one row covers every dependency failure: HTTP status, timeout, integrity mismatch, size cap, missing HEAD, malformed tarball |
| `B20` | duplicate plugin name | the first entry in list order is kept, later ones dropped with warning `listed by more than one source; keeping the first` | `if (names.has(entry.name))` | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:356` | `acme/plugin` as an npm package and its GitHub repository | plugin order is list order because `mapLimited` keeps input order (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:315`) |
| `B21` | generated icon collected | the icon path is mapped to its cache file and copied beside the output; the index refers to `icons/<hash>.<ext>` | `if (entry.icon?.startsWith('icons/') === true)` | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:362` | a 40 KiB PNG with the default inline threshold | copy loop `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:84`; data-URL icons are not files |
| `B22` | root sort keys declared | root `metadata.sortKeys` declares every metric that at least one plugin carries, with its `title` and `order` | `measured.some(entry => Object.hasOwn(entry.metadata?.sortKeys ?? {}, id))` | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:367` | one GitHub package and `GITHUB_TOKEN` set | declarations are `METRIC_DECLARATIONS` (`vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:7`) |
| `B23` | root metadata omitted | the whole `metadata` key is absent | `Object.keys(sortKeys).length === 0 ? {} : { metadata: { sortKeys } }` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:372` | no token, custom registry, no Git sources | default when no metric is available; the `no` arm is `B22` |
| `B24` | npm version filtered | that version is absent from `versions`, with no warning | `if (deprecated \|\| isPrivate(manifest) \|\| !isBundle(manifest) \|\| typeof published !== 'string') return []` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:178` | a version whose manifest sets `"deprecated": "use 2.x"` | four disjuncts; `isPrivate` is `private === true` (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:73`), `isBundle` requires a string-or-string-array `dsh.bundle.patch` (`:64`); the `no` arm lists the version |
| `B25` | npm package empty | no plugin entry; warning `no published version that is neither deprecated nor private declares dsh.bundle` | `if (highest === undefined)` | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:182` | an existing package that never declares `dsh.bundle` | the source is still a success, so the exit status stays 0 |
| `B26` | release skipped | that version is absent; warning `<name>@<version> skipped: <reason>` | `if (problem === undefined) return release` — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:152` | `"engines": {"dsh": "workspace:*"}` | reasons: `dshRange` invalid range (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:102`), more than `MAX_RANGE_ALTERNATIVES` = 256 combinations (`:105`), no version satisfies the conjunction (`:111`), or the index format rejects the entry (cross: `@deepseek-ai/dsh-plugin-market-index`) |
| `B27` | release tag | a tag becomes a version candidate for every package, or for the one package the tag names | `semver.valid(version) === version` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:208` | `v1.2.0`, `1.2.0`, or `@scope/dsh-a@1.2.0` | the `no` arm ignores tags that are not exact SemVer versions, such as `nightly` or `v1.2`; the tag is parsed by `/^(?:(?<name>.+)@\|v)?(?<version>[^@]+)$/u` (`:207`) |
| `B28` | version rank | per version, the lowest rank wins: `<name>@` tag 0, unified tag 1, default branch 2; equal rank goes to the earlier committer time | `if (!versions.has(release.version.version))` (first writer wins after the sort) | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:249` | `v1.2.0` on commit A and `@scope/a@1.2.0` on commit B → B's commit, path, and timestamp | sort at `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:245`; a candidate needs the same package name and the tag's exact version at that commit (`:240`) |
| `B29` | git directory not a release | that commit/directory contributes a cached `null`; the package is absent when no version remains | `isBundle(manifest) && !isPrivate(manifest) && typeof manifest?.name === 'string' && typeof manifest.version === 'string'` — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:275` | a package that sets `"private": true` on the default branch | a private head also drops the tagged versions, because every unit is read from a tree; `headPackages` drops private and nameless directories (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:306`–`:308`), and `if (highest === undefined) continue` skips an entry with no version (`:254`) |
| `B30` | unreadable revision | warning `<commit>:<path> skipped: <message>`; the null release is cached; the run continues | `} catch (error) {` inside `readRelease` | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:277` | a release-named tag that points at a blob | the documented case at `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:266`–`:268` |
| `B31` | root is the bundle | the repository root is the only package directory | `if (isBundle(manifest)) return ['']` | `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:199` | a single-package repository with `dsh.bundle` in its root `package.json` | precedence step 1 of `findBundlePackages` |
| `B32` | workspace globs decide | only directories matched by a glob that themselves declare `dsh.bundle` are listed | `(declared.size > 0 ? [...declared] : await scan(files))` — left arm | `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:206` | `pnpm-workspace.yaml` with `packages: ['packages/*']` | globs come from `workspaces` or `packages` with negated globs dropped (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:134`); a glob matching nothing only warns (`:203`) |
| `B33` | scoped scan | every bundle directory within three levels below the root, outside the skipped trees | same expression — right arm, the default | `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:206` | `packages/a` when no workspace glob matches it | `SCAN_DEPTH` = 3 and `SKIPPED_DIRECTORIES` = `node_modules`, `test`, `tests`, `fixtures`, `examples`, `example` (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:27`–`:28`), enforced at `:178` and `:181` |
| `B34` | engines from `engines.dsh` | the version's `engines.dsh` is that string, trimmed | `typeof declared === 'string'` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:95` | `"engines": {"dsh": ">=0.2.0"}` | copied into the version at `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:149` |
| `B35` | engines from DSH peers | the conjunction of the `@deepseek-ai/dsh` and `@deepseek-ai/dsh-*` peer ranges; one range as written, several joined with ` \|\| ` | same ternary — no arm; peers are read at `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:96`–`:97` with `DSH_PEER` (`:29`) and `CURRENT_DSH` = `workspace:*`, `workspace:^`, `workspace:~` (`:31`) | `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:95` | peers `>=0.2.0` and `<0.3.0` → `engines.dsh: ">=0.2.0 <0.3.0"` | join at `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:114`; duplicate comparators are removed (`:108`) and unsatisfiable combinations are dropped (`:109`) |
| `B36` | no engines field | `engines` is omitted from that version | `if (used.length === 0) return undefined` | `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:99` | no `engines.dsh` and no `@deepseek-ai/dsh*` peer | `if (written.includes('*')) return undefined` (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:113`) is the same observable: a `*` range admits every version |
| `B37` | github_stars | `metadata.sortKeys.github_stars` on the entry | `if (githubToken !== undefined && match !== null)` | `vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:63` | `GITHUB_TOKEN=ghp_…` plus a `https://github.com/o/r` source | `match` needs hostname `github.com` and a two-segment path (`vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:62`); the token is read and trimmed at `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:70` and sent only to `api.github.com` (`:25`); a failed, non-integer, or negative count omits the key (`:33`–`:47`) |
| `B38` | npm_weekly_downloads | `metadata.sortKeys.npm_weekly_downloads` on the entry | `if (registry === PUBLIC_NPM_REGISTRY && entry.versions.some(({ source }) => source.type === 'npm'))` | `vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:68` | default registry plus `@scope/dsh-example` | a custom registry never gets download counts because private registries can publish unrelated packages under a public npm name (`vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:67`); when neither metric predicate holds the entry is returned unchanged (`:72`) |
| `B39` | completed index | the index document with `format: 1`, the title, the plugins, the icons, and the failure list | `} catch (error) {` around the source read is not taken | `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:343` | a list whose every source was read | the assembled document is re-validated at `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:375` (cross: `@deepseek-ai/dsh-plugin-market-index`); its rejection surfaces as `B03` |
| `B40` | blank or comment line | the line contributes no source | `if (line === '' \|\| line.startsWith('#')) continue` | `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:28` | `# npm packages below` | trailing `\r` is removed by `raw.trim()` first (`vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:27`) |
| `B41` | Git source | kind `git`; a trailing `/` and `.git` are dropped so two spellings name one repository | `if (line.includes('://')) {` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:31` | `https://github.com/o/r.git/` → `https://github.com/o/r` | non-parseable strings are kept verbatim for the format check (`vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:32`) |
| `B42` | npm source | kind `npm`, name exactly as written | same predicate — no arm, the default | `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:31` | `@scope/dsh-example` | the default arm is the ordinary line |
| `B43` | line rejected | throws `line N: not an npm package name or an https Git repository URL (<reason>): <line>`; the CLI turns it into exit 2 | `} catch (error) {` around the format check (`throw` at `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:40`) | `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:39` | `http://example.com/x`, `git@github.com:o/r.git`, or a URL with credentials | acceptance is `parseMarketIndex` on a one-plugin document (`vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:12`), cross: `@deepseek-ai/dsh-plugin-market-index` owns the rule set |
| `B44` | duplicate line dropped | the repeat is ignored; the first occurrence keeps its position | `if (seen.has(key)) continue` | `vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:43` | `https://github.com/o/r` and `https://github.com/o/r.git` on two lines | the key is `npm:<name>` or `git:<url>` (`vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:42`), so it sees the normalised URL |
| `B45` | icon source | one `icon` value either way: from the manifest `icon` path or from the `./icon` export | `if (manifest.icon === undefined) {` — both arms | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:175` | `"icon": "./art/logo.svg"` or `"exports": {"./icon": "./art/logo.svg"}` | the manifest `icon` always wins; the subpath is resolved through `exports` with the import/node/default conditions (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:63`–`:73`) |
| `B46` | icon inlined | `icon` is a `data:<type>;base64,…` URL and no file is written | `if (bytes.length <= options.inlineBytes)` — yes arm | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:231` | a 4 KiB SVG with the default 16384 | `options.inlineBytes` is `--inline-icon-bytes` (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:55`); the format's own ceiling is 32768 |
| `B47` | icon as file | `icon` is `icons/<16 hex><ext>` and the bytes are returned for the caller to write | same predicate — no arm | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:231` | a 40 KiB PNG | name at `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:232`; bytes cached then copied by `B21`/`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:84` |
| `B48` | icon omitted | no `icon` field; one warning naming the reason | `if (typeof icon !== 'object') return { display }` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:229` | an `.ico` file, a 300 KiB icon, or `"icon": "../logo.svg"` | reasons at `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:181` (not a relative path), `:183` (outside the package), `:186` (not SVG/PNG/JPEG/WebP), `:188` (no such file), `:189` (over `MAX_ICON_BYTES` = 256 KiB, `:48`); a package that declares no icon is silent |
| `B49` | homepage omitted | no `homepage`; warning `… is not an http(s) URL; it is omitted` | `if (homepage !== undefined && !linkable)` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:216` | `"homepage": "docs.example.com"` | `linkable` requires an absolute http(s) URL (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:215`); `repository` never stands in for a missing homepage |
| `B50` | repository omitted | no `repository`; warning `… names no http(s) repository page; it is omitted` | `if (url === undefined)` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:160` | `"repository": "git://example.com/r.git"` | `hosted-git-info` shorthands become browse URLs (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:140`); an unusable `directory` is dropped from an otherwise listed repository (`:166`) |
| `B51` | keywords | `metadata.keywords` copied verbatim (empty strings, duplicates, and an empty array included) or omitted with a warning | `Array.isArray(manifest.keywords) && manifest.keywords.every((keyword): keyword is string => typeof keyword === 'string')` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:218` | `"keywords": ["dsh", "plugin"]` | a non-array or an array holding a non-string omits the whole field without dropping the package (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:220`) |
| `B52` | plain title and description | a string (manifest `name`/`description` fallback) or the field is absent | `if (translated.length === 0) return fallback` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:126` | a package with no `locale/` directory | a single `en` translation also returns a plain string (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:129`); the English file locates the locale directory (`:104`) |
| `B53` | localized title and description | an `{en, …}` object with one key per language that has the field | `return Object.fromEntries([['en', english], ...translated]) as LocalizedText` | `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:130` | `locale/en.json` and `locale/zh.json` both with `meta.title` | English is mandatory: a translation with neither an `en` value nor a manifest fallback is dropped (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:128`); a rejected locale file only removes that language (`:111`–`:114`) |

Excluded conditionals, with the reason each earns no row (all sites opened):

- `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:188` — the npm plugin cache hit returns exactly what a fresh read produces; internal cache.
- `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:220` — the git plugin cache hit; internal cache.
- `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:232`, `:288` — per-commit release and display cache lookups; internal cache.
- `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:301`, `:308`, `:310` — warnings about an empty bundle set, a nameless manifest, and an all-private set; the index content is already covered by `B25`, `B29`, `B33`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:324` — `Math.min(limit, items.length)` is worker-count bookkeeping; order and results are unchanged.
- `vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:375` — the final `parseMarketIndex` gate; its rejection is `B03` and its rule set belongs to `@deepseek-ai/dsh-plugin-market-index`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/fetchers.ts:54`, `:107`, `:109`, `:115`, `:119`, `:122`, `:181` — each throws into the per-source catch, so `B18`/`B19` are the row.
- `vendor/dsh-harness/apps/plugin-market-generator/src/fetchers.ts:229` — the `ls-tree` regex drops symlinks and submodules; it only decides which files exist, surfaced by `B48` and `B30`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/fetchers.ts:242` — the ref-name fetch fallback is a retry whose success is the same result; failure surfaces through `B18`/`B19`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/fetchers.ts:138`, `:140` — `GIT_*` filtering and ssh batch mode enable or fail a fetch; recorded as an invariant.
- `vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:31` — malformed JSON is treated as an absent cache record; internal cache.
- `vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:77`, `:79` — the out-of-tree guard surfaces as `B48` (icon) or a rejected locale file.
- `vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:99` — the 1 MiB text-file cap throws into `B18`/`B19`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:33`, `:39`, `:45`, `:72` — a non-OK response, a thrown request, or an invalid count omits that sort key; folded into `B37`/`B38` notes, and `:72` is their shared default.
- `vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:49` — the per-URL request map is request sharing; internal cache.
- `vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:102`, `:105`, `:111`, `:113` — the `dshRange` error and `*` producers; folded into `B26` and `B36`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:84` — the icon copy loop is mechanical over `result.icons`.
- `vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:86` — the `existsSync(iconDir)` guard only skips an absent directory; `B10`/`B11` are the outcomes.
- `vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:104`, `:128` — a missing English locale file, or no English value, is folded into `B52`/`B53`.

## Selection paths

```mermaid
flowchart TD
  E1(["plugin-market-generator --input &lt;list&gt; --output &lt;index.json&gt; --title &lt;text&gt;"])
  P1{"catch (error) around program().parse(...)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:105"}
  P2{"error.code === 'commander.helpDisplayed'<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:108"}
  P3{"catch (error) around run(options)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:112"}
  P4{"result.failures.length === 0<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:93"}
  B01["B01 help printed, exit 0"]
  B02["B02 usage error, exit 2"]
  B03["B03 run error, exit 2"]
  B04["B04 every source read, exit 0"]
  B05["B05 failed source reported, exit 1"]
  E1 --> P1
  P1 -- "yes, a CommanderError" --> P2
  P1 -- "no, parsed" --> P3
  P2 -- "yes" --> B01
  P2 -- "no" --> B02
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B05

  E2(["resolve --input, --output, --cache"])
  P5{"process.env.INIT_CWD ?? process.cwd()<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:66"}
  B12["B12 paths resolve against INIT_CWD"]
  B13["B13 paths resolve against process.cwd()"]
  E2 --> P5
  P5 -- "INIT_CWD is set" --> B12
  P5 -- "unset" --> B13

  E3(["choose the cache directory"])
  P6{"options.cache === undefined<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:73"}
  B06["B06 cache beside the input list"]
  B07["B07 cache under --cache"]
  E3 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> B07

  E4(["build the npm source identity"])
  P7{"registry !== PUBLIC_NPM_REGISTRY<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:75"}
  B14["B14 registry recorded on every npm version"]
  B15["B15 no registry field, public registry"]
  E4 --> P7
  P7 -- "yes, custom registry" --> B14
  P7 -- "no" --> B15

  E5(["write index.json and icons/ beside --output"])
  P8{"existsSync(file) && readFileSync(file).equals(bytes)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:14"}
  B08["B08 output left untouched"]
  B09["B09 output rewritten through a temp file"]
  P9{"GENERATED_ICON.test(name) && !result.icons.has(...) && lstatSync(file).isFile()<br/>vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:88"}
  B10["B10 stale generated icon deleted"]
  B11["B11 other icons/ entry kept"]
  E5 --> P8
  P8 -- "yes, identical bytes" --> B08
  P8 -- "no" --> B09
  E5 --> P9
  P9 -- "yes" --> B10
  P9 -- "no" --> B11
```

```mermaid
flowchart TD
  E6(["generate(options) over the listed sources"])
  P10{"source.kind === 'npm'<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:340"}
  P11{"deprecated or isPrivate or not isBundle or published is not a string<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:178"}
  P12{"problem === undefined<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:152"}
  P13{"highest === undefined<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:182"}
  P14{"last === undefined<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:348"}
  P15{"semver.valid(version) === version<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:208"}
  P16{"!versions.has(release.version.version)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:249"}
  P17{"isBundle(manifest) && !isPrivate(manifest) && typeof manifest?.name === 'string' && typeof manifest.version === 'string'<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:275"}
  P18{"catch (error) reading one commit and directory<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:277"}
  P19{"isBundle(manifest)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:199"}
  P20{"declared.size > 0<br/>vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:206"}
  P21{"used.length === 0<br/>vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:99"}
  P22{"typeof declared === 'string'<br/>vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:95"}
  P23{"names.has(entry.name)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:356"}
  P24{"entry.icon?.startsWith('icons/') === true<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:362"}
  P25{"githubToken !== undefined && match !== null<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:63"}
  P26{"registry === PUBLIC_NPM_REGISTRY && entry.versions.some(source.type === 'npm')<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:68"}
  P27{"Object.keys(sortKeys).length === 0<br/>vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:372"}

  B16["B16 npm source listed"]
  B17["B17 git source listed"]
  B18["B18 failed source keeps its last result"]
  B19["B19 failed source omitted"]
  B20["B20 duplicate plugin name dropped"]
  B21["B21 generated icon collected"]
  B22["B22 root sortKeys declared"]
  B23["B23 root metadata omitted"]
  B24["B24 npm version not listed"]
  B25["B25 npm package with no listable version"]
  B26["B26 release skipped"]
  B27["B27 release tag accepted"]
  B28["B28 lower-ranked candidate wins the version"]
  B29["B29 git directory is not a release"]
  B30["B30 unreadable git revision skipped"]
  B31["B31 root is the bundle"]
  B32["B32 workspace globs decide"]
  B33["B33 scoped scan decides"]
  B34["B34 engines from engines.dsh"]
  B35["B35 engines from DSH peers"]
  B36["B36 engines omitted"]
  B37["B37 github_stars"]
  B38["B38 npm_weekly_downloads"]
  B39["B39 every source read, validated index"]

  E6 --> P10
  P10 -- "yes, npm" --> B16
  P10 -- "no, git" --> B17
  B16 -- "registry document" --> P11
  P11 -- "yes" --> B24
  P11 -- "no, version kept" --> P12
  P12 -- "no" --> B26
  P12 -- "yes" --> P13
  P13 -- "yes" --> B25
  P13 -- "no, entry" --> P23

  B17 -- "refs and default-branch tree" --> P19
  P19 -- "yes" --> B31
  P19 -- "no" --> P20
  P20 -- "yes" --> B32
  P20 -- "no" --> B33
  B31 -- "one package directory" --> P17
  B32 -- "matched directories" --> P17
  B33 -- "scanned directories" --> P17

  E6 -- "git: refs/tags" --> P15
  P15 -- "yes" --> B27
  B27 -- "version candidate" --> P16

  P17 -- "no" --> B29
  P17 -- "yes" --> P21
  P21 -- "yes" --> B36
  P21 -- "no, ranges recorded" --> P22
  P22 -- "yes" --> B34
  P22 -- "no" --> B35
  B34 -- "release" --> P16
  B35 -- "release" --> P16
  B36 -- "release" --> P16

  E6 -- "git: a tree read throws" --> P18
  P18 -- "yes" --> B30

  E6 -- "one source read throws" --> P14
  P14 -- "yes, no cached record" --> B19
  P14 -- "no, cached plugins" --> B18

  P16 -- "yes, not chosen yet" --> B28
  B28 -- "chosen version" --> P23
  P23 -- "yes" --> B20
  P23 -- "no" --> P24
  P24 -- "yes" --> B21
  P24 -- "no" --> P25
  P25 -- "yes" --> B37
  P25 -- "no" --> P26
  P26 -- "yes" --> B38
  P26 -- "no" --> P27
  P27 -- "yes, no metric available" --> B23
  P27 -- "no" --> B22
  B22 -- "index document" --> B39
  B23 -- "index document" --> B39
```

```mermaid
flowchart TD
  E7(["parseSources(text)"])
  P28{"line === '' or line.startsWith('#')<br/>vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:28"}
  P29{"line.includes('://')<br/>vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:31"}
  P30{"check(placeholder, git, url, commit) throws<br/>vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:39"}
  P31{"seen.has(key)<br/>vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:43"}
  P39{"check(name, npm) throws<br/>vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:39"}
  B40["B40 blank or comment line ignored"]
  B41["B41 Git source"]
  B42["B42 npm source"]
  B43["B43 line rejected"]
  B44["B44 duplicate line dropped"]
  E7 --> P28
  P28 -- "yes" --> B40
  P28 -- "no" --> P29
  P29 -- "yes, Git URL" --> P30
  P29 -- "no, package name" --> P39
  P30 -- "no" --> B41
  P30 -- "yes" --> B43
  P39 -- "no" --> B42
  P39 -- "yes" --> B43
  B41 -- "git:<url> key" --> P31
  B42 -- "npm:<name> key" --> P31
  P31 -- "yes" --> B44

  E8(["readDisplayMetadata(files, manifest, options)"])
  P32{"manifest.icon === undefined<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:175"}
  P33{"typeof icon !== 'object'<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:229"}
  P34{"bytes.length <= options.inlineBytes<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:231"}
  P35{"homepage !== undefined && !linkable<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:216"}
  P36{"url === undefined<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:160"}
  P37{"Array.isArray(manifest.keywords) && every keyword is a string<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:218"}
  P38{"translated.length === 0<br/>vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:126"}
  B45["B45 icon from the icon field or the ./icon export"]
  B46["B46 icon inlined as a data URL"]
  B47["B47 icon written as icons/sha256.ext"]
  B48["B48 icon omitted"]
  B49["B49 homepage omitted"]
  B50["B50 repository omitted"]
  B51["B51 keywords copied verbatim"]
  B52["B52 plain title and description"]
  B53["B53 localized title and description"]

  E8 -- "icon" --> P32
  P32 -- "yes, ./icon export" --> B45
  P32 -- "no, icon field" --> B45
  B45 -- "bytes resolved" --> P33
  P33 -- "yes" --> B48
  P33 -- "no" --> P34
  P34 -- "yes" --> B46
  P34 -- "no" --> B47

  E8 -- "homepage" --> P35
  P35 -- "yes" --> B49
  E8 -- "repository" --> P36
  P36 -- "yes" --> B50

  E8 -- "keywords" --> P37
  P37 -- "yes" --> B51
  P37 -- "no, omitted" --> B51

  E8 -- "title and description" --> P38
  P38 -- "yes" --> B52
  P38 -- "no" --> B53
```

## Invariants and traps

- The tarball cap is not configurable: `limits: { timeoutMs: options.timeoutMs, maxTarballBytes: 64 * 1024 * 1024 }` (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:80`). Text files read from a tree are capped at `MAX_TEXT_FILE_BYTES` = 1 MiB (`vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:48`), icons at 256 KiB (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:48`), and inlined icons at the format's `MAX_INLINE_ICON_BYTES` = 32768 (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:42`), reached from the CLI default of 16384 (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:55`).
- Changing how entries are derived requires bumping `CACHE_VERSION` (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:73`): every cache key hashes it (`:105`), so otherwise an old record wins over new logic. A record is also discarded when the index format rejects it or a referenced icon file is missing (`:108`–`:111`), so cache validity is two conditions, not one.
- Writes are atomic and content-addressed: `writeIfChanged` compares bytes, writes `${file}.tmp-${pid}-<random>` beside the destination, then renames (`vendor/dsh-harness/apps/plugin-market-generator/src/files.ts:14`–`:18`). The temporary sibling means the destination directory must be writable even when the file is unchanged.
- The icon cleanup is narrow on purpose: only names matching `GENERATED_ICON` (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:15`) that the new index does not reference are deleted (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:88`). Widening it deletes hand-placed artwork in the published `icons/` directory.
- Git is read without a working tree: depth-1 fetches into a private bare repository, `core.hooksPath=/dev/null`, `core.fsmonitor=false`, `submodule.recurse=false`, `protocol.allow=never` plus one `protocol.<transport>.allow=always` per allowed transport (`vendor/dsh-harness/apps/plugin-market-generator/src/fetchers.ts:151`–`:153`). `ls-tree` keeps only mode `100644`/`100755` blobs, so symbolic links and submodules count as absent (`:229`). Inherited `GIT_*` variables are dropped except `GIT_SSH`/`GIT_SSH_COMMAND`, and ssh falls back to `-o BatchMode=yes` (`:138`–`:141`).
- `dshRange` semantics are load-bearing for `engines.dsh`: `engines.dsh` is used verbatim when present; otherwise only `@deepseek-ai/dsh*` peers count, peers of exactly `workspace:*`, `workspace:^`, or `workspace:~` impose nothing (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:31`, `:97`), and a `*` alternative omits the field entirely (`:113`). A single surviving range is listed as written even when it is a disjunction (`:114`); several are joined with ` || `.
- An unsatisfiable or invalid DSH range skips the version instead of listing an impossible requirement (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:151`–`:153`). The combination cap is `MAX_RANGE_ALTERNATIVES` = 256 (`vendor/dsh-harness/apps/plugin-market-generator/src/packages.ts:81`), counted before the cross-product (`:105`).
- English is mandatory in the index format: a translation with neither an `en` value nor a manifest fallback is dropped (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:127`–`:128`), and the English file `./locale/en.json` is what locates the locale directory (`:104`).
- `author` publishes only the name part: `person.replace(/<[^>]*>|\([^)]*\)/gu, '')` (`vendor/dsh-harness/apps/plugin-market-generator/src/metadata.ts:213`). No address from an npm person string reaches the index.
- `GITHUB_TOKEN` is sent only to `https://api.github.com` origins (`vendor/dsh-harness/apps/plugin-market-generator/src/metrics.ts:25`), never written to the index, cache, or diagnostics; an unset or blank value disables GitHub stars (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:70`). Metric requests are not cached, so a stale count cannot outlive its run (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:364`).
- Output order is deterministic: entries follow list order (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:355`), versions are sorted by `semver.rcompare` (`:87`), and the highest version supplies every display field (`:88`). `mapLimited` returns results in input order (`:315`–`:326`), which is what lets `writeIfChanged` report `unchanged`.
- A source failure sets `failures` even when the cached plugins keep the index complete (`vendor/dsh-harness/apps/plugin-market-generator/src/generate.ts:347`), so an offline run that looks successful on disk still exits 1 (`vendor/dsh-harness/apps/plugin-market-generator/src/cli.ts:93`).
- `parseSources` validates every line against the index format before any network call, using a one-plugin document (`vendor/dsh-harness/apps/plugin-market-generator/src/sources.ts:10`–`:13`); a rejected line therefore fails the run with exit 2 rather than after the first fetch.
- The package has no `bin`/`main`/`exports` (`vendor/dsh-harness/apps/plugin-market-generator/package.json`): calling it means `scripts.start`, and an importer can only reach the modules by path. The rule in the repository root that package bins must not launch apps is therefore not in play here.

## Verify

```
pnpm vitest run apps/plugin-market-generator/tests
pnpm --filter @deepseek-ai/dsh-plugin-market-generator start -- --help
pnpm --filter @deepseek-ai/dsh-plugin-market-generator start -- --input plugins.txt --output /tmp/plugin-market.json --title "Test market"
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` is flat, and `tests/` holds suites and a fixture helper (`tests/support.ts`), not a package with its own entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/plugin-market-generator`
<!-- study:end -->
