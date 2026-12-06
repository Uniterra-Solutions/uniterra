# E14 — the product is an application

- **date**: 2026-12-04
- **before**: the desktop surface was a development launch — the verb rebuilt the vendored tree, staged the
  product's icon into a `Harness Dev.app` and spawned it; the shell carried the upstream Harness name and
  identifier, shared `~/.dsh` and the upstream user-data directory, and opened with Electron's developer tools.
  Nothing was installed: a person who had installed the product had to keep a terminal and a checkout
- **after**: the first `uniterra desktop` (or `uniterra install --app`) packages the application from this
  delivery, installs it as `~/Applications/uniterra.app` under the product's name, identifier, mark and URL
  schemes, registers it and opens it; every later start only opens the recorded copy, so Finder, the Dock and
  Spotlight reach it with no terminal. A packaged launch resolves the product home, attaches to the gateway
  when one answers and otherwise starts the bundled gateway under the CLI's start lock, and a home it cannot
  use is refused by name. About, the menu, the welcome page, the page title and `uniterra doctor` name the
  product and its version; `uniterra update` replaces a recorded application; `uniterra uninstall` removes it
- **driven by**: `D061` `D062` `D063` `D064` `D065` `D066` `D067` `D068` `D069` `D070` `D071`
- **evidence**: `PRD.md:12`, `PRD.md:46-89`, `PRD.md:103-187`, `PRD.md:191-200`, `PRD.md:203-221`,
  `VERIFY.md:15-231`, `VERIFY.md:255-343`
- **cost accepted**: a first publish measured 140 s warm and is budgeted at 20 minutes cold; the installed
  application is 1.0 GB and the packaging tree 2.2 GB; the local build is ad-hoc signed, with no Developer ID
  and no notarization (`N2`); the packaged application has no developer tools, so field inspection needs the
  development launch (`D064`); `dsh://` is shared with the separately installed Harness and the system
  arbitrates it (`D063`); the browser's PWA marks and the browser UI's engine version remain upstream
- **source plan**: `.plan/04-12-2026/uniterra-desktop-app` — deleted; resolves at `2580ae01`

## Decisions

### D061 — the first desktop start leaves an installed application behind

- **date**: 2026-12-04
- **subject**: `published-application`
- **status**: accepted
- **decided**: the product surface is a packaged macOS application published by the first `uniterra desktop`
  run, installed into the owner's Applications folder under the product's identity, registered, opened, and
  opened again on every later run; the maintainer's development launch stays but is not the product surface.
- **rejected**: keeping the development launcher — lost because the owner asked for an application that opens
  without the terminal, and a first run measured in minutes was priced as the cost.
- **because**: "the owner asked for an application that opens without the terminal; cost: a first run
  measured in minutes, not seconds." — `PRD.md:191`
- **source**: `PRD.md:191`
- **commit**: `2580ae01`
- **eras**: E14

### D062 — the application's identity is the product's, not the shell's

- **date**: 2026-12-04
- **subject**: `application-identity`
- **status**: accepted
- **decided**: the published application is named `uniterra`, carries the identifier `com.uniterra.desktop`,
  the product's mark and its own user-data directory; the browser data and any app-keyed state begin fresh.
- **rejected**: reusing the Harness identifier — lost because it collides with the installed Harness
  application, which was observed to open instead of the un-branded build.
- **because**: "it collides with the installed Harness application (observed: opening the un-branded build
  raised that application); cost: browser data and any app-keyed state start fresh under the new identity."
  — `PRD.md:192`
- **source**: `PRD.md:192`
- **commit**: `2580ae01`
- **eras**: E14

### D063 — both URL schemes are registered, and the Harness deep link is kept

- **date**: 2026-12-04
- **subject**: `url-schemes`
- **status**: accepted (defaulted — vetoable until work started; work started)
- **decided**: the application registers `dsh` and `uniterra`; the sign-in completion link and the
  application's own deep-link handler keep working.
- **rejected**: `uniterra` only — lost because the sign-in completion link and the deep-link handler are
  `dsh://open` in the source, so the window would not come forward after sign-in.
- **because**: "the sign-in completion link and the application's own deep-link handler are dsh://open
  (observed in the source), so the window would not come forward; cost: dsh:// contends with the installed
  Harness application, and the system's choice between the two is not the product's to decide." — `PRD.md:193`
- **source**: `PRD.md:193`
- **commit**: `2580ae01`
- **eras**: E14
- **open point**: the arbitration is the platform's; on this machine it chose the product, which is an
  observation, not a guarantee (`VERIFY.md:301`).

