# uniterra-app-icon

<!-- study:begin -->
## Scope

The product's mark as an asset, and the paths a packaging run brands the application with. A caller gets one
service, `uniterraAppIcon`, whose `assets()` answers `{ macIcon, smallIcon }` — the absolute paths of the
`.icns` and the PNG this bundle ships. The service computes two paths and nothing else: it does not read,
write, sign, launch or start a child process, and the mount provides the service without doing work. The
packaging run consumes the files: `packages/uniterra/src/publish.js` merges them into the packaging
environment (`packagingEnvironment(assets)`), and the vendored `electron-builder` config converts the `.icns`
into the macOS application icon and copies the PNG to `resources/icon.png` for the About panel and the Windows
shell. A packaged application is therefore born with the product's mark; an earlier delivery patched the
installed Electron template and removed a stale development bundle instead, and that staging is gone. The
bundle owns the artwork (the supplied JPEG, the generated `.icns`, the plugin's own icon and the manifest of
their hashes) and the macOS recipe that derives them; it owns no launcher, no build, no profile, no
environment and no packaging decision. The paths it answers are its own `assets/` directory; no tracked file
of the vendored tree is touched.

## Entry points

| Entry point                                    | Invocation                                                                                                                                          | Site                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| the bundle row (named exports `name`, `apply`) | the profile loads the bundle row, manifest order 27 between the runtime and the plugin manager; `profileContext` decides whether the row is mounted | `packages/uniterra-app-icon/cordis.patch.yml:10`        |
| `uniterraAppIcon` service                      | `ctx.get('uniterraAppIcon').assets()`, provided at mount and read by the publication                                                                | `packages/uniterra-app-icon/src/index.js:22`            |
| exported `packagingAssets()`                   | the publication asks for the artwork immediately before it packages; resolves `{ macIcon, smallIcon }` as absolute paths                            | `packages/uniterra-app-icon/src/assets.js:22`           |
| the consumer's two calls                       | `publishApplication` refuses without a service and merges the answered paths into the packaging environment                                         | `packages/uniterra/src/publish.js:91`                   |
| the render script                              | `node packages/uniterra-app-icon/scripts/render-icon.mjs` — macOS `sips` and `iconutil` derive the two assets from the supplied artwork             | `packages/uniterra-app-icon/scripts/render-icon.mjs:79` |

## Branches

