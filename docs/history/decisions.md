# Decisions

- **decisions**: 26
- **eras**: 9
- **register**: `D001`–`D026`, all dated 2026-12-01
- **source plan**: `.plan/01-12-2026/bundled-vs-user-installed-plugins` — deleted; every row resolves at `869b58ac`
- **id convention**: `D001`–`D015` mirror the plan's own labels in `PRD.md` §7 (`D1`–`D15`), so the plan's internal
  cross-references still read correctly here; `D016`–`D026` continue from `AMENDMENTS.md`. Ids are never renumbered.

`evidence` is `<file>:<line>` **inside** the plan directory named in `source`. After the deletion the plan is not on
disk; `git show 869b58ac:.plan/01-12-2026/bundled-vs-user-installed-plugins/PRD.md` still holds every line quoted
here, which is why one commit serves all 26 rows.

## Register

| id | subject | date | status | decided | rejected | because (quoted) | evidence | source | commit | eras |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `D001` | `desktop-packaging` | 2026-12-01 | accepted | the desktop ships as the official upstream packaging; no shell of our own | a self-made Tauri shell | "自製 Tauri 殼——使用者本機要裝 Rust 工具鏈，且 WebKit 與 Chromium 的介面差異要長期自行承擔。" | `PRD.md:270` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E2 |
| `D002` | `external-desktop-plugin` | 2026-12-01 | accepted | the desktop is not a bundled plugin, and no external desktop plugin is adopted | adopting `anywhere-labs/dsh-desktop` | "收編外部桌面插件——它自帶第二個市場與另一條版本的執行時，與本文件的版本鎖定與「市場不列 bundled」直接衝突。" | `PRD.md:271` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E2 |
| `D003` | `bundled-no-control` | 2026-12-01 | accepted | on the surfaces we own no user operation takes a bundled member out of "present and enabled"; a third-party removal on the market is the one exception and is not durable | closable but not removable | "可關閉但不可移除——關閉之後應用在每位使用者機器上的樣貌分叉，支援成本轉移到無法觀察的地方。" | `PRD.md:272` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D004` | `incompatible-disable-only` | 2026-12-01 | accepted | an incompatible user plugin is disabled, never removed; removal stays the user's decision | the check removes it directly | "校驗直接移除——使用者的東西在使用者沒同意的情況下消失，且不可逆。" | `PRD.md:273` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D005` | `compatibility-by-declaration` | 2026-12-01 | accepted | compatibility is computed from declared dependencies, before the application starts | runtime probing | "執行期探測——判定發生在啟動之後，等於讓一個已知衝突先跑起來。" | `PRD.md:274` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D006` | `check-failure-refuses` | 2026-12-01 | accepted | a failed startup check means start failure; no repair, no degraded start | auto-repair or skip | "自動修復或跳過——使用者會以為自己環境的實際狀態就是畫面呈現的狀態。" | `PRD.md:275` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D007` | `verbs-via-profile-name` | 2026-12-01 | accepted | `uniterra` and `uniterra desktop` come from a thin shell handing over to a profile named `uniterra`; upstream parsing is untouched | change the upstream launcher's parsing | "改上游啟動器的參數解析——每次升版都要重放，與 `REQ-A-C-1` 衝突。" | `PRD.md:276` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D008` | `first-round-bundled-members` | 2026-12-01 | accepted | the first round bundles eight: market, TUI, DS-Bot, context insight, desktop pet, IM bridge, and the two own skill plugins | ship only market and TUI first | "先只放市場與 TUI——第一批使用者拿到的應用太單薄，且寵物與 IM 正是這批插件的差異化所在。" | `PRD.md:277` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D009` | `desktop-macos-only` | 2026-12-01 | accepted | only macOS is in scope for the desktop this version | support Windows too | "同步支援 Windows——建置與簽章的面積翻倍，而第一版的使用者全在 macOS。" | `PRD.md:278` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E2 |
| `D010` | `manager-owns-the-split` | 2026-12-01 | accepted | our own manager plugin presents the two-class split; it is bundled and moves with the rest | let the market's installed tab double as the manager | "讓市場的已安裝分頁兼任——市場是第三方 bundle，它何時改版、怎麼呈現由上游作者決定，等於把本文件最重要的那條不變式放在別人的更新節奏上。" | `PRD.md:279` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D011` | `check-and-manager-are-bundled` | 2026-12-01 | accepted · count clause superseded by `D013` | the startup check and the manager are bundled plugins, not application code | treat them as application code | "把校驗與管理器當成應用程式碼而非插件——它們若不在 bundled 裡，就可以被使用者移除或關閉，`REQ-F-F1-2` 立刻失去保證。" | `PRD.md:280` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E1 |
| `D012` | `market-bridge` | 2026-12-01 | **superseded by `D015`** | (no longer governing) the bundled list reached the market through a separate bundled bridge plugin | let the bridge live inside the check plugin | "讓橋接寄生在校驗插件裡——校驗的唯一職責是判定，讓它也去改市場的呈現會使 `REQ-A-J-2` 的「不引用被檢者」失去界線。" | `PRD.md:281` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E3, E5 |
| `D013` | `manifest-as-the-only-member-list` | 2026-12-01 | accepted | the manifest is the only statement of bundled membership; no decision states a member count | keep writing the total into a decision | "繼續把總數寫進決策——每次新增一個我方插件就要改一條決策，而人數改了兩次之後就沒有人再信那個數字。" | `PRD.md:284` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E3 |
| `D014` | `marketplace-package-pins` | 2026-12-01 | accepted | market is `dshmarket@1.85.1` and TUI is `@deepseek-harness-tui/dsh-tui@0.20.2` | treat `dsh-tui@0.2.19` as the TUI | "把 `dsh-tui@0.2.19` 當成 tui——它的根是純 library，用途是連到已跑著的 `dsh web`，不是可掛載的 bundle。" | `PRD.md:283` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E3 |
| `D015` | `no-market-exclusion` | 2026-12-01 | accepted | the market has no third-party exclusion entry, so we neither touch it nor fake a block; the requirement is restated as what the market really does | submit an upstream exclusion entry, derive our own catalogue, or seed block state | "種入 block 狀態——市場會告訴使用者封鎖了他們從未封鎖的東西，並給出一個能撤銷排除的按鈕。" | `PRD.md:282` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E5 |
| `D016` | `shared-bench` | 2026-12-01 | accepted | one bench owns the scratch directory, the app's start and stop, and plugin-set placement; no flow model builds its own fixture | let each flow build its own fixture and converge later | "讓每個流程自建 fixture，事後再收斂——七份 harness 都寫完之後，收斂的那一輪要同時改七個檔案與七份模型，失敗無法歸屬到單一任務。" | `AMENDMENTS.md:13` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E4 |
| `D017` | `profile-bundle-list` | 2026-12-01 | accepted | a profile is an ordered bundle list, each bundle carrying its own patch; the generated artifact is `profiles/<name>/package.json` | generate `insert:` rows, one member per row | "生成 `insert:` 列的做法永遠表達不了這兩者，而它們正是 `REQ-F-F1-1` 要保證「就位」的成員。" | `AMENDMENTS.md:63` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E3 |
| `D018` | `shell-sync-boundary` | 2026-12-01 | accepted | the shell syncs the installed profile's bundled list from the manifest, then hands over one profile | keep the shell as pure handover | "`--sync` 沒有呼叫者，而 PRD F3 要求「啟動前」刪除" | `AMENDMENTS.md:60` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E8 |
| `D019` | `desktop-profile-name` | 2026-12-01 | accepted | the desktop profile is named `desktop` and selects the web surface; the terminal profile selects no web surface | keep the generated name `uniterra-desktop` | "上游桌面應用寫死 boot `~/.dsh/profiles/desktop`（`apps/desktop/src/paths.ts:19`），而我們生成的是 `uniterra-desktop`——那個 profile 沒有任何呼叫者，桌面應用也看不到我們的 bundled 成員。" | `AMENDMENTS.md:132` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E6 |
| `D020` | `own-bundle-resolution` | 2026-12-01 | accepted | own bundles leave `dependencies` and resolve through the installer's symlinks, rebuilt before every handover | keep own members as `file:` dependencies | "A6 把 own 成員寫成 `file:` 依賴，正好把我們自己的五個（校驗、管理器、CLI、兩個技能）送進那個清單——`REQ-F-F1-2` 在那個表面因此不成立。" | `AMENDMENTS.md:136` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E6 |
| `D021` | `market-removal-non-durable` | 2026-12-01 | accepted | the requirement states three things — our and in-box members have no action, third-party members may be offered removal, removal is not durable — plus a restore invariant before every start | turn the red row green by weakening the model | "這一列**留紅**，因為模型測的是需求，不是現狀。" | `AMENDMENTS.md:176` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E5 |
| `D022` | `disappearance-semantics` | 2026-12-01 | accepted | "disappears before start" means the user's list and loading, not the disk; a follow-up increment removes the package directory too | count the on-disk half as passed | "把「消失」讀成使用者的清單與載入，不讀成磁碟；同時補一個增量把套件目錄一起移除（它是我方 bundled，目錄內容不是使用者的資料）。" | `AMENDMENTS.md:195` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E7 |
| `D023` | `shell-word-mapping` | 2026-12-01 | accepted | `desktop` is the only verb; every other first word goes to the launcher unchanged, and the mapping becomes a requirement | the shell guesses which words belong to the launcher | "殼層若要去猜哪些詞屬於啟動器（`plugin`、`--profile`、`-h`…），就變成第二個啟動器——那正是 `REQ-A-C-2` 禁止的「第三件事」。" | `AMENDMENTS.md:208` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E8 |
| `D024` | `dependency-install-scope` | 2026-12-01 | accepted | the installer runs the host's dependency install once, on the run that creates the profile, and never on an existing one | install on every handover | "因為佈署器每次轉交前都跑，於是「刪掉一個 bundled 成員 → 下一次啟動」變成「被裝回來 → 啟動成功」。" | `AMENDMENTS.md:275` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E7 |
| `D025` | `third-party-dependencies` | 2026-12-01 | accepted | keep the six third-party bundled members in `dependencies` and rewrite `REQ-F-F1-2` to describe the delivered tree (option B, owner's ruling) | option A: strip the six and let the installer place them — the first-install path must be redone, and pnpm may later prune unreferenced packages | "使它描述交付樹真正的行為，而不是斷言一個交付樹不具備的「任何表面都沒有移除」。" | `AMENDMENTS.md:283` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E5 |
| `D026` | `disable-granularity` | 2026-12-01 | accepted | disabling means removing the bundle's name from `dsh.profile.bundles` while keeping it in `dependencies`; row-level `disabled` stays with the profile's patch layer | row-level disable | "`T03` 讀了 host 的兩種表達並選了 bundle 層（名字移出 `dsh.profile.bundles`、留在 `dependencies`），因為產品裡的用戶插件就是 bundle。" | `AMENDMENTS.md:98` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E9 |

No two accepted rows share a subject. `D012` is the one superseded row; `D011` is accepted with its counting clause
replaced.

## Conflicts, and how each was collapsed

Three places in the plan decide the same subject twice. Each kept one row; this section is the trace of what was
overwritten, because the register cannot show it.

**1 · Which surfaces does the no-control rule cover — two or three?** `D003` keeps the three-surface reading.
`D003` and §3's invariant name 管理器、已安裝清單、CLI (`PRD.md:272`, `PRD.md:54`); `REQ-F-F1-2`'s quantifier names
管理器、已安裝清單、市場 (`PRD.md:154`), and `A23`'s Ruling restates that two-surface scope (`AMENDMENTS.md:291`).
Both were written in the same fix round, so date does not order them. The decision is kept because the user's own
answer agrees with it — the CLI cannot remove a bundled plugin (Q12, `notes/qa.md:76`) — and because a requirement
cannot be broader than the decision it derives from, only narrower. The narrower parenthetical is a wording gap in
the requirement, not a reversal of the rule. Nothing records which list was meant.

**2 · Does the shell do one thing or two?** `D018` keeps the two-job reading. §5 still says the shell
"只做一件事——把使用者輸入的第一個詞交給一個 profile" (`PRD.md:130`) and `REQ-F-F5-2`'s From-rule quotes that
sentence (`PRD.md:208`), while `REQ-A-C-2` was amended to "兩件事" (`PRD.md:244`) by `A4-3`
(`AMENDMENTS.md:60`). This one is *resolved by a record*: `A4-3` is a dated amendment that changed the constraint
and `V09` checks the delivered shell, which syncs. §5 was never edited — a reader quoting it gets the pre-`A4-3`
shell. `D018` carries the stale text in its `stale:` note.

**3 · Does the installer install third-party packages?** `D024` keeps the rule "on the creating run only". The
newest *text* on the subject says it does not: `T09`'s contract ("明確不做：不安裝第三方套件", `tasks/T09-installer.md:34`)
and `A23`'s "affected ids" line ("`T09`（不安裝第三方的佈署器；本決定下不變）", `AMENDMENTS.md:293`), the latter added
by the fix round and therefore newer than `A21`/`A22`. The ruling says it does, once, on creation
(`AMENDMENTS.md:265`, `AMENDMENTS.md:277`). The delivered tree settles which sentence describes reality: the
installer hands a created profile's declared third-party dependencies to the host's own install
(`scripts/install-uniterra.mjs:26-27`) and only on the run that created the profile
(`scripts/install-uniterra.mjs:39-42`) — so "不安裝第三方套件" is true only in the sense that the installer
implements no package fetching itself. `A23`'s parenthetical is a stale description, and `D025`'s option-A cost
estimate rests on it (`AMENDMENTS.md:295`), so that estimate is priced against a premise `A21`/`A22` replaced.
Recorded, not repaired: the plan is the evidence and this archive does not rewrite it.

## Decision graph

One node per register row. Two edge kinds only: `superseded by`, and `-->` for "this one enabled the later one".
Edges are drawn only where a record names the predecessor — no supersession is inferred.

```mermaid
flowchart LR
  D001["D001 · official upstream desktop"]
  D002["D002 · no external desktop plugin"]
  D003["D003 · bundled has no control"]
  D004["D004 · disable, never remove"]
  D005["D005 · compatibility by declaration"]
  D006["D006 · a failed check refuses start"]
  D007["D007 · verbs from a profile name"]
  D008["D008 · first round bundles eight"]
  D009["D009 · desktop is macOS only"]
  D010["D010 · our manager owns the split"]
  D011["D011 · check and manager are bundled"]
  D012["D012 · the market bridge is a member<br/>superseded"]
  D013["D013 · manifest is the only member list<br/>replaces the counting clauses"]
  D014["D014 · market and TUI package pins"]
  D015["D015 · we do not touch the market"]
  D016["D016 · one bench for seven flows"]
  D017["D017 · profile is an ordered bundle list"]
  D018["D018 · the shell syncs, then hands over"]
  D019["D019 · desktop profile named desktop"]
  D020["D020 · own bundles resolve by symlink"]
  D021["D021 · market removal is not durable"]
  D022["D022 · disappears means list and load"]
  D023["D023 · desktop is the only verb"]
  D024["D024 · dependencies install on creation"]
  D025["D025 · the six stay in dependencies"]
  D026["D026 · disable is bundle-level"]
  D012 -- "superseded by" --> D015
  D008 --> D011
  D003 --> D010
  D015 --> D021
  D021 --> D025
  D007 --> D018
  D007 --> D023
  classDef dead fill:#f6f8fa,stroke:#8c959f,color:#57606a
  class D012 dead
```

`D012` is shaded because its status is superseded; the shading is decoration, the register row is the claim.

Read the graph as: the eight-member set (`D008`) grew the check and the manager (`D011`); the refusal to fake a
market block (`D015`) is why a removable third-party member could only be answered by restore-and-refuse
(`D021`); that measurement is what the owner priced when keeping the six (`D025`). `D003` removed every surface
that could carry the split, which is why the split needed a surface of our own (`D010`). `D007` created the shell
that later gained a second job (`D018`) and a word mapping (`D023`).

`D013` also replaced `D012`'s counting clause. It is not drawn as a second edge because `D012`'s subject — the
bridge itself — was withdrawn by `D015`, and a "superseded by" edge to `D013` would claim the whole record.

## Era detail

| era | date | one clause | decisions | file |
| --- | --- | --- | --- | --- |
| E1 | 2026-12-01 | the two plugin layers become a product rule | D003 D004 D005 D006 D007 D008 D010 D011 | [`eras/01-two-plugin-layers.md`](eras/01-two-plugin-layers.md) |
| E2 | 2026-12-01 | the desktop is the official upstream app, macOS only | D001 D002 D009 | [`eras/02-desktop-is-upstream.md`](eras/02-desktop-is-upstream.md) |
| E3 | 2026-12-01 | a profile is an ordered bundle list, not generated rows | D012 D013 D014 D017 | [`eras/03-profile-as-bundle-list.md`](eras/03-profile-as-bundle-list.md) |
| E4 | 2026-12-01 | one bench samples every flow model | D016 | [`eras/04-one-bench.md`](eras/04-one-bench.md) |
| E5 | 2026-12-01 | the market excludes nothing; the requirement follows measured behaviour | D015 D021 D025 | [`eras/05-market-excludes-nothing.md`](eras/05-market-excludes-nothing.md) |
| E6 | 2026-12-01 | the two profiles are corrected to what actually boots | D019 D020 | [`eras/06-profiles-corrected.md`](eras/06-profiles-corrected.md) |
| E7 | 2026-12-01 | the install path does its whole job once, and never repairs | D022 D024 | [`eras/07-install-once.md`](eras/07-install-once.md) |
| E8 | 2026-12-01 | the shell's two jobs and the word mapping | D018 D023 | [`eras/08-shell-two-jobs.md`](eras/08-shell-two-jobs.md) |
| E9 | 2026-12-01 | "temporarily disabled" is a bundle-layer state | D026 | [`eras/09-disable-granularity.md`](eras/09-disable-granularity.md) |

The full block for each decision — statement, rejected alternative, quoted reason, source and commit — is in its
era file. `D012` is filed under E3, where its membership was decided.
