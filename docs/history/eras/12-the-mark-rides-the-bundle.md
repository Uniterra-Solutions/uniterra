# E12 — the product's mark rides a bundled plugin

- **date**: 2026-12-02
- **before**: the built desktop application opened with Electron's default icon, and nothing in the product owned
  the mark
- **after**: a bundled plugin owns the mark and stages it into the installed Electron template before each
  launch, so the first application after a build carries the product's icon and a staging failure is named
  without blocking the launch
- **driven by**: `D038` `D039` `D040` `D041` `D042` `D043` `D044` `D045` `D046` `D047`
- **evidence**: `PRD.md:12`, `PRD.md:113-126`, `RUN.md:38-88`
- **cost accepted**: "First launch after a fresh application bundle pays one `ditto` of the Electron app
  (~250 MB) and one `codesign --deep`" — `RUN.md:144-145`
- **source plan**: `.plan/02-12-2026/app-icon-plugin` — deleted; resolves at `8981edd9`

## Decisions

### D038 — the icon and its staging are a new own bundle at order 27

- **date**: 2026-12-02
- **subject**: `app-icon-bundle`
- **status**: accepted
- **decided**: the product's mark and its staging are a new own bundle, `uniterra-app-icon`, at manifest order 27
  in both profiles.
- **rejected**: keeping the icon as a constant in the verb or the shell — lost because it could not then be seen,
  described or turned off like every other bundled plugin, and the manifest would stop being the single
  authority for membership.
- **because**: "It is a plugin-shaped capability with an asset and one service; the manifest is the single
  authority for membership and order" — `PRD.md:117`
- **source**: `PRD.md:117`
- **commit**: `8981edd9`
- **eras**: E12

### D039 — patch the installed Electron template, not the generated bundle

- **date**: 2026-12-02
- **subject**: `app-icon-staging-seam`
- **status**: accepted
- **decided**: the staging patches the installed Electron template's `electron.icns` and removes a development
  application bundle that carries another icon, instead of patching the generated bundle in place.
- **rejected**: patching the generated development bundle in place — lost because the launcher creates and signs
  that bundle from the template, so patching it would require reproducing upstream's signing and would duplicate
  bundle creation.
- **because**: "The launcher creates the development bundle from the template and signs it; a bundle we remove is
  recreated, signed and registered by upstream's own code." — `PRD.md:118`
- **source**: `PRD.md:118`
- **commit**: `8981edd9`
- **eras**: E12

### D040 — the icon file keeps the name `electron.icns`

- **date**: 2026-12-02
- **subject**: `app-icon-file-name`
- **status**: accepted
- **decided**: the template keeps the file name `electron.icns`; only its bytes change.
- **rejected**: renaming the icon file — lost because it would change `Info.plist`, which makes the launcher
  recreate the bundle on every run.
- **because**: "The launcher's identity stamp reads the source `Info.plist`, not resources; changing the name
  would change the `Info.plist` and make the launcher recreate the bundle on every run." — `PRD.md:119`
- **source**: `PRD.md:119`
- **commit**: `8981edd9`
- **eras**: E12

### D041 — staging is idempotent by content hash

- **date**: 2026-12-02
- **subject**: `app-icon-idempotence`
- **status**: accepted
- **decided**: the staging compares the icon by content hash and writes nothing when the bytes already match.
- **rejected**: copying the icon on every run — lost because idempotence is required and a launch that already
  carries the icon must not pay a copy or a signature.
- **because**: "Idempotence; a launch that already carries the icon must not pay a copy or a signature." —
  `PRD.md:120`
- **source**: `PRD.md:120`
- **commit**: `8981edd9`
- **eras**: E12

### D042 — an icon failure is named and never blocks the launch

- **date**: 2026-12-02
- **subject**: `app-icon-refusal`
- **status**: accepted
- **decided**: staging failures are reported as `app-icon-unavailable`, naming the step and the absolute path,
  and the verb launches the application anyway.
- **rejected**: blocking the launch when the icon cannot be staged, or silently using the default — both lost by
  the owner's ruling that the application opens and shows the error.
- **because**: "「開並顯示報錯。」" — the owner, asked what should happen when the icon cannot be placed —
  `notes/qa.md:18`
- **source**: `PRD.md:121`
- **commit**: `8981edd9`
- **eras**: E12

### D043 — a missing app-icon bundle is named, not silent

- **date**: 2026-12-02
- **subject**: `app-icon-missing-bundle`
- **status**: accepted
- **decided**: a profile without the app-icon bundle produces the same named `app-icon-unavailable` line, not
  silence.
- **rejected**: silence when the profile supplies no bundle — lost because a missing plugin would then be
  presented as the product's own icon.