### D064 — no developer tooling in the published application

- **date**: 2026-12-04
- **subject**: `packaged-devtools`
- **status**: accepted
- **decided**: the published application has no tools window at launch, no debugging port, no developer menu
  item and no keyboard shortcut; an unpackaged launch keeps every development affordance.
- **rejected**: merely not opening the tools at launch — lost because the owner chose the strict reading; the
  cost is that field inspection needs the development launch.
- **because**: "the owner chose the strict reading; cost: no in-field inspection, and a maintainer must use
  the development launch." — `PRD.md:194`
- **source**: `PRD.md:194`
- **commit**: `2580ae01`
- **eras**: E14

### D065 — the backend outlives the window

- **date**: 2026-12-04
- **subject**: `backend-lifetime`
- **status**: accepted
- **decided**: closing the window leaves the backend running; the status and stop commands describe the
  backend the window used.
- **rejected**: stopping it with the window — lost because the status and stop commands would then describe a
  different backend from the one the window used; the cost is that the owner stops it explicitly.
- **because**: "the status and stop commands would then describe a different backend from the one the window
  used; cost: the owner must stop it explicitly." — `PRD.md:195`
- **source**: `PRD.md:195`
- **commit**: `2580ae01`
- **eras**: E14

### D066 — the application may start the backend, under the CLI's own contract

- **date**: 2026-12-04
- **subject**: `application-ensures-backend`
- **status**: accepted
- **decided**: a packaged launch with no gateway record ensures a healthy backend under the same record and
  start-lock contract as the CLI — one record writer, two launchers; it attaches when the record answers and
  starts one only when none answers.
- **rejected**: a silent embedded backend — lost because the owner wants the gateway, and an invisible second
  backend would make `status` lie; the cost is two starters kept in step by one contract.
- **because**: "the owner wants the gateway, and an invisible second backend would make status lie; cost: two
  starters to keep in step, pinned by one contract test." — `PRD.md:196`
- **source**: `PRD.md:196`
- **commit**: `2580ae01`
- **eras**: E14
- **supersedes**: `D052`'s embedded fallback. D052 chose "attach when a gateway runs, otherwise keep the
  embedded mode, and only `--start` starts one", rejecting a desktop that starts a gateway. A cold open has no
  CLI to ask, and the embedded mode is gone from the product surface, so the launch now ensures one; the part
  of D052 that keeps the record single-writer and the gateway outliving the window stands.

### D067 — the product is the only update owner

- **date**: 2026-12-04
- **subject**: `update-ownership`
- **status**: accepted
- **decided**: the published application checks no upstream channel and carries no app-side update feed; the
  product's CLI updates it.
- **rejected**: enabling the shell's own updater — lost because two update owners would race on the same
  application; the cost is that the owner updates through the product's command.
- **because**: "two update owners would race on the same application; cost: the owner updates through the
  product's command." — `PRD.md:197`
- **source**: `PRD.md:197`
- **commit**: `2580ae01`
- **eras**: E14
- **holds**: the publication refuses a bundle that carries `Contents/Resources/app-update.yml`
  (`B61` in `packages/uniterra/AGENTS.md`), so the property is enforced at the boundary rather than trusted.

### D068 — an update or uninstall never runs under a live application

- **date**: 2026-12-04
- **subject**: `lifecycle-refusals`
- **status**: accepted
- **decided**: `update` refuses while the application is open, `uninstall` refuses while the application or
  the backend runs, and the refusal names which one.
- **rejected**: quitting the application on the owner's behalf — lost because a silent quit can lose unsaved
  work; the cost is one extra owner action.
- **because**: "a silent quit can lose unsaved work; cost: one extra owner action." — `PRD.md:198`
- **source**: `PRD.md:198`
- **commit**: `2580ae01`
- **eras**: E14

### D069 — the first start publishes, and an explicit command does too

- **date**: 2026-12-04
- **subject**: `publish-triggers`
- **status**: accepted
- **decided**: the first `uniterra desktop` publishes and installs the application; `uniterra install --app`
  does the same without opening it.
- **rejected**: an explicit command only — lost because the owner asked for the first start to leave an
  application behind; the cost is that the first start is slow.
- **because**: "the owner asked for the first start to leave an application behind; cost: the first start is
  slow." — `PRD.md:199`
- **source**: `PRD.md:199`
- **commit**: `2580ae01`
- **eras**: E14

### D070 — the packaged application and its display name enter scope

- **date**: 2026-12-04
- **subject**: `brand-scope`
- **status**: accepted
- **decided**: the packaged application, the About panel and the display name are in this change; the in-app
  brand strings, the favicon and the browser's web marks stay out (`N3`).
