# RUN — uniterra-v1-plugin-layers

Executor's ledger for `pdd-implement` (Workflow A). One row per dispatch.

| Field | Value |
| --- | --- |
| Working branch (recorded before the first worktree, never re-read from `HEAD`) | `main` |
| Baseline | `dfad515d`; main tree dirty with untracked `.plan/` only → merges use the patch path |
| Merge target | `main` |
| Node for all commands | `/opt/homebrew/bin/node` v26.12.1 (PATH default v22.23.4 is below the repo's engines) |

## Layer 1

| Task | Class | Worktree | Dispatched | Accepted | Commit | Worktree removed |
| --- | --- | --- | --- | --- | --- | --- |
| `T02` | construction | `.worktrees/T02` @ `pdd/T02` | 2026-12-01 | yes | `3d5bf8e0` on `main` | yes (`--force` after `cmp` proved every path identical to the commit) |

## Layer 1b — T02 rebuilt on the bundle-list model (A4-1)

| Task | Class | Worktree | Dispatched | Accepted | Commit | Worktree removed |
| --- | --- | --- | --- | --- | --- | --- |
| `T02` | construction | `.worktrees/T02b` @ `pdd/T02b` | 2026-12-01 | yes | `dfd62581` on `main` | yes |

Acceptance reproduced by the dispatcher: regenerated both profiles from a deleted state (`13 members`, `13 bundles` / `11 bundles`, base first, `uniterra-startup-check` second); sync on a scratch home removed `dsh-old-thing`, kept `some-user-plugin` with its `^2.0.0` range, left the user's `cordis.patch.yml` byte-identical, and reran `unchanged`; one fail-loud case (`plugin-manager` at order 15) exited 1 naming both sides; base pin `0.2.2-rc.5` equals `vendor/dsh-harness/packages/bundle/base/package.json`; `node --check` green.

| `T08` | construction | `.worktrees/T08` @ `pdd/T08` | 2026-12-01 | yes | `288d76fe` on `main` | yes |
| `T01` | construction | `.worktrees/T01` @ `pdd/T01` | 2026-12-01 | yes | `a1672cb0` on `main` | yes |
| `T06` | construction | `.worktrees/T06` @ `pdd/T06` | 2026-12-01 | **stopped, retired (A5)** | — | yes (empty tree) |
| `T03` | construction | `.worktrees/T03` @ `pdd/T03` | 2026-12-01 | running | — | — |

Acceptance reproduced by the dispatcher:
- `T08`: names match the manifest, each declares `dsh.bundle.patch`, 13 + 6 skills, zero runtime deps, `node --check` green, only `packages/` touched. Composition proved with the installed launcher on a scratch home: the loader emitted both rows.
- `T01`: `sh -n` green; with a stub `dsh` on PATH, `uniterra` → `--profile uniterra`, `uniterra desktop --port 8080` → `--profile uniterra desktop --port 8080`; `grep -nE '(node|npx|electron)( |$)'` hits exactly the one sync line; `package.json` gains only the bin entry; lockfile untouched.
- `T06`: stopped per its own step-2 clause. Evidence re-read by the dispatcher against `dshmarket@1.85.1`: permit-list `allow` only, no deny form, one undocumented block route that renders a 「取消屏蔽」 button. `REQ-F-F2-1` amended (D15), `T06` retired.

## Layer 3 — dispatched, awaiting

| Task | Class | Worktree | Started |
| --- | --- | --- | --- |
| `T09` | construction | `.worktrees/T09` @ `pdd/T09` | 2026-12-01 |
| `T02` (delta, A5+A6) | construction | `.worktrees/T02c` @ `pdd/T02c` | 2026-12-01 |

## Superseded dispatch record


| Task | Class | Worktree | Started |
| --- | --- | --- | --- |
| `T01` | construction | `.worktrees/T01` @ `pdd/T01` | 2026-12-01 |
| `T03` | construction | `.worktrees/T03` @ `pdd/T03` | 2026-12-01 |
| `T06` | construction | `.worktrees/T06` @ `pdd/T06` | 2026-12-01 |
| `T08` | construction | `.worktrees/T08` @ `pdd/T08` | 2026-12-01 |

### Acceptance evidence (reproduced by the dispatcher, not taken from the report)

- `node scripts/build-bundled.mjs` → `12 members, 2 profiles`, `profiles/uniterra/cordis.patch.yml: 12 rows`, `profiles/uniterra-desktop/cordis.patch.yml: 10 rows`, exit 0; `startup-check` is row 1 in both.
- Fail loud reproduced: `ds-bot` pinned as `^0.4.3` → exit 1, `"version" must be a pinned version or "0.0.0-workspace"`; manifest restored afterwards.
- Sync reproduced on a scratch home: stale `dsh-market-legacy-ui` row removed, row outside the managed block (`quokka-notes`) kept, rerun `removed 0 stale`.
- Six third-party pins checked directly against `registry.npmjs.org`: `dshmarket 1.85.1`, `ds-bot 0.4.3`, `dsh-context 0.90.0`, `dsh-pet 0.4.9`, `@deepseek-harness-tui/dsh-tui 0.20.2`, `@xmanrui/dsh-im 5.10.0`.
- Delta ⊆ owned: `M scripts/build-vendored-dsh.mjs` (+11 lines, nothing else) and four new paths; `node --check` green on both scripts; no existing test weakened (none exist).

### Gate states

- **Model gate `G1`**: not reached — `T01`, `T03`–`T07` are not built.
- **Guard gate `G2`**: not reached.

### Worktree ledger

Created 1 (`T02`), removed 1. `git worktree list` shows only `/Users/tszkinlai/uniterra`; `git branch --list 'pdd/*'` empty; `git worktree prune` ran.

## Stop at layer 1 → back to `pdd-decompose`

`T02` is accepted and merged, but the executor found four contract-level defects that it may not patch in place:

1. **The manifest's member model is one member = one row.** `ds-bot@0.4.3`'s own patch inserts **three** rows (`bot`, `web-search-auto`, `web-fetch-auto`) and overrides `web` config; `@deepseek-harness-tui/dsh-tui@0.20.2`'s patch is a **layer over `dsh-base`** that overrides rows by id and carries `!!js` values. Neither can be mounted by one generated row. Verified by reading both published `cordis.patch.yml` files.
2. **The two pure-skill packages have no owning task.** `manifests/bundled.json` declares `uniterra-skill-pdd-software-development` and `uniterra-skill-tidy-up-your-thoughts`, and no task in the register creates them.
3. **The `--sync` caller is unowned.** The removal path works and is exercised, but nothing in the task set runs it against a real home.
4. **`dsh market` and `dsh tui` were wired to npm packages the plan never named** (`dshmarket@1.85.1`, `@deepseek-harness-tui/dsh-tui@0.20.2`). The pins are real; the choice is the executor's, not the plan's.

Nothing else was dispatched; no other worktree was opened.

## Layers 3–4 (2026-12-01)

| Task | Class | Accepted | Commit | Worktree |
| --- | --- | --- | --- | --- |
| `T09` | construction | yes | `37f8644a` | removed |
| `T02` delta (A5+A6) | construction | yes | `942efdfd` | removed |
| `T01` v2 (calls the installer) | construction | yes | `fbb05654` | removed |
| `T05` | construction | yes | `075c44df` | removed |
| `T04` | construction | running | — | `.worktrees/T04` |
| `T07` | verification (bench) | running | — | `.worktrees/T07` |
| `T09` delta (A9-a) | construction | running | — | `.worktrees/T09b` |

Dispatcher reproductions this round: `T09` fresh home → two profiles created, both resolvable by the installed launcher (`--dump-config`, 377 lines), second run a no-op; `T01` fresh machine → `dsh:--profile uniterra desktop --port 8080`, one `node` line, `build-bundled` gone from the shell; `T03` conflict/repeat/recover scenarios rerun from the repo with the current manifest; `T02` delta → bridge gone, five `file:` deps, concurrent syncs both succeed.

Main is at `075c44df`. Remaining before `G1`: `T04`, `T07`, `T09` delta — then the eleven verification tasks.

## Layers 5–6 (2026-12-01)

| Task | Class | Accepted | Commit |
| --- | --- | --- | --- |
| `T04` | construction | yes | `db560ab7` |
| `T09` delta (A9-a seeding) | construction | yes | `24945f43` |
| `T02` delta (A12: profile rename, web surface, no `file:` deps) | construction | yes | `4440640f` |
| `T07` | verification (bench) | running | — |

**Construction is complete** (`T01`–`T05`, `T08`, `T09`). `G1` opens when `T07` is accepted.

Two things the verification round needs to know:
- `dsh --profile desktop` is refused by the launcher — "profile \"desktop\" is managed exclusively by the Electron application". So no flow model can boot the desktop profile through the CLI; `V01`/`V03` must sample the `uniterra` profile and treat the `desktop` profile structurally (byte comparison against the generated manifest), or drive the real app.
- Known doc defect, not a code defect: `packages/uniterra-cli/README.md:9` still says "`uniterra-desktop` does not mount it". The profile is now `desktop`; the file belongs to a closed task and no task may edit it without an amendment.

## Incident 1 (2026-12-01) — the bench shipped without its own library

`T07`'s modules live under `testing/bench/lib/`, and the repo's build-output rule (`lib/`) excluded the whole directory. The task's `git status` looked clean because ignored files do not appear; my merge copied the tree and `git add testing` added only the unignored files, so `testing/bench/index.mjs` shipped without the ten modules it imports. Every flow worktree then failed at import — `V03` reported it as an instrument fault rather than as a product red, which is the right call.

Fix: `.gitignore` gains `!testing/bench/lib/`; the ten modules are committed at `937eb09f`; the library was copied into the three live flow worktrees and the bench was re-run there (`started`, 12 bundled) before telling the agent to continue.

Rule this incident earns: **an accepted task's `git status` is not evidence of what it delivered** — ignored files are invisible there. The dispatcher reproduces the task's own command after merging, from a clean checkout of the merged commit. `T07` was accepted on a run made inside its own worktree, where the ignored files were present.

## Closing (2026-12-01)

All eighteen tasks are accepted and merged on `main`; `T06` was retired by A5. Final state at `757aae77`:

| Check | Result on the merged tree |
| --- | --- |
| `scripts/check-vendor-audit.mjs` (`REQ-A-C-1`) | exit 0 |
| `scripts/check-shell-handover.mjs` (`REQ-A-C-2`) | exit 0 |
| `scripts/check-bench-monopoly.mjs` (`REQ-A-C-3`) | exit 0 |
| `testing/flows/F1..F7.harness.mjs` | exit 0, all seven |

Worktrees: none left. Branches `pdd/*`: none left. `git worktree list` shows only the main tree.

**Residuals that are recorded, not hidden** — every one of them is an untested cell or an accepted scope reduction, named in the model that owes it and in `AMENDMENTS.md`:

- `V06` walked 1 of 5 cells; the build branches need a bench sample that carries a checkout and a build entry (A19).
- `V03` walked 24 of 27; the dialog's rendering, a replacement manifest, and the bench's `keep` semantics are untested (A13, A18).
- `V07` judges the page model; the drawing is untested (A13).
- `V02`'s market rendering is not ours to drive (A5/D15); the dependency half of a third-party restore is an instrument gap (A18).
- `REQ-F-F4-1`'s content-changed branch stays the recorded `unsupported` (PRD §10).
- `packages/uniterra-cli/README.md:9` still names the old `uniterra-desktop` profile.

## Completion (2026-12-01, round 2)

Two instrument gaps closed after the first pass, and both moved real coverage:

- **`T07` extension** (`b905a9eb`): a boot now reports the installed profile's `bundles`, `dependencies` and `ownVersions` (A18), a `keep` writes the manager's own answer file, and a sample can carry a checkout with a build entry that exits zero, fails, is signalled, or produces nothing, plus a pre-existing/foreign/torn build record (A19).
- **`F6` re-walked** (`e3f9857d`): 1/5 → **6/6 cells**, twenty PTEST and five NTEST rows, no failing rows. It also caught a verification-side defect — the old `nothing-built` term matched a line prefix the product never prints, so it was vacuously green.

**Two production defects fixed on the way:**

- `A20`: a bundled member whose declared `cordis.patch.yml` was gone passed the check (`F4`'s four red cells) — now refused, naming the member and the file.
- `A21`/`A22`: a fresh install now finishes the job and composes all twelve layers, but **only on the run that creates the profile**; an installed profile with a missing member is never repaired, so `REQ-F-F4-1`'s must-never holds. `F1`'s D6/D8 are green and `F4` stays 20/20.

**Final verification on `main` (commit `4334a73e`):**

| Check | Result |
| --- | --- |
| `scripts/check-vendor-audit.mjs` | exit 0 |
| `scripts/check-shell-handover.mjs` | exit 0 |
| `scripts/check-bench-monopoly.mjs` | exit 0 |
| `F1` … `F7` harnesses | all exit 0 |

Worktrees: none. `pdd/*` branches: none. `git worktree list` shows only the main tree.

**What remains untested, by name** (each in the model that owes it and in A13/A19): a rendered popup or manager page (`V03`, `V07`), a real Electron build and a real window (`V06` U6/U7), a replacement `manifests/bundled.json` (`V03` U2), the real third-party packages on the market (`V02`), and a *changed byte* inside a bundled file (`REQ-F-F4-1`'s recorded `unsupported`, PRD §10). These are scope reductions and instrument limits, not passes.
