# uniterra-app-icon

The product's app icon as a bundle. It owns the mark — the artwork, the generated `.icns` and the
plugin's own icon — and answers the two paths a packaging run brands the application with, so the
application this product installs carries the product's icon from the first run.

## What it does

The application is a packaged Electron build, and its icon is set when it is packaged: the vendored
`electron-builder` config takes the macOS bundle icon from `DSH_DESKTOP_BRAND_ICON` and the small PNG
(`resources/icon.png`, the About panel and the Windows shell) from `DSH_DESKTOP_BRAND_SMALL_ICON`. This
bundle answers both paths; `packages/uniterra/src/publish.js` merges them into the packaging environment
and `electron-builder` does the rest. Nothing is patched after the fact: an earlier delivery staged the
icon into a development application bundle before launching it, and that launch no longer exists.

## The service

The bundle provides one service, consumed by the publication (`packages/uniterra`):

```js
ctx.provide('uniterraAppIcon', {
  // Resolves { macIcon: string, smallIcon: string }, absolute paths of the two shipped assets.
  assets() -> { macIcon, smallIcon }
})
```

The publication refuses as `app-icon-unavailable` when the profile supplies no service or the service
cannot answer, because an application that cannot say whose it is must not be installed. The demo of the
service's consumer is `packages/uniterra/src/publish.js`.

## The artwork

`assets/uniterra-mark.jpg` is the supplied 1600×1600 JPEG (89,674 bytes, white background). The icon
keeps the white background and composes the artwork's outer box at three quarters of the square canvas,
with one eighth of white on each side. `assets/uniterra.icns` (16 through 1024 px) and `assets/icon.png`
(the small PNG, 512 px) are generated from it; `assets/artwork.txt` records the source and output hashes.

Regenerate both files with macOS's own image tools:

```sh
node packages/uniterra-app-icon/scripts/render-icon.mjs
```

The script hard-codes the artwork's measured outer box (`1141×976` at `(227, 312)`, any channel below
245). Re-measure it, and update the constant, when the source artwork changes.

## What it does not cover

- The menu bar's icon on Windows (`tray-windows.ico`): this product ships a macOS application.
- The in-application sidebar brand mark, the browser tab icon and the installable web application's
  icons.
- The application's name and bundle identifier: those are `packages/uniterra/src/brand.js`'s, and the
  packaging path reads them from the same environment.

## Verify

```sh
node --test packages/uniterra-app-icon/src/assets.test.mjs
node scripts/check-runtime-environment.mjs
```

The unit test asserts that the two paths end in the shipped files and that each file's four-byte
signature is the format the packaging tool reads. The real result is measured by a packaging run and by
opening the built bundle's icon.
