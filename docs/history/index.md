# Project history — index

This directory holds the project's history: the decisions that still govern it (`decisions.md`), the phases it
passed through (`timeline.md`), and the plan documents those were derived from — which no longer exist on disk.

**Plan paths below are historical.** Each resolves at the commit in its `commit` column, not in the working tree:
`git show <commit>:<path>`. That is the archive's whole deal — the reasoning survives, the pile does not.

## Boundary

- **covers**: every plan artefact that existed on disk at 2026-12-05 — five plans in four rounds:
  `.plan/01-12-2026/bundled-vs-user-installed-plugins` (27 files, archived 2026-12-01), the two
  `.plan/02-12-2026/` plans, `isolated-dependency-environment` (13 files) and `app-icon-plugin` (6 files),
  archived 2026-12-02, `.plan/03-12-2026/gateway-split` (2 files), archived 2026-12-03, and
  `.plan/04-12-2026/uniterra-desktop-app` (12 files), archived 2026-12-05. The two 02-12-2026
  plans were **committed for the archive** (`d1f60347`, `8981edd9`) because they were untracked in the working
  tree; the changes they describe were not committed when the plans were deleted, so the plans are recoverable at
  those commits and the changes remain in the working tree. The gateway plan was committed with the change it
  describes (`6a7975b4`), so its deletion is recoverable there too. The desktop-application plan was committed
  **ahead of** its change (`2580ae01`), and the change followed in `73a455e4`, `9fcec55f`, `f403c8a6` and
  `f3580eb6`, so the plan and the tree it describes each resolve at their own commit.
- **does not cover**: decisions recorded only in chat, review threads or meetings; and the five plan directories
  that a previous round had already deleted before this archive ran (below).
- **format eras present**: `current-pdd` only — every plan carries a `PRD.md`; the first three also carry
  `TASKS.md` and `RUN.md`, the first two `AMENDMENTS.md`, the first a `REVIEW.md`, and each a `notes/`. The
  gateway plan carries `PRD.md` and `notes/summary.md` only; the desktop-application plan carries `PRD.md`,
  `VERIFY.md`, `notes/summary.md` and an `evidence/` directory (the F6 arrays' summary, the observations, the
  repair log and four screenshots).

### The earlier gap

Git holds five plan directories that were **already gone from disk** when this archive ran. They were removed by
`1b1217ca` ("chore: clear the project, keep only CHANGELOG.md"), which deleted them together with the entire
codebase they described:

| path                                         | files                                                      | format        |
| -------------------------------------------- | ---------------------------------------------------------- | ------------- |
| `.plan/13-09-2026/issues-15-27-28`           | `ACCEPTANCE.md`, `ISSUE-REFS.md`, `PRD.md`                 | `current-pdd` |
| `.plan/15-08-2026/frontend-relayout`         | `acceptance.md`, `requirements.md`, `tasks.md`             | `legacy-pdd`  |
| `.plan/16-08-2026/real-time-streaming`       | `acceptance.md`, `requirements.md`, `tasks.md`             | `legacy-pdd`  |
| `.plan/20260816/add-a-new-mode-called-debug` | `clarify.md`, `design.md`, `execution-plan.json`, `prd.md` | `ad-hoc`      |
| `.plan/20260913/dsh-0.1.5-migration-v0.17.0` | `acceptance.md`, `prd.md`                                  | `legacy-pdd`  |

They are **excluded, not summarised**: they belong to the product that `1b1217ca` deleted, so every `path:line` they
cited points into a tree that no longer exists on any ref, and carrying their decisions into this register would
give one history two subjects. They remain readable at `1b1217ca^` — `git show 1b1217ca^:.plan/16-08-2026/real-time-streaming/requirements.md`
— and a later pass may archive them as their own history, with their own era numbering.

## Coverage

