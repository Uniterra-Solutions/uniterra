# E10 — the product provisions the runtime it runs on

- **date**: 2026-12-02
- **before**: the kernel, the build and every child process ran on whatever Node, package manager and machine
  configuration the user's machine carried
- **after**: the product provisions a pinned Node and pnpm into its own home, and every start after the
  provisioning one — the build always — runs on them; a broken environment is refused by name and never repaired
- **driven by**: `D027` `D028` `D029` `D030` `D031` `D032` `D033` `D034` `D035` `D036`
- **evidence**: `PRD.md:36-51`, `PRD.md:162-171`, `AMENDMENTS.md:23-37` (A2), `RUN.md:36-99`
- **cost accepted**: "every fresh machine's home provisions once — a 56 MB download, a 222 MB `runtime/` tree." —
  `RUN.md:96-97`
- **source plan**: `.plan/02-12-2026/isolated-dependency-environment` — deleted; resolves at `d1f60347`

## Decisions

### D027 — the environment's Node is the repository's build pin

- **date**: 2026-12-02
- **subject**: `node-version-pin`
- **status**: accepted
- **decided**: the environment's Node runtime is the version the repository already builds with (`24.21.0`,
  `.nvmrc:1`), one version for every platform the product ships.
- **rejected**: the newest stable release — lost because the product's promise is a reproducible build, not a
  current one.
- **because**: "the version the repository already pins for builds, one version for every platform we ship." —
  `PRD.md:164`
- **source**: `PRD.md:164`
- **commit**: `d1f60347`
- **eras**: E10

### D028 — the environment lives inside the product home

- **date**: 2026-12-02
- **subject**: `environment-in-home`
- **status**: accepted
- **decided**: the environment lives only inside the product home, so removing the home removes it and no other
  tool reads it.
- **rejected**: a shared cache beside the user's other tools — lost because it would be shared state between the
  product and the machine, the pollution this change exists to remove.
- **because**: "inside the product home, so it is removed with the home and read by nothing else." — `PRD.md:165`
- **source**: `PRD.md:165`
- **commit**: `d1f60347`
- **eras**: E10

### D029 — the environment is fetched at the start that needs it

- **date**: 2026-12-02
- **subject**: `environment-delivery`
- **status**: accepted
- **decided**: the environment is fetched when a start needs it, not shipped inside the repository or the npm
  package.
- **rejected**: shipping it inside the repository or the npm package — lost because the package would carry a
  platform's binaries, and every platform's, at every release.
- **because**: "fetched at the start that needs it." — `PRD.md:166`
- **source**: `PRD.md:166`
- **commit**: `d1f60347`
- **eras**: E10

### D030 — the provisioning start's kernel runs on the machine's Node

- **date**: 2026-12-02
- **subject**: `provisioning-start-kernel`
- **status**: accepted
- **decided**: the one start that provisions the environment runs its kernel on the machine's Node; every later
  start runs the kernel on the environment's Node.
- **rejected**: having the shell fetch a runtime before the handover — lost because the shell would become a
  downloader, the one-sync-one-handover rule would go, and a machine without network would fail before the
  installer could run.
- **because**: "runs on the machine's node, because the environment does not exist yet." — `PRD.md:167`
- **source**: `PRD.md:167`
- **commit**: `d1f60347`
- **eras**: E10
- **owner ruling**: the machine's Node is allowed on the first start only while the environment "還不存在"
  (`notes/qa.md:18`), and the build never runs on it even then (`notes/qa.md:25`).

### D031 — the environment ships its own package manager

- **date**: 2026-12-02
- **subject**: `package-manager-provisioned`
- **status**: accepted
- **decided**: the environment ships its own package manager, pnpm, pinned with the Node runtime.
- **rejected**: the machine's package manager — lost because the build would still run the machine's resolution
  and cache, the failure class being removed.
- **because**: "the environment's own, pinned with the Node runtime." — `PRD.md:168`
- **source**: `PRD.md:168`
- **commit**: `d1f60347`
- **eras**: E10

### D032 — a broken environment is refused, never re-provisioned in place

- **date**: 2026-12-02
- **subject**: `broken-environment-refused`
- **status**: accepted
- **decided**: a broken environment is refused by name and never silently repaired; provisioning again is the
  only way back, and the refused start does not run.
- **rejected**: re-provisioning it silently — lost because a refusal would become a repair, and a start the
  product decided must not happen would succeed by downloading its way around the refusal.
- **because**: "「不可以」" — the owner, asked whether the application may still open after a failed
  provisioning — `notes/qa.md:48`
- **source**: `PRD.md:169`
- **commit**: `d1f60347`
- **eras**: E10

### D033 — the environment loads third

- **date**: 2026-12-02
- **subject**: `environment-load-position`
- **status**: accepted
- **decided**: the environment bundle loads after the base layer and the startup check and before every other
  member (manifest order 25).
- **rejected**: loading it literally first — lost because no bundle can run before the base layer, which mounts
  the core every plugin needs; and relaxing the startup check's position — lost because the third position
  already precedes every member that can use the environment.
- **because**: "「算。但會提示是缺了什麼。」" — the owner's answer to whether third position counts as the
  front of the load order — `notes/qa.md:54`
- **source**: `PRD.md:170`
- **commit**: `d1f60347`
- **eras**: E10

### D034 — the machine's directories stay on PATH, behind the environment's

- **date**: 2026-12-02
- **subject**: `machine-path-behind`
- **status**: accepted
- **decided**: the machine's directories remain on the child's PATH behind the environment's, so machine-only
  tools are found while the environment decides which Node and package manager run.
