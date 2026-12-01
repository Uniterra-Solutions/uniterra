# E1 — the two plugin layers become a product rule

- **date**: 2026-12-01
- **before**: bundled and user-installed plugins were treated identically on removal, close, upgrade and failure —
  no startup check, no profile split, nothing a user could see
- **after**: bundled is version-locked and carries no remove or close control on our surfaces; user-installed
  survives upgrades, is only disabled by the check, and its removal stays with the user
- **driven by**: `D003` `D004` `D005` `D006` `D007` `D008` `D010` `D011`
- **evidence**: `PRD.md:52-58`, `PRD.md:62-123`, `PRD.md:129-138`
- **cost accepted**: bundled-vs-bundled conflicts are deliberately not encoded — "那是我的問題，使用者在我們擁有的
  表面上兩邊都動不了" (`PRD.md:58`)

## Decisions

### D003 — bundled is neither removable nor closable on the surfaces we own

- **date**: 2026-12-01
- **subject**: `bundled-no-control`
- **status**: accepted
- **decided**: on the surfaces we own (manager, installed list, CLI) no user-side operation can take a bundled
  member out of "present and enabled"; a third-party bundled member's removal on the market is the one exception,
  and it is not durable — the next start restores the declaration and refuses.
- **rejected**: closable but not removable — closing forks the app's shape on every user's machine and moves support
  cost to where it cannot be observed.
- **because**: "可關閉但不可移除——關閉之後應用在每位使用者機器上的樣貌分叉，支援成本轉移到無法觀察的地方。"
  — `PRD.md:272`
- **source**: `PRD.md:272`; the user's answers Q2, Q12, Q15 (`notes/qa.md:13`, `notes/qa.md:76`, `notes/qa.md:95`)
- **commit**: `869b58ac`
- **eras**: E1
- **supersedes**: its own first wording, "兩者在任何入口都沒有操作入口" (`2656cc2e`), reconciled by `A23`
  (`AMENDMENTS.md:293`); only git holds the older text
- **stale**: `REQ-F-F1-2`'s quantifier names 管理器、已安裝清單、市場 (`PRD.md:154`) and `A23`'s Ruling restates that
  two-surface scope (`AMENDMENTS.md:291`), while this decision and §3's invariant name three surfaces including the
  CLI (`PRD.md:54`). Both were written in the same fix round. This row keeps the three-surface reading; the
  collapse is reported in [`../decisions.md`](../decisions.md) §Conflicts.

### D004 — an incompatible user plugin is disabled, never removed

- **date**: 2026-12-01
- **subject**: `incompatible-disable-only`
- **status**: accepted
- **decided**: a user-installed plugin found incompatible is temporarily disabled; removal is decided by the user,
  plugin by plugin.
- **rejected**: the check removes it directly — the user's property would disappear without consent, and
  irreversibly.
- **because**: "校驗直接移除——使用者的東西在使用者沒同意的情況下消失，且不可逆。" — `PRD.md:273`
- **source**: `PRD.md:273`; the user's words Q4 (`notes/qa.md:26`)
- **commit**: `869b58ac`
- **eras**: E1

### D005 — compatibility is judged from declared dependencies, before start

- **date**: 2026-12-01
- **subject**: `compatibility-by-declaration`
- **status**: accepted
- **decided**: compatibility is computed from each plugin's declared dependencies against the body and every
  bundled member's declaration, before the application starts.
- **rejected**: runtime probing — the judgement would happen after start, so a known conflict is allowed to run
  first.
- **because**: "執行期探測——判定發生在啟動之後，等於讓一個已知衝突先跑起來。" — `PRD.md:274`
- **source**: `PRD.md:274`; the user's words Q6 (`notes/qa.md:37`)
- **commit**: `869b58ac`
- **eras**: E1

### D006 — a failed check means start failure

- **date**: 2026-12-01
- **subject**: `check-failure-refuses`
- **status**: accepted
- **decided**: when the startup check fails the application does not start; there is no repair and no degraded
  start.
