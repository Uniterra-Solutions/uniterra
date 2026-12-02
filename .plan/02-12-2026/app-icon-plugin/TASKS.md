# TASKS — app-icon-plugin

Source: `PRD.md` in this directory (2026-12-02). Requirements are quoted from it; nothing here restates a
requirement in other words.

## Contract (fixed here, so the tasks can run in parallel)

**The service** (provided by the new bundle, consumed by the desktop verb):

```js
ctx.provide('uniterraAppIcon', {
  // repositoryRoot: absolute path of the checkout the verb is about to launch.
  // Resolves { changed: boolean, detail: string }.
  // Rejects an Error whose message names the failed step and the absolute path.
  stage({ repositoryRoot }) -> Promise<{ changed: boolean, detail: string }>
})
```

**The three paths the staging names** (all relative to `repositoryRoot`, all product-side knowledge, none
repeated outside the bundle):

| what | path |
| --- | --- |
| the vendored tree | `<repositoryRoot>/vendor/dsh-harness` |
| the Electron template (resolved through the installed `electron` package of the vendored desktop: `createRequire(<vendored>/apps/desktop/package.json).resolve('electron')`) | `<electron package>/dist/Electron.app` |
| the development application bundle the launcher creates | `<vendored>/apps/desktop/.desktop-build/development/Harness Dev.app` |

**What the staging does, in order** (PRD D2, D3, D4):

1. Compare `Contents/Resources/electron.icns` of the Electron template with the bundle's own `assets/uniterra.icns` by
   SHA-256; when they differ, write the bundle's icon over the template's file (unlink first, so the install's
   shared-store hard link is not mutated), then report the template path.
2. Compare the same file of the development application bundle with the bundle's own icon; when it exists and
   differs, remove that whole bundle directory, so the launcher recreates it from the patched template and signs
   it. When it does not exist, do nothing — the launcher creates it from the template.
3. Report `{ changed, detail }`: which of the two paths it patched/removed, or that the application already
   carries the icon.

**The refusal sentence** (PRD §8): `app-icon-unavailable: <what failed>: <absolute path>`; the verb prefixes
nothing but its own name, appends `; launching with the built-in icon`, and launches.

**The verb's output**: success — `uniterra: app-icon: <detail>` on stdout; refusal — the sentence above on
stderr. A profile without the service prints the refusal with "the profile supplies no app-icon bundle".

**The artwork** (PRD D7): source `assets/uniterra-mark.jpg` (1600×1600 JPEG, 89,674 bytes, white background,
artwork's outer box measured at 1141×976 centred at (797, 800)); generated `assets/uniterra.icns` and the
plugin's own icon export `assets/icon.png`; derivation in `scripts/render-icon.mjs` (macOS `sips` + `iconutil`,
no dependency).

## Trace matrix

| REQ | kind | rule | seam | tasks |
| --- | --- | --- | --- | --- |
| REQ-F-F1-1 | F | the first application after a build carries the product's icon | `packages/uniterra-app-icon/src/stage.js`, `packages/uniterra/src/desktop.js` | T01, T02 |
| REQ-F-F1-2 | F | staging is idempotent and reports what it did | `packages/uniterra-app-icon/src/stage.js` | T01 |
| REQ-F-F1-3 | F | a staging failure never blocks the launch, and is named | `packages/uniterra/src/desktop.js` | T02 |
| REQ-F-F1-4 | F | the artwork keeps the white margin, outer box about 3/4 | `packages/uniterra-app-icon/assets/`, `scripts/render-icon.mjs` | T01 |
| REQ-A-C-1 | C | only the app-icon bundle names the template, `electron.icns`, the dev bundle | `packages/uniterra-app-icon/**` (walk in V04) | T01, T02 |
| REQ-A-C-2 | C | no tracked vendored file is written | `packages/uniterra-app-icon/src/stage.js` (walk: `git -C vendor/dsh-harness status`) | T01 |
| REQ-A-C-3 | C | the verb asks and carries on | `packages/uniterra/src/desktop.js` | T02 |
| REQ-A-J-1 | J | the icon is a bundled member of both profiles | `manifests/bundled.json`, `profiles/*/package.json` | T02 |

## DAG

```mermaid
flowchart TD
  subgraph C["Construction"]
    T01["T01 construction · the app-icon bundle"]
    T02["T02 construction · manifest, profiles, verb"]
  end
  subgraph V["Verification"]
    V03["V03 verification A · F6 refusal cell and sample"]
    V04["V04 verification B · the real launch and the four gates"]
  end
  subgraph D["Docs"]
    T05["T05 study · new member AGENTS.md, touched members, changelog"]
  end
  T01 --> T02
  T02 --> V03
  T01 --> V04
  T02 --> V04
  V03 --> T05
  V04 --> T05
```

## Register

| id | class | requirement | depends on | owned files |
| --- | --- | --- | --- | --- |
| T01 | construction | REQ-F-F1-1, -2, -4; REQ-A-C-1, -2 | — | `packages/uniterra-app-icon/**` |
| T02 | construction | REQ-F-F1-1, -3; REQ-A-C-1, -3; REQ-A-J-1 | T01 (service) | `manifests/bundled.json`, `profiles/**`, `packages/uniterra/src/desktop.js`, `packages/uniterra/src/index.js` |
| V03 | verification A | REQ-F-F1-3 | T01, T02 | `testing/flows/F6.md`, `testing/flows/F6.harness.mjs`, `testing/bench/samples/` |
| V04 | verification B | all | T01, T02 | `RUN.md` (in this directory) |
| T05 | study | — (documentation of the change) | T01, T02, V03, V04 | `packages/uniterra-app-icon/AGENTS.md`, `packages/uniterra/AGENTS.md`, `AGENTS.md`, `CHANGELOG.md` |

## Dispatch

- One writer per file. A task that finds it needs a file another task owns reports back instead of editing it.
- Acceptance is decided by the main agent, against the task's own acceptance, not by a subagent's self-report.
- The verification tasks (V03, V04) run after T01 and T02 are accepted; V04's record is `RUN.md` in this
  directory and lists what was measured, what was not, and why.
