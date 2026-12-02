# uniterra-app-icon

<!-- study:begin -->
## Scope

The product's mark and the staging of it into the desktop application the `desktop` verb is about to launch.
A caller gets one service, `uniterraAppIcon`, whose `stage({ repositoryRoot })` resolves `{ changed, detail }` —
what it wrote or removed, or that the application already carries the icon — and rejects with one sentence
naming the failed step and the absolute path. The staging is two writes and one rule: the installed Electron
template's icon file is replaced (unlink first, because the installed package's files are shared hard links),
and a generated development application bundle that carries another icon is removed whole, so the launcher
recreates it from the patched template. The icon file's *name* is read from each bundle's `Info.plist` instead
of assumed, and nothing is written when the bytes already match. The bundle also owns the artwork (the supplied
JPEG, the generated `.icns` and the plugin's own icon) and the macOS recipe that derives them; it owns no
launcher, no build, no profile, no environment and no launch decision. macOS only: the method is
`execFileSync('/usr/bin/plutil', …)` and there is no application bundle to stage into elsewhere, so the service
refuses by name on another platform and the verb prints the refusal and launches anyway. The paths it touches are the checkout's vendored tree, the installed `electron` package's template, the
generated development bundle and its own assets; no tracked file of the vendored tree is edited.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| the bundle row (named exports `name`, `apply`) | the profile loads the bundle row, manifest order 27 between the runtime and the plugin manager; `profileContext` decides whether the row is mounted | `packages/uniterra-app-icon/cordis.patch.yml:10` |
| `uniterraAppIcon` service | `ctx.get('uniterraAppIcon').stage({ repositoryRoot })`, provided at mount | `packages/uniterra-app-icon/src/index.js:24` |
| exported `stage({ repositoryRoot })` | the desktop verb asks immediately before it launches; resolves `{ changed, detail }` or rejects naming the step and the path | `packages/uniterra-app-icon/src/stage.js:147` |
| `iconFileNameOf(plistPath)` | internal: the icon file name an application bundle's `Info.plist` names | `packages/uniterra-app-icon/src/stage.js:76` |
| `templateAppOf(vendoredRoot)` | internal: the installed Electron template the launcher copies its application bundle from | `packages/uniterra-app-icon/src/stage.js:98` |
| `carriesIcon(bundle, bytes)` | internal: whether a bundle's own icon file is byte-identical to these bytes | `packages/uniterra-app-icon/src/stage.js:129` |
| the render script | `node packages/uniterra-app-icon/scripts/render-icon.mjs` — macOS `sips` and `iconutil` derive the two assets from the supplied artwork | `packages/uniterra-app-icon/scripts/render-icon.mjs:79` |

## Branches

Rows are ordered by entry point: `B01` the mount, `B02` the service, `B03`–`B18` `stage` (its guards, then the
template and the development bundle), `B19`–`B20` the consumer's two lines in the desktop verb. A row whose
behaviour is another member's keeps the boundary here and names the owner in `notes`; the verb's own table is
`packages/uniterra/AGENTS.md`.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | row not mounted | no service is provided and nothing is staged; a profile without the row leaves the desktop verb printing its no-service refusal | `disabled: !!js "!ctx.get('profileContext')"` | `packages/uniterra-app-icon/cordis.patch.yml:10` | a `dsh` host that boots a profile without the launcher's `profileContext` | the same guard the other product bundles use; the consumer's side is `app-icon-unavailable: the profile supplies no app-icon bundle` (`packages/uniterra/src/desktop.js:116`) |
| `B02` | service provided at mount | `uniterraAppIcon` answers with `{ stage }` synchronously at mount; the bundle starts no build, no launcher and no write of its own | `ctx.provide('uniterraAppIcon', { stage })` | `packages/uniterra-app-icon/src/index.js:24` | the desktop verb's `apply` runs later in the same start and reads the service | `apply` is `packages/uniterra-app-icon/src/index.js:23`; the comment promises the mount does nothing else (`:5`–`:11`), and the staging happens only when the verb asks (`packages/uniterra/src/desktop.js:120`) |
| `B03` | no checkout root | `stage` rejects naming the missing request; nothing is read and nothing is written | `if (typeof repositoryRoot !== 'string' \|\| repositoryRoot === '') {` | `packages/uniterra-app-icon/src/stage.js:148` | a host that calls `stage({})` instead of naming the checkout | the sentence is `:149`; the verb always passes `repository.root` (`packages/uniterra/src/desktop.js:253`) |
| `B04` | the platform is not macOS | `stage` rejects before reading anything, naming the platform; the verb prints one `app-icon-unavailable` line and launches anyway | `if (process.platform !== 'darwin') {` | `packages/uniterra-app-icon/src/stage.js:151` | a Linux or Windows start of the desktop verb | there is no application bundle to stage into there; the sentence is `:152`, and the artwork/README record that packaged surfaces are not this bundle's |
| `B05` | this bundle's own icon is missing | `stage` rejects naming the expected asset path; nothing is written | `icon = readFileSync(ICON_PATH)` | `packages/uniterra-app-icon/src/stage.js:156` | a copy of the bundle that shipped without `assets/uniterra.icns` | the catch is `:157` and the sentence `:158`; `ICON_PATH` is built at `:36` |
| `B06` | the checkout carries no vendored desktop | `stage` rejects naming `<root>/vendor/dsh-harness/apps/desktop/package.json`; nothing is written | `if (!existsSync(desktopManifest)) {` | `packages/uniterra-app-icon/src/stage.js:100` | a home with the profile but a checkout whose vendored tree was never there | first refusal of `templateAppOf`; `DESKTOP` is `apps/desktop` (`:42`) and the sentence is `:101` |
| `B07` | the vendored desktop's electron is not installed | `stage` rejects naming the manifest it resolved from and the resolver's own reason; nothing is written | `executable = createRequire(desktopManifest)('electron')` | `packages/uniterra-app-icon/src/stage.js:105` | a checkout on which the vendored `pnpm install` never ran | catch `:106`, sentence `:107`; the resolution is the one the launcher uses to copy its bundle (module comment `:87`–`:97`) |
| `B08` | the electron package names no executable | `stage` rejects naming the manifest; nothing is written | `if (typeof executable !== 'string' \|\| executable === '') {` | `packages/uniterra-app-icon/src/stage.js:109` | an `electron` package whose entry resolves to an empty value | the sentence is `:110`; this is the guard before the three `dirname` calls that find the `.app` (`:112`) |
| `B09` | the resolved template is not an application bundle | `stage` rejects naming the missing `Contents/Info.plist`; nothing is written | `if (!existsSync(plist)) {` | `packages/uniterra-app-icon/src/stage.js:114` | an installed package whose executable does not sit inside a `dist/Electron.app` | the template is three directories above the executable (`:112`); the sentence is `:115` |
| `B10` | the `Info.plist` cannot be read | `stage` rejects naming the plist and the plist reader's reason; the launcher is never reached | `name = execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleIconFile', 'raw', '-o', '-', plistPath], { encoding: 'utf8' }).trim()` | `packages/uniterra-app-icon/src/stage.js:79` | a plain file named `Info.plist`, or a machine without `plutil` | catch `:80`, sentence `:81`; this `execFileSync` is the only child process the bundle starts |
| `B11` | the plist names no icon file | `stage` rejects: a plist without `CFBundleIconFile` does not say which file its icon is, and guessing would stage where nothing reads it | `if (name === '')` | `packages/uniterra-app-icon/src/stage.js:83` | an `Info.plist` carrying the key with an empty value | the comment states the rule (`:66`–`:75`); the sentence names the plist path (`:83`) |
| `B12` | the plist's name omits the `.icns` suffix | macOS appends the extension, so the staging appends it too and looks for `<name>.icns` | `name.endsWith('.icns')` | `packages/uniterra-app-icon/src/stage.js:84` | a template whose `CFBundleIconFile` is `AppIcon` | the suffix rule is repeated in `carriesIcon` (`:132`); the test is `packages/uniterra-app-icon/src/stage.test.mjs:102` |
| `B13` | a bundle's icon cannot be read | the bundle is treated as carrying another icon, so the template is patched and the development bundle is removed rather than left alone | `} catch {` | `packages/uniterra-app-icon/src/stage.js:134` | a development bundle whose `Info.plist` names no readable icon | `carriesIcon` returns `false` on any failure (`:135`), which is what makes the stale bundle go; the test is `packages/uniterra-app-icon/src/stage.test.mjs:126` |
| `B14` | the template is patched | the template's icon file is unlinked and the bundle's bytes written there, so every application copied from it is born with the product's icon; one `patched the Electron template at <path>` item is reported | `if (!carriesIcon(template, icon)) {` | `packages/uniterra-app-icon/src/stage.js:166` | the first `uniterra desktop` after a vendored install | unlink first so the installed package's shared hard link is not followed (`:168`–`:171`); the report item is `:175`; a write failure is `B16` |
| `B15` | the icon is already carried | nothing is written; `changed: false` and a detail saying the application already carries this bundle's icon are returned, so a second run costs no copy and no signature | `if (changes.length === 0) {` | `packages/uniterra-app-icon/src/stage.js:188` | the second run on a checkout the first run staged | the detail is `:190`–`:191`; the verb prints it as its `app-icon:` line (`packages/uniterra/src/desktop.js:121`); the test is `packages/uniterra-app-icon/src/stage.test.mjs:112` |
| `B16` | the template's icon cannot be written | `stage` rejects naming the template icon path and the write error; the launcher is never reached | `writeFileSync(templateIcon, icon)` | `packages/uniterra-app-icon/src/stage.js:171` | a read-only vendored install | catch `:172`, sentence `:173`; the verb names it and launches (`B20`) |
| `B17` | the development bundle carries another icon | the generated development application bundle is removed whole, so the launcher recreates and signs it from the patched template; one `removed the development application bundle at <path>` item is reported | `if (existsSync(development) && !carriesIcon(development, icon)) {` | `packages/uniterra-app-icon/src/stage.js:179` | an application bundle left by a build made before the icon changed | the path is `:178` and the report item `:185`; the launcher recreates, signs and registers it (README "What it does", step 2); the test is `packages/uniterra-app-icon/src/stage.test.mjs:88` |
| `B18` | the development bundle cannot be removed | `stage` rejects naming the bundle path and the removal error; the launcher is never reached | `rmSync(development, { recursive: true, force: true })` | `packages/uniterra-app-icon/src/stage.js:181` | a previewed or Finder-locked `Harness Dev.app` | catch `:182`, sentence `:183`; the verb names it and launches (`B20`) |
| `B19` | the verb prints what was staged | stdout one `uniterra: app-icon: <detail>` line; the detail names the patched or removed paths, or says the application already carries the icon, and then the launch runs | `app-icon: ${result.detail}` | `packages/uniterra/src/desktop.js:121` | a second `uniterra desktop` on a built checkout: the already-carried detail, then the launch | this row is the consumer's, not this bundle's; the stage call is `packages/uniterra/src/desktop.js:120` and the launch follows at `:257`; the verb's own table is `packages/uniterra/AGENTS.md` |
| `B20` | a staging failure is one named line and the launch runs | stderr one `uniterra: app-icon-unavailable: <sentence>; launching with the built-in icon` line; the icon never changes whether the application opens | `app-icon-unavailable: ${describe(error)}; launching with the built-in icon` | `packages/uniterra/src/desktop.js:123` | `B04`–`B09` (a checkout with no vendored desktop), `B16` or `B18` in turn | catch `:122`; the same line is printed when the profile supplies no service (`:115`–`:118`, sentence `:116`); nothing here returns or rethrows, so `:257` always runs |

Excluded, because the caller cannot tell which way they went: `describe` (`packages/uniterra-app-icon/src/stage.js:52`–`:55`), a thrown value rendered as one line for the sentence cell only; the template path's three `dirname` calls (`:112`), folded into `B09`'s resolution since all four failures of `templateAppOf` are one family of refusals; the two `changes.push` statements (`:175`, `:185`), which are each row's own report item; the `rmSync`-then-`writeFileSync` pair (`:170`–`:171`) is one write step, `B14`; the artwork's hashes in `packages/uniterra-app-icon/assets/artwork.txt` are output data, regenerated by the render script. The artwork's derivation (`scripts/render-icon.mjs`, the assets and `assets/artwork.txt`) has no caller-visible branch: every failure in it is one `render-icon: <tool> failed (…)` throw (`:61`–`:68`), not a run-time decision of the bundle.

## Selection paths

The mount and the service: the guard decides whether any of this exists in a start.

```mermaid
flowchart TD
  E1(["a profile boots the bundle row uniterra-app-icon"])
  P1{"profileContext present?<br/>packages/uniterra-app-icon/cordis.patch.yml:10"}
  B01["B01 row not mounted: no service, nothing staged"]
  B02["B02 service provided at mount: uniterraAppIcon with stage"]
  E2(["stage({ repositoryRoot })"])
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> B02
  B02 --> E2
```

`stage`: the request, the platform, the bundle's own icon, then the vendored desktop's template. Each guard
refuses before the next step, so the first path that does not exist is the one the sentence names.

```mermaid
flowchart TD
  E2(["stage({ repositoryRoot })"])
  P1{"repositoryRoot is a non-empty string?<br/>packages/uniterra-app-icon/src/stage.js:148"}
  B03["B03 no checkout root"]
  P2{"process.platform === 'darwin'?<br/>packages/uniterra-app-icon/src/stage.js:151"}
  B04["B04 the platform is not macOS"]
  P3{"this bundle's assets/uniterra.icns readable?<br/>packages/uniterra-app-icon/src/stage.js:156"}
  B05["B05 this bundle's own icon is missing"]
  P4{"the vendored desktop manifest exists?<br/>packages/uniterra-app-icon/src/stage.js:100"}
  B06["B06 the checkout carries no vendored desktop"]
  P5{"createRequire names the electron package?<br/>packages/uniterra-app-icon/src/stage.js:105"}
  B07["B07 the vendored desktop's electron is not installed"]
  P6{"the resolved electron names an executable?<br/>packages/uniterra-app-icon/src/stage.js:109"}
  B08["B08 the electron package names no executable"]
  P7{"the template's Contents/Info.plist exists?<br/>packages/uniterra-app-icon/src/stage.js:114"}
  B09["B09 the resolved template is not an application bundle"]
  E3(["the template and the development bundle"])
  E2 --> P1
  P1 -- "no" --> B03
  P1 -- "yes" --> P2
  P2 -- "no" --> B04
  P2 -- "yes" --> P3
  P3 -- "no" --> B05
  P3 -- "yes" --> P4
  P4 -- "no" --> B06
  P4 -- "yes" --> P5
  P5 -- "no" --> B07
  P5 -- "yes" --> P6
  P6 -- "no" --> B08
  P6 -- "yes" --> P7
  P7 -- "no" --> B09
  P7 -- "yes" --> E3
```

The icon's name and the byte comparison: the name comes from the plist (never assumed), the comparison is a
SHA-256 of the file, and an unreadable icon is *not* carried — the caller repairs rather than trusts.

```mermaid
flowchart TD
  E3(["the template and the development bundle"])
  P1{"the plist can be read with plutil?<br/>packages/uniterra-app-icon/src/stage.js:79"}
  B10["B10 the Info.plist cannot be read"]
  P2{"CFBundleIconFile is not empty?<br/>packages/uniterra-app-icon/src/stage.js:83"}
  B11["B11 the plist names no icon file"]
  B12["B12 the name omits the .icns suffix: it is appended"]
  P3{"the bundle's icon file is byte-identical?<br/>packages/uniterra-app-icon/src/stage.js:133"}
  B13["B13 an unreadable icon counts as not carried"]
  E4(["patch the template, remove a stale development bundle, report"])
  E3 --> P1
  P1 -- "no" --> B10
  P1 -- "yes" --> P2
  P2 -- "empty" --> B11
  P2 -- "a name" --> B12
  B12 --> P3
  P3 -- "yes" --> E4
  P3 -- "no" --> E4
  P3 -- "unreadable" --> B13
  B13 --> E4
```

The two writes and the report: the template is patched when its bytes differ, a development bundle that differs
or cannot be read is removed, and the report says what changed. Every refusal here reaches the verb, which names
it and still launches.

```mermaid
flowchart TD
  E4(["the template and the development bundle"])
  P1{"the template carries the icon?<br/>packages/uniterra-app-icon/src/stage.js:166"}
  B14["B14 template patched: unlink, then write"]
  P2{"the write succeeded?<br/>packages/uniterra-app-icon/src/stage.js:172"}
  B16["B16 the template's icon cannot be written"]
  P3{"the development bundle exists?<br/>packages/uniterra-app-icon/src/stage.js:179"}
  P4{"its icon is readable and identical?<br/>packages/uniterra-app-icon/src/stage.js:179"}
  B17["B17 stale development bundle removed"]
  B13["B13 an unreadable icon counts as not carried"]
  P5{"the removal succeeded?<br/>packages/uniterra-app-icon/src/stage.js:182"}
  B18["B18 the development bundle cannot be removed"]
  P6{"changes.length === 0?<br/>packages/uniterra-app-icon/src/stage.js:188"}
  B15["B15 already carried: nothing written"]
  DONE(["stage resolves { changed, detail }"])
  E4 --> P1
  P1 -- "yes" --> P3
  P1 -- "no" --> B14
  B14 --> P2
  P2 -- "no" --> B16
  P2 -- "yes" --> P3
  P3 -- "no" --> P6
  P3 -- "yes" --> P4
  P4 -- "identical" --> P6
  P4 -- "differs" --> B17
  P4 -- "unreadable" --> B13
  B13 --> B17
  B17 --> P5
  P5 -- "no" --> B18
  P5 -- "yes" --> P6
  P6 -- "yes" --> B15
  P6 -- "no" --> DONE
  B15 --> DONE
```

The consumer: the verb calls the service immediately before the launcher and prints one line either way; no
branch here changes the launch decision.

```mermaid
flowchart TD
  E5(["the desktop verb, about to launch<br/>packages/uniterra/src/desktop.js:253"])
  P1{"the profile supplies a usable service?<br/>packages/uniterra/src/desktop.js:115"}
  B20["B20 app-icon-unavailable: one stderr line, the launch continues"]
  P2{"stage resolves?<br/>packages/uniterra/src/desktop.js:120"}
  B19["B19 app-icon: one stdout line naming the detail"]
  DONE(["the launcher runs at packages/uniterra/src/desktop.js:257"])
  E5 --> P1
  P1 -- "no" --> B20
  P1 -- "yes" --> P2
  P2 -- "yes" --> B19
  P2 -- "no" --> B20
  B19 --> DONE
  B20 --> DONE
```

## Invariants and traps

- **The mount provides and returns; the work is the consumer's.** `apply` only calls `ctx.provide`
  (`packages/uniterra-app-icon/src/index.js:23`–`:24`), so a start that never runs the desktop verb pays
  nothing. Moving the staging into `apply` would run `plutil` and touch the vendored install on every start —
  and would stage an icon for a launch that may never happen.
- **The template's icon must be unlinked before it is written.** The installed package's files are shared with
  the package store, so writing through the link would change the store's copy too
  (`packages/uniterra-app-icon/src/stage.js:168`–`:171`). A `writeFileSync` without the `rmSync` corrupts a
  package other projects share.
- **Only two generated paths are written and no tracked vendored file is edited.** The writes are the installed
  template's icon (`packages/uniterra-app-icon/src/stage.js:170`–`:171`) and the removal of
  `.desktop-build/development/Harness Dev.app` (`:181`); both are install/build artifacts, and the vendored pin
  stays byte-identical. The recorded requirement is REQ-A-C-2 (`docs/history/eras/12-the-mark-rides-the-bundle.md:182`).
- **Staging is idempotent: bytes equal, nothing written.** The comparison is SHA-256 of the whole file
  (`packages/uniterra-app-icon/src/stage.js:62`–`:64`, `:133`), and the no-change report is
  `{ changed: false }` (`:188`–`:193`). A second launch copies nothing and re-signs nothing; folding the
  comparison into `existsSync` alone would re-copy the icon over itself on every run.
- **The icon file's name is read per bundle, never assumed.** `CFBundleIconFile` is extracted with `plutil` and
  the `.icns` suffix is appended when missing (`packages/uniterra-app-icon/src/stage.js:76`–`:85`); the template
  and the development bundle are each asked for their own name (`:163`, `:132`). Hard-coding `electron.icns`
  would silently miss an Electron release that renames its icon.
- **The staging runs after the build and the record, on the launch tail both paths share.**
  `await stageAppIcon(...)` is one call after the build branch closes and before the launcher
  (`packages/uniterra/src/desktop.js:251`–`:253`), so a freshly built application and an already-built one both
  get the icon. A return added between the build block and that call would skip the icon for that path, and the
  first launch after a build would show the Electron default.
- **An icon failure is cosmetic and is named, never fatal.** Every refusal is an `Error` whose message names the
  step and the absolute path; `stageAppIcon` catches it and prints one line
  (`packages/uniterra/src/desktop.js:114`–`:125`), and the launch at `:255`–`:262` is unconditional. Turning the
  catch into a `return` or a throw would make an icon decide whether the application opens.
- **The service is the only owner of the template, the icon file name and the development bundle.** No module
  outside `packages/uniterra-app-icon/` names `Electron.app`, `electron.icns` or `Harness Dev.app` for writing;
  `packages/uniterra/src/desktop.js` names only the checkout root it hands over. A second writer would let the
  launcher and the staging disagree about which template is current (REQ-A-C-1 in
  `docs/history/eras/12-the-mark-rides-the-bundle.md:181`).
- **macOS only, and the platform guard runs before any path is touched.**
  `process.platform !== 'darwin'` refuses at `packages/uniterra-app-icon/src/stage.js:151`–`:153`, before the
  vendored tree is resolved; the verb then prints the line and launches. On Windows and Linux the development
  launch is a bare Electron executable whose icon the packaging step owns.
- **The artwork keeps its white background and its margins.** The source is the 1600×1600 JPEG; the render script
  crops the measured outer box to a square canvas so the artwork occupies three quarters of it, with one eighth
  of white on each side (`packages/uniterra-app-icon/scripts/render-icon.mjs:34`–`:37`, `:54`, `:81`–`:84`). The
  measurement `{ x: 227, y: 312, width: 1141, height: 976 }` is a constant: changing the source artwork without
  re-measuring it puts the mark off centre, and `assets/artwork.txt` records the hashes of what was actually
  rendered (`:99`–`:105`).
- **The module comment's "starts no child process of its own" is about the launcher and the build, not about
  `plutil`.** `packages/uniterra-app-icon/src/index.js:10`–`:11` says the bundle starts no child of its own, yet
  the plist read runs `/usr/bin/plutil` (`packages/uniterra-app-icon/src/stage.js:79`) — a short-lived reader,
  not a build or a launch. An edit that starts a long child here would inherit the terminal the verb owns.
- **A stale development bundle is not edited, it is removed.** The launcher recreates, signs and registers the
  bundle from the template, so the staging never reproduces upstream's signing or stamp logic
  (`packages/uniterra-app-icon/src/stage.js:14`–`:16`, `:179`–`:186`); an edit that patched the bundle in place
  would leave a signed bundle whose signature the edit invalidated.
- **The bundle ships its icon through the export map, not through the verb.** `./icon` is
  `assets/icon.png` and the locale files are exported beside it (`packages/uniterra-app-icon/package.json:8`–`:13`);
  the plugin surface reads those, and the verb knows no icon path (README "The artwork").

## Verify

```sh
# syntax only, nothing written
node --check packages/uniterra-app-icon/src/index.js \
  packages/uniterra-app-icon/src/stage.js \
  packages/uniterra-app-icon/scripts/render-icon.mjs

# the staging's own arithmetic on a fixture shaped like a real checkout; macOS only
node --test packages/uniterra-app-icon/src/stage.test.mjs   # 7 tests, skipped on another platform

# the one-owner gates (read-only; they exited 0 on this tree while writing this file)
node scripts/check-runtime-environment.mjs
node scripts/check-shell-handover.mjs
```

`node --check` is the cheapest read-only pass. The test file cannot assert the happy path on the real package —
only the real installed `Electron.app` is a template the launcher will copy — so it builds a temporary checkout
per test and asserts which file the plist names, what is written, what is removed and what a second run does
(`packages/uniterra-app-icon/src/stage.test.mjs:1`–`:16`, `:88`–`:148`). The real first-launch behaviour is
measured by running the desktop verb and reading the recreated bundle's icon bytes (the archived app-icon plan's
§10; its unobserved items are carried in `docs/history/index.md:116`–`:119`); the flow model `testing/flows/F6`
samples the verb's refusal when the staging cannot run. The render script is not a read-only
check: it writes `assets/uniterra.icns`, `assets/icon.png` and `assets/artwork.txt` and needs macOS `sips` and
`iconutil` (`packages/uniterra-app-icon/scripts/render-icon.mjs:18`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds the plugin (`index.js`), the
staging (`stage.js`) and its test (`stage.test.mjs`); `scripts/` holds the derivation recipe; `assets/` holds the
supplied artwork and the two generated files; `locale/` holds the plugin surface's text. The package is one
`main` (`packages/uniterra-app-icon/package.json:7`) plus the bundle patch, with no nested manifest and no second
entry point.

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
<!-- study:end -->
