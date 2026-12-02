# PRD — app-icon-plugin

| Field | Value |
| --- | --- |
| Plan | `app-icon-plugin` — the desktop application the product builds carries the product's own app icon, supplied by a bundle |
| Date | 2026-12-02 |
| Owner | the product owner (tszkinlai) — settles a disputed reading of any flow below |
| Source | conversation of 2026-12-02, questions 1–4, recorded in this plan's `notes/` |

## 1. Outcome

A user who runs `uniterra desktop` gets a desktop application whose icon is the product's own mark, not the Electron default: the icon is the picture the product owner supplied, the bundle that owns it is a normal bundled plugin, and the icon is already there on the first application the build ever launches. When the icon cannot be staged, the application still opens and the terminal says which step and which path failed.

## 2. Actors, terms and objects

| Actor | Who it is | What it may do | What it is refused |
| --- | --- | --- | --- |
| the user | the person running `uniterra desktop` | run the verb, read the terminal, see the application's Dock / app-switcher / Finder icon | an application that opens with an icon other than the product's when staging succeeded |
| the desktop verb | `packages/uniterra` — builds the desktop when it is not built, then launches it | ask the profile for the app-icon service and wait for it before launching | naming an icon path, an Electron template or a bundle layout itself |
| the app-icon bundle | the new bundle `uniterra-app-icon` | own the artwork, own the staging, report what it did or why it could not | staging anything when the caller names a checkout that carries no vendored desktop |
| the launcher | upstream's `start:desktop` entry in the vendored tree | create/keep the development app bundle, sign it, register it, start Electron | knowing the product's icon |

- **Terms**:
  - **the built desktop application** — the unpackaged Electron application `uniterra desktop` launches: today the bundle at `<checkout>/vendor/dsh-harness/apps/desktop/.desktop-build/development/Harness Dev.app`. Its icon is `Contents/Resources/electron.icns`, named by `Info.plist`'s `CFBundleIconFile`. A primitive: upstream owns this layout; this document does not restate it beyond the two names the staging touches.
  - **the Electron template** — the `Electron.app` inside the installed `electron` package under the vendored tree's `node_modules`; the launcher copies it to make the development app bundle. A generated install artifact, not vendored source.
  - **the app icon** — the product's mark as an `.icns` file: white background, the supplied artwork's outer box occupying about three quarters of the canvas, one eighth of white on each side. The image a platform shows for the application bundle.
  - **staging** — putting that icon where the launcher will pick it up, before the launcher starts: the template's `electron.icns` is replaced, and a development app bundle already on disk that carries another icon is removed so the launcher recreates it from the template.
- **Objects and quantities**:
  - the artwork source — the 1600×1600 JPEG the owner supplied, kept beside the generated icon so the icon can be regenerated; the generated `.icns` is what ships at run time.
  - the icon bundle — one own bundle, one row in each profile's bundle list; it owns the artwork, the staging and one service.

## 3. Business rules

| Operation | Precondition | Result | Must hold afterwards |
| --- | --- | --- | --- |
| run `uniterra desktop`, desktop not built | the checkout carries the vendored tree | build, then stage the icon, then launch | the first launched application carries the product's icon |
| run `uniterra desktop`, desktop already built | the build record names this checkout and its artifacts exist | stage the icon, then launch | the first launched application carries the product's icon |
| stage, template icon already the product's and no stale app bundle | staging ran before | `apply` — report that nothing had to change; write nothing | a second run changes no file and costs no copy or signature |
| stage, template carries another icon | the installed electron package is present | `apply` — replace the template's `electron.icns`, remove a development app bundle carrying another icon, report both | the launcher recreates the application from the template, so no window opens from a bundle the staging has not seen |
| stage, some step cannot be done | a path missing, a write refused, the platform has no app bundle | `refuse:app-icon-unavailable` at the verb — one named line and the application launches anyway | a cosmetic failure never blocks the application |
| run the verb in a profile without the bundle | the bundle was removed from the profile | `refuse:app-icon-unavailable` at the verb — one named line and the application launches anyway | the verb never falls back to patching an icon itself |

