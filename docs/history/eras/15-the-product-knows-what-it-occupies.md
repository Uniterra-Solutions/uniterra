# E15 — the product knows what it occupies

- **date**: 2026-12-05
- **before**: the product never told anyone what it occupied. Every update left the previous version's
  source tree, build output and download archive on disk beside the new one, and the total grew without a
  ceiling: three consecutive releases of 1.0.0–1.0.2 left three complete trees of roughly 5.9 GB each. No
  surface answered how much disk the product used — `uniterra help` carried no space verb, `status`
  answered only whether a gateway ran, and `doctor` measured thirteen rows without one size. A cold install
  began downloading before it said what the download would cost in disk, time or tools. `uniterra uninstall`
  reported the application and the registration removed while the source tree stayed, and named it nowhere;
  `--purge` deleted it without listing what it was about to delete. Nine user-facing refusals spoke in the
  product's own nouns — `state.json`, `record`, `home`, `process`
- **after**: one persistent record owns every number. It is written at the moment of measurement — an
  install completing, a package build completing, a reclaim completing — and every presenting surface reads
  it instead of walking the disk, so `uniterra space` answers in milliseconds and says how old its answer
  is. The footprint is partitioned so the parts add to the whole and nothing is counted twice: what is in
  use, what can be reclaimed, and what is a leftover. Reclaiming is a door a person can walk through —
  `uniterra space --reclaim` lists each path with its size, separates the rebuildable artefacts (no network)
  from the download cache (a fresh download), asks the user to type a confirmation word, and refuses in a
  non-interactive shell by name. Old version trees leave on their own: after an update completes and the
  new version has started once, the product keeps the running version and one rollback point and removes
  the rest by renaming each tree to a recognisable trash name before deleting it, writing one line of log
  per removal, and refusing to remove anything it cannot first prove it owns. The desktop application
  carries a banner that says the total once, on the crossing of a threshold, and stops. An update states
  the cost before it starts and the net change after it finishes. Refusals are rewritten in words a person
  reads, behind a gate that scans every user-facing sentence in the tree
- **driven by**: `D072` `D073` `D074` `D075` `D076` `D077` `D078` `D079` `D080` `D081` `D082` `D083` `D084`
- **evidence**: `PRD.md:470-492` (the thirteen decisions), `VERIFY_R2.md:1-120` (the second verification),
  `REVIEW.md:1-80` (the two review rounds)
- **cost accepted**: the record is a second source of truth for the disk, so it can go stale or become
  corrupt and every presenting surface must then say "damaged" or "never measured" rather than report zero
  (`I8`); three modules were split out of the presenting path — `walk.mjs`, `footprint-write.mjs`,
  `reclaim-space-write.mjs` — so that "a presenting path never measures" is a fact an import-graph test can
  check rather than a rule a reviewer must remember; the reclaim rule deletes after an update, which is the
  one irreversible operation in the product and is therefore the one batch that gets its own verification;
  the 8 GB budget in `F5-1` is verified only on a machine carrying three real 2.2 GB trees, and on a
  fixture tree the byte comparison is a tautology — that limit is recorded as unverified rather than
  claimed as covered
- **source plan**: `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` — **not** a `.plan/` directory.
  This era's plan lives outside the repository, in the workspace that produced it; it resolves at tag
  `docs/archive-space-awareness` and at no earlier commit, because the plan was never committed to this
  repository. See the Archive rounds table for what that changes

## Decisions

### D072 — the application is not reclaimable

- **date**: 2026-12-05
- **subject**: `application-is-not-reclaimable`
- **status**: accepted
- **decided**: `~/Applications/uniterra.app` is the application itself and is always listed as in use; no
  space surface offers to delete it.
- **rejected**: listing it among the reclaimable items — lost because it is the user's daily entry point,
  and deleting it is an uninstall, which already has its own flow and its own confirmation.
- **because**: "它是使用者每天的入口，刪它就是另一種卸載，而卸載有自己的流程與確認。" — `PRD.md:476`
- **source**: `PRD.md:476`; ruled by the owner, 2026-12-05
- **commit**: `2da658db`

### D073 — one persistent record owns the numbers

- **date**: 2026-12-05
- **subject**: `persistent-measurement-record`
- **status**: accepted
- **decided**: one persistent record is written at the moment measurement happens; every presenting surface
  reads it and never walks the disk itself.
