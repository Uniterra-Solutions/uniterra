# Timeline

Five plans, four dates, fourteen phase changes. E1–E9 are the 2026-12-01 plugin-layer plan; E10–E11 are the
2026-12-02 environment plan; E12 is the 2026-12-02 app-icon plan; E13 is the 2026-12-03 gateway plan; E14 is the
2026-12-04 desktop-application plan. Every date below is the plan's own — nothing here is rounded or guessed.

```mermaid
timeline
  title Project evolution, as recorded in the plans
  section 2026-12-01 · the plugin layers
    E1 : the two plugin layers become a product rule
       : D003 D004 D005 D006 D007 D008 D010 D011
    E2 : the desktop is the official upstream app, macOS only
       : D001 D002 D009
    E3 : a profile is an ordered bundle list, not generated rows
       : D012 D013 D014 D017
    E4 : one bench samples every flow model
       : D016
    E5 : the market excludes nothing; the requirement follows measured behaviour
       : D015 D021 D025
    E6 : the two profiles are corrected to what actually boots
       : D019 D020
    E7 : the install path does its whole job once, and never repairs
       : D022 D024
    E8 : the shell's two jobs and the word mapping
       : D018 D023
    E9 : temporarily disabled is a bundle-layer state
       : D026
  section 2026-12-02 · the environment and the mark
    E10 : the product provisions the runtime it runs on
       : D027 D028 D029 D030 D031 D032 D033 D034 D035 D036
    E11 : provisioning moves from mount to first need
       : D037
    E12 : the product's mark rides a bundled plugin
       : D038 D039 D040 D041 D042 D043 D044 D045 D046 D047
  section 2026-12-03 · the gateway
    E13 : the backend is a gateway the CLI owns
       : D048 D049 D050 D051 D052 D053 D054 D055 D056 D057 D058 D059 D060
  section 2026-12-04 · the application
    E14 : the product is an installed application
       : D061 D062 D063 D064 D065 D066 D067 D068 D069 D070 D071
```

There is no era flowchart. E1–E9 share one date; E10–E12 are dated a day later, and E13 and E14 two and three days
after them; each round takes the earlier eras as given. No record names an earlier era as replaced, so an edge between two era nodes
would be an ordering the records do not state. The timeline carries the order; the table below carries what each
era changed and which decisions did it.

## What each era changed