- **rejected**: leaving them out again — lost because the owner's request is exactly those surfaces; the cost
  is that the favicon and the web application's marks remain upstream.
- **because**: "the owner's request is exactly those surfaces; cost: the in-app brand strings, the favicon and
  the web brand remain out (N3)." — `PRD.md:200`
- **source**: `PRD.md:200`
- **commit**: `2580ae01`
- **eras**: E14
- **supersedes**: `D047`'s packaged-application clause. D047 kept the packaged app, the About panel, the in-app
  brand and the display name out of the icon change; three of those four are this change's subject, and the
  favicon and the web marks remain out, as D047 also said. The row itself is not withdrawn.

### D071 — a repair is for the installed user, not for the numbered requirement set

- **date**: 2026-12-05
- **subject**: `repair-scope`
- **status**: accepted
- **decided**: a finding from the verification is repaired when it harms an installed user's environment or
  the installation experience; every other finding is recorded; a repair carries its own regression test. Four
  findings met the test and were repaired — `D-8` (a launch wrote into the separately installed Harness's
  home), `D-6` (an unprepared home waited out the 180 s budget), `D-4` (the shell still named and drew the
  other product) and `D-3` (About and the record carried the shell's version, not the product's). `D-7` is a
  wording difference and stands recorded.
- **rejected**: repairing only the numbered requirements — lost because the findings left outside the numbered
  set were exactly the ones a first-run user meets: the other installation's home, a silent three-minute
  wait, the other product's name on every window, and the wrong version in About.
- **because**: "A finding that affects an installed user's environment or the installation experience is
  repaired; the rest is recorded." — `VERIFY.md:310-311`
- **source**: `VERIFY.md:310-311`
- **commit**: `2580ae01`
- **eras**: E14

## The requirements this plan stated

Verbatim from `PRD.md`. The plan is deleted; every line below resolves at `2580ae01`:
`git show 2580ae01:.plan/04-12-2026/uniterra-desktop-app/PRD.md`.

| id                  | statement                                                                                                                                                                                                            | line         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `REQ-F-PUBLISH-1`   | On a machine with the product installed and no published application, the first desktop start installs an application in the owner's Applications folder that opens without a terminal.                              | `PRD.md:103` |
| `REQ-F-PUBLISH-2`   | Once the current version is published, a desktop start opens the application without building or packaging again.                                                                                                    | `PRD.md:107` |
| `REQ-F-COLD-1`      | The published application opens from Finder, the Dock or Spotlight with no terminal, resolves the product's own home, and reaches a workspace.                                                                       | `PRD.md:111` |
| `REQ-F-COLD-2`      | On a cold open with no healthy backend for the home the application starts one before showing the workspace; with a healthy one it attaches and starts no second.                                                    | `PRD.md:115` |
| `REQ-F-BACKEND-1`   | Closing the window leaves the backend running, and the product's stop command stops the same backend.                                                                                                                | `PRD.md:119` |
| `REQ-F-DEVTOOLS-1`  | The published application exposes no developer tools: no detached tools window at launch, no debugging port, no menu command and no keyboard shortcut that opens one.                                                | `PRD.md:123` |
| `REQ-F-IDENTITY-1`  | The published application is named uniterra, carries the product's mark, has its own identifier and its own user-data location, and is never registered as, nor opens, the separately installed Harness application. | `PRD.md:127` |
| `REQ-F-IDENTITY-2`  | The application answers the product's deep link and the sign-in completion link, bringing its own window forward.                                                                                                    | `PRD.md:131` |
| `REQ-F-UPDATE-1`    | An update refuses while the published application is open, naming why; once it is closed the update replaces the application and leaves no second copy.                                                              | `PRD.md:135` |
| `REQ-F-UPDATE-2`    | The published application never checks or installs an update from an upstream Harness channel.                                                                                                                       | `PRD.md:139` |
| `REQ-F-UNINSTALL-1` | Uninstall refuses while the backend runs, and otherwise removes the published application, its registration and its record, leaving data unless purged; an application the product did not publish is never removed. | `PRD.md:143` |
| `REQ-F-REFUSAL-1`   | Every refused publish, launch or backend step prints one named sentence saying what failed and that nothing was opened, and leaves no state a later run would trust.                                                 | `PRD.md:147` |
| `REQ-A-C-1`         | The published application is produced by the same vendored build and packaging entry the installation owns; no product code contains a second packaging implementation.                                              | `PRD.md:153` |
| `REQ-A-C-2`         | Every modification to the vendored tree is recorded in the vendor ledger with its hash, and the vendor audit passes with the divergence count this change adds.                                                      | `PRD.md:159` |
| `REQ-A-C-3`         | For one product home there is at most one running backend, its record has exactly one writer, and every starter takes the same start lock.                                                                           | `PRD.md:165` |
| `REQ-A-C-4`         | The application and the CLI resolve the same product home; the application never resolves the home the independently installed Harness owns.                                                                         | `PRD.md:171` |
| `REQ-A-C-5`         | The application's name, identifier, mark and URL schemes come from one brand source; no second hardcoded product name remains on the published path.                                                                 | `PRD.md:177` |
| `REQ-A-J-1`         | The application's identity values are the product owner's ruling: name uniterra, identifier com.uniterra.desktop, schemes dsh and uniterra.                                                                          | `PRD.md:183` |