- **rejected**: walking the disk at read time. Measured at 0.81–1.85 s for the version tree and 0.19–0.56 s
  for the product home, which is enough delay to stop a person asking again. Rejected more fundamentally
  because a total assembled by the presenting side cannot guarantee the identity `I1` — the parts are
  summed by whoever renders them, and a total that does not add up is never noticed.
- **because**: "由讀取端拼湊的總量無法保證 I1 的恆等式。" — `PRD.md:477`
- **source**: `PRD.md:477`, `PRD.md:544` (`K2`)
- **commit**: `2da658db`

### D074 — reclaimable splits into two classes

- **date**: 2026-12-05
- **subject**: `reclaimable-two-classes`
- **status**: accepted
- **decided**: rebuildable artefacts (no network) and the download cache (a fresh download) are listed and
  confirmed separately, and the default reclaim takes only the former.
- **rejected**: one button that takes the whole 3.2 GB at once — offline it means minutes of rebuild plus
  about a gigabyte of re-download; the measured rebuild is 149.9 s warm.
- **because**: "離線時它意味著數分鐘重建＋一 GB 重新下載（K1）。" — `PRD.md:478`
- **source**: `PRD.md:478`, `PRD.md:545` (`K1`)
- **commit**: `2da658db`

### D075 — old trees leave after the update, and after the new version has started

- **date**: 2026-12-05
- **subject**: `reclaim-trigger`
- **status**: accepted
- **decided**: an automatic tidy runs when an update has completed **and** the new version has started once;
  a person may also run one on demand.
- **rejected**: the owner's already-approved `Praxis` PRD v0.2 clause `M3`, "remove automatically on the
  next successful start" — it binds the most fragile moment (a launch) to the most irreversible operation
  (deleting 6 GB). This is a revision of an accepted clause, not a choice among open ones, and where both
  documents are read the later one governs.
- **because**: "那會把最脆弱的時刻（開機）綁上最不可逆的操作（刪 6 GB）。" — `PRD.md:479`
- **source**: `PRD.md:479`
- **commit**: `2da658db`

### D076 — a tree becomes recognisable trash before it is deleted

- **date**: 2026-12-05
- **subject**: `delete-mechanism`
- **status**: accepted
- **decided**: every removal renames the target to a recognisable trash name first, checks it against the
  record, and reuses the same path guard as the purging uninstall.
- **rejected**: deleting in place — an interrupted run leaves a tree that still looks complete and a scanner
  can mistake it for an installation.
- **because**: "中途中斷會留下「看起來完整」的樹被誤認為安裝。" — `PRD.md:480`
- **source**: `PRD.md:480`
- **commit**: `2da658db`

### D077 — keep the running version and one rollback point

- **date**: 2026-12-05
- **subject**: `retention-rule`
- **status**: accepted
- **decided**: exactly two trees are kept — the running version and one rollback point — and a person may
  raise the number.
- **rejected**: ordering purely by version number — a person may deliberately roll back, so the version
  number is not the time.
- **because**: "使用者可以刻意回退，版本號不是時間。" — `PRD.md:481`
- **source**: `PRD.md:481`
- **commit**: `2da658db`

### D078 — the banner's suppression is not written into another owner's file

- **date**: 2026-12-05
- **subject**: `suppression-state-location`
- **status**: accepted
- **decided**: the user's dismissal lives in a file the product owns, entirely apart from the gateway's
  authenticated state; the footprint at the moment of refusal is recorded beside it, so "2 GB more" is
  computable.
- **rejected**: writing into the existing gateway state file — its fields are a strict whitelist, the whole
  file is rewritten on every backend start and stop, it carries the launch URL and an authentication token,
  and a record carrying an unknown field is judged damaged and deleted.
- **because**: "欄位是嚴格白名單、每次後端起停都整份重寫、且含認證 token（K3）。" — `PRD.md:482`
- **source**: `PRD.md:482`, `PRD.md:546` (`K3`)
- **commit**: `2da658db`

### D079 — the banner threshold is a disjunction

- **date**: 2026-12-05
- **subject**: `banner-threshold`
- **status**: accepted
- **decided**: the banner crosses when `(footprint ≥ 8 GB and reclaimable ≥ 2 GB)` **or**
  `(disk free < 15% and reclaimable ≥ 2 GB)`.