| era | before | after | driven by | file |
| --- | --- | --- | --- | --- |
| E1 | bundled and user-installed plugins were treated identically on removal, close, upgrade and failure — no startup check, no profile split, nothing a user could see | bundled is version-locked and carries no remove or close control on our surfaces; user-installed survives upgrades, is only disabled by the check, and its removal stays with the user | `D003` `D004` `D005` `D006` `D007` `D008` `D010` `D011` | [`eras/01-two-plugin-layers.md`](eras/01-two-plugin-layers.md) |
| E2 | the plan was going to adopt an external desktop plugin (`anywhere-labs/dsh-desktop`) with its own market and a second runtime pin | the desktop is the official `@deepseek-ai/dsh-desktop` packaging, is not a bundled plugin, and only macOS is supported | `D001` `D002` `D009` | [`eras/02-desktop-is-upstream.md`](eras/02-desktop-is-upstream.md) |
| E3 | one manifest member was one generated `insert:` row, and the profile was a `cordis.patch.yml` | a profile declares ordered bundles, each carrying its own patch, and the generated artifact is `profiles/<name>/package.json` | `D012` `D013` `D014` `D017` | [`eras/03-profile-as-bundle-list.md`](eras/03-profile-as-bundle-list.md) |
| E4 | each of the seven flow models would build its own fixture, its own app start and stop, and its own plugin set | one bench owns the scratch directory, the start and stop, and plugin-set placement; models only describe decision tables | `D016` | [`eras/04-one-bench.md`](eras/04-one-bench.md) |
| E5 | a bundled market bridge would hand the market an exclusion set, and the requirements claimed no bundled member could be removed on any surface | no bridge and no faked block: a present bundle renders as installed, our and in-box members have no action, a third-party removal is possible but not durable, and the requirements say exactly that | `D015` `D021` `D025` | [`eras/05-market-excludes-nothing.md`](eras/05-market-excludes-nothing.md) |
| E6 | own bundles were `file:` dependencies of the generated profile, and the desktop profile was `uniterra-desktop`, a name no caller booted | own bundles resolve through the installer's symlinks and only third-party members stay dependencies; the desktop profile is `desktop` and selects the web surface | `D019` `D020` | [`eras/06-profiles-corrected.md`](eras/06-profiles-corrected.md) |
| E7 | a fresh install installed no packages, so six third-party layers were missing until a manual command; a dropped member's package directory stayed on disk | the run that creates the profile installs the declared dependencies, an existing profile is never repaired, and a dropped member leaves the list, the loading and the disk | `D022` `D024` | [`eras/07-install-once.md`](eras/07-install-once.md) |
| E8 | the shell only handed the first word to a profile, and the plan said extra words were interpreted by the launch target | the shell syncs the bundled list and then hands over one profile; `desktop` is the only verb and every other word goes to the launcher unchanged | `D018` `D023` | [`eras/08-shell-two-jobs.md`](eras/08-shell-two-jobs.md) |
| E9 | the PRD left open whether a user plugin is disabled as a whole bundle or as one row | the check removes the bundle's name from `dsh.profile.bundles` and keeps it in `dependencies`; row-level `disabled` belongs to the profile's patch layer | `D026` | [`eras/09-disable-granularity.md`](eras/09-disable-granularity.md) |
| E10 | the kernel, the build and every child process ran on whatever Node, package manager and machine configuration the user's machine carried | the product provisions a pinned Node and pnpm into its own home, and every start after the provisioning one — the build always — runs on them; a broken environment is refused by name | `D027` `D028` `D029` `D030` `D031` `D032` `D033` `D034` `D035` `D036` | [`eras/10-the-environment-is-ours.md`](eras/10-the-environment-is-ours.md) |
| E11 | provisioning began as soon as the runtime bundle's row mounted, so a refused start still paid the download and printed runtime lines after its own refusal | provisioning begins on first need — a consumer awaiting `ready`, or the launcher's `appReady` — so a refused start never provisions | `D037` | [`eras/11-provisioning-on-first-need.md`](eras/11-provisioning-on-first-need.md) |
| E12 | the built desktop application opened with Electron's default icon, and nothing in the product owned the mark | a bundled plugin owns the mark and stages it into the installed Electron template before each launch; the first application after a build carries it, and a staging failure is named without blocking the launch | `D038` `D039` `D040` `D041` `D042` `D043` `D044` `D045` `D046` `D047` | [`eras/12-the-mark-rides-the-bundle.md`](eras/12-the-mark-rides-the-bundle.md) |
| E13 | the agent backend existed only inside the Electron shell, which spawned its own host before any profile plugin loaded; the product had no command surface of its own | a `gateway` profile and bundle publish an owner-only record and a health route, `bin/uniterra` owns install, update, start, stop and the two frontends, the desktop attaches when a record is supplied, and the Linux suite runs in a container | `D048` `D049` `D050` `D051` `D052` `D053` `D054` `D055` `D056` `D057` `D058` `D059` `D060` | [`eras/13-the-backend-is-a-gateway.md`](eras/13-the-backend-is-a-gateway.md) |
| E14 | the desktop was a development launch that rebuilt the tree and opened `Harness Dev.app`, named the upstream product, shared `~/.dsh` and exposed developer tools; nothing was installed | the first start packages `~/Applications/uniterra.app` under the product's identity, later starts only open it, a cold open ensures the gateway under the CLI's lock and refuses an unusable home by name, and update and uninstall own the installed copy | `D061` `D062` `D063` `D064` `D065` `D066` `D067` `D068` `D069` `D070` `D071` | [`eras/14-the-product-is-an-application.md`](eras/14-the-product-is-an-application.md) |
| E15 | the product never said what it occupied: every update left the previous tree beside the new one and the total grew without a ceiling, no surface answered how much disk it used, a cold install downloaded before it named the cost, uninstall reported the application removed while the source tree stayed, and nine refusals spoke in the product's own nouns | one persistent record owns every number and is written at the moment of measurement, so the overview answers in milliseconds and says how old its answer is; the footprint is partitioned so the parts add to the whole; reclaiming is a door with a typed confirmation that separates rebuildable artefacts from the download cache; old trees leave after an update and after the new version has started, keeping the running version and one rollback point and renaming each tree to recognisable trash before deleting it; the desktop application carries a banner that speaks once, and refusals are rewritten behind a gate that scans every user-facing sentence | `D072` `D073` `D074` `D075` `D076` `D077` `D078` `D079` `D080` `D081` `D082` `D083` `D084` | [`eras/15-the-product-knows-what-it-occupies.md`](eras/15-the-product-knows-what-it-occupies.md) |

The plans are gone from disk; every era file cites lines that resolve at a recorded commit — E1–E9 at
`869b58ac`, E10–E11 at `d1f60347`, E12 at `8981edd9`, E13 at `6a7975b4`, E14 at `2580ae01`. E15's plan was
never committed, so its citations resolve to nothing and the era file's quotations are the only copy of the
reasoning; its `commit` column points at the delivery, where the behaviour the decision describes can be read.