- **rejected**: a fully hermetic path — lost because the build needs the machine's version-control client and
  compiler, and hiding them would turn F3's named failure into an unnamed one.
- **because**: "the build needs the machine's version-control client and compiler, and hiding them would turn
  F3's named failure into an unnamed one." — `PRD.md:171`
- **source**: `PRD.md:171`
- **commit**: `d1f60347`
- **eras**: E10

### D035 — the seam and the repeated layout literals are pinned by a masked-code check

- **date**: 2026-12-02
- **subject**: `layout-literal-check`
- **status**: accepted · "exactly one" is read as one guarded block by the delivered gate (below)
- **decided**: the new gate reads code lines with comments and string literals masked, requires
  `ctx.provide('uniterraRuntime'` in the runtime bundle and `ctx.get('uniterraRuntime')` in
  `packages/uniterra/src/index.js`, and requires each repeated home-layout literal to be pinned on its side
  (`runtime/bin` in `bin/uniterra`, `runtime/record.json` in `scripts/install-uniterra.mjs`).
- **rejected**: grepping the source file for the word — lost because the word also appears in two JSDoc comments,
  so that check would pass on prose.
- **because**: "a check that greps the file for the word would pass on prose." — `AMENDMENTS.md:9`
- **conflict**: `TASKS.md:32-33` says "No other file names a version or repeats a layout path, except the shell's
  `runtime/bin` prefix, which task T04's gate pins", while A1 (`AMENDMENTS.md:12-19`) allows the install step's
  record literal and only on condition each copy is checkable. The dated amendment is the newest claim and is
  kept in this row; nothing else records the change, and no `D` row decides this subject.
- **note · plan vs delivered tree**: A1 and `tasks/V04-architecture-checks.md:41-42` say `bin/uniterra` names
  `runtime/bin` "exactly once"; the delivered gate requires the literal exactly twice — the `-x` test and the one
  PATH entry it guards, in the same `if` block — `scripts/check-runtime-environment.mjs:531-536`, with the
  rationale at `:34-38`. The delivered reading is "one literal per file means one guarded block"; no amendment
  records that reading, so it is reported here rather than silently resolved. The decision's substance — one
  owner, the seam pinned on both sides, the literals pinned — holds.
- **source**: `AMENDMENTS.md:15-19` (A1)
- **commit**: `d1f60347`
- **eras**: E10

### D036 — the install step judges the environment's path entry too

- **date**: 2026-12-02
- **subject**: `install-entry-check`
- **status**: accepted
- **decided**: `scripts/install-uniterra.mjs` names the environment's entry directory beside the record file name
  and refuses `environment-broken` before any plan when the entry is missing; it still provisions and repairs
  nothing.
- **rejected**: leaving the install step to judge only the record and the recorded node binary (what it did
  before the amendment) — lost because a record that answers can still have no path entry, so the kernel ran on
  the machine's Node before the runtime bundle refused.
- **because**: "a start carrying a record that claims configured-ness ran its kernel on the machine's node — the
  outcome `REQ-F-F2-1` forbids and `REQ-F-F2-3` exists to prevent." — `AMENDMENTS.md:28-29`
- **source**: `AMENDMENTS.md:31-35` (A2)
- **commit**: `d1f60347`
- **eras**: E10
- **note**: this widens `T02`'s judge contract (`tasks/T02-shell-installer-manifest.md:55-61`), which listed the
  record, the recorded node binary and the package-manager command — an addition, not a reversal, so it is not a
  conflict.

## The requirements this plan stated

Verbatim from `PRD.md`. The plan is deleted; every line below resolves at `d1f60347`:
`git show d1f60347:.plan/02-12-2026/isolated-dependency-environment/PRD.md`.

| id           | statement                                                                                                                                                               | line         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `REQ-F-F1-1` | A start whose environment is absent or made for another version provisions the pinned one before any build runs.                                                        | `PRD.md:100` |
| `REQ-F-F1-2` | A provisioning step that fails ends the start as `provision-failed`, naming the step and the direction, and leaves no record.                                           | `PRD.md:104` |
| `REQ-F-F1-3` | A start that arrives while provisioning is running waits for the same environment and never observes a partially made one.                                              | `PRD.md:108` |
| `REQ-F-F2-1` | In every start after the provisioning one, the kernel itself runs on the environment's node.                                                                            | `PRD.md:112` |
| `REQ-F-F2-2` | Every child process the product's bundles start receives the environment's path and variables, with the machine's node, Electron and package-manager overrides removed. | `PRD.md:116` |
| `REQ-F-F2-3` | A configured environment with a piece missing or not running is refused as `environment-broken`, naming the piece, and is not repaired in place.                        | `PRD.md:120` |
| `REQ-F-F3-1` | The build runs on the environment's node and package manager, and no build runs in any other state.                                                                     | `PRD.md:124` |
| `REQ-F-F3-2` | A declared dependency resolves from the product home, and a global installation of the same member never shadows it.                                                    | `PRD.md:128` |
| `REQ-F-F3-3` | A missing machine-only tool fails the build as `machine-tool-missing`, naming the tool and what it is used for.                                                         | `PRD.md:132` |
| `REQ-A-C-1`  | No module outside the environment bundle assembles a child process's environment from the ambient one.                                                                  | `PRD.md:138` |
| `REQ-A-C-2`  | The shell keeps exactly one sync and one handover, and the only environment change it makes is the path prefix the product home's environment provides.                 | `PRD.md:144` |
| `REQ-A-J-1`  | The environment is a bundle of the profile, not application code in the shell or in the desktop verb.                                                                   | `PRD.md:150` |
| `REQ-A-J-2`  | The install step refuses a broken environment but never provisions or repairs one.                                                                                      | `PRD.md:156` |
