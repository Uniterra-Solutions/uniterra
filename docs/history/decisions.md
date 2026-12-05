# Decisions

- **decisions**: 84
- **eras**: 15
- **register**: `D001`–`D071`; `D001`–`D026` dated 2026-12-01, `D027`–`D047` dated 2026-12-02, `D048`–`D060`
  dated 2026-12-03, `D061`–`D070` dated 2026-12-04 and `D071` dated 2026-12-05, and `D072`–`D084` dated
  2026-12-05
- **source plans**: six — five `.plan/` directories, one per archive round, and one plan that was never committed
  to this repository —
  `.plan/01-12-2026/bundled-vs-user-installed-plugins` (deleted; resolves at `869b58ac`),
  `.plan/02-12-2026/isolated-dependency-environment` (deleted; `d1f60347`),
  `.plan/02-12-2026/app-icon-plugin` (deleted; `8981edd9`),
  `.plan/03-12-2026/gateway-split` (deleted; resolves at `6a7975b4`),
  `.plan/04-12-2026/uniterra-desktop-app` (deleted; resolves at `2580ae01`), and
  `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` — never committed to this repository; it lives in
  the workspace that produced it and is not recoverable from git
- **id convention**: `D001`–`D015` mirror the first plan's own labels in `PRD.md` §7 (`D1`–`D15`), so that plan's
  internal cross-references still read correctly here; `D016`–`D026` continue from its `AMENDMENTS.md`;
  `D027`–`D034` mirror the environment plan's `PRD.md` §7 (`D1`–`D8`), `D035`–`D036` come from its
  `AMENDMENTS.md` (A1–A2), and `D037` from A3; `D038`–`D047` mirror the app-icon plan's `PRD.md` §7
  (`D1`–`D10`); `D048`–`D057` mirror the gateway plan's `PRD.md` §7 (`D1`–`D10`) and `D058`–`D060` are the
  three defaulted decisions of its §10 that §7 did not already state; `D061`–`D070` mirror the
  desktop-application plan's `PRD.md` §7 (`D1`–`D10`), and `D071` is the owner's repair criterion, stated
  after the verification (`VERIFY.md:310-311`); `D072`–`D084` mirror the space-awareness PRD's own §7 labels
  (`D1`–`D13`), which were numbered independently of this register and are remapped here in order. Ids are
  never renumbered.

`evidence` is `<file>:<line>` **inside** the plan named in the row's `source`. None of the five `.plan/`
directories is on disk; each row's `commit` is the commit that still holds every line quoted here, so
`git show <commit>:<source>/<file>` resolves the evidence. One commit serves a whole plan.

