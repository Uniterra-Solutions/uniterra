# E8 — the shell's two jobs and the word mapping

- **date**: 2026-12-01
- **before**: the shell only handed the first word to a profile, and the plan said extra words were interpreted by
  the launch target
- **after**: the shell syncs the installed profile's bundled list, then hands one profile over; `desktop` is the only
  verb, every other word goes to the launcher unchanged, and the word mapping is a requirement
- **driven by**: `D018` `D023`
- **evidence**: `AMENDMENTS.md:60`, `AMENDMENTS.md:199-210`, `PRD.md:206`, `tasks/T01-shell.md:23`
- **cost accepted**: the shell owns one more job — the architecture constraint was amended from "one thing" to "two
  things" — and a non-`desktop` word is refused by the launcher rather than resolved by us

## Decisions

### D018 — the shell syncs the bundled list, then hands over

- **date**: 2026-12-01
- **subject**: `shell-sync-boundary`
- **status**: accepted
- **decided**: the shell does two things — sync the installed profile's bundled list from the manifest, then hand
  over one profile. The architecture constraint and its check were amended to allow exactly one sync call.
- **rejected**: keep the shell as pure handover — the sync path would have no caller, while the update flow requires
  a dropped member to be gone before start.
- **because**: "`--sync` 沒有呼叫者，而 PRD F3 要求「啟動前」刪除" — `AMENDMENTS.md:60`
- **stale**: §5 still says the shell "只做一件事——把使用者輸入的第一個詞交給一個 profile" (`PRD.md:130`), and the
  word-mapping requirement's from-rule quotes that sentence (`PRD.md:208`), while the amended constraint names two
  jobs (`PRD.md:244`). This is resolved by a record — the amendment is dated and the delivered shell syncs — so it
  is not a conflict; it is a stale restatement. See [`../decisions.md`](../decisions.md) §Conflicts, item 2.
- **source**: `AMENDMENTS.md:60`; contract `tasks/T01-shell.md:23`
- **commit**: `869b58ac`
- **eras**: E8

### D023 — `desktop` is the only verb; every other word goes to the launcher

- **date**: 2026-12-01
- **subject**: `shell-word-mapping`
- **status**: accepted
- **decided**: `desktop` is the verb; any other first word is handed to the launcher unchanged, which resolves or
  refuses it (`uniterra extra` is refused as a missing profile), so `uniterra plugin …` remains plugin management;
  the word-to-arguments mapping becomes a requirement.
- **rejected**: the shell guesses which words belong to the launcher (`plugin`, `--profile`, `-h`…) — that makes it
  a second launcher, the "third thing" the architecture constraint forbids.
- **because**: "殼層若要去猜哪些詞屬於啟動器（`plugin`、`--profile`、`-h`…），就變成第二個啟動器——那正是
  `REQ-A-C-2` 禁止的「第三件事」。" — `AMENDMENTS.md:208`
- **source**: `AMENDMENTS.md:199-210` (A17); the requirement added in the fix round (`PRD.md:206`)
- **commit**: `869b58ac`
- **eras**: E8
