# uniterra-app-icon

The product's app icon as a bundle. It owns the mark — the artwork, the generated `.icns` and the
plugin's own icon — and stages that mark into the desktop application the `desktop` verb is about to
launch, so the application a build opens carries the product's icon from its first run.

## What it does

The desktop application this product launches is upstream's unpackaged Electron shell. Its icon is the
`Contents/Resources/electron.icns` of the application bundle, and the launcher creates that bundle by
copying the installed Electron package's `Electron.app` and signing the copy. So the staging happens in
two steps, immediately before the launch:

1. **The template.** The installed Electron package's icon file is replaced with this bundle's
   `.icns`. Every application bundle the launcher creates from now on is copied from that template,
   which is what makes the *first* application after a build carry the icon.
2. **A stale bundle.** If a development application bundle already exists on disk and carries another
   icon, it is removed. The launcher only recreates that bundle when its identity record is missing, so
   removing it is what puts the patched template to use; the launcher recreates, signs and registers it
   itself.

Nothing is written when the icon is already in place. The staging reads the icon file's *name* from each
bundle's `Info.plist`, so an Electron release that renames its icon is followed rather than missed. The
vendored tree's tracked files are never edited: only the installed template's icon and the generated
development application bundle are written or removed.

## The service

The bundle provides one service, consumed by the desktop verb (`packages/uniterra`):

```js
ctx.provide('uniterraAppIcon', {
  // repositoryRoot: absolute path of the checkout whose desktop is about to be launched.
  // Resolves { changed: boolean, detail: string }.
  // Rejects an Error naming the failed step and the absolute path.
  stage({ repositoryRoot }) -> { changed: boolean, detail: string }
})
```

The verb prints the result as `uniterra: app-icon: <detail>`, or names a failure as
`uniterra: app-icon-unavailable: <sentence>; launching with the built-in icon` and launches anyway: the
icon is cosmetic and never changes whether the application opens.

## The artwork

`assets/uniterra-mark.jpg` is the supplied 1600×1600 JPEG (89,674 bytes, white background). The icon
keeps the white background and composes the artwork's outer box at three quarters of the square canvas,
with one eighth of white on each side. `assets/uniterra.icns` (16 through 1024 px) and `assets/icon.png`
(the plugin's own icon, 512 px) are generated from it; `assets/artwork.txt` records the source and output
hashes.

Regenerate both files with macOS's own image tools:

```sh
node packages/uniterra-app-icon/scripts/render-icon.mjs
```

The script hard-codes the artwork's measured outer box (`1141×976` at `(227, 312)`, any channel below
245). Re-measure it, and update the constant, when the source artwork changes.

## What it does not cover

- The packaged application (`electron-builder`'s `icon-macos.png`, `icon-windows.png`,
  `tray-windows.ico`): this product does not build a packaged application today.
- The About panel's icon (`vendor/dsh-harness/apps/desktop/resources/icon-windows.png`, read by
  upstream) and the application's display name (`Harness Dev`).
- Windows and Linux development launches: there is no application bundle to stage an icon into, so the
  service refuses by name and the platform's default icon is used.
- The in-application sidebar brand mark, the browser tab icon and the installable web application's
  icons.

## Verify

```sh
node --test packages/uniterra-app-icon/src/stage.test.mjs
node scripts/check-runtime-environment.mjs
```

The unit test asserts what the staging writes on a checkout shaped like the real one; the flow model
`testing/flows/F6` samples the verb's refusal when the staging cannot run.