The sixth plan is the exception and it is a **coverage gap, not a resolution**: the space-awareness PRD was
never committed, so `D072`–`D084` cite a `source` that no commit can produce. Their `commit` column names the
delivery commit where the behaviour the decision describes can be read, not the document that states it. A
reader who wants the reasoning has the era file's quotations and nothing upstream of them.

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
| `D023` | `shell-word-mapping` | 2026-12-01 | **superseded by `D056`** | (no longer governing) `desktop` was the only verb and every other first word went to the launcher unchanged | the shell guesses which words belong to the launcher | "殼層若要去猜哪些詞屬於啟動器（`plugin`、`--profile`、`-h`…），就變成第二個啟動器——那正是 `REQ-A-C-2` 禁止的「第三件事」。" | `AMENDMENTS.md:208` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E8 |
| `D024` | `dependency-install-scope` | 2026-12-01 | accepted | the installer runs the host's dependency install once, on the run that creates the profile, and never on an existing one | install on every handover | "因為佈署器每次轉交前都跑，於是「刪掉一個 bundled 成員 → 下一次啟動」變成「被裝回來 → 啟動成功」。" | `AMENDMENTS.md:275` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E7 |
| `D025` | `third-party-dependencies` | 2026-12-01 | accepted | keep the six third-party bundled members in `dependencies` and rewrite `REQ-F-F1-2` to describe the delivered tree (option B, owner's ruling) | option A: strip the six and let the installer place them — the first-install path must be redone, and pnpm may later prune unreferenced packages | "使它描述交付樹真正的行為，而不是斷言一個交付樹不具備的「任何表面都沒有移除」。" | `AMENDMENTS.md:283` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E5 |
| `D026` | `disable-granularity` | 2026-12-01 | accepted | disabling means removing the bundle's name from `dsh.profile.bundles` while keeping it in `dependencies`; row-level `disabled` stays with the profile's patch layer | row-level disable | "`T03` 讀了 host 的兩種表達並選了 bundle 層（名字移出 `dsh.profile.bundles`、留在 `dependencies`），因為產品裡的用戶插件就是 bundle。" | `AMENDMENTS.md:98` | `.plan/01-12-2026/bundled-vs-user-installed-plugins` | `869b58ac` | E9 |
| `D027` | `node-version-pin` | 2026-12-02 | accepted | the environment's Node is the repository's build pin, one version for every platform | the newest stable release | "the version the repository already pins for builds, one version for every platform we ship." | `PRD.md:164` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D028` | `environment-in-home` | 2026-12-02 | accepted | the environment lives only inside the product home | a shared cache beside the user's other tools | "inside the product home, so it is removed with the home and read by nothing else." | `PRD.md:165` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D029` | `environment-delivery` | 2026-12-02 | accepted | the environment is fetched at the start that needs it | shipping it inside the repository or the npm package | "fetched at the start that needs it." | `PRD.md:166` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D030` | `provisioning-start-kernel` | 2026-12-02 | accepted | the provisioning start's kernel runs on the machine's Node; every later start on the environment's | the shell fetches a runtime before the handover | "runs on the machine's node, because the environment does not exist yet." | `PRD.md:167` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D031` | `package-manager-provisioned` | 2026-12-02 | accepted | the environment ships its own pnpm, pinned with the Node runtime | the machine's package manager | "the environment's own, pinned with the Node runtime." | `PRD.md:168` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D032` | `broken-environment-refused` | 2026-12-02 | accepted | a broken environment is refused by name, never repaired in place, and the start does not run | re-provisioning it silently | "「不可以」" — the owner, asked whether the app may still open after a failed provisioning | `notes/qa.md:48` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D033` | `environment-load-position` | 2026-12-02 | accepted | the environment bundle loads third, after base and startup check | loading it literally first, or relaxing the check's position | "「算。但會提示是缺了什麼。」" — the owner, asked whether third position counts as "最前面" | `notes/qa.md:54` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D034` | `machine-path-behind` | 2026-12-02 | accepted | the machine's directories stay on PATH behind the environment's | a fully hermetic path | "hiding them would turn F3's named failure into an unnamed one." | `PRD.md:171` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D035` | `layout-literal-check` | 2026-12-02 | accepted · "exactly one" read as one guarded block by the gate | a masked-code check pins the seam and each repeated home-layout literal on its own side | grepping the source for the word | "a check that greps the file for the word would pass on prose." | `AMENDMENTS.md:9` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D036` | `install-entry-check` | 2026-12-02 | accepted | the install step names the entry directory and refuses `environment-broken` before any plan | judging only the record and the recorded node binary | "a start carrying a record that claims configured-ness ran its kernel on the machine's node" | `AMENDMENTS.md:28-29` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E10 |
| `D037` | `provisioning-on-first-need` | 2026-12-02 | accepted | `ready` is lazy; provisioning starts on first need or at `appReady`, never at mount of a refused start | starting provisioning as a promise at mount | "the same start spent a 56 MB download" | `AMENDMENTS.md:42-44` | `.plan/02-12-2026/isolated-dependency-environment` | `d1f60347` | E11 |
| `D038` | `app-icon-bundle` | 2026-12-02 | accepted | the mark and its staging are a new own bundle at manifest order 27 in both profiles | keeping the icon as a constant in the verb or the shell | "the manifest is the single authority for membership and order" | `PRD.md:117` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D039` | `app-icon-staging-seam` | 2026-12-02 | accepted | the staging patches the installed Electron template and removes a stale development bundle | patching the generated development bundle in place | "a bundle we remove is recreated, signed and registered by upstream's own code." | `PRD.md:118` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D040` | `app-icon-file-name` | 2026-12-02 | accepted | the template keeps the file name `electron.icns`; only its bytes change | renaming the icon file | "changing the name would change the `Info.plist` and make the launcher recreate the bundle on every run." | `PRD.md:119` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D041` | `app-icon-idempotence` | 2026-12-02 | accepted | staging compares the icon by content hash and writes nothing when the bytes match | copying the icon on every run | "must not pay a copy or a signature." | `PRD.md:120` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D042` | `app-icon-refusal` | 2026-12-02 | accepted | failures are `app-icon-unavailable`, naming step and path, and the launch happens anyway | blocking the launch, or silently using the default | "「開並顯示報錯。」" — the owner, asked what should happen when the icon cannot be placed | `notes/qa.md:18` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D043` | `app-icon-missing-bundle` | 2026-12-02 | accepted | a profile without the bundle produces the same named line, not silence | silence when no bundle supplies the icon | "A missing plugin is visible in the terminal rather than being presented as the product's own icon." | `PRD.md:122` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D044` | `app-icon-artwork` | 2026-12-02 | accepted | the white background stays; the artwork's outer box is 3/4 of the canvas, 1/8 white per side | the raw image edge to edge, or a tight crop without the white border | "「保留白邊。你可以cut一點，讓中間圖大概佔圖片的3/4」" — the owner, on the artwork | `notes/qa.md:24` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D045` | `app-icon-fixed-asset` | 2026-12-02 | accepted | the icon is a fixed asset of the bundle, not fetched and not user-configurable | fetching it or making it a user preference | "The product's own mark is not a user preference; a fetch would import a network dependency into a launch." | `PRD.md:124` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D046` | `app-icon-platform` | 2026-12-02 | accepted | the staging is macOS-only and refuses by name elsewhere | supporting Windows and Linux development icons | "The development application bundle exists only on macOS" | `PRD.md:125` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D047` | `app-icon-scope` | 2026-12-02 | accepted · the packaged-application clause re-decided by `D070` | the packaged app, About panel, in-app brand, favicon and display name stay out of this change | bringing those surfaces into the change | "Each is a different surface with a different owner" | `PRD.md:126` | `.plan/02-12-2026/app-icon-plugin` | `8981edd9` | E12 |
| `D048` | `gateway-implementation` | 2026-12-03 | accepted | the gateway is a new own bundle, `uniterra-gateway`, mounted by a manifest-declared `gateway` profile; the vendored tree gains no app | writing the gateway as a new vendored app | "每次升 dsh 都要重放，且違反 `REQ-A-C-1`。" | `PRD.md:233` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D049` | `desktop-seam` | 2026-12-03 | accepted | the one vendored change is a seam in `apps/desktop/src/main.ts`: a supplied gateway record selects `DesktopRemoteHost` instead of `DesktopHostProcess` | a host shim of our own replacing the built artefact | "長期要追蹤 upstream IPC 契約，且更難審查。" | `PRD.md:234` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D050` | `tui-embedded` | 2026-12-03 | accepted | the TUI keeps its embedded launch, gains no remote mode, and a bare `uniterra` does not start a gateway | changing the upstream TUI in the same round | "TUI 不是本樹的程式，改動無法由本樹的測試守住。" | `PRD.md:235` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D051` | `daemon-ownership` | 2026-12-03 | accepted | a user-level background gateway whose pid and record the CLI owns; launchd is an optional `install --service` registration | always running under launchd | "把系統服務變成必要條件。" | `PRD.md:236` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D052` | `stop-authority` | 2026-12-03 | accepted · the no-gateway arm replaced by `D066` | only the CLI stops the gateway; closing the window detaches. A running gateway is attached to by default, no gateway keeps the embedded mode, and `--start` starts one first | the desktop always starting a gateway, or stopping it on quit | "一個唯讀的「開視窗」動作會在背後 provision 一個後端" | `PRD.md:237` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D053` | `control-token` | 2026-12-03 | accepted | a fresh control secret per start, stored only in the owner-only record and used only on the control surface | a fixed token, or writing it into the log | "本機的其他程序可以重放。" | `PRD.md:238` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D054` | `update-scope` | 2026-12-03 | accepted | `update` syncs the home's bundled list and own links, stopping or asking before restarting a gateway; it never pulls or reinstalls the delivery tree | letting `update` also run `git pull` or reinstall npm packages | "把交付與執行中的程式綁在一起，失敗不可逆。" | `PRD.md:239` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D055` | `test-boundary` | 2026-12-03 | accepted | F1–F5, F7, the installer and the gates run in the Linux container; F6's Electron build, the icon and launchd stay on macOS | putting everything in the container | "Linux 容器無法驗證 macOS Electron 行為。" | `PRD.md:240` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D056` | `command-surface` | 2026-12-03 | accepted | fifteen verbs are dispatched by the CLI and every other word goes to the launcher unchanged | only `start`/`stop` | "使用者仍要記住安裝與更新。" | `PRD.md:241` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D057` | `help-owner` | 2026-12-03 | accepted | the CLI prints the command list, usage and exit codes itself, without preparing a home or starting a process | forwarding help to dsh | "使用者看到的是啟動器的旗標，不是產品的生命週期。" | `PRD.md:242` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D058` | `uninstall-scope` | 2026-12-03 | accepted (defaulted) | uninstall removes the registration and completions; the home stays unless the user confirms its deletion, and a running gateway is refused first | deleting the sessions with the installation | "連 sessions 一起刪，對使用者不可逆。" | `PRD.md:273` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D059` | `doctor-read-only` | 2026-12-03 | accepted (defaulted) | `doctor` reports the registration, home, gateway state and toolchain and repairs nothing | letting diagnosis also repair | "順便修復，會讓診斷與變更混在一起。" | `PRD.md:274` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D060` | `gateway-member-list` | 2026-12-03 | accepted (defaulted) | the gateway profile declares its own member list instead of sharing the desktop profile's | sharing one list | "desktop 的 Electron 專屬成員不該進 gateway。" | `PRD.md:275` | `.plan/03-12-2026/gateway-split` | `6a7975b4` | E13 |
| `D061` | `published-application` | 2026-12-04 | accepted | the first desktop start packages the application from this delivery, installs it into the owner's Applications folder under the product's identity, registers it and opens it; later starts only open it | keeping the development launcher | "the owner asked for an application that opens without the terminal; cost: a first run measured in minutes, not seconds." | `PRD.md:191` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D062` | `application-identity` | 2026-12-04 | accepted | name `uniterra`, identifier `com.uniterra.desktop`, the product's mark and its own user-data directory; browser data starts fresh | reusing the Harness identifier | "it collides with the installed Harness application (observed: opening the un-branded build raised that application)" | `PRD.md:192` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D063` | `url-schemes` | 2026-12-04 | accepted (defaulted) | `dsh` and `uniterra` are both registered, so the sign-in completion link and the deep-link handler still raise the window | `uniterra` only | "the sign-in completion link and the application's own deep-link handler are dsh://open (observed in the source), so the window would not come forward" | `PRD.md:193` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D064` | `packaged-devtools` | 2026-12-04 | accepted | the published application has no tools window, debugging port, menu item or shortcut; an unpackaged launch keeps them | merely not opening the tools at launch | "the owner chose the strict reading" | `PRD.md:194` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D065` | `backend-lifetime` | 2026-12-04 | accepted | closing the window leaves the backend running; status and stop describe the backend the window used | stopping it with the window | "the status and stop commands would then describe a different backend from the one the window used" | `PRD.md:195` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D066` | `application-ensures-backend` | 2026-12-04 | accepted | a launch with no gateway record ensures one under the same record and start-lock contract as the CLI; it attaches when the record answers | a silent embedded backend | "the owner wants the gateway, and an invisible second backend would make status lie" | `PRD.md:196` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D067` | `update-ownership` | 2026-12-04 | accepted | the application checks no upstream channel and carries no app-side update feed; the product's CLI updates it | enabling the shell's own updater | "two update owners would race on the same application" | `PRD.md:197` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D068` | `lifecycle-refusals` | 2026-12-04 | accepted | `update` refuses while the application is open; `uninstall` refuses while the application or the backend runs | quitting the application on the owner's behalf | "a silent quit can lose unsaved work" | `PRD.md:198` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D069` | `publish-triggers` | 2026-12-04 | accepted | the first `uniterra desktop` publishes and installs; `uniterra install --app` does the same without opening | an explicit command only | "the owner asked for the first start to leave an application behind" | `PRD.md:199` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D070` | `brand-scope` | 2026-12-04 | accepted | the packaged application, the About panel and the display name enter scope; the favicon and the web marks stay out (`N3`) | leaving them out again | "the owner's request is exactly those surfaces" | `PRD.md:200` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D071` | `repair-scope` | 2026-12-05 | accepted | a finding is repaired when it harms an installed user's environment or the installation experience; four did (`D-8`, `D-6`, `D-4`, `D-3`) and carry regression tests, the rest is recorded | repairing only the numbered requirements | "A finding that affects an installed user's environment or the installation experience is repaired; the rest is recorded." | `VERIFY.md:310-311` | `.plan/04-12-2026/uniterra-desktop-app` | `2580ae01` | E14 |
| `D072` | `application-is-not-reclaimable` | 2026-12-05 | accepted | the application itself is always listed as in use and no space surface offers to delete it | listing it among the reclaimable items | "它是使用者每天的入口，刪它就是另一種卸載，而卸載有自己的流程與確認。" | `PRD.md:476` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D073` | `persistent-measurement-record` | 2026-12-05 | accepted | one persistent record is written at the moment of measurement; presenting surfaces read it and never walk the disk | walking the disk at read time | "由讀取端拼湊的總量無法保證 I1 的恆等式。" | `PRD.md:477` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D074` | `reclaimable-two-classes` | 2026-12-05 | accepted | rebuildable artefacts and the download cache are listed and confirmed separately, and the default reclaim takes only the former | one button that takes the whole 3.2 GB at once | "離線時它意味著數分鐘重建＋一 GB 重新下載（K1）。" | `PRD.md:478` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D075` | `reclaim-trigger` | 2026-12-05 | accepted | a tidy runs when an update has completed and the new version has started once; a person may run one on demand | the approved v0.2 clause M3, remove on the next successful start | "那會把最脆弱的時刻（開機）綁上最不可逆的操作（刪 6 GB）。" | `PRD.md:479` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D076` | `delete-mechanism` | 2026-12-05 | accepted | every removal renames the target to a recognisable trash name first, checks it against the record, and reuses the purging uninstall's path guard | deleting in place | "中途中斷會留下「看起來完整」的樹被誤認為安裝。" | `PRD.md:480` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D077` | `retention-rule` | 2026-12-05 | accepted | exactly two trees are kept — the running version and one rollback point — and a person may raise the number | ordering purely by version number | "使用者可以刻意回退，版本號不是時間。" | `PRD.md:481` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D078` | `suppression-state-location` | 2026-12-05 | accepted | the dismissal lives in a file the product owns, apart from the gateway's authenticated state, with the footprint recorded beside it | writing into the existing gateway state file | "欄位是嚴格白名單、每次後端起停都整份重寫、且含認證 token（K3）。" | `PRD.md:482` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D079` | `banner-threshold` | 2026-12-05 | accepted | the banner crosses on (footprint ≥ 8 GB and reclaimable ≥ 2 GB) or (disk free < 15% and reclaimable ≥ 2 GB) | an absolute threshold alone | "2 TB 機器的使用者被 9 GB 反覆打擾，而只剩 3 GB 的機器反而不提醒。" | `PRD.md:483` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `51122391` | E15 |
| `D080` | `multiple-homes` | 2026-12-05 | accepted | the overview reports this home and states plainly that other homes are not counted | rendering N other installations exist | "沒有可靠方式算出 N；一個猜的數字比不顯示更糟。" | `PRD.md:484` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D081` | `purge-confirmation` | 2026-12-05 | accepted | a purging uninstall requires a typed confirmation word; a non-interactive run must carry an explicit flag | pressing Enter alone | "這是一次不可逆的十倍 GB 級刪除，與一般的「確定嗎」不同級。" | `PRD.md:485` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D082` | `service-count-source` | 2026-12-05 | accepted | each live backend leaves its own trace while alive | recording starts at the starting side | "那只答得出「起過幾次」，答不出「現在幾個在跑」，而後者正是這個問題的全部意義。" | `PRD.md:486` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D083` | `rollback-object` | 2026-12-05 | accepted | within the reclaim rules the rollback point is the old application; keeping it and switching back is deferred to N7 | keeping the old tree as the rollback point | "應用程式本體才是使用者真正需要回退的東西，留一棵 5.8 GB 的樹換來的回滚能力接近零（K5）。" | `PRD.md:487` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `2da658db` | E15 |
| `D084` | `plain-language-scope` | 2026-12-05 | accepted | the foreign-application refusal keeps its original wording; the approved rewrite scope grew to five when gateway-running was granted | rewriting it with the rest | "它不在董事長批准的 PRD §5.1 正文裡，是在開 #62 時擴充進去的。" | `PRD.md:491` | `proposals/uniterra/2026-12-05_空間自覺PRD_目標與設計.md` | `51122391` | E15 |

No two accepted rows share a subject. `D012` and `D023` are the superseded rows; `D011`, `D047` and `D052` are
accepted with one clause replaced (`D013`, `D070`, `D066`). `D035` and `D037` are accepted with a collapsed older claim (an unnumbered contract or
design sentence) recorded in their `conflict:` field — they are not superseded rows, and no second row stands for
the older claim.

## Conflicts, and how each was collapsed

Five places across the first four plans decide the same subject twice. Each kept one row; this section is the trace of
what was overwritten, because the register cannot show it. The first three were collapsed when the 2026-12-01 plan
was archived, 4 and 5 when the environment plan was archived; the gateway plan added no sixth place — its only
replacement (`D023` by `D056`) is stated in both rows. The desktop-application plan adds none either: its two
clause replacements, `D047`'s packaged-application clause by `D070` and `D052`'s no-gateway arm by `D066`, are
stated in both rows of each pair.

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

**4 · When does provisioning start — at mount or at first need?** `D037` keeps the first-need reading.
`tasks/T01-environment-bundle.md:54` said the plugin should "provide the service synchronously, start provisioning
as a promise" at mount; `AMENDMENTS.md:39-53` (A3, dated 2026-12-02) measured that the eager start spent a 56 MB
download on starts that refused later, kept printing runtime lines after the refusal, and made the bench's last
diagnostic line a runtime line rather than the refusal — and made `ready` a lazy getter. A3 records the
supersession itself ("this supersedes that sentence", `AMENDMENTS.md:51-52`), so the newest claim is `D037`. The
older claim is an unnumbered design sentence, so no register row collapses; it is cited inside `D037`.

**5 · Which files may repeat a home-layout literal?** `D035` keeps the amendment's reading.
`TASKS.md:32-33` said "No other file names a version or repeats a layout path, except the shell's `runtime/bin`
prefix"; A1 (`AMENDMENTS.md:12-19`) allows the install step's `runtime/record.json` literal — because the install
step is spawned before any bundle is loaded — on condition each copy is checkable, and that is what the delivered
gate does. The dated amendment is the newest text; the older contract sentence has no `D` id, so no row collapses.
Separately, `D035`'s "exactly one" is read by the delivered gate as one guarded block (the `-x` test and the PATH
entry it guards); that reading has no amendment behind it and is reported as a note in `D035`, not collapsed here.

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
  D023["D023 · desktop is the only verb<br/>superseded"]
  D024["D024 · dependencies install on creation"]
  D025["D025 · the six stay in dependencies"]
  D026["D026 · disable is bundle-level"]
  D027["D027 · Node is the build pin"]
  D028["D028 · environment lives in home"]
  D029["D029 · fetched at the start"]
  D030["D030 · provisioning start uses machine node"]
  D031["D031 · ships its own pnpm"]
  D032["D032 · broken is refused, not repaired"]
  D033["D033 · loads third"]
  D034["D034 · machine PATH stays behind"]
  D035["D035 · masked-code check pins the seam<br/>replaces an unnumbered contract line"]
  D036["D036 · install judges the path entry"]
  D037["D037 · provisioned on first need<br/>replaces an unnumbered design line"]
  D038["D038 · icon is a bundle at order 27"]
  D039["D039 · patch the template, not the bundle"]
  D040["D040 · keep the electron.icns name"]
  D041["D041 · idempotent by content hash"]
  D042["D042 · a named failure never blocks"]
  D043["D043 · a missing bundle is named"]
  D044["D044 · white border, three quarters"]
  D045["D045 · fixed asset, never fetched"]
  D046["D046 · staging is macOS only"]
  D047["D047 · other icon surfaces stay out"]
  D048["D048 · gateway is a profile and our bundle"]
  D049["D049 · one seam in Electron main"]
  D050["D050 · the TUI stays embedded"]
  D051["D051 · a user-level daemon"]
  D052["D052 · only the CLI stops it"]
  D053["D053 · a per-start control token"]
  D054["D054 · update syncs the home"]
  D055["D055 · Linux container, macOS F6"]
  D056["D056 · fifteen verbs<br/>replaces the shell's word mapping"]
  D057["D057 · help belongs to the CLI"]
  D058["D058 · uninstall keeps the home"]
  D059["D059 · doctor only diagnoses"]
  D060["D060 · the gateway has its own list"]
  D061["D061 · the first start leaves an installed app"]
  D062["D062 · identity is the product's"]
  D063["D063 · both URL schemes are registered"]
  D064["D064 · no developer tooling when packaged"]
  D065["D065 · the backend outlives the window"]
  D066["D066 · the application may ensure the backend"]
  D067["D067 · the product is the only updater"]
  D068["D068 · no lifecycle step under a live app"]
  D069["D069 · the first start publishes, and so does a command"]
  D070["D070 · the packaged app and its name enter scope<br/>replaces a clause of D047"]
  D071["D071 · repair what a user meets, record the rest"]
  D012 -- "superseded by" --> D015
  D023 -- "superseded by" --> D056
  D008 --> D011
  D003 --> D010
  D015 --> D021
  D021 --> D025
  D007 --> D018
  D007 --> D023
  D013 --> D038
  D013 --> D048
  D029 --> D037
  D033 --> D037
  D039 --> D040
  D042 --> D043
  D047 -- "superseded by (a clause)" --> D070
  D052 -- "superseded by (a clause)" --> D066
  classDef dead fill:#f6f8fa,stroke:#8c959f,color:#57606a
  class D012,D023 dead