- **States and transitions**: icon absent (Electron template carries the default) → staged (template carries the product's icon) → carried by the recreated application. A refreshed vendored install moves staged → absent again; the next stage restores it. Stages that must never happen: staged → absent without an install refresh; any write to the template when its icon already matches.
- **Invariants**:
  - The product's icon reaches the application the launcher creates *this* launch, not a later one — the staging completes before the launcher starts.
  - Staging is idempotent: unchanged inputs cause no write, no copy and no re-signature.
  - No tracked file of the vendored tree is edited; only the installed Electron template's icon and the generated development application bundle are written or removed.
  - No module other than the app-icon bundle names the Electron template, `electron.icns` or the development application bundle.
  - An icon failure never changes the verb's launch decision.

## 4. Behaviour

### F1 Staging the app icon before the launch

- **Who, and when it triggers**: the user runs `uniterra desktop` on macOS and the verb has reached the point where it launches the built application — after the build (when a build ran) and before the launch.
- **Happy path**: the verb asks the profile's `uniterraAppIcon` service to stage the icon for the checkout it is about to launch, naming that checkout's root → the service resolves the vendored tree under that root, the Electron template inside it, and the development application bundle → it compares each icon's bytes with its own → replaces the template's icon when it differs, and removes the development application bundle when it exists and carries a different icon → it reports what it changed → the verb launches the application; the launcher sees no application bundle (or one whose record matches) and either recreates it from the patched template or keeps it, signs it, registers it and starts Electron with the product's icon on the very first application of this build.
- **Refusal path**: the vendored tree or the Electron template is not where the checkout says, the platform has no application bundle, a write is refused, or the development bundle cannot be removed. The service rejects with a sentence naming the step and the absolute path; the verb prints one line `uniterra: app-icon-unavailable: <sentence>; launching with the built-in icon` to its error stream and launches the application exactly as it would have. A profile without the bundle is the same refusal with "the profile supplies no app-icon bundle".
- **Boundary behaviour**: a second run with everything in place writes nothing and reports that the application already carries the icon. A refreshed vendored install (a new `electron` package) reverts the template; the next run patches it again while the existing application bundle already carries the icon, so nothing is recreated. A development bundle recreated for any other reason is born from the patched template, so it carries the icon without the staging touching it. A checkout that has no vendored desktop is refused, never patched.
- **Must never happen**: the application launched by the first build carries the default icon while the staging reported success; the staging writes into a tracked file of the vendored tree; a failed staging prevents the launch; a second run copies or re-signs anything.
- **Where it is visible**: the verb's own line naming what the staging did (or why it could not), and the icon of the opened application in the Dock, the application switcher and Finder.

## 5. Architecture

- **Module boundaries and responsibilities**:
  - `packages/uniterra-app-icon` — the new own bundle. It owns the artwork (source JPEG, generated `.icns`, plugin icon), the derivation recipe, and the staging: resolving the template and the development bundle from a checkout root, comparing hashes, writing/removing, reporting. It owns no build step, no launch and no knowledge of the verb's build record.
  - `packages/uniterra` — the desktop verb gains one call: after the build decision and before the launch, ask the profile's `uniterraAppIcon` service to stage for `repository.root`; print its result or its refusal and carry on. It gains no path, no icon and no hash.
  - `manifests/bundled.json` — gains the member at order 27 (after `uniterra-runtime`, before `uniterra-plugin-manager`) in both profiles; the profiles stay generated.
  - `packages/uniterra-startup-check`, `uniterra-plugin-manager`, `bin/uniterra`, `scripts/install-uniterra.mjs` — unchanged: the icon is not a launch precondition and not a startup judgement.
  - `vendor/dsh-harness/` — no tracked file changes; the staging only writes the *installed* template's icon and removes the generated development application bundle.
- **Dependency direction**: the verb depends on the app-icon bundle's service; the app-icon bundle depends on no other own bundle and on node built-ins only; the manifest orders the two.
- **Public surface**: the bundle exports the profile-plugin surface (its bundle patch, its locale resources and its icon) and provides one service — `stage({ repositoryRoot })`, resolving with `{ changed: boolean, detail: string }` or rejecting with a sentence naming the step and the path. Everything else in the bundle is internal.
- **Layers / partitions and cycles**: shell → home → profiles → bundles, unchanged; the app-icon bundle sits beside the other own bundles and reaches the vendored tree only through the checkout root it is handed.
- **Structure left alone this time**: the launch command, the build entry, the launcher's app-bundle creation and signing, the startup check.

## 6. Requirements

### 6.1 Functional requirements

#### REQ-F-F1-1 The application the verb launches on the first run after a build carries the product's icon.

- **Failure shape**: the Dock, the application switcher or Finder shows the Electron default on the first application a fresh build opens; the icon appears only on the second run.

#### REQ-F-F1-2 Staging is idempotent and reports what it did.

- **Failure shape**: every run copies the icon and re-creates the application bundle, so a launch that should take a second costs a re-copy and a re-signature every time; or a run that changed nothing reports a change.

#### REQ-F-F1-3 A staging failure never blocks the launch, and is named.

- **Failure shape**: a missing template, a refused write or a non-macOS platform ends the start non-zero and opens no window; or the failure is silent and the default icon is presented as the product's.

#### REQ-F-F1-4 The icon the application presents is the artwork the owner supplied, with white margins kept and the artwork's outer box about three quarters of the canvas.

- **Failure shape**: the icon is the raw 1600×1600 image cropped tight (artwork edge to edge), or is wrapped in a rounded tile, or drops the white background.

### 6.2 Architectural requirements

#### REQ-A-C-1 Only the app-icon bundle names the Electron template, `electron.icns`, or the development application bundle.

- **Failure shape**: a second module writes the application's icon — the shell, the install step, the desktop verb or a build script — so two owners disagree about what the icon is or who stages it.

#### REQ-A-C-2 No tracked file of the vendored tree is written by the staging.

- **Failure shape**: `git -C vendor/dsh-harness status` shows a modified file after a run, or a vendored re-pin loses the icon because the staging wrote a source file that the pin then replaced.

#### REQ-A-C-3 The verb asks and carries on; it never patches, and never turns a cosmetic failure into a launch failure.

- **Failure shape**: the verb opens, hashes, copies or removes a file, or no window opens because the icon could not be staged.

#### REQ-A-J-1 The app icon is a bundle of the profile, listed in the bundled manifest, in both profiles.

- **Failure shape**: the icon is a constant in the verb or the shell, so it cannot be seen, described or turned off like every other bundled plugin.

## 7. Decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | The icon and its staging are a new own bundle, `uniterra-app-icon`, at manifest order 27 in both profiles. | It is a plugin-shaped capability with an asset and one service; the manifest is the single authority for membership and order; both profiles carry it so the plugin list shows it in the application, and because the desktop profile is what a future in-application surface would read. |
| D2 | The staging patches the *installed Electron template's* `electron.icns` and removes a development application bundle that carries another icon, instead of patching the generated bundle in place. | The launcher creates the development bundle from the template and signs it; a bundle we remove is recreated, signed and registered by upstream's own code. That satisfies "first launch", keeps no requirement to reproduce upstream's signing, and leaves one code path (the launcher's) owning bundle creation. |
| D3 | The template keeps the file name `electron.icns`; only its bytes change. | The launcher's identity stamp reads the source `Info.plist`, not resources; changing the name would change the `Info.plist` and make the launcher recreate the bundle on every run. |
| D4 | The staging compares the icon by content hash and writes nothing when the bytes already match. | Idempotence; a launch that already carries the icon must not pay a copy or a signature. |
| D5 | Failures are reported as `app-icon-unavailable`, naming the step and the absolute path, and the verb launches anyway. | The owner's ruling: the application still opens and shows the error. |
| D6 | A profile without the bundle produces the same named line, not silence. | A missing plugin is visible in the terminal rather than being presented as the product's own icon. |
| D7 | The artwork keeps its white background; the supplied JPEG's outer box is scaled so the artwork's outer box occupies 3/4 of the canvas, 1/8 white on each side. | The owner's ruling on the artwork. |
| D8 | The icon is a fixed asset of the bundle (source JPEG + generated `.icns`), not fetched and not user-configurable. | The product's own mark is not a user preference; a fetch would import a network dependency into a launch. |
| D9 | The platform is macOS; other platforms are refused by name. | The development application bundle exists only on macOS; on Windows the dev launch is a bare `electron.exe` whose icon the packaging step owns, and the packaging step is not this product's path today. |
| D10 | The packaged (electron-builder) application, the About panel, the in-application brand marks, the browser favicon and the application's display name are not in this change. | Each is a different surface with a different owner; the owner asked for the built desktop application's icon. They are named in §9 so that their absence is not read as done. |