## Defects the verification found

The plan's verification ran eighteen requirement cases and recorded eight findings; the four that met `D071`
were repaired in the same round, and their observations are in `VERIFY.md:255-343`. `D-1`, `D-2` and `D-5`
were repaired before the owner's criterion was stated, because each broke a numbered requirement.

| id    | requirement                         | status          | what it was                                                                                                   |
| ----- | ----------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------- |
| `D-1` | `REQ-F-UPDATE-1`                    | fixed           | `uniterra update` never replaced the published application; it only restarted the gateway and synced the home |
| `D-2` | `REQ-F-PUBLISH-2`                   | fixed           | under an inherited `ELECTRON_RUN_AS_NODE=1` the verb reported success and opened nothing                      |
| `D-3` | PRD §8 (unnumbered)                 | fixed by `D071` | About and the record carried the bundled shell's version, not the product's                                   |
| `D-4` | out of scope (`N3`)                 | fixed by `D071` | the shell's copy, the welcome page and the workspace title still named the other product                      |
| `D-5` | `REQ-F-UPDATE-2`                    | fixed           | a packaging run could have published a bundle carrying an app-side update feed                                |
| `D-6` | PRD §4 F3 refusal path (unnumbered) | fixed by `D071` | an unprepared home waited out the 180 s budget before a generic dialog                                        |
| `D-7` | PRD §4 F5 wording                   | accepted        | the refusal is `gateway-running` where the prose says `backend-running`                                       |
| `D-8` | `REQ-A-C-4` scope                   | fixed by `D071` | an explicit `DSH_HOME=~/.dsh` made the launch write into the other installation's home                        |

## What the plan did not claim

- **`R9`'s version-changing repackage and `R11`'s removal were not executed**: no newer version existed, and an
  uninstall would have removed the owner's installed application. Both now run the same `install-app` path the
  first publication ran, and the publish/install path itself was executed by `install --app` and by F6
  (`VERIFY.md:294`).
- **The first-start trigger on a clean real home was not executed**: the real publication ran through
  `install --app`, the same `ensureApplication` path, and F6's D2 covers the `desktop` trigger against
  stand-ins (`VERIFY.md:295`).
- **The real packaging pipeline, the signature and notarization were not exercised** beyond an ad-hoc signature
  that verifies; no Developer ID and no Gatekeeper path was run (`N2`, `VERIFY.md:297`).
- **The window-close gesture was not automated**; a `SIGKILL` stood in for a close that merely hides the
  window (`VERIFY.md:296`).
- **The browser's PWA identity remains upstream**: the served `manifest.webmanifest` and favicon are the web
  app's, and the browser UI's engine version is the shell's `0.2.2-rc.5` even though About reports `0.24.0`
  (`VERIFY.md:298`).
- **`D-7` is recorded, not repaired**: the requirement does not name the refusal class, and the product's help
  and CHANGELOG use the gateway wording (`VERIFY.md:265`).
- **F5 is red on this machine for a pre-existing environmental reason** — its shell cells resolve the
  checkout's own `bin/uniterra` and a stale global launcher — so it was not used as evidence
  (`VERIFY.md:299`).
- **The vendor audit cannot run in an installed tree** by its own read-0 rule; it ran on a source-only
  worktree at the same commit, and the ledger records 31 fenced exceptions, eight divergence rows and 19
  digests (`vendor/dsh-harness/VENDOR.md`, `VERIFY.md:321-323`).
- **One test-support debt is open**: `apps/desktop/tests/main-startup.spec.ts` still models a packaged launch
  as the development `DesktopHostProcess` and waits for a host the CLI-less launch never constructs; the
  packaged path is covered by F6 and by the real-machine checks instead (`VERIFY.md:338-343`).