```

`D012` and `D023` are shaded because their status is superseded; the shading is decoration, the register row is
the claim. `D047` and `D052` are not shaded: one clause of each is replaced, and each row keeps its other
claims.

Read the graph as: the eight-member set (`D008`) grew the check and the manager (`D011`); the refusal to fake a
market block (`D015`) is why a removable third-party member could only be answered by restore-and-refuse
(`D021`); that measurement is what the owner priced when keeping the six (`D025`). `D003` removed every surface
that could carry the split, which is why the split needed a surface of our own (`D010`). `D007` created the shell
that later gained a second job (`D018`) and a word mapping (`D023`).

`D013` also replaced `D012`'s counting clause. It is not drawn as a second edge because `D012`'s subject — the
bridge itself — was withdrawn by `D015`, and a "superseded by" edge to `D013` would claim the whole record.

The 2026-12-02 round: the delivery rule "fetched at the start that needs it" (`D029`) is the sentence `D037` read
as "first need", and the environment's third position (`D033`) is why an eager mount could provision for a start
that then refused — so both point at `D037`. The manifest's authority over membership (`D013`) is why the icon
became a member at an order (`D038`) rather than a constant in the verb. Letting the launcher recreate the bundle
(`D039`) is why the file must keep the name `electron.icns` (`D040`). The named refusal (`D042`) is why a profile
without the bundle is named too (`D043`). `D035` and `D037` each carry a collapsed older claim (an unnumbered
plan sentence) in the register, not a superseded row — so each has one node, and there is no second node for the
claim it replaced.

The 2026-12-03 round: the manifest's authority over membership (`D013`) is why the gateway entered as a member of
a declared profile (`D048`) rather than as a new app, and the shell's word mapping (`D023`) could not survive a
fifteen-verb surface, so `D056` replaced it.

The 2026-12-04 round: `D061`–`D071` predate the register they now live in — the plan could not name an earlier
`D` id — so no `-->` edge is drawn from an older row; the two supersession edges are the ones each record states
itself. `D047`'s scope sentence and `D052`'s no-gateway arm are the only earlier claims the round replaces, and
both replacements kept the rest of the row: what came in scope was the packaged application, the About panel and
the display name (`D070`), not the favicon or the web marks; what changed was a cold open ensuring a gateway
(`D066`), not the CLI's sole authority to stop one (`D052`, `D065`). The one vendored seam (`D049`) is only as safe as the audit that
records it (`REQ-A-C-5`), and `D052` applies the prior rule "a frontend does not stop a backend it did not start"
to the window. `D058`–`D060` are the plan's defaulted rulings, none of which `D001`–`D057` already stated.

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
| E10 | 2026-12-02 | the product provisions the runtime it runs on | D027 D028 D029 D030 D031 D032 D033 D034 D035 D036 | [`eras/10-the-environment-is-ours.md`](eras/10-the-environment-is-ours.md) |
| E11 | 2026-12-02 | provisioning moves from mount to first need | D037 | [`eras/11-provisioning-on-first-need.md`](eras/11-provisioning-on-first-need.md) |
| E12 | 2026-12-02 | the product's mark rides a bundled plugin | D038 D039 D040 D041 D042 D043 D044 D045 D046 D047 | [`eras/12-the-mark-rides-the-bundle.md`](eras/12-the-mark-rides-the-bundle.md) |
| E13 | 2026-12-03 | the backend is a gateway the CLI owns | D048 D049 D050 D051 D052 D053 D054 D055 D056 D057 D058 D059 D060 | [`eras/13-the-backend-is-a-gateway.md`](eras/13-the-backend-is-a-gateway.md) |
| E14 | 2026-12-04 | the product is an installed application | D061 D062 D063 D064 D065 D066 D067 D068 D069 D070 D071 | [`eras/14-the-product-is-an-application.md`](eras/14-the-product-is-an-application.md) |

The full block for each decision — statement, rejected alternative, quoted reason, source and commit — is in its
era file. `D012` is filed under E3, where its membership was decided; `D027`–`D036` under E10, `D037` under E11,
`D038`–`D047` under E12, `D048`–`D060` under E13, `D061`–`D071` under E14, and `D072`–`D084` under E15.
`D023` is filed under E8, where the shell's word mapping was decided, and is marked superseded by `D056`
from E13.
