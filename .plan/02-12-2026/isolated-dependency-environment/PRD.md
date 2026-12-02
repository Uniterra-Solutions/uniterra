# PRD — isolated-dependency-environment

| Field | Value |
| --- | --- |
| Plan | `isolated-dependency-environment` — the app runs on an environment the product installs into its own home |
| Date | 2026-12-02 |
| Owner | the product owner (tszkinlai) — settles a disputed reading of any flow below |
| Source | conversation of 2026-12-02, questions 1–10, recorded in this plan's `notes/` |

## 1. Outcome

A user who installs the product on a machine carrying any Node, any package manager and any package-manager configuration can start it and build the desktop, because the app runs on an environment the product installed into its own home; the only build failures are the tools we cannot ship, and each of those fails by name.

## 2. Actors, terms and objects

| Actor | Who it is | What it may do | What it is refused |
| --- | --- | --- | --- |
| the user | the person running the product on their machine | start the app, run the build, read the diagnostics | a start or a build when the environment cannot be made; a build when the environment is not usable |
| the product | the shell, the profile and its bundles | write inside its own home, provision the environment, start the launcher, start the build | reaching into the machine's home for an unrelated dsh; claiming a configured environment that is not configured |
| the install step | the product's own first-start work, run before the launcher | create the home, seed the profiles, install the declared bundles, judge an existing environment | provisioning the environment; starting the launcher when an existing environment is not usable |
| the build | the entry that produces the desktop from the vendored tree | compile, install, write build output | running on a node that is not the environment's |

- **Terms**: 
  - **the product home** — the one directory the product owns for everything it writes; the shell names it, `$DSH_HOME` when the caller sets one, else `~/.uniterra` beside the user's home. A primitive the topic takes for granted.
  - **the environment** — a Node runtime, a package manager and the declared dependencies, all installed inside the product home, at the versions the product pins.
  - **declared dependencies** — the members the bundled manifest names for a profile. A primitive: the manifest is the authority and this document does not restate it.
  - **configured** — the state in which the environment's record exists, names the versions the product pins, and every piece it names is present and runs.
  - **machine-only tools** — the things the product cannot ship and does not provision: the version-control client the dependency specs are fetched with, and the compiler toolchain a native module is built with.
  - **the build** — the desktop-producing entry into the vendored tree; it is the user's build command, not any of the product's own install steps.
- **Objects and quantities**: 
  - the environment record — one file inside the product home; it names the versions the environment was made for and each piece's location. Writing it is the only claim of configured-ness, and replacing it is reversible only by provisioning again.
  - the environment's pieces — the Node runtime, the package manager, the package store, the cache. Removing any of them is a broken environment, not an absent one.

## 3. Business rules

| Operation | Precondition | Result | Must hold afterwards |
| --- | --- | --- | --- |
| start the app, environment absent or made for another version | the product home exists or can be created | `apply` — the kernel runs on whatever node the machine gives, and the environment is provisioned before the build | no build ran before the environment was configured |
| start the app, environment configured | the record names the versions the product pins and every piece runs | `apply` — the kernel itself runs on the environment's node, and every child it starts receives the environment | the kernel never falls back to the machine's node |
| start the app, environment present but broken | the record exists, a piece it names is missing or does not run, and the record matches the product's versions | `refuse:environment-broken` — names the piece and what to do next; nothing is repaired and no launcher work is done | no partial environment is presented as configured |
| provision the environment | the start needs it; the network is reachable | `apply` on completion, `refuse:provision-failed` naming the step and the direction | a failed step leaves no record claiming configured-ness |
| run the build | environment configured | `apply` — the build runs on the environment's node and package manager | no node, package manager or cache outside the product home is used |
| start any child process from the product's own bundles | environment configured | `apply` — the child's path and variables are the environment's, with the machine's overrides removed | a child never inherits a machine setting that changes which node or which package manager it runs |

- **States and transitions**: absent → provisioning → configured; provisioning → failed (the record stays absent); configured → broken (a piece removed or a record corrupted by hand); broken → configured only by provisioning, which a broken environment refuses. Moves that must never happen: absent → configured without provisioning; broken → configured by the product's own repair; any → configured with one piece missing.
- **Invariants**:
  - The environment lives only inside the product home — every file it installs, every build it makes and every package it caches, in every state.
  - No build runs on a node that is not the environment's — including the start that provisions it.
  - No declared dependency resolves from outside the product home, in every profile and every start: a package the machine installed globally never shadows the profile's.
  - The kernel runs on the environment's node in every start after the provisioning one; the provisioning start is the only start where the machine's node runs the kernel.
  - The machine's own dsh home is never read or written — the existing isolation rule, unchanged, in every state.

