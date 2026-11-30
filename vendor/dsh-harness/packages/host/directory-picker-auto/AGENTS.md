# @deepseek-ai/dsh-host-directory-picker-auto

<!-- study:begin -->
## Scope

This directory is the boot-time chooser of the directory-picker capability seam for the DeepSeek Harness
web-GUI host. A composing app mounts one row and gets one of two complete interactions — a Host backend that
registers `ctx.directoryPicker` plus its Client surface — chosen once from sampled host facts (remote-authority
trust, bind host, SSH launch, display session, Linux chooser binary). The caller observes a mounted
`directoryPicker` capability whose `kind` is `native` or `browse`, the two mounted Loader entry names, and on
failure a rejected plugin fiber with both entries rolled back. It never mounts both, never re-samples, and never
writes the resolved row back into a config file.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Loader plugin row (package entry) | `- name: '@deepseek-ai/dsh-host-directory-picker-auto'` in `cordis.yml` (composed at `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:110`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:69` |
| exported `resolveDirectoryPickerBackend(facts)` | `resolveDirectoryPickerBackend(facts)` — pure function over `DirectoryPickerHostFacts` | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:55` |
| exported `hasLinuxChooserBinary(pathValue, isExecutable)` | `hasLinuxChooserBinary(process.env.PATH, canExecute)` (`src/index.ts:76`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:36` |
| exported `canExecute(candidate)` | `isExecutable(join(dir, name))` inside the probe (`src/probe.ts:40`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:20` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | remote-authority trust | `browse` backend + browse surface mounted; `picker.capability().kind === 'browse'` | `facts.allowsRemoteAuthorities` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:56`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:56` | `{bindHost:'127.0.0.1', platform:'darwin', allowsRemoteAuthorities:true}` | first arm; wins over every display/SSH signal. `cross:` `dsh-client-connection` owns the trust policy sampled at `src/index.ts:72` |
| `B02` | non-loopback bind | `browse` interaction mounted | `parsed !== undefined && parsed.range() === 'loopback'` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:204`) | `vendor/dsh-harness/packages/host/webserver/src/index.ts:204` | `bindHost: '10.1.2.3'` → `browse`; `bindHost: '::1'` stays loopback | delegated predicate: local call `!isLoopbackHost(facts.bindHost)` at `.../src/resolve.ts:56`; the false outcome selects browse |
| `B03` | SSH launch | `browse` interaction mounted even on an attended local host | `facts.ssh` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:57`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:57` | inherited `SSH_CONNECTION='10.0.0.2 55 10.0.0.9 22'` | `cross:` `dsh-launch-environment` computes it via `launchedThroughSsh(launchEnvironmentOf(ctx))` at `src/index.ts:74`; only the process layer counts, project/user `.env` markers do not |
| `B04` | darwin/win32 attended | `native` backend + native surface mounted; `directoryPicker` serves `kind: 'native'` | `facts.platform === 'darwin' \|\| facts.platform === 'win32'` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:58`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:58` | `{bindHost:'127.0.0.1', allowsRemoteAuthorities:false, platform:'darwin', ssh:false, env:{}}` | the common local-workstation path; `linuxChooser` is never consulted here because this return precedes line 59 |
| `B05` | platform/PATH cannot serve native | `browse` interaction mounted | `facts.platform !== 'linux' \|\| !facts.linuxChooser` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:59`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:59` | `platform:'freebsd', env:{DISPLAY:':0'}, linuxChooser:true`; also linux whose PATH holds no zenity/kdialog | two signals, one arm: a non-linux non-native OS, or linux with no executable chooser on PATH |
| `B06` | linux attended with display | `native` interaction mounted on a Linux desktop | `present(facts.env.DISPLAY) \|\| present(facts.env.WAYLAND_DISPLAY)` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:60`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:60` | linux, `linuxChooser:true`, `env:{DISPLAY:':0'}` or `{WAYLAND_DISPLAY:'wayland-1'}` | `present` treats an empty export as unset (`resolve.ts:39`), so `DISPLAY:''` falls through |
| `B07` | linux without display (default) | `browse` interaction mounted | `? 'native' : 'browse'` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:60`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:60` | linux, `linuxChooser:true`, `env:{}` | default: the ternary's false arm, reached when no earlier arm returned |
| `B08` | mount failure rollback | `apply` rejects; the already-mounted backend is unmounted with it, so `ctx.get('directoryPicker')` is `undefined` | `catch (cause)` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:103`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:103` | surface specifier's import throws: chooser fiber rejects and no `directoryPicker` is left for a retry | setup owns the entries until it returns the disposer; `await unmount()` then `throw cause` (`index.ts:107`) |
| `B09` | entry without a fiber | `apply` rejects with `directory-picker-auto: failed to load <name>`; no half-mounted interaction survives | `entry.fiber === undefined` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:100`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:100` | Loader resolves the specifier to a module it mounts without a running fiber | after `ctx.loader.create` at `index.ts:97`; the error text is the caller-visible contract |
| `B10` | entry already removed | chooser disposal resolves instead of throwing; both entry names are gone from the store | `entry === undefined` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:89`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:89` | `ctx.loader.remove(backendEntry.id)` before disposing the chooser, then dispose | tree teardown (`group.stop`) can have removed an entry; unmount iterates the id list in reverse (`index.ts:85`) |
| `B11` | absent PATH | `hasLinuxChooserBinary` returns `false` without probing anything | `(pathValue ?? '').split(delimiter)` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:37`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:37` | `hasLinuxChooserBinary(undefined, () => true)` → `false` | `undefined` and `''` both split to one empty segment, which B12 drops |
| `B12` | empty PATH segment | segment skipped: the injected predicate is never called for it (an empty segment would otherwise probe the process cwd) | `dir === ''` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:38`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:38` | PATH `'':/opt/none:/usr/local/bin` probes only the two named directories | observable through the injected `isExecutable` (`tests/resolve.spec.ts:68`) |
| `B13` | chooser found | returns `true`; later PATH segments and the kdialog candidate are not probed | `isExecutable(join(dir, name))` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:40`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:40` | executable `/usr/local/bin/zenity` under one segment | `zenity` is tried before `kdialog` per `LINUX_CHOOSER_BINARIES` order (`probe.ts:13`) |
| `B14` | no chooser on PATH (default) | returns `false`; `linuxChooser` is false, so B05 mounts `browse` | `return false` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:43`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:43` | PATH `/a:/b` where neither directory holds an executable chooser | default: reached only after every segment was scanned |
| `B15` | canExecute verdict | `true` only for an existing executable file; `false` for absent or non-executable candidates | `accessSync(candidate, constants.X_OK)` (`vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:22`) | `vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:22` | a `0755` temp `zenity` → `true`; its absent sibling `kdialog` → `false` | the two outcomes are `accessSync` resolving vs throwing (`catch` at `probe.ts:23`) |

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx): one boot-time sample<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:70"])
  C1{"facts.allowsRemoteAuthorities<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:56"}
  C2{"parsed !== undefined && parsed.range() === 'loopback'<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:204"}
  C3{"facts.ssh<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:57"}
  C4{"facts.platform === 'darwin' || facts.platform === 'win32'<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:58"}
  C5{"facts.platform !== 'linux' || !facts.linuxChooser<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:59"}
  C6{"present(facts.env.DISPLAY) || present(facts.env.WAYLAND_DISPLAY)<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:60"}
  B01["B01 remote-authority trust"]
  B02["B02 non-loopback bind"]
  B03["B03 SSH launch"]
  B04["B04 darwin/win32 attended"]
  B05["B05 platform/PATH cannot serve native"]
  B06["B06 linux attended with display"]
  B07["B07 linux without display (default)"]
  B08["B08 mount failure rollback"]
  B09["B09 entry without a fiber"]
  B10["B10 entry already removed"]
  B11["B11 absent PATH"]
  B12["B12 empty PATH segment"]
  B13["B13 chooser found"]
  B14["B14 no chooser on PATH (default)"]
  B15["B15 canExecute verdict"]
  E1 --> C1
  C1 -- "true" --> B01
  C1 -- "false" --> C2
  C2 -- "false: non-loopback<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:56" --> B02
  C2 -- "true: loopback" --> C3
  C3 -- "true" --> B03
  C3 -- "false" --> C4
  C4 -- "true" --> B04
  C4 -- "false" --> C5
  C5 -- "true" --> B05
  C5 -- "false" --> C6
  C6 -- "true" --> B06
  C6 -- "false" --> B07
  E2(["ctx.effect mounts backend then surface<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:78"])
  M1{"catch (cause)<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:103"}
  M2{"entry.fiber === undefined<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:100"}
  E2 --> M2
  M2 -- "true: mounted entry has no fiber" --> B09
  M2 -- "false: fiber.await()" --> M1
  M1 -- "create or await rejected" --> B08
  M1 -- "no throw: effect returns unmount" --> E3(["unmount(): ids reversed<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:84"])
  E3 --> M3{"entry === undefined<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:89"}
  M3 -- "true: tree removed it first" --> B10
  M3 -- "false: dispose, remove, await disposal<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:90" --> N1(["all listed ids unmounted"])
  E4(["hasLinuxChooserBinary(process.env.PATH, canExecute)<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:36"])
  P1{"(pathValue ?? '').split(delimiter)<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:37"}
  P2{"dir === ''<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:38"}
  P3{"isExecutable(join(dir, name))<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:40"}
  E4 --> P1
  P1 -- "no directory to scan" --> B11
  P1 -- "segments" --> P2
  P2 -- "true: skipped" --> B12
  P2 -- "false" --> P3
  P3 -- "true: first hit wins" --> B13
  P3 -- "false for every segment" --> B14
  E5(["canExecute(candidate)<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:20"])
  P4{"accessSync(candidate, constants.X_OK)<br/>vendor/dsh-harness/packages/host/directory-picker-auto/src/probe.ts:22"}
  E5 --> P4
  P4 --> B15
```

## Invariants and traps

- The sample happens exactly once, inside `apply`, and its six fields are read in one object literal — no later
  re-resolution exists, so the mounted capability is stable for the process lifetime. Enforced by there being no
  other call site of `resolveDirectoryPickerBackend` under `src/` — see `vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:70`.
- The backend is created before the surface: `for (const name of [BACKEND_PACKAGES[backend], SURFACE_PACKAGES[backend]])`
  (`src/index.ts:96`) — the surface's browser half drives the capability the backend registers, so reversing the
  array mounts a consumer before its provider.
- Rollback is part of the disposer contract: the effect's setup owns both entries until it returns `unmount`, and
  any throw runs `await unmount()` before `throw cause` (`src/index.ts:107`). Leaving the backend mounted would make
  a retry collide with its own `directoryPicker` registration.
- Unmount walks the id list in reverse and tolerates entries the tree already removed
  (`src/index.ts:85`, `src/index.ts:89`); it also awaits `entry.fiber?.dispose()` before `ctx.loader.remove(id)`
  (`src/index.ts:90`), so `dispose()` on the chooser settles only after the backend's teardown quiesced.
- Mounted rows live in the Loader's in-memory root tree — `ctx.loader.create({ name })` at `src/index.ts:97` — so the
  resolved backend never reaches the booted `cordis.yml`; the loader's root `commit()` being a no-op is what
  guarantees it. `cross:` `cordis-plugin-loader`.
- `BACKEND_PACKAGES` and `SURFACE_PACKAGES` are exported records keyed by `DirectoryPickerBackendKind`
  (`src/index.ts:45`, `src/index.ts:57`), not tunables: adding a third kind is a compile error in both maps, and
  `verify-cordis-config` requires every composing app to declare every listed package as a dependency.
- Precedence is by line order in `resolve.ts:56-60`: remote-authority trust and non-loopback bind outrank SSH,
  SSH outranks platform, and platform outranks the Linux display check. On darwin/win32 `linuxChooser` is never
  read, because `resolve.ts:58` returns before line 59.
- Blank environment values are unset by construction: `present` requires `value !== undefined && value !== ''`
  (`vendor/dsh-harness/packages/host/directory-picker-auto/src/resolve.ts:39`), matching shell convention for
  `DISPLAY=''`/`WAYLAND_DISPLAY=''`.
- The `ssh` fact reads only the inherited process layer (`launchedThroughSsh(launchEnvironmentOf(ctx))` at
  `src/index.ts:74`); SSH markers materialized from project or user `.env` cannot flip the choice to `browse` —
  not enforced here, owned by `dsh-launch-environment`.

## Verify

Run from `vendor/dsh-harness/`:

```
pnpm vitest run packages/host/directory-picker-auto/tests/resolve.spec.ts
pnpm vitest run packages/host/directory-picker-auto/tests/loader-composition.spec.ts
```

The second spec boots a two-row `cordis.yml` through the real Loader and asserts mounted entry names, the served
`kind`, HMR-safe disposal, and the surface-load rollback; its cases carry 60s timeouts for the webserver and
backend static imports.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The interactions it mounts are separate
studied units at `packages/host/directory-picker-native`, `packages/host/directory-picker-browse`, and their
Client surfaces.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e925731 HEAD -- vendor/dsh-harness/packages/host/directory-picker-auto`
<!-- study:end -->