## 8. External interface

- **Service**: `ctx.provide('uniterraAppIcon', { stage })`.
  - `stage({ repositoryRoot })` — `repositoryRoot` is an absolute path of the checkout the verb is about to launch. Resolves `{ changed: boolean, detail: string }`; rejects an `Error` whose message names the failed step and the absolute path. Never throws for a cosmetic condition the caller should ignore.
- **Verb output**:
  - success — one line to the standard output: `uniterra: app-icon: <detail>` where detail says either which paths were staged or that the application already carries the icon.
  - refusal — one line to the standard error: `uniterra: app-icon-unavailable: <sentence>; launching with the built-in icon`.
- **Plugin surface**: the bundle's `meta.title` / `meta.description` in `locale/en.json` and `locale/zh.json`, its `./icon` export, and its README as the detail page.

## 9. Not in this change

- The packaged application (electron-builder `icon-macos.png` / `icon-windows.png` / `tray-windows.ico`): not built by this product today.
- The About panel's icon (upstream reads `resources/icon-windows.png`) and the application's display name (`Harness Dev`).
- Windows and Linux development launches: no application bundle exists to stage into.
- The in-application sidebar brand mark, the browser tab icon and the installable web application's icons: different surfaces, not asked for.
- Finder icon-cache eviction: the launcher re-registers the bundle on every launch; whether a platform cache ever serves a stale icon is not measured by this change.

## 10. Handover

- **Files this plan creates or changes**: `packages/uniterra-app-icon/` (new bundle: manifest, patch, service, staging, artwork, recipe, README, study), `packages/uniterra/src/desktop.js` and `src/index.js` (one call, one parameter), `manifests/bundled.json` (one member), `profiles/*/package.json` (generated), `testing/flows/F6.*` (one refusal cell and its sample), `scripts/` only if the flow model needs a new bench field (not planned), `CHANGELOG.md`, and the study files of the touched members.
- **Verification instrument**: flow model F6 gains the refusal cell (the icon cannot be staged and the application launches anyway); the happy path is measured on this machine by running the real verb and reading the recreated bundle's icon bytes, its `Info.plist` and its signature — the first-launch requirement cannot be read from the flow model, whose launcher is a stand-in.
- **What the model cannot prove and the plan must say so in its run record**: the Dock actually rendering the icon (no window is opened under the agent sandbox), and the platform icon cache's behaviour.