## 4. Behaviour

### F1 Provisioning the environment a start needs

- **Who, and when it triggers**: the user starts the product on a machine where the product home carries no environment, or one made for another version of the product.
- **Happy path**: the shell hands the profile over → the kernel starts on the node the machine provides (the one exception) → the environment bundle runs before every member that could use it → it fetches the pinned Node runtime and the pinned package manager, installs both into the product home, checks that each piece runs, writes the record, and reports what it installed → a build requested by the same start waits for this to finish before it runs.
- **Refusal path**: any step can fail — no network, a download that does not verify, an archive that does not unpack, a piece that does not run. The start ends with `provision-failed`, which names the step that failed and the direction it was heading (which piece, which host). No record is written, so the next start tries again rather than claiming a configured environment. The user can start again, or check the network, and nothing already in the home was lost.
- **Boundary behaviour**: a second start asked for while the first is provisioning waits for it and observes the same environment, never a half-made one. An interrupted provisioning leaves the record absent, and the next start provisions again. A start that needs a version the product no longer pins provisions that version rather than refusing — a pin change is not a broken environment.
- **Must never happen**: a build runs before the environment is configured; a record written for a step that did not complete; two concurrent provisionings interleaved into one home.
- **Where it is visible**: the start's own lines — the piece being fetched, the version installed, and the line naming the provisioned node and package manager — and then the build, whose own output shows the node version it runs.

### F2 Starting with a configured environment

- **Who, and when it triggers**: the user starts the product, or the packaged desktop application starts, on a home that already carries a configured environment.
- **Happy path**: the shell sees the environment and hands the launcher a path whose first entry is the environment's → the launcher's own entry point is executed by the environment's node → every plugin and every child process the product starts runs with the environment's path and variables → the start reports which environment it is running.
- **Refusal path**: the record exists but a piece is missing or does not run, and the record matches the product's versions: the start is refused as `environment-broken`, naming the piece, and the refusal says the environment has to be provisioned again — it does not offer to repair it in place.
- **Boundary behaviour**: a home whose environment is configured for another product version provisions the new one (F1) and runs on whichever environment the shell found for the kernel. A child process that asks for a machine tool (F3) still gets it, because the machine's directories remain on the path behind the environment's.
- **Must never happen**: the kernel running on the machine's node when a configured environment exists; a child process receiving the machine's package-manager or Electron settings; a start that reports a configured environment it did not verify.
- **Where it is visible**: the start's first lines name the environment and the node the kernel is running on.

### F3 The build

- **Who, and when it triggers**: the user runs the desktop command on a machine whose checkout has no finished build, or whose build record says the artifacts are gone.
- **Happy path**: the desktop verb asks the environment bundle for the node, the package manager and the variables to run with, and starts the build entry with exactly those → the build installs the vendored tree's dependencies from the environment's store, compiles, runs its own checks and reports the node it ran on → the verb records the completed build and launches the desktop.
- **Refusal path**: the environment is not configured → the build never starts and the refusal names that (`environment-not-configured`, heading to F1). A machine-only tool is missing → the build fails with `machine-tool-missing`, naming the tool the machine must provide and what it is used for. A step of the build itself fails → the existing behaviour holds: the build's own exit code, the record dropped, no window opened.
- **Boundary behaviour**: a globally installed copy of one of the declared members never reaches the build — the profile's own copy is what resolves, and a shadowing global install is reported rather than used. The machine's settings that make a process believe it is Electron, inject loader options, or redirect a package manager's cache, prefix or store are removed from the build's environment, so the build cannot fail because of one of them. The machine's own node never appears before the environment's on the build's path.
- **Must never happen**: the build running on the machine's node, in any state; a declared dependency resolved from a global installation; a successful build recorded when the environment was not the one it ran on.
- **Where it is visible**: the build's terminal output — the vendored step lines, the node version, and the product's own line naming the environment the build ran in.

## 5. Architecture