| plan                                                 | format        | first_commit | last_commit | decisions | status  | deleted_in | note                                                                                                                                                                                                               |
| ---------------------------------------------------- | ------------- | ------------ | ----------- | --------- | ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `current-pdd` | `2656cc2e`   | `869b58ac`  | D001–D026 | deleted | `234ebc20` | the uniterra v1 plugin-layer plan: 15 decisions in the PRD, 11 from its amendments, 9 eras                                                                                                                         |
| `.plan/02-12-2026/isolated-dependency-environment`   | `current-pdd` | `d1f60347`   | `d1f60347`  | D027–D037 | deleted | `5ec1f5d9` | the product's own Node + pnpm in its home: 8 PRD decisions and 3 amendments, 2 eras (E10, E11); the change was uncommitted when the plan was deleted                                                               |
| `.plan/02-12-2026/app-icon-plugin`                   | `current-pdd` | `8981edd9`   | `8981edd9`  | D038–D047 | deleted | `ae5b0d0c` | the product's mark staged into the desktop application: 10 PRD decisions, no amendments, 1 era (E12); the change was uncommitted when the plan was deleted                                                         |
| `.plan/03-12-2026/gateway-split`                     | `current-pdd` | `6a7975b4`   | `6a7975b4`  | D048–D060 | deleted | `11903a33` | the desktop's backend becomes a gateway the CLI owns: 10 PRD decisions and 3 defaulted rulings, 1 era (E13); committed with the change it describes                                                                |
| `.plan/04-12-2026/uniterra-desktop-app`              | `current-pdd` | `2580ae01`   | `2580ae01`  | D061–D071 | deleted | `fdb3f383` | the product becomes an installed macOS application: 10 PRD decisions plus the owner's repair criterion, 18 requirements, 1 era (E14); committed ahead of its change, with the verification record and its evidence |

`status` is one of:

| status      | Meaning                     | Required                                                         |
| ----------- | --------------------------- | ---------------------------------------------------------------- |
| `deleted`   | summarised and removed      | `deleted_in` names the commit, and the path is recoverable there |
| `archived`  | summarised, still on disk   | `note` says why it survived                                      |
| `excluded`  | deliberately not summarised | `note` gives the reason (template, vendored, generated, empty)   |
| `in_flight` | current work, not history   | `note` names the open task or branch                             |

`format`: `current-pdd` (a `PRD.md` and/or `TASKS.md`), `legacy-pdd` (an older schema — propositions, proof pairs,
test sites, freeze files), or `ad-hoc` (a plan in all but name). The format never decides whether a plan is in scope;
it only decides what the reader should expect inside it.

## Eras

| era | date       | one clause                                                              | decisions                                                        |
| --- | ---------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------- |
| E1  | 2026-12-01 | the two plugin layers become a product rule                             | D003 D004 D005 D006 D007 D008 D010 D011                          |
| E2  | 2026-12-01 | the desktop is the official upstream app, macOS only                    | D001 D002 D009                                                   |
| E3  | 2026-12-01 | a profile is an ordered bundle list, not generated rows                 | D012 D013 D014 D017                                              |
| E4  | 2026-12-01 | one bench samples every flow model                                      | D016                                                             |
| E5  | 2026-12-01 | the market excludes nothing; the requirement follows measured behaviour | D015 D021 D025                                                   |
| E6  | 2026-12-01 | the two profiles are corrected to what actually boots                   | D019 D020                                                        |
| E7  | 2026-12-01 | the install path does its whole job once, and never repairs             | D022 D024                                                        |
| E8  | 2026-12-01 | the shell's two jobs and the word mapping                               | D018 D023                                                        |
| E9  | 2026-12-01 | "temporarily disabled" is a bundle-layer state                          | D026                                                             |
| E10 | 2026-12-02 | the product provisions the runtime it runs on                           | D027 D028 D029 D030 D031 D032 D033 D034 D035 D036                |
| E11 | 2026-12-02 | provisioning moves from mount to first need                             | D037                                                             |
| E12 | 2026-12-02 | the product's mark rides a bundled plugin                               | D038 D039 D040 D041 D042 D043 D044 D045 D046 D047                |
| E13 | 2026-12-03 | the backend is a gateway the CLI owns                                   | D048 D049 D050 D051 D052 D053 D054 D055 D056 D057 D058 D059 D060 |
| E14 | 2026-12-04 | the product is an installed application                                 | D061 D062 D063 D064 D065 D066 D067 D068 D069 D070 D071           |
| E15 | 2026-12-05 | the product knows what it occupies, and reclaims it                     | D072 D073 D074 D075 D076 D077 D078 D079 D080 D081 D082 D083 D084 |

