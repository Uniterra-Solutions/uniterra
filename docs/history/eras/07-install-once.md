# E7 — the install path does its whole job once, and never repairs

- **date**: 2026-12-01
- **before**: a fresh install installed no packages, so six third-party layers were missing until a manual command;
  and a dropped member's package directory stayed on disk
- **after**: the run that creates the profile installs the declared dependencies; an existing profile is never
  repaired; a dropped member leaves the list, the loading and the disk
- **driven by**: `D022` `D024`
- **evidence**: `AMENDMENTS.md:246-265` (A21), `AMENDMENTS.md:267-279` (A22), `AMENDMENTS.md:191-195` (A16),
  `RUN.md:146-152`
- **cost accepted**: an installed profile with a missing member fails to start until it is rebuilt

## Decisions

### D022 — "disappears" means the list and the loading, not the disk

- **date**: 2026-12-01
- **subject**: `disappearance-semantics`
- **status**: accepted
- **decided**: the requirement's "disappears before start" is read as the user's list and loading, not as the disk;
  a follow-up increment also removes the dropped member's package directory, since it is our bundled content rather
  than user data.
- **rejected**: count the on-disk half as passed — it was recorded as not established until the increment that
  removes the directory lands; a half is not a pass.
- **because**: "把「消失」讀成使用者的清單與載入，不讀成磁碟；同時補一個增量把套件目錄一起移除（它是我方
  bundled，目錄內容不是使用者的資料）。" — `AMENDMENTS.md:195`
- **note**: the removal was implemented, but no sample asserts it — a sample's `removed` list is always empty, so it
  remains a code-read row (`REVIEW.md:719`)
- **source**: `AMENDMENTS.md:191-195` (A16)
- **commit**: `869b58ac`
- **eras**: E7

### D024 — dependency install happens only on the run that creates the profile

- **date**: 2026-12-01
- **subject**: `dependency-install-scope`
- **status**: accepted
- **decided**: the installer runs the host's dependency install once, on the run that actually creates the profile;
  it never runs on an existing profile, so a bundled member deleted after install is never silently restored.
- **rejected**: install on every handover (what the first implementation did) — deleting a bundled member then
  became "installed back → start succeeds", colliding with the must-never on silent repair and with the user's
  original rule (Q3: delete a file directly and the check refuses).
- **because**: "因為佈署器每次轉交前都跑，於是「刪掉一個 bundled 成員 → 下一次啟動」變成「被裝回來 → 啟動成功」。"
  — `AMENDMENTS.md:275`
- **supersedes**: the "after creating or updating a profile" scope (`AMENDMENTS.md:265`), which carried no id
- **stale**: the task contract and `A23`'s affected-ids line still describe an installer that installs no
  third-party package (`tasks/T09-installer.md:34`, `AMENDMENTS.md:293`), while the delivered installer hands a
  created profile's declared dependencies to the host's own install (`scripts/install-uniterra.mjs:26-27`) on
  creation only (`scripts/install-uniterra.mjs:39-42`). See [`../decisions.md`](../decisions.md) §Conflicts, item 3.
- **source**: `AMENDMENTS.md:267-279` (A22)
- **commit**: `869b58ac`
- **eras**: E7