- **rejected**: auto-repair or skip — the user would believe the screen reflects the actual state of the machine.
- **because**: "自動修復或跳過——使用者會以為自己環境的實際狀態就是畫面呈現的狀態。" — `PRD.md:275`
- **source**: `PRD.md:275`; the user's words Q10 (`notes/qa.md:61`)
- **commit**: `869b58ac`
- **eras**: E1

### D007 — the two verbs come from a profile name, not from changing the launcher

- **date**: 2026-12-01
- **subject**: `verbs-via-profile-name`
- **status**: accepted
- **decided**: `uniterra` and `uniterra desktop` are provided by a thin shell that hands over to a profile named
  `uniterra`; the profile resolves the second word. The upstream launcher's argument parsing is not modified.
- **rejected**: change the upstream launcher's parsing — it would have to be replayed at every upgrade and collides
  with `REQ-A-C-1`.
- **because**: "改上游啟動器的參數解析——每次升版都要重放，與 `REQ-A-C-1` 衝突。" — `PRD.md:276`
- **source**: `PRD.md:276`; the launcher inquiry (`notes/qa.md:136-145`, 附記 5 查證)
- **commit**: `869b58ac`
- **eras**: E1

### D008 — the first round's bundled set is eight

- **date**: 2026-12-01
- **subject**: `first-round-bundled-members`
- **status**: accepted
- **decided**: the first round bundles eight: market, TUI, DS-Bot, context insight, desktop pet, IM bridge, plus the
  two own pure-skill plugins (PDD workflow, thought-tidying).
- **rejected**: ship only market and TUI first — the first users' application would be too thin, and pet and IM are
  precisely where this batch of plugins differs.
- **because**: "先只放市場與 TUI——第一批使用者拿到的應用太單薄，且寵物與 IM 正是這批插件的差異化所在。"
  — `PRD.md:277`
- **source**: `PRD.md:277`; addenda 1–6 (`notes/qa.md:106-152`); confirmed at `PRD.md:321`
- **commit**: `869b58ac`
- **eras**: E1

### D010 — the split is carried by our own manager, not by the market's installed tab

- **date**: 2026-12-01
- **subject**: `manager-owns-the-split`
- **status**: accepted
- **decided**: the distinction between the two classes is presented by our own manager plugin, which is bundled with
  the rest and lives and dies with them.
- **rejected**: let the market's installed tab double as the manager — the market is a third-party bundle; when it is
  re-released and how it renders are decided by its author, which puts the plan's most important invariant on
  someone else's release cadence.
- **because**: "讓市場的已安裝分頁兼任——市場是第三方 bundle，它何時改版、怎麼呈現由上游作者決定，等於把本文件
  最重要的那條不變式放在別人的更新節奏上。" — `PRD.md:279`
- **source**: `PRD.md:279`; the user's addendum 7 (`notes/qa.md:157-158`)
- **commit**: `869b58ac`
- **eras**: E1

### D011 — the startup check and the manager are bundled plugins too

- **date**: 2026-12-01
- **subject**: `check-and-manager-are-bundled`
- **status**: accepted, with its counting clause superseded by `D013`
- **decided**: the startup check and the plugin manager are bundled plugins, not application code, so they move with
  the other bundled members.
- **rejected**: treat check and manager as application code rather than plugins — outside the bundled set they could
  be removed or closed by the user, and `REQ-F-F1-2` loses its guarantee immediately.
- **because**: "把校驗與管理器當成應用程式碼而非插件——它們若不在 bundled 裡，就可以被使用者移除或關閉，
  `REQ-F-F1-2` 立刻失去保證。" — `PRD.md:280`
- **superseded by**: `D013` — the phrase "故實際 bundled 共十個" only; the "both are bundled" rule still governs
- **source**: `PRD.md:280`
- **commit**: `869b58ac`
- **eras**: E1
