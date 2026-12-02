# RUN — what was executed, and what it printed

Written by the main agent during the change (2026-12-02, working tree). Everything below was run from
`/Users/tszkinlai/uniterra`; `node` below means `/opt/homebrew/bin/node` (v26.12.1) unless a line says the kernel
ran on something else.

## End to end, by hand — a fresh home

`env -u ELECTRON_RUN_AS_NODE DSH_HOME=/tmp/it-home ./bin/uniterra desktop` (network available). Selected lines:

```
[install] manifests/bundled.json: 14 members (2 installation, 4 own, 8 third-party), 2 profiles (uniterra, desktop)
[install] profiles/uniterra: created from profiles/uniterra/package.json (13 bundles), seeded …
[install] profiles/desktop: created from profiles/desktop/package.json (12 bundles), seeded …
[install] profiles/uniterra: created; own bundles: linked [uniterra-startup-check, uniterra-runtime, uniterra-plugin-manager, @uniterra-solutions/uniterra]
[install] profiles/desktop: created; own bundles: linked [uniterra-startup-check, uniterra-runtime, uniterra-plugin-manager]
[install] home usable: /tmp/it-home (2 profiles)
uniterra-runtime: fetching node 24.21.0 from nodejs.org
uniterra-runtime: fetched node 24.21.0 (50.5 MB)
uniterra-runtime: verified node 24.21.0 (sha256 bed7eea5325e1108f32ce5228ddd6a5f0f08a499ee42aa7442aea583702f6057)
uniterra-runtime: fetched pnpm 11.28.5 (5.5 MB)
uniterra-runtime: verified pnpm 11.28.5 (sha512 SEVj0wtMKtJ8tIqpT/KzAtvOvI/2vyiBbCWJiG4UbOf3bzVPO8GkOOb16XaMMCqgpvet2CMpA81M+BQmy8FNng==)
uniterra-runtime: checked node 24.21.0 and pnpm 11.28.5 both run
uniterra-runtime: provisioned node 24.21.0 at …/runtime/node/24.21.0 and pnpm 11.28.5 at …/runtime/pnpm/bin/pnpm in /tmp/it-home
uniterra-runtime: this start runs on node v22.23.4; every start after it runs on the provisioned node
uniterra-runtime: this start's kernel runs on node v22.23.4 (/Users/tszkinlai/.hermes/node/bin/node)
uniterra: the desktop build recorded … is present; launching it without a build
uniterra: launching the desktop application (/tmp/it-home/runtime/pnpm/bin/pnpm run start:desktop, in …/vendor/dsh-harness)
```

The kernel of the provisioning start is the machine's (v22.23.4, the one exception the plan allows); the launch
already runs through the environment's own pnpm. Electron itself later crashed under the agent's file sandbox
(`Failed to initialize sandbox: Operation not permitted`, renderer exit) — the same sandbox limit measured on the
previous release, not a product failure.

## The second start runs the kernel on the provisioned node

`env -u ELECTRON_RUN_AS_NODE DSH_HOME=/tmp/it-home2 timeout 45 ./bin/uniterra desktop`:

```
uniterra-runtime: environment configured: node 24.21.0 at /tmp/it-home2/runtime/node/24.21.0, pnpm 11.28.5 at /tmp/it-home2/runtime/pnpm/bin/pnpm
uniterra-runtime: this start's kernel runs on node v24.21.0 (/private/tmp/it-home2/runtime/node/24.21.0/bin/node)
```

That is `REQ-F-F2-1`: the shell's PATH prefix plus the launcher's own `#!/usr/bin/env node` line put the kernel on
the environment's node, with no second handover shape.

## The build runs on the environment's package manager

Same command on a home with no build record, so the build runs:

```
uniterra: no completed desktop build is recorded at /tmp/it-home2/uniterra/desktop-build.json; building it from this checkout first
uniterra: running …/scripts/build-vendored-dsh.mjs
[vendor-dsh] pnpm install --frozen-lockfile
Done in 489ms using pnpm v11.28.5
[vendor-dsh] pnpm run build (artifacts + aggregate checks)
[vendor-dsh] vendored CLI ready: …/vendor/dsh-harness/apps/cli/lib/bin.js
[vendor-dsh] cli --version: 0.2.2-rc.5
```

`11.28.5` is the environment's pnpm; the machine's own pnpm is `11.17.0` (the installer's own progress lines
before the provisioning print `using pnpm v11.17.0`). The build entry refuses a Node older than 24.9
(`scripts/build-vendored-dsh.mjs:47`), so a completed build is also evidence it ran on the environment's 24.21.0.

## A broken environment is refused before the launcher starts

`mv /tmp/it-home2/runtime/bin/node /tmp/it-home2/runtime/bin/node.away` then the same command:

```
[install] environment-broken: the environment's path entry is missing: /tmp/it-home2/runtime/bin/node — the environment has to be provisioned again, and this step does not repair it in place
uniterra: installer failed (exit 1); no profile was started
```

Measured before the fix: the same state let the installer print `home usable`, the launcher start on the
machine's node, and only the runtime bundle refuse afterwards. That is amendment A2.

## The flow models, after the lazy-start fix (amendment A3)

| flow | exit | failing rows | untested | wall clock |
| --- | ---: | ---: | ---: | ---: |
| `F1` | 0 | 0 | 7 documented cells (U1–U8, presentation) | 74 s |
| `F2` | 0 | 0 | 2 | 111 s |
| `F3` | 0 | 0 | 8 | 327 s |
| `F4` | 0 | 0 | 7 | 110 s |
| `F5` | 0 | 0 | 9 (including the new `U9`) | 71 s |
| `F6` | 0 | 0 | 2 new rows (`E3`, `E4`) | 223 s |
| `F7` | 0 | 0 | 8 | 58 s |

`F6`'s new environment cells: `E1` (configured: boot A provisions, boot B inherits and does not build) **pass**;
`E2` (not configured: `environment-not-configured`, nothing built) **pass**; `E3` (broken environment) and `E4`
(machine tool missing) **untested** — the bench grammar places packages and files into a home, and cannot remove
one of the environment's pieces after the boot that made it, nor a tool from the run's own PATH. Both were
measured by hand above / by `T03`'s synthetic-PATH test, but are not claimed as model cells.

Cost of the bench after this change: every fresh machine's home provisions once — a 56 MB download, a 222 MB
`runtime/` tree. F6 went from 89 s to 223 s for 12 machines; F1 from ~90 s to 74 s (its refused machines no longer
provision, which is amendment A3).

## The gates

```
check-shell-handover        exit 0   (home line 45, sync line 68, environment block 77–80, 3 handover arms)
check-runtime-environment   exit 0   (22 bundle files, 2 ambient reads, one provider, one consumer, one shell layout, one install layout)
check-bench-monopoly        exit 0   (7 harnesses, 0 violations)
check-vendor-audit          exit 2   vendor-audit: FAIL (audit-output-unrecognized) — not a pass and not runnable on a tree carrying the vendored install/build state
```

## Not measured, and said so

- `E3`/`E4` as model cells (above).
- A provisioning blocked mid-download in a real start (the module-level red test in `T01` covers
  `provision-failed` with a corrupted archive and no record).
- The packaged desktop application's own first launch with no environment (the Electron sandbox here cannot open
  a window; the profile-level behaviour is the same bundle).