- **because**: "A missing plugin is visible in the terminal rather than being presented as the product's own
  icon." — `PRD.md:122`
- **source**: `PRD.md:122`
- **commit**: `8981edd9`
- **eras**: E12
- **open point**: the plan's own notes leave one question undecided — what happens to the staged icon when the
  plugin is _disabled_ (`notes/summary.md:12`, `:23`). §7 has no row for it, so it is not read as answered here.

### D044 — the artwork keeps its white background at three quarters

- **date**: 2026-12-02
- **subject**: `app-icon-artwork`
- **status**: accepted
- **decided**: the artwork keeps its white background; the supplied JPEG is scaled so the artwork's outer box
  occupies 3/4 of the canvas with 1/8 white on each side.
- **rejected**: using the raw 1600×1600 image edge to edge, or cropping to a tight mark without the white border —
  lost by the owner's ruling to keep the white border and make the middle about three quarters of the image.
- **because**: "「保留白邊。你可以cut一點，讓中間圖大概佔圖片的3/4」" — `notes/qa.md:24`
- **source**: `PRD.md:123`
- **commit**: `8981edd9`
- **eras**: E12

### D045 — the icon is a fixed asset of the bundle

- **date**: 2026-12-02
- **subject**: `app-icon-fixed-asset`
- **status**: accepted
- **decided**: the icon is a fixed asset of the bundle (source JPEG plus generated `.icns`), neither fetched nor
  user-configurable.
- **rejected**: fetching the icon or making it a user preference — lost because the product's mark is not a
  preference and a fetch would import a network dependency into a launch.
- **because**: "The product's own mark is not a user preference; a fetch would import a network dependency into a
  launch." — `PRD.md:124`
- **source**: `PRD.md:124`
- **commit**: `8981edd9`
- **eras**: E12

### D046 — the staging is macOS-only and refuses by name elsewhere

- **date**: 2026-12-02
- **subject**: `app-icon-platform`
- **status**: accepted
- **decided**: the staging is macOS-only; on any other platform it refuses by name and the launch proceeds.
- **rejected**: supporting Windows and Linux development icons — lost because there is no application bundle to
  stage into on those platforms, and the packaging step that owns that icon is not this product's path today.
- **because**: "The development application bundle exists only on macOS; on Windows the dev launch is a bare
  `electron.exe` whose icon the packaging step owns, and the packaging step is not this product's path today." —
  `PRD.md:125`
- **source**: `PRD.md:125`
- **commit**: `8981edd9`
- **eras**: E12
- **adjacency**: close to `D009` (`desktop-macos-only`) but not the same subject — `D009` fixed the desktop
  product's platform scope, this fixes the staging's refusal on other platforms. Kept as its own row.

### D047 — other icon surfaces stay out of this change

- **date**: 2026-12-02
- **subject**: `app-icon-scope`
- **status**: accepted
- **decided**: the packaged electron-builder application, the About panel, the in-application brand marks, the
  browser favicon and the application's display name are outside this change, each with its own owner.
- **rejected**: bringing those surfaces into this change — lost because each is a different surface with a
  different owner, and the owner asked for the built desktop application's icon.
- **because**: "Each is a different surface with a different owner; the owner asked for the built desktop
  application's icon." — `PRD.md:126`
- **source**: `PRD.md:126`
- **commit**: `8981edd9`
- **eras**: E12

## The requirements this plan stated

Verbatim from `PRD.md`. The plan is deleted; every line below resolves at `8981edd9`:
`git show 8981edd9:.plan/02-12-2026/app-icon-plugin/PRD.md`.

| id           | statement                                                                                                                                                    | line         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| `REQ-F-F1-1` | The application the verb launches on the first run after a build carries the product's icon.                                                                 | `PRD.md:79`  |
| `REQ-F-F1-2` | Staging is idempotent and reports what it did.                                                                                                               | `PRD.md:83`  |
| `REQ-F-F1-3` | A staging failure never blocks the launch, and is named.                                                                                                     | `PRD.md:87`  |
| `REQ-F-F1-4` | The icon the application presents is the artwork the owner supplied, with white margins kept and the artwork's outer box about three quarters of the canvas. | `PRD.md:91`  |
| `REQ-A-C-1`  | Only the app-icon bundle names the Electron template, `electron.icns`, or the development application bundle.                                                | `PRD.md:97`  |
| `REQ-A-C-2`  | No tracked file of the vendored tree is written by the staging.                                                                                              | `PRD.md:101` |
| `REQ-A-C-3`  | The verb asks and carries on; it never patches, and never turns a cosmetic failure into a launch failure.                                                    | `PRD.md:105` |
| `REQ-A-J-1`  | The app icon is a bundle of the profile, listed in the bundled manifest, in both profiles.                                                                   | `PRD.md:109` |