## Archive rounds

A batch is the unit one reader summarised, so a batch boundary never separates a decision from its reversal.

| round | date       | plans                                                                                                          | batch                                                                                                                      | records            |
| ----- | ---------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 1     | 2026-12-01 | `.plan/01-12-2026/bundled-vs-user-installed-plugins` (27 files)                                                | one plan, one batch                                                                                                        | D001–D026, E1–E9   |
| 2     | 2026-12-02 | `.plan/02-12-2026/isolated-dependency-environment` (13 files) and `.plan/02-12-2026/app-icon-plugin` (6 files) | one batch — the two plans are the same day and neither supersedes the other, so one reader covered both, environment first | D027–D047, E10–E12 |
| 3     | 2026-12-03 | `.plan/03-12-2026/gateway-split` (2 files)                                                                     | one plan, one batch                                                                                                        | D048–D060, E13     |
| 4     | 2026-12-05 | `.plan/04-12-2026/uniterra-desktop-app` (12 files)                                                             | one plan, one batch                                                                                                        | D061–D071, E14     |
| 5     | 2026-12-05 | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md`, kept outside this repository                        | one plan, one batch                                                                                                        | D072–D084, E15     |

Round 2's plans were untracked in the working tree; they were committed (`d1f60347`, `8981edd9`) before this
archive ran, which is what makes their deletion recoverable. The changes they describe were not committed then,
so the plans are the only committed record of them.

Round 3's plan was already committed with its change (`6a7975b4`), so the deletion needed no separate archive
commit; its decisions were read from that commit's `PRD.md` and `notes/summary.md`.

Round 4's plan was committed ahead of the change it describes (`2580ae01`), and the change itself was committed
in four batches (the CLI and its verbs, the vendored shell, the bench and flow model, the release), so both the
plan and the delivered tree are recoverable. Its `VERIFY.md` is the first verification record a plan carried into
the archive, and its evidence directory is kept with the plan at the same commit.
Round 5 is the one round whose plan was never committed to this repository. The space-awareness PRD lives in the workspace that produced it (`~/.uniterra/bot/workspace/proposals/uniterra/`), beside the architecture review, the two verification reports and the review report that a five-role pipeline produced around it. It is a **coverage gap in the archive, not a resolution**: no commit can produce the document those decisions were quoted from, so each row's `commit` names the delivery commit where the behaviour can be read, and the era file carries the quotations. A deletion that nobody can trace back is indistinguishable from an accident — the same is true of a citation that resolves to nothing.

## What the plans left open, carried forward

The plans were executed and closed, but they never answered these, and the archive must not read as if they had.
Each is the plan's own open item, not an archive judgement:

- **After a removal on the market, the six third-party members stay removable.** By the owner's ruling the
  guarantee is restore-and-refuse, and the market's rendering was never observable here. `D025`, `D021`.
- **Whether the check also refuses a bundled file whose content changed** — recorded as unsupported, still open
  (`PRD.md:310`); the content-changed branch of the startup-failure requirement is untested (`REVIEW.md:722`).
- **Whether a dependency comparison also runs at install time** — open (`PRD.md:312`).
- **Whether the market's own installed tab duplicates the manager, and whether one is closed** — open
  (`PRD.md:313`).
- **How a user learns that a plugin is bundled** — open (`PRD.md:314`).
- **Whether IM and bot plugins need explicit consent for mail and browser access** — open (`PRD.md:315`).
- **The presentation faces and the real build**: the popup's drawing, a real Electron build and window, the
  market's rendering, and one on-disk deletion the samples cannot express (`REVIEW.md:719-722`).
- **`A23` option A** — stripping the six from `dependencies` — was rejected but deliberately left open, with its
  cost recorded. `D025`.
- **The environment is never repaired or upgraded on request** — no command offers it; a broken environment is
  refused and provisioning again is the only way back (`D032`, `PRD.md` §9 N1). **Windows, the packaged
  application's own Electron runtime, and pinning machine-only tools are out of scope** (§9 N2–N4).
- **The environment's two refusals are not model cells**: `environment-broken` and `machine-tool-missing` were
  measured by hand and by a synthetic-PATH test, but the bench grammar cannot remove a piece of the environment or
  a tool from the run's PATH (`E3`/`E4` stay `untested`). `D035`, `D036`.
- **The icon on the Dock, the application switcher and Finder was not observed**: no window is opened under the
  agent sandbox, so the archive can say the bundle carries the mark, not that the platform rendered it
  (`app-icon-plugin/RUN.md` §7). **The Finder icon cache and the packaged app, the About panel, the in-app brand
  marks, the favicon and the display name are out of scope** (`D047`).
- **What happens to the staged icon when the app-icon plugin is disabled** — left open by the plan's own notes;
  no decision row answers it (`D043`).
- **The TUI still has no remote mode.** It stays embedded this round, and the plan left a gateway-attached TUI
  out of scope rather than refused (`PRD.md:262`, `N1`; `D050`).
- **The external-gateway mode does not proxy four native capabilities.** File drag is not authorized, the
  platform-session IPC is not forwarded, update handoff is refused, and quit inspection reports unknown so the
  shell asks before closing (`PRD.md:183`, `N2`). These are named degradations, not equivalences.
- **The Electron window, launchd registration and Windows were not observed.** The agent sandbox could not start
  the renderer (`notes/summary.md:44-46`), `install --service` was never asked on a user machine, and Windows
  remains out of scope (`PRD.md:267`, `N6`).
- **The gateway profile mirrors the desktop set minus the app icon.** Market, pet, IM and context still mount in
  a backend that opens no window; a later round may separate the decorative members (`notes/summary.md:33`;
  `D060`).
- **`uninstall` keeps the home and `doctor` only diagnoses** — both are defaulted rulings (`D058`, `D059`), not
  outputs of a test.
- **The version-changing repackage (`R9`) and the uninstall removal (`R11`) were not executed**: no newer version
  existed, and removing the installed application would have destroyed the evidence. The replacement path ran with
  the current publication, and the publish/install path ran for real (`VERIFY.md:294`; `D068`).
- **The first-start trigger on a clean real home was not executed**: the real publication ran through
  `install --app`, the same `ensureApplication` path, and F6's D2 covers the `desktop` trigger against stand-ins
  (`VERIFY.md:295`; `D069`).
- **The real packaging pipeline, the signature and notarization were not exercised** beyond an ad-hoc signature
  that verifies; no Developer ID and no Gatekeeper path was run (`N2`, `VERIFY.md:297`).
- **The window-close gesture was not automated**; a `SIGKILL` stood in for a close that merely hides the window
  (`VERIFY.md:296`; `D065`).
- **The browser's PWA identity and the browser engine version remain upstream**: the served
  `manifest.webmanifest` and favicon are the web app's, and `DSH_CLIENT_VERSION` stays the shell's `0.2.2-rc.5`
  while About reports `0.24.0` (`N3`, `VERIFY.md:298`; `D070`).
- **`main-startup.spec.ts` still models a packaged launch as the development host** and waits for a host the
  CLI-less launch never constructs; the packaged path is covered by F6 and the real-machine checks instead
  (`VERIFY.md:338-343`).
- **`D-7`'s wording difference stands recorded**: the refusal is `gateway-running` where the archived prose says
  `backend-running` (`VERIFY.md:265`).
- **No developer tools in the packaged application is a choice, not a defect**: field inspection needs the
  development launch (`D064`).

## Re-running

```bash
find .plan -maxdepth 2 -type d                                  # inventory; new plans appear here
git log -1 --format=%cs -- {plan}                               # last commit; empty means untracked
git log --diff-filter=D --name-only -- .plan                    # deletion audit
```

A re-run **appends**: new `D` and `E` ids continue the sequence, existing rows are edited only when a newer plan
supersedes them. Renumbering is never allowed — every task, commit message and review that cites `D007` would
silently start pointing at something else.

Every path in `decisions.md` resolves at the commit in its row and nowhere on disk, which is the state the archive
intends. The five plans were deleted in the commits the coverage table names; six live comments that pointed into
the first plan's task files were repointed to the register in `60230e92`, before that deletion; the gateway
plan's live citations were repointed in the commit that deleted it; and the desktop-application plan's two live
citations (the F6 model and its harness) were repointed to `eras/14` in the commit that recorded the era.
