# E3 — a profile is an ordered bundle list, not generated rows

- **date**: 2026-12-01
- **before**: one manifest member was one generated `insert:` row, and the profile was a `cordis.patch.yml`
- **after**: a profile declares ordered bundles, each bundle carries its own `dsh.bundle.patch`, and the generated
  artifact is `profiles/<name>/package.json`
- **driven by**: `D012` `D013` `D014` `D017`
- **evidence**: `AMENDMENTS.md:52-65`, `RUN.md:74`, `tasks/T02-manifest.md:33`

## Decisions

### D012 — the market bridge is a bundled member of its own (superseded)

- **date**: 2026-12-01
- **subject**: `market-bridge`
- **status**: **superseded by `D015`**
- **decided**: (as decided, no longer governing) the bundled list reaches the market through a separate bundled
  bridge plugin rather than through the check plugin.
- **rejected**: let the bridge live inside the check plugin — the check's only job is judgement; making it also
  change the market's rendering would erase `REQ-A-J-2`'s "does not reference the judged" boundary.
- **because**: "讓橋接寄生在校驗插件裡——校驗的唯一職責是判定，讓它也去改市場的呈現會使 `REQ-A-J-2` 的
  「不引用被檢者」失去界線。" — `PRD.md:281`
- **superseded by**: `D015` — `A5` retired `T06` and removed the `uniterra-market-bridge` member from
  `manifests/bundled.json` (`AMENDMENTS.md:75-77`)
- **source**: `PRD.md:281`; introduced by the delivery audit (`AMENDMENTS.md:27`, A2-7)
- **commit**: `869b58ac`
- **eras**: E3, E5

### D013 — the bundled members are whatever the manifest lists; no count in a decision

- **date**: 2026-12-01
- **subject**: `manifest-as-the-only-member-list`
- **status**: accepted
- **decided**: the manifest is the only statement of bundled membership; no decision expresses a member count.
  `D011` and `D012`'s counting clauses are replaced; `D008`'s eight still holds.
- **rejected**: keep writing the total into a decision — every new own plugin would force a decision edit, and after
  two edits nobody believes the number.
- **because**: "繼續把總數寫進決策——每次新增一個我方插件就要改一條決策，而人數改了兩次之後就沒有人再信那個
  數字。" — `PRD.md:284`
- **supersedes**: `D011` (count = ten) and `D012` (count = eleven), counting clauses only
- **stale**: its own enumeration still names 市場橋接 (`PRD.md:284`), which `A5` removed. The enumeration is stale;
  the no-count rule is what governs.
- **source**: `PRD.md:284`
- **commit**: `869b58ac`
- **eras**: E3

### D014 — market and TUI point at specific packages

- **date**: 2026-12-01
- **subject**: `marketplace-package-pins`
- **status**: accepted
- **decided**: market is `dshmarket@1.85.1` and TUI is `@deepseek-harness-tui/dsh-tui@0.20.2`; both are on the
  registry and each row self-mounts under the same name.
- **rejected**: treat `dsh-tui@0.2.19` as the TUI — its root is a plain library whose purpose is to connect to an
  already-running `dsh web`, not a mountable bundle.
- **because**: "把 `dsh-tui@0.2.19` 當成 tui——它的根是純 library，用途是連到已跑著的 `dsh web`，不是可掛載的
  bundle。" — `PRD.md:283`
- **source**: `PRD.md:283`; introduced by the delivery audit (`AMENDMENTS.md:61`, A4-4)
- **commit**: `869b58ac`
- **eras**: E3

### D017 — a profile is an ordered bundle list

- **date**: 2026-12-01
- **subject**: `profile-bundle-list`
- **status**: accepted
- **decided**: a profile is composed as an ordered bundle list (`dsh.profile.bundles`), each bundle carrying its own
  `dsh.bundle.patch`; the generated artifact is `profiles/<name>/package.json`, not `cordis.patch.yml`.
- **rejected**: generating `insert:` rows, one manifest member per row — `ds-bot`'s patch inserts three rows and
  overrides `web` config, and `dsh-tui`'s patch is a layer over `dsh-base` overriding rows by id; a generated insert
  row can express neither.
- **because**: "生成 `insert:` 列的做法永遠表達不了這兩者，而它們正是 `REQ-F-F1-1` 要保證「就位」的成員。"
  — `AMENDMENTS.md:63`
- **source**: `AMENDMENTS.md:58,63` (A4-1); the executor's defect report (`RUN.md:74`)
- **commit**: `869b58ac`
- **eras**: E3
