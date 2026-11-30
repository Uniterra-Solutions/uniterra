# @deepseek-ai/dsh-experimental-terminal-bundle

<!-- study:begin -->
## Scope

A declaration-only profile bundle: selecting it in `dsh.profile.bundles` adds persistent Agent terminals to the
Host — six global terminal tools plus two read-only user-terminal tools — by inserting one `cordis:group` row
whose three children are the terminal registry, the sidebar terminal backend, and the terminal tool set. The
package itself runs no code: `src/index.ts` is an empty module, and everything a caller observes comes from
`cordis.patch.yml` being read as a bundle layer at profile boot. It ships switched off, is listed in no shipped
profile template, and has no Plugins page, so only a profile-manifest edit turns it on.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| profile layer | `dsh.profile.bundles` contains `@deepseek-ai/dsh-experimental-terminal-bundle`; the layer composes before the profile's own patch file | `vendor/dsh-harness/packages/experimental/terminal-bundle/package.json:41` |
| bundle patch file | the host reads `./cordis.patch.yml` and applies its one `insert` | `vendor/dsh-harness/packages/experimental/terminal-bundle/cordis.patch.yml:1` |
| ESM import of the package root | `import '@deepseek-ai/dsh-experimental-terminal-bundle'` | `vendor/dsh-harness/packages/experimental/terminal-bundle/src/index.ts:2` |
| subpath exports | `…/cordis.patch.yml`, `…/locale/en.json`, `…/src/index.ts`, `…/package.json` resolve; there is no `./lib/*` deep import | `vendor/dsh-harness/packages/experimental/terminal-bundle/package.json:17` |
| Plugins card metadata | locale `meta.title` / `meta.description`; `meta.detail` names the preview image | `vendor/dsh-harness/packages/experimental/terminal-bundle/locale/en.json:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bundle selected | `--dump-config` shows one row `optional-persistent-terminals` carrying three children in file order; the Agent gains the terminal tools in every preset, minimal included | `"patch": "./cordis.patch.yml"` (`package.json:41`) plus the package named in `dsh.profile.bundles` | `vendor/dsh-harness/packages/experimental/terminal-bundle/package.json:41` | profile manifest `{"dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-experimental-terminal-bundle"]}}}` | cross: `app-boot` resolves and loads the layer (`profile.ts:701`) |
| `B02` | bundle not selected | no group row, no terminal tools, no sidebar backend; the Agent's tool list is unchanged | the package name is absent from `dsh.profile.bundles`, so the loop `for (const packageName of bundles)` never yields it | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:689` | a profile listing only `@deepseek-ai/dsh-base` | default; listed in `OPTIONAL_BUNDLES` (`bundles.ts:61`) but selected by no shipped `PROFILE_TEMPLATES` template |
| `B03` | package root imports nothing | the import yields an empty module — no API, no side effect; all behaviour is in the patch file | `export {}` | `vendor/dsh-harness/packages/experimental/terminal-bundle/src/index.ts:2` | `import '@deepseek-ai/dsh-experimental-terminal-bundle'` in any caller | default for the import entry point; `main`/`types` point at the built `lib/index.js` (`package.json:15`) |
| `B04` | Windows shell preference | the panel row's config carries `preferredShells: ['pwsh','powershell']`; a new Agent terminal tries `pwsh`, then `powershell`, before the execution environment's default shell | `process.platform === 'win32' ? ['pwsh', 'powershell'] : []` | `vendor/dsh-harness/packages/experimental/terminal-bundle/cordis.patch.yml:13` | a Windows Host, where `process.platform` reports `win32` | cross: `terminal-panel` consumes the list (`terminal-panel/src/backend.ts:109`) |
| `B05` | default shell elsewhere | the panel row's config carries `preferredShells: []`; a new Agent terminal runs the execution environment's default shell with the person's startup files | else arm `: []` of the same ternary, and the panel default `z.array(z.string().min(1)).default([])` (`terminal-panel/src/config.ts:43`) | `vendor/dsh-harness/packages/experimental/terminal-bundle/cordis.patch.yml:13` | a macOS or Linux Host | default for the platform split; the two rows B04/B05 are one ternary's arms |
| `B06` | isolated terminal realm | Agent terminals are served by a terminal registry scoped to this group, not by the Host's registry, so the bundle never shares another terminal service | `terminals: true` | `vendor/dsh-harness/packages/experimental/terminal-bundle/cordis.patch.yml:6` | the group is present in `--dump-config`, whose `isolate` reads `{"terminals": true}` | cross: `app-boot` registers `cordis:group` for exactly this realm (`index.ts:783`) |
| `B07` | admitted on every OS | the manifest declares no `dsh.bundle.platforms`, so the gate returns before any comparison and the layer loads on darwin, linux and win32 alike | `platforms === undefined` | `vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28` | this bundle's `package.json`, which has no `platforms` key | cross: `app-boot` owns the gate; adding the key turns other Hosts into `skippedBundles` reasons |
| `B08` | hidden from Plugins pages | the package is in the catalog but gets no list row, no card and no detail page; turning it on means editing the profile's `package.json` | `'@deepseek-ai/dsh-experimental-terminal-bundle',` | `vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:31` | open the Web GUI Plugins list | cross: `official-bundles` owns `HIDDEN_BUNDLES`; membership is independent of whether it is selected |