- **rejected**: an absolute threshold alone — a user on a 2 TB machine is disturbed by 9 GB, while a
  machine with 3 GB left is never warned.
- **because**: "2 TB 機器的使用者被 9 GB 反覆打擾，而只剩 3 GB 的機器反而不提醒。" — `PRD.md:483`
- **source**: `PRD.md:483`; the "≥" reading of 「以上」 ruled by the owner, 2026-12-05, and `I6` was
  reworded from 「超過」 to 「以上」 so the two no longer contradict
- **commit**: `51122391`

### D080 — only this home is reported, and the others are named as not counted

- **date**: 2026-12-05
- **subject**: `multiple-homes`
- **status**: accepted
- **decided**: the overview reports this home and states plainly that other homes are not counted.
- **rejected**: rendering "N other installations exist" — there is no reliable way to count N, and a
  guessed number is worse than no number.
- **because**: "沒有可靠方式算出 N；一個猜的數字比不顯示更糟。" — `PRD.md:484`
- **source**: `PRD.md:484`
- **commit**: `2da658db`

### D081 — a purging uninstall requires a typed word

- **date**: 2026-12-05
- **subject**: `purge-confirmation`
- **status**: accepted
- **decided**: a purging uninstall requires a typed confirmation word, and a non-interactive run must carry
  an explicit flag instead.
- **rejected**: pressing Enter alone — this is an irreversible deletion measured in tens of gigabytes, a
  different class from an ordinary "are you sure". Cost accepted: it changes behaviour and breaks existing
  automation, which is why the explicit non-interactive flag exists.
- **because**: "這是一次不可逆的十倍 GB 級刪除，與一般的「確定嗎」不同級。" — `PRD.md:485`
- **source**: `PRD.md:485`
- **commit**: `2da658db`

### D082 — a live backend testifies to itself

- **date**: 2026-12-05
- **subject**: `service-count-source`
- **status**: accepted
- **decided**: the number of backends is answered by each live backend leaving its own trace while alive,
  not by the starting side counting starts.
- **rejected**: recording starts at the starting side — that answers "how many times has one been started"
  and cannot answer "how many are running now", which is the whole point of the question.
- **because**: "那只答得出「起過幾次」，答不出「現在幾個在跑」，而後者正是這個問題的全部意義。" — `PRD.md:486`
- **source**: `PRD.md:486`
- **commit**: `2da658db`

### D083 — the rollback point is the old application, not the old tree

- **date**: 2026-12-05
- **subject**: `rollback-object`
- **status**: accepted
- **decided**: within the reclaim rules the rollback point is the old application, not the old version tree.
  This lands in this batch only in the half that declines to keep the old tree; keeping the old application
  and switching back to it is deferred and named in `N7`.
- **rejected**: keeping the old tree as the rollback point — the application is what a person actually needs
  to return to; a 5.8 GB tree buys almost no rollback capability, and the two differ by about 5.7× in cost.
- **because**: "應用程式本體才是使用者真正需要回退的東西，留一棵 5.8 GB 的樹換來的回滚能力接近零（K5）。"
  — `PRD.md:487`
- **source**: `PRD.md:487`, `PRD.md:549` (`K5`, `K11`)
- **commit**: `2da658db`

### D084 — one refusal is left out of the plain-language rewrite

- **date**: 2026-12-05
- **subject**: `plain-language-scope`
- **status**: accepted
- **decided**: the `foreign-application` refusal keeps its original wording and stays outside this batch. The
  approved scope of the rewrite grew from four refusals to five when the owner granted `gateway-running`
  afterwards; the exclusion of `foreign-application` is unaffected by that grant.
- **rejected**: rewriting it with the rest — it is outside the approved PRD §5.1 text, it is already among
  the few that nearly reads as a sentence, and it is asserted literally by the `F6` flow model, so rewriting
  it also rewrites a test that exists to prove which refusal branch answered. Decided by `Praxis`.
- **because**: "它不在董事長批准的 PRD §5.1 正文裡，是在開 #62 時擴充進去的。" — `PRD.md:491`
- **source**: `PRD.md:491`, `PRD.md:547` (`K7`)
- **supersedes**: the working assumption of issue #62, which had widened the scope to eleven messages
- **commit**: `51122391`