- **Module boundaries and responsibilities**:
  - `packages/uniterra-runtime` — a new own bundle, loaded after the base layer and the startup check and before every other member. It owns the environment: the record, the provisioning, the piece locations, the variables a child gets. It owns nothing else — it does not start the launcher, does not know the build, and does not read the profile's bundle list.
  - `bin/uniterra` — owns one decision about the environment: whether the handover starts with the environment's path. It learns only that the environment exists; it does not read the record aloud, does not compare versions, and does not provision.
  - `scripts/install-uniterra.mjs` — owns the refusal before the launcher when an environment is present but broken. It verifies; it does not repair and does not provision.
  - `packages/uniterra` — the desktop verb asks the environment bundle for a command and an environment; it assembles neither and knows no version.
  - `scripts/build-vendored-dsh.mjs` — unchanged in responsibility: it is the one entry into the vendored tree's install and build and gains no environment logic.
  - `manifests/bundled.json` — gains the new member with an order between the startup check and the plugin manager, in both profiles; the profiles stay generated.
- **Dependency direction**: the desktop verb depends on the environment bundle's service; the environment bundle depends on no other own bundle; the shell and the install step depend on the product home's layout only.
- **Public surface**: the environment bundle exports the profile-plugin surface (its bundle patch) and provides one service to the profile — the node, the package manager, the variables, and an awaitable "make this start's environment ready". Everything else in the bundle is internal.
- **Layers / partitions and cycles**: shell → home → profiles → bundles, as today; the environment sits beside the profiles inside the home, under no profile. No bundle reaches into another bundle's directory; the environment bundle and the desktop verb meet only through the service.
- **Structure left alone this time**: the vendored tree, the upstream launcher's argument parsing, the build entry's own steps, and the startup check's judgement of the declared members.

## 6. Requirements

### 6.1 Functional requirements

#### REQ-F-F1-1 A start whose environment is absent or made for another version provisions the pinned one before any build runs.

- **Failure shape**: the build runs on the machine's node, or reports the vendored tree's refusal of that node, on a machine where the product should have supplied its own.

#### REQ-F-F1-2 A provisioning step that fails ends the start as `provision-failed`, naming the step and the direction, and leaves no record.

- **Failure shape**: a failed start reports success, or the next start believes a configured environment exists and refuses as broken instead of provisioning.

#### REQ-F-F1-3 A start that arrives while provisioning is running waits for the same environment and never observes a partially made one.

- **Failure shape**: a second terminal makes a build run against a half-unpacked runtime, or two provisionings write the same paths and produce an environment neither would have made alone.

#### REQ-F-F2-1 In every start after the provisioning one, the kernel itself runs on the environment's node.

- **Failure shape**: the start names the machine's node, or the kernel's `engines`-declared minimum is unmet on a machine whose own node is older.

#### REQ-F-F2-2 Every child process the product's bundles start receives the environment's path and variables, with the machine's node, Electron and package-manager overrides removed.

- **Failure shape**: a child inherits the machine's Electron switch and refuses its own launch, or a child's package manager resolves to the machine's.

#### REQ-F-F2-3 A configured environment with a piece missing or not running is refused as `environment-broken`, naming the piece, and is not repaired in place.

- **Failure shape**: the start runs on a broken environment and fails later, in a place that names nothing; or the product silently rewrites the environment and a start that should have been refused succeeds.

#### REQ-F-F3-1 The build runs on the environment's node and package manager, and no build runs in any other state.

- **Failure shape**: the vendored build reports a Node version the user does not have, or a build runs on a machine where no environment was ever provisioned.

#### REQ-F-F3-2 A declared dependency resolves from the product home, and a global installation of the same member never shadows it.

- **Failure shape**: a build or a start uses a globally installed copy at another version, and the failure appears as a missing bundle field or a version the manifest never named.

#### REQ-F-F3-3 A missing machine-only tool fails the build as `machine-tool-missing`, naming the tool and what it is used for.

- **Failure shape**: the build fails with a compiler-shaped or fetch-shaped error that names neither the tool nor the fix.

### 6.2 Architectural requirements

#### REQ-A-C-1 No module outside the environment bundle assembles a child process's environment from the ambient one.

- **Scope**: every bundle under `packages/` — their sources that start a child process.
- **Violation appearance**: a start of a child process whose environment argument is the process's own environment, or the process's environment with entries added, outside the environment bundle.
- **How it is checked**: an executable check over the bundles' sources that reports every child-process start and the environment it passes, and fails when one is not the environment bundle's; the check joins the three that `scripts/` already carries.

#### REQ-A-C-2 The shell keeps exactly one sync and one handover, and the only environment change it makes is the path prefix the product home's environment provides.