## Selection paths

```mermaid
flowchart TD
  E1(["profile dsh.profile.bundles lists the package"])
  P1{"for (const packageName of bundles)<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:689"}
  P2{"process.platform === 'win32' ? ['pwsh', 'powershell'] : []<br/>vendor/dsh-harness/packages/experimental/terminal-bundle/cordis.patch.yml:13"}
  P4{"platforms === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28"}
  P5{"'@deepseek-ai/dsh-experimental-terminal-bundle',<br/>vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:31"}
  E2(["import '@deepseek-ai/dsh-experimental-terminal-bundle'"])
  B01["B01 group inserted"]
  B02["B02 no rows: default"]
  B03["B03 empty module: default"]
  B04["B04 preferredShells ['pwsh','powershell']"]
  B05["B05 preferredShells [] : default"]
  B06["B06 isolated terminal realm"]
  B07["B07 admitted on every OS"]
  B08["B08 hidden from Plugins pages"]
  E1 --> P1
  P1 -- "name present" --> B01
  P1 -- "name absent" --> B02
  B01 --> P2
  P2 -- "win32" --> B04
  P2 -- "otherwise" --> B05
  B01 -- "terminals: true" --> B06
  B01 --> P4
  P4 -- "no platforms key" --> B07
  B01 -- "GUI catalog lookup" --> P5
  P5 -- "name in HIDDEN_BUNDLES" --> B08
  E2 --> B03
```

## Invariants and traps

- The group is the isolation boundary: `isolate: terminals: true` at `cordis.patch.yml:6` is what keeps Agent
  terminals off the Host's registry. A fourth child added outside this group silently gets a different registry.
- Row order is mount order: registry, then panel, then tools (`cordis.patch.yml:8`–`cordis.patch.yml:15`). The
  panel injects the registry service, so reordering the children makes a child resolve a service not yet
  provided — not enforced by any schema here.
- The patch inserts; it does not merge. A later profile patch targeting `optional-terminal-panel` replaces the
  whole config, so the Windows `preferredShells` expression is lost unless restated — cross: `app-boot`
  documents "config is replaced wholesale, not deep-merged"
  (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:29`).
- `!!js` values are evaluated by the profile YAML loader against the Host's `process.platform` at load time, not
  shipped as literals (`cordis.patch.yml:13`). Replacing the expression with a plain list gives Windows and
  POSIX Hosts one shared shell preference.
- The manifest has no `dsh.bundle.platforms`, so the gate at `bundle-platform.ts:28` returns immediately; adding
  the key is the only way to make this bundle skip a Host, and it fails as a `skippedBundles` reason rather than
  a boot error.
- The layer needs the Web or Desktop composition, which mounts the terminal controller; on a CLI-only
  composition the tools are mounted but their backend never arrives — not enforced here (`README.md:67`).

## Verify

```
dsh --profile <name> --dump-config | grep -A 12 'optional-persistent-terminals'
node -e "const p=require('./package.json');console.log(p.dsh.bundle.patch)"
cd vendor/dsh-harness && pnpm vitest run scripts/optional-bundles.spec.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/index.ts` is an empty module, `docs/`
and `locale/` are data consumed by the Plugins UI, and the three child packages named in `cordis.patch.yml` are
separate members (`packages/experimental/terminal-panel`, `packages/experimental/tool-terminal`,
`packages/terminal/*`) that own their own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/terminal-bundle`
<!-- study:end -->
