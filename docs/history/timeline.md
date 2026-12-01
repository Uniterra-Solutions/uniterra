# Timeline

One plan, one date, nine phase changes. Every era below is dated 2026-12-01 — the plan was written, executed,
reviewed and remediated inside that day, and `AMENDMENTS.md` records each reversal as it happened. The dates are
the plan's own; nothing here is rounded or guessed.

```mermaid
timeline
  title Project evolution, as recorded in the plan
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
```

There is no era flowchart. All nine eras share one date and none supersedes another — every era took the earlier
ones as given — so an edge between two era nodes would be an ordering the records do not state. The timeline above
carries the order; the table below carries what each era changed and which decisions did it.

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

The plan is gone from disk; every era file cites lines that resolve at `869b58ac` — the last commit that carried it.