- **Scope**: `bin/uniterra`.
- **Violation appearance**: a second working command, a handover not to the launcher, a path entry taken from anywhere but the product home, or a version, digest or piece name appearing in the shell.
- **How it is checked**: the shell-shape check already in `scripts/`, extended with the path-prefix rule.

#### REQ-A-J-1 The environment is a bundle of the profile, not application code in the shell or in the desktop verb.

- **Scope**: `bin/uniterra`, `packages/uniterra`, `packages/uniterra-runtime`, `scripts/install-uniterra.mjs`.
- **Violation appearance**: a download, an unpack, a version comparison or a piece path outside the environment bundle; the shell reading the record's contents; the desktop verb knowing a version.
- **What would show it broken**: a second node version pin or a second download site appearing outside the environment bundle, or the desktop verb growing a fallback that builds its own environment.

#### REQ-A-J-2 The install step refuses a broken environment but never provisions or repairs one.

- **Scope**: `scripts/install-uniterra.mjs`.
- **Violation appearance**: a fetch, an unpack, a package-manager invocation for the environment, or a record write inside the install step.
- **What would show it broken**: making the install step provision, so that a refusal becomes a repair and the refusal class `environment-broken` stops being reachable.

## 7. Decisions

- **D1 the Node version**: the version the repository already pins for builds, one version for every platform we ship. Rejected: the newest stable release — the product's promise is that a build is reproducible, not that it is current.
- **D2 where the environment lives**: inside the product home, so it is removed with the home and read by nothing else. Rejected: a shared cache beside the user's other tools — it would be shared state between the product and the machine, which is the pollution this change exists to remove.
- **D3 how it arrives**: fetched at the start that needs it. Rejected: shipped inside the repository or the npm package — the package would carry a platform's binaries, and every platform's, at every release.
- **D4 the provisioning start's kernel**: runs on the machine's node, because the environment does not exist yet. Rejected: having the shell fetch a runtime before the handover — the shell would become a downloader, the one-sync-one-handover rule would go, and a machine without network would fail before the installer could ever run.
- **D5 the package manager**: the environment's own, pinned with the Node runtime. Rejected: the machine's package manager — the build would still run the machine's resolution and cache, which is the failure class being removed.
- **D6 a broken environment**: refused and named. Rejected: re-provisioning it silently — a refusal would become a repair, and a start the product decided must not happen would succeed by downloading its way around the refusal.
- **D7 the load position**: after the base layer and the startup check, before every other member. Rejected: literally first — no bundle can run before the base layer, which is what mounts the core every plugin needs. Rejected: relaxing the startup check's position — not needed, because the third position already precedes every member that can use the environment.
- **D8 the machine's directories on the path**: kept, behind the environment's. Rejected: a fully hermetic path — the build needs the machine's version-control client and compiler, and hiding them would turn F3's named failure into an unnamed one.

## 8. External interface

| Surface | Who uses it | What they see | What they see on error |
| --- | --- | --- | --- |
| the start, in a terminal | the user | the environment's provisioning lines on a start that makes one, then the line naming the node and package manager the app runs on | `provision-failed` or `environment-broken`, with the step or the piece named, and the direction to take next |
| the build output, in a terminal | the user | the vendored build's own steps and the node it ran on | the failing step's own output, then `machine-tool-missing` naming the tool, or `environment-not-configured` naming the flow that makes one |
| the environment record, inside the product home | anyone who inspects the home | the versions the environment was made for and where each piece is | not applicable — a record that cannot be read is a broken environment, refused by name |

## 9. Not in this change

- **N1** Repairing, upgrading or removing the environment on request — no command offers it; a broken environment is refused, and provisioning again is the only way back (D6).
- **N2** Windows — the shell is POSIX and the desktop is macOS-only, so the environment is provisioned for the platform the product already runs on.
- **N3** The packaged desktop application's own Electron runtime — the application is its own runtime and is not replaced by the environment's node.
- **N4** Pinning the machine-only tools — the product names a missing one and stops; it does not install a compiler or a version-control client.
- **N5** The existing home-isolation rule and the startup check's judgement of declared members — both unchanged, and every flow above assumes them.

## 10. Handover

- Defaulted decisions: none — every decision above was the user's answer or a point on which one option won, recorded with the alternative it beat.
- Next: `pdd-decompose` — three flows and four architectural requirements, so the work is more than one seam.