Rows are ordered by entry point: `B01` the mount, `B02` the service, `B03` the answer, `B04` the consumer's
refusal. The staging guards this table used to carry (`stage`'s platform, template, plist and write rows) were
deleted with `src/stage.js`; the consumer's `app-icon:`/`app-icon-unavailable: …; launching` lines went with
the launch-time staging. A row whose behaviour is another member's keeps the boundary here and names the owner
in `notes`; the publication's own table is `packages/uniterra/AGENTS.md`.

| id    | branch                                          | behaviour (observable)                                                                                                                                                                                                                     | trigger (quoted)                                                   | site                                             | example                                                                                                                   | notes                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `B01` | row not mounted                                 | no service is provided and the publication refuses with `app-icon-unavailable`, so nothing is packaged from a profile that boots without the launcher's `profileContext`                                                                   | `disabled: !!js "!ctx.get('profileContext')"`                      | `packages/uniterra-app-icon/cordis.patch.yml:10` | a `dsh` host that boots a profile without the launcher's `profileContext`                                                 | the same guard the other product bundles use; the consumer's side is `app-icon-unavailable: the profile supplies no app-icon bundle, so the application cannot be branded` (`packages/uniterra/src/publish.js:91`–`:92`)                                                                                                                                                                                                                                   |
| `B02` | service provided at mount                       | `uniterraAppIcon` answers with `{ assets: packagingAssets }` synchronously at mount; the bundle starts no build, no launcher, no child process and no write of its own                                                                     | `ctx.provide('uniterraAppIcon', { assets: packagingAssets })`      | `packages/uniterra-app-icon/src/index.js:22`     | the desktop verb's publication runs later in the same start and reads the service                                         | `apply` is `packages/uniterra-app-icon/src/index.js:21`; the module comment says the mount does nothing else (`:4`–`:9`), and the paths are read when the publication asks (`packages/uniterra/src/publish.js:96`)                                                                                                                                                                                                                                         |
| `B03` | the two artwork paths are answered              | `assets()` resolves `{ macIcon, smallIcon }` as absolute paths ending in `assets/uniterra.icns` and `assets/icon.png`; the packaging run receives them as files, so the built application carries this bundle's mark without any copy step | `macIcon: join(HERE, '..', 'assets', 'uniterra.icns'),`            | `packages/uniterra-app-icon/src/assets.js:24`    | the first publication from a checkout: the `.icns` becomes the macOS bundle icon and the PNG becomes `resources/icon.png` | the second path is `:25`; `HERE` is the module's own directory (`:16`); the test asserts each file's four-byte signature, so a missing or placeholder asset fails (`packages/uniterra-app-icon/src/assets.test.mjs:11`–`:12`); the consumer merges the pair at `packages/uniterra/src/publish.js:106` and the packaging config reads `brand.macIcon`/`brand.smallIcon` (`vendor/dsh-harness/apps/desktop/scripts/electron-builder-config.mjs:170`, `:165`) |
| `B04` | the profile supplies no usable app-icon service | `publishApplication` returns `{ ok: false, reason: 'app-icon-unavailable' }`; the verb prints one stderr line and installs nothing, so a launch with the wrong mark never happens                                                          | `if (icon === undefined \|\| typeof icon.assets !== 'function') {` | `packages/uniterra/src/publish.js:91`            | a profile that dropped the app-icon row, or a host that supplies another service                                          | the detail is `:92`; an `assets()` that throws takes the same reason at `:98`; the verb turns it into `app-icon-unavailable: <detail>. No application was installed.` (`packages/uniterra/src/desktop.js:279`–`:281`); this row is the consumer's, not this bundle's                                                                                                                                                                                       |

Excluded, because the caller cannot tell which way they went: `describe` (`packages/uniterra/src/publish.js:28`–`:31`), a thrown value rendered as one line for the detail cell only; the `join` calls that build the two paths (`packages/uniterra-app-icon/src/assets.js:24`–`:25`), which are `B03`'s answer itself; the thrown `assets()` arm (`packages/uniterra/src/publish.js:98`), folded into `B04` because the reason and the line are the same; and the artwork's hashes in `packages/uniterra-app-icon/assets/artwork.txt`, which are output data regenerated by the render script. The derivation (`scripts/render-icon.mjs`, the assets and `assets/artwork.txt`) has no caller-visible branch: every failure in it is one `render-icon: <tool> failed (…)` throw (`:61`–`:68`), not a run-time decision of the bundle.

## Selection paths

The mount and the answer: the guard decides whether the service exists in a start, and the answer is two
paths read on demand.

```mermaid
flowchart TD
  E1(["a profile boots the bundle row uniterra-app-icon"])
  P1{"profileContext present?<br/>packages/uniterra-app-icon/cordis.patch.yml:10"}
  B01["B01 row not mounted: no service, the publication refuses"]
  B02["B02 service provided at mount: uniterraAppIcon with assets"]
  E2(["assets(): the two absolute artwork paths"])
  B03["B03 macIcon and smallIcon, as files"]
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> B02
  B02 --> E2
  E2 --> B03
```

The consumer: the publication asks for the artwork before it packages, and a missing service stops the
publication rather than shipping an unbranded application.

```mermaid
flowchart TD
  E3(["publishApplication: the desktop verb publishes the application"])
  P2{"the profile supplies an app-icon service?<br/>packages/uniterra/src/publish.js:91"}
  B04["B04 app-icon-unavailable: no publication"]
  B03["B03 the artwork paths merged into the packaging environment"]
  DONE1(["the packaging run starts with the brand at packages/uniterra/src/publish.js:106"])
  DONE2(["the verb prints the refusal at packages/uniterra/src/desktop.js:280"])
  E3 --> P2
  P2 -- "no" --> B04
  P2 -- "yes" --> B03
  B03 --> DONE1
  B04 --> DONE2
```

## Invariants and traps

- **The mount provides and returns; the answer is computed on demand.** `apply` only calls `ctx.provide`
  (`packages/uniterra-app-icon/src/index.js:21`–`:22`), so a start that never publishes pays nothing. Moving
  the path resolution into `apply` would run it on every start for a publication that may never happen.
- **Nothing is written and no child process is started by this bundle.** The service computes two paths
  (`packages/uniterra-app-icon/src/assets.js:22`–`:26`); the module comment's promise is literal now
  (`packages/uniterra-app-icon/src/index.js:4`–`:9`). The packaging tools write the application; a write
  added here would land in the bundle's own tree and be lost on the next install.
- **The artwork is the product's own, and the packaging run consumes it as files.** `assets/uniterra.icns` and
  `assets/icon.png` are shipped through the package (`packages/uniterra-app-icon/package.json:14`–`:21`), the
  test asserts their file signatures rather than their names (`packages/uniterra-app-icon/src/assets.test.mjs:11`–`:12`),
  and the consumer hands both to the packaging environment (`packages/uniterra/src/publish.js:106`). A path that
  points at a copy, or a generated placeholder, would brand the application with the wrong mark.
- **The artwork keeps its white background and its margins.** The source is the 1600×1600 JPEG; the render
  script crops the measured outer box to a square canvas so the artwork occupies three quarters of it, with
  one eighth of white on each side (`packages/uniterra-app-icon/scripts/render-icon.mjs:34`–`:37`, `:54`,
  `:81`–`:84`). The measurement `{ x: 227, y: 312, width: 1141, height: 976 }` is a constant: changing the
  source artwork without re-measuring it puts the mark off centre, and `assets/artwork.txt` records the hashes
  of what was actually rendered (`:99`–`:105`).
- **The mark reaches the application through packaging, not through a launch-time patch.** The macOS icon and
  the small PNG are `brand.macIcon` and `brand.smallIcon` in the vendored packaging config
  (`vendor/dsh-harness/apps/desktop/scripts/electron-builder-config.mjs:170`, `:165`), which `desktop-brand.mjs`
  reads from the environment. Re-introducing a staging step would make the icon depend on when a checkout was
  launched rather than on what was built.
- **An absent service is named, never defaulted.** `publishApplication` returns the `app-icon-unavailable`
  reason instead of falling back to upstream artwork (`packages/uniterra/src/publish.js:91`–`:98`), and the verb
  prints it and stops without installing (`packages/uniterra/src/desktop.js:278`–`:281`). A fallback would
  publish an application that looks like a different product.
- **The service is the only owner of the artwork's paths.** No module outside `packages/uniterra-app-icon/`
  names `assets/uniterra.icns` or `assets/icon.png` for writing; `packages/uniterra/src/publish.js` only passes
  the answered pair to the environment. A second path declaration would let the packaging run and the
  plugin surface disagree about which file is the mark.
- **The bundle ships its icon through the export map, not through the consumer.** `./icon` is
  `assets/icon.png` and the locale files are exported beside it (`packages/uniterra-app-icon/package.json:8`–`:13`);
  the plugin surface reads those, and the publication knows no icon path of its own (README "The artwork").

## Verify

```sh
# syntax only, nothing written
node --check packages/uniterra-app-icon/src/index.js \
  packages/uniterra-app-icon/src/assets.js \
  packages/uniterra-app-icon/scripts/render-icon.mjs

# the two answers and the files they name
node --test packages/uniterra-app-icon/src/assets.test.mjs   # 1 test

# the one-owner gates (read-only; they exited 0 on this tree while writing this file)
node scripts/check-runtime-environment.mjs
node scripts/check-cli-lifecycle.mjs
```

`node --check` is the cheapest read-only pass. The test cannot assert the packaged application — only a
packaging run produces one — so it asserts that the two paths end in the shipped files and that each file's
signature is the format the packaging tool reads (`packages/uniterra-app-icon/src/assets.test.mjs:1`–`:13`).
The real behaviour is measured by the desktop verb's publication and by opening the built bundle's icon (the
archived app-icon plan's §10; its unobserved items are carried in `docs/history/index.md:116`–`:119`); the flow
model `F6` sampled the verb's refusal when the artwork service was absent, and that suite was removed on
2026-12-06. `pnpm test:unit` is the check that runs from here. The render script is
not a read-only check: it writes `assets/uniterra.icns`, `assets/icon.png` and `assets/artwork.txt` and needs
macOS `sips` and `iconutil` (`packages/uniterra-app-icon/scripts/render-icon.mjs:18`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds the plugin (`index.js`), the
artwork service (`assets.js`) and its test (`assets.test.mjs`); `scripts/` holds the derivation recipe;
`assets/` holds the supplied artwork and the three generated files; `locale/` holds the plugin surface's text.
The package is one `main` (`packages/uniterra-app-icon/package.json:7`) plus the bundle patch, with no nested
manifest and no second entry point.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02` — the commit that added this bundle; this map was read against that tree and
  lands beside it in the study commit, so every citation resolves in `HEAD` and on disk.
- by: `pdd-study` round `1` (this branch-level file written with the change it maps, per the repository's rule
  that a member's file is written before the member is edited)
- unit: `packages/uniterra-app-icon` — the app-icon bundle, manifest order 27, in both profiles
  (`manifests/bundled.json:31`, `profiles/uniterra/package.json:20`, `profiles/desktop/package.json:19`)
- re-check: 2026-12-02, at the app-icon change (2026-12-02, committed in `9bd074d5`) — every `path:line` in this file was
  opened from the repository root, and every quoted trigger in the branch table was found verbatim on the line
  its row cites; the five mermaid blocks were rendered with `mermaid-cli` 11.4.2 in the archive delta, and every
  row id was found as a node.
- re-check: at the archive of the app-icon plan (2026-12-02, committed in `9bd074d5`): the plan-document citations were
  repointed to `docs/history/eras/12-the-mark-rides-the-bundle.md` and its requirement table, and to
  `docs/history/index.md:116`–`:119` (the open items the deleted plan's §10 left); no branch row moved, and every
  site and citation in the file was re-resolved against the tree at `9bd074d5`.
- re-check: at the branding-rides-the-packaging change (2026-12-04, uncommitted at writing) `src/stage.js` and
  `src/stage.test.mjs` were deleted and `src/assets.js` entered; the service is `{ assets }`, not `{ stage }`.
  The branch table was rewritten from 20 rows to 4: `B01`/`B02` kept their ids and `B03`/`B04` are new;
  `B03`–`B18` (the staging guards, template, plist and writes) and the consumer's `B19`/`B20` (the
  `app-icon:` / `app-icon-unavailable: …; launching` lines) were retired by removal with the behaviour they
  described. The Scope, entry-point table, graphs, invariants and Verify were rewritten around the artwork
  service and its consumer in `packages/uniterra/src/publish.js`; both mermaid blocks were re-rendered. Every
  `path:line` was re-resolved, and the historical staging requirement citations were dropped because the
  requirements described a behaviour the tree no longer has.
<!-- study:end -->
