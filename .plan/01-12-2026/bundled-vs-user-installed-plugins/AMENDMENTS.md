# AMENDMENTS — uniterra-v1-plugin-layers

A dated amendment is a change to the plan made after the PRD was written. Each entry: what was missing,
the evidence, the ruling, and every id it touches. The PRD keeps its own text and is edited only to stay
consistent with a ruling recorded here.

## A1 · 2026-12-01 · 共用測試台沒有需求承載

- **Gap**：PRD 有七個流程要建模（F1–F7），沒有一條需求涵蓋它們共用的觀測設施。
- **Evidence**：七個流程都要「把一份插件集合放到一台機器上、啟一次應用、看它有沒有起來、看畫面怎麼呈現」。若每個流程各自搭建，同一份「已安裝插件集合」會被寫成七種樣子，而 `REQ-A-C-3` 的掃描在事後才發現時，重寫成本已沉沒。
- **Ruling**：新增 `REQ-A-C-3`（已寫入 PRD §6.2），以一個 construction 任務建立測試台（`T07`）、一個 C 任務建立它的檢查（`V10`）。七個 A 類流程任務的 harness 一律經由測試台取樣。
- **Affected ids**：`REQ-A-C-3`（新增）；`T07`（新增）；`V10`（新增）；`V01`–`V07`（其 harness 的 fixture 來源改為測試台）。
- **Rejected alternative**：讓每個流程自建 fixture，事後再收斂——七份 harness 都寫完之後，收斂的那一輪要同時改七個檔案與七份模型，失敗無法歸屬到單一任務。

## A2 · 2026-12-01 · 交付前稽核的 13 項發現，全部採納

三位稽核者（A1／A2／A3）按 seam 分組，唯讀讀完 17 個任務；13 項發現逐項回原檔核對後全部成立，沒有一項被駁回。以下按被修的最小 id 記。

| # | id | 問題 | 處置 |
| --- | --- | --- | --- |
| A2-1 | `T07` | 共用測試台記為 construction，但 construction 只服務 `REQ-F`，而它服務 `REQ-A-C-3`；`task-splitting.md` 另有一條：兩個驗證任務共用的 harness／fixture loader 本身是 verification | T07 改類為 verification，DAG、register、trace 同步 |
| A2-2 | `T07` | 取樣契約只有兩個固定變體，`V03`（更新 × 集合變動）與 `V07`（處置後回讀）取不到自己要的格 | 改成單格描述：集合、可選的集合推進、可選的使用者動作；輸出加上停用標示與彈窗 |
| A2-3 | `T07` | 輸入含「哪些被停用」，而停用狀態的唯一寫者是 `T03`，T07 卻不依賴它 | 從輸入拿掉「被停用」——停用由真正啟動產生、由管理器呈現後回讀，測試台不寫狀態 |
| A2-4 | `V04` | 只經「破壞變體」取樣，成功那幾列沒有取樣路徑 | 兩個變體都取 |
| A2-5 | `V10` | 任務檔的 Depends on 只有 `G2`，DAG 已含 `V01`–`V07` | 任務檔補齊 |
| A2-6 | `V08` | 漏了帳本的「第二讀」：`rsync` 排除了 `AGENTS.md`，30 個上游 `AGENTS.md` 要靠 `git diff --stat` 另讀 | 檢查與步驟都補上第二讀 |
| A2-7 | `T02` | 市場橋接是獨立插件卻不在清單裡；清單是唯一讓插件進 profile 的地方 | 清單納入橋接，並新增 `D12` |
| A2-8 | `T02` | 生成器沒有呼叫點，誰在建置時跑它沒有寫 | `scripts/build-vendored-dsh.mjs` 歸 T02 並在尾端呼叫生成器；報告寫明命令 |
| A2-9 | `T02` | 清單格式沒有載入序，而 `REQ-A-J-2` 要求校驗排最前 | 格式加載入序，生成器照它輸出 |
| A2-10 | `V02` | 清單載入失敗那一列沒有具名期望類別 | 補 `市場載入失敗` |
| A2-11 | `V02` | Covers 宣稱涵蓋更新，但 F2 沒有更新步驟（更新是 V03 的） | 從 Covers 拿掉 |
| A2-12 | `T05` | CLI 行為插件沒進清單，`uniterra` profile 不會掛載它，`desktop` 收不到 | 清單納入 CLI 行為插件，掛在 `uniterra` profile |
| A2-13 | `T01` | `pnpm-lock.yaml` 沒有寫者，而四個任務各自加入工作區成員會改寫它 | 鎖檔歸 T01；其他任務不得跑根安裝；T01 在第三波後由調度者冪等重跑一次（記在 §7 的耦合例外） |

**連帶的 PRD 變更**：`D12`（市場橋接是 bundled）、`D13`（bundled 成員以清單為準，本文不再用數字表述；取代 D11、D12 的計數條款）。兩者都是這次稽核暴露出來的：把「共幾個」寫進決策，每加一個我方插件就要改一條決策，而這是最容易失準的那種句子。

**未採納的建議**：無。A2-3 提出的修法有兩個（加依賴，或拿掉輸入欄位），我選了後者——加依賴會讓 T07 排在 T04 之後，把整個 DAG 加深兩層，而停用狀態本來就應該是「啟動的產物」而不是「測試台捏造的前提」。

## A3 · 2026-12-01 · 重審的 2 項發現，全部採納

第一輪的 13 項修正之後，7 個被改動的任務交回一次更小的重審。重審只檢查「修正有沒有真的把缺陷拿掉、有沒有製造新的」，其餘十個未改動的任務不重審。

| # | id | 問題 | 處置 |
| --- | --- | --- | --- |
| A3-1 | `T01` | owned set 與步驟已含 `pnpm-lock.yaml`，但 `Boundaries` 仍寫「只寫 `bin/uniterra` 與 root `package.json`」——執行者照那句話會不敢碰鎖檔，A2-13 等於被自己檔案的邊界句撤銷 | 邊界句補上鎖檔 |
| A3-2 | `T02` | owned set 已是五個路徑（含 `scripts/build-vendored-dsh.mjs`），`Boundaries` 仍寫「the four owned paths」 | 改為五 |

兩項都是「修正與它自己所在檔案的邊界句不一致」，這是同一個失效模式：修正寫在 owned set 與步驟裡，而邊界句是另一處對同一事實的複述。因此修完之後我對全部 17 個任務做了一次機械掃描（抽出每個檔案的邊界句，與 owned set 對照），沒有再發現第三處。

重審對其餘五項（Q2–Q5）判為乾淨：`T07` 讀起來確實是 harness 任務、沒有任何兩個任務共寫一個路徑、這七個任務的 register 依賴與 DAG 邊雙向相等、每一項仍有具名的紅。

## A4 · 2026-12-01 · `pdd-implement` 停在第 1 波之後：契約改為 bundle 清單模型，並補三個缺口

`T02` 第一版驗收並合併（`3d5bf8e0`）之後，執行者發現清單模型載不了兩個成員，加上三個任務缺口。使用者授權按建議直接修契約（「按照你的建議即可，唯一目標就是實現 prd」），因此由主代理以修正案處理，不重跑 `pdd-decompose` 的全流程。

| # | 對象 | 修正 | 依據 |
| --- | --- | --- | --- |
| A4-1 | PRD §5、`T02` | profile 的組成單位改為**有序 bundle 清單**（`dsh.profile` 的 `bundles`），每個 bundle 自帶 `dsh.bundle.patch`；生成物由 `cordis.patch.yml` 改為 `profiles/<name>/package.json` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts`、`packages/util/official-bundles/src/bundles.ts` 的 `PROFILE_TEMPLATES` |
| A4-2 | `TASKS.md`、新 `T08` | 兩個純技能 bundle 沒有生產者 → 新增 `T08`（construction，depends on `T02`） | `manifests/bundled.json` 宣告了兩個沒有任務建立的成員 |
| A4-3 | PRD `REQ-A-C-2`、`T01`、`V09` | 殼層的職責由「只轉交」改為「同步 bundled 列 + 轉交」，`V09` 的檢查放行恰好一次同步呼叫 | `--sync` 沒有呼叫者，而 PRD F3 要求「啟動前」刪除 |
| A4-4 | PRD `D14` | market 與 tui 指到具體套件：`dshmarket@1.85.1`、`@deepseek-harness-tui/dsh-tui@0.20.2` | 兩者都經 registry 核實，且各自的列以同一個名字自我掛載 |

**為什麼是 bundle 而不是列**：上游把「一整層」交給 bundle——`ds-bot` 的 patch 插三列並覆寫 `web` 的 config，`dsh-tui` 的 patch 是按 id 覆寫 `dsh-base` 的整層。生成 `insert:` 列的做法永遠表達不了這兩者，而它們正是 `REQ-F-F1-1` 要保證「就位」的成員。

**連帶**：`TASKS.md` 現在是 18 個任務（7 建置、11 驗證）；`T02` 的 owned set 換成兩份 `package.json` 並刪除上一版的兩份 `cordis.patch.yml`；`T08` 進第二波。

## A5 · 2026-12-01 · `T06` 停住：市場沒有排除入口，`REQ-F-F2-1` 改以它真正的行為表述

執行者停在自己的步驟 2（「若市場沒有可用的排除入口，停止並回報」），沒有寫任何檔案。我核對了它的證據，成立。

- **`dshmarket@1.85.1` 的介面**：bundle patch、一份 config schema、一條同源 HTTP API；沒有任何 Cordis service 或 event 可以接。
- **唯一的政策檔是 permit-list**（`allow`，只支援 `*`），沒有 deny 或否定形式，所以「除了這七個以外全部」不可表達。
- **唯一的名稱級排除是未文件化的 block 路由**，它寫進使用者偏好，並在 UI 給出「取消屏蔽」——用它就是把「你封鎖了從沒封鎖過的東西」講給使用者聽。

**決定（D15）**：不碰市場，也不偽造屏蔽；`REQ-F-F2-1` 改成市場真正提供的行為——已在場的 bundled 以「已安裝」呈現、不成為 package-manager target。證據是市場自己的 client 註解與 `installedForCatalog`（`Active Bundles count as installed in Discover without becoming package-manager targets`）。

**連帶**：`T06` 從任務集撤除（17 個任務：6 建置、11 驗證），`manifests/bundled.json` 的 `uniterra-market-bridge` 成員同時移除（屬 `T02` 的檔案，隨下一次 `T02` 增量處理）。被否決的兩條路（上游提交排除入口、目錄換成我方派生）記在 `D15` 的 Rejected 裡，任何時候可以推回來，代價是目錄由我方擁有。

## A6 · 2026-12-01 · `T08` 的第二個發現：own bundle 在真實執行時解析不到

`resolveBundleDir` 先找 installation，再找 profile 的 `node_modules`；而生成器刻意不把 own bundle 寫進 profile 的 `dependencies`。結果是：`packages/uniterra-skill-*` 在 scratch 測試裡要靠手動 symlink 才掛得起來，真實產品執行時會 `cannot resolve profile bundle`。這對 `uniterra-startup-check`、`uniterra-plugin-manager`、`uniterra-cli` 同樣成立。

**決定**：own 成員以 `file:` 依賴寫進生成的 profile manifest（它們本來就在磁碟上），並由 `T01` 的同步步驟在同步後跑一次 profile 安裝，把它們連進 profile 的 `node_modules`。兩者都是既有任務的檔案：`T02` 加 `file:` 依賴，`T01` 加安裝步驟。`T01` 正在執行中，不中途改契約——它落地後以修正案重派一次。

## A7 · 2026-12-01 · `T02` 增量落地後的一個未決：`file:` 進了 home 就斷

`file:../../packages/X` 在 repo 內解析到 `<repo>/packages/X`（正確）；同一串被 `--sync` 寫進 `$DSH_HOME/profiles/<name>/package.json` 之後，解析成 `$DSH_HOME/packages/X`（不存在）。

已知的兩條路，等 `T09` 落地、看它實際怎麼連 own bundle 再選一條：

- **(a) home 端寫絕對路徑**：同步時把 own 的 `file:` 改寫成 repo 內套件的絕對路徑。單機、本地建置（D9／N1）下正確，而且對 home 跑 pnpm 也過。
- **(b) home 端只靠 symlink**：home 的 `dependencies` 只列可安裝的第三方，own 由佈署器連進 `node_modules`，不寫 `file:`。

`T09` 的契約已要求「把我方 bundle 連進該 profile 的 `node_modules`」，所以 (b) 是否已足夠，取決於它怎麼連——現在不改，等證據。

## A8 · 2026-12-01 · `T03` 的兩個界線，一個收掉、一個留著

**收掉**：PRD §10 的「暫時停用是整包還是某一行」有答案了——`T03` 讀了 host 的兩種表達並選了 bundle 層（名字移出 `dsh.profile.bundles`、留在 `dependencies`），因為產品裡的用戶插件就是 bundle。PRD 該條改為 Closed。

**留著（需要一個新任務或一個啟動器前置檢查）**：**校驗無法判斷自己的缺席**。把 `uniterra-startup-check` 刪掉，就沒有東西會跑——app-boot 只會印自己的 skip 行然後繼續。這在 bundled 不可移除的前提下不該發生（它自己也是 bundled），但「bundled 被刪 → 啟動失敗」這條不變式目前對它自己不成立。

候選修法（等 `T01`／`T09` 落地再定）：殼層在轉交前做一次 manifest 齊備檢查（純檔案存在性，不啟動東西），或 base 層放一個 row 專門驗校驗是否在場。兩者都要動別人的檔案，所以要記在這裡而不是現在改。

## A9 · 2026-12-01 · `T09` 落地後的兩個界線

**收掉**：契約與調度令的衝突。`T09` 原步驟 5 說「某個 own bundle 目錄不存在 → 非零退出」，那會讓任何一個兄弟任務還沒落地時整個佈署失敗；正確的是「缺席要指名、但不算失敗」。任務檔已改。

**留著（A9-a）**：佈署器自建的 profile 沒有 `cordis.patch.yml` 與 `pnpm-workspace.yaml`（`nodeLinker: hoisted`）。app-boot 只在自己建立 profile 時才寫這兩份；佈署器自己寫 `package.json`，所以 dsh 永遠不會補。空的 patch 層無害，但少了 `nodeLinker: hoisted`，日後在該 profile 跑 pnpm 安裝會讓樹外插件離開 installation 的單一 cordis 實例。

候選：由佈署器播種這兩份（要鏡像 app-boot 的模板文字，會漂移），或殼層先用 dsh 建立 profile 再交給佈署器。等 `T01` 重派時一併決定——它現在正要改成呼叫佈署器。

**留著（A9-b）**：A6 的持久形態仍是 `T02` 的 `file:` 依賴。佈署器的 symlink 會被日後的 `dsh plugin --profile … install` 剪掉；緩解是 `T01` 每次轉交前都呼叫佈署器，連結因此每次啟動都重建。這是設計，不是補丁——寫在這裡以免下一輪把它當成漏洞。

## A10 · 2026-12-01 · `T01` 第二版落地：三個要記的判斷

**A9-a 有答案**：佈署器建立 profile 後補上 `pnpm-workspace.yaml`（`nodeLinker: hoisted`）與一份空的 `cordis.patch.yml`。理由：少了前者，日後在該 profile 跑 pnpm 會讓樹外插件離開 installation 的單一 cordis 實例；少了後者，使用者的 patch 層沒有落點。代價是鏡像 app-boot 的模板文字，會漂移——所以由 `V01` 在一次真實啟動後比對「profile 能不能被解析」，漂移在那裡會變成紅，而不是在這裡猜。這一項是 `T09` 的檔案，隨下一次 `T09` 增量處理。

**A8 收成「接受」**：校驗無法偵測自己的缺席，而殼層加第三個探測命令會違反 `REQ-A-C-2` 的「兩件事」。因此改由佈署器承擔——它本來就會列出「這個樹沒有的 own bundle」；在出貨的產品裡那張清單必須為空，這件事由打包步驟保證，不由執行期偵測。已寫進 A8 的處置。

**一個觀察，不是缺陷**：殼層只 boot `uniterra`；`uniterra-desktop` 沒有殼層呼叫者。它的呼叫者是桌面應用自己（Electron 啟動時 boot 那個 profile），與 T05 的「`desktop` 是內層參數、不是 profile 名」一致。若日後有人讀成「一個入口一個 profile」，那是誤讀，PRD §5 說的是「兩個入口各一個 profile」，而桌面的入口是應用，不是殼層。

## A11 · 2026-12-01 · `T09` 增量落地：兩個判斷

**A9-a 收掉**：佈署器建立 profile 時補 `cordis.patch.yml`（空的頂層陣列，含上游那三行註解）與 `pnpm-workspace.yaml`（`packages: ['.']`、`nodeLinker: hoisted`、`autoInstallPeers: false`），兩者逐字元等於 app-boot 的 `PROFILE_PATCH_TEMPLATE` / `PROFILE_PNPM_WORKSPACE`，且**已存在就不寫**。我重跑並讀了實際檔案：四件齊備、內容與上游一致。

**留著並接受**：**對「已經被舊版佈署器建過」的 home 不做補寫**。理由：那些 profile 屬於「已存在」，補寫等於第二次動使用者的檔案，正是規則禁止的。目前沒有任何已部署的 home（產品尚未發佈），所以這不是一個要修的漏洞；若日後需要修，方法是一個顯式的 `--seed-missing-files` 模式，而不是讓常規路徑偷偷補。

**一個觀察**：launcher 自己會在第一次啟動時寫 `<profile>/cordis.yml`（釘住的空 patch 根），但不會補 `cordis.patch.yml` 與 `pnpm-workspace.yaml`——這正是佈署器必須播種那兩份的原因。安裝後、首次啟動前的狀態是四個檔案。

## A12 · 2026-12-01 · `T04` 暴露的兩件事：桌面 profile 的名字錯了，`file:` 依賴把自己送進市場的可移除清單

**一、桌面 profile 的名字與呼叫者對不上。** 上游桌面應用寫死 boot `~/.dsh/profiles/desktop`（`apps/desktop/src/paths.ts:19`），而我們生成的是 `uniterra-desktop`——那個 profile 沒有任何呼叫者，桌面應用也看不到我們的 bundled 成員。同時，我方兩個 profile 都沒有選 `@deepseek-ai/dsh-web-app`，所以管理器的 client 半沒有可渲染的表面。

**決定**：桌面那條路的 profile 改名為 `desktop`（就是官方應用會 boot 的那個），並讓它選 `@deepseek-ai/dsh-web-app`；終端那條 `uniterra` 不選 Web 表面（TUI 不需要，管理器的頁面屬於 web/desktop 表面）。

**二、`file:` 依賴讓 bundled 變成市場可移除的對象。** `dshmarket` 的 Installed 分頁列出 profile 的**全部** `dependencies`（只排除三個 in-box bundle），並提供 toggle 與 uninstall。A6 把 own 成員寫成 `file:` 依賴，正好把我們自己的五個（校驗、管理器、CLI、兩個技能）送進那個清單——`REQ-F-F1-2` 在那個表面因此不成立。

**決定**：own 成員**不再**寫進 `dependencies`，解析改由佈署器的 symlink 承擔（A9-b 已保證每次轉交前重建）。這把暴露面從「我方五個」縮到「六個第三方」——那六個必須是依賴才能被 pnpm 安裝，市場會列出它們並允許移除，下一次啟動由校驗拒絕（`REQ-F-F4-1` 的安全網）。這是一個**已知且接受的殘餘**：市場是第三方表面，A5 已否決偽造屏蔽與更換目錄兩條路。

**連帶**：`T02` 再一次增量（改 profile 名、加 Web 表面成員、移除 own 的 `file:` 依賴），`T09` 不需改（它照 manifest 的 `profiles` 走）。PRD §5 與 §8 的敘述不動：它們說的是「兩個入口各一個 profile」，沒有寫死名字。

## A13 · 2026-12-01 · `T07` 落地：建置階段結束，六個取不到的格要用「降級」處理

`G1` 開。建置類任務全部驗收（`T01`–`T05`、`T08`、`T09`），測試台 `T07` 也落地，主線到 `b2292820`。

**測試台能取樣的**：首啟齊備、缺成員、版本不符、依賴衝突（停用）、保留後不再問、移除、更新換集合、校驗者缺席、無 checkout 的 `desktop` 動詞。它自己跑一次真開機、12 個 bundled、`owed:false`。

**取不到的六格，各有理由與處置（都記在 `T07` 的報告與 `testing/bench/README.md`）**：

| 取不到 | 影響 | 處置 |
| --- | --- | --- |
| 彈窗「真的出現了」 | `REQ-F-F3-4` 的呈現面 | **降級且無人承擔**：`V03` 驗資料面（本次新停用而 `owed`、點名集合與原因）+ 應用 stderr 的證據行；彈窗的渲染沒有任何檢查——`T04` 的契約沒有 client 檢查，`packages/` 下也沒有針對我方程式的測試檔，所以 `A13` 不再把它記成已指派。會關掉它的是：對 `packages/uniterra-plugin-manager/client/client.js` 的渲染做一個斷言，餵一列 `controls: []` 進去、斷言它不畫出任何控制，且不引入 DOM 依賴。 |
| 管理器頁面與「沒有哪些控制」 | `REQ-F-F7-1/2/3` 的呈現面 | 同上，`V07` 驗 view model（兩類、`controls` 為空、管理器在自己那類） |
| 一次發版的新清單 | `REQ-F-F3-1` 的宣告面 | 降級：`V03` 驗「清單 → 生成的 profile」的對應與 `--sync` 的移出；「換一份清單」不是機器能帶的東西 |
| 真的第三方套件 | `REQ-F-F2-1` 的市場呈現 | 降級：`V02` 驗資料面（市場對 bundled 的呈現不由我們控制，D15 已定） |
| 校驗者自己被改檔 | §10 的未決項 | 維持未決；`V04` 只取樣「整體缺席」 |
| `desktop` 真的建置 | `REQ-F-F6-1` | `V06` 取樣「無 checkout 的拒絕」與「已建置直接啟動」；真建置不在離線取樣範圍 |

六個降級都寫進對應 `V` 任務的 brief，並在 `V` 的報告裡以「未測項 + 理由」出現——不是靜默跳過。這是範圍縮減，不是通過。

## A14 · 2026-12-01 · `V01` 找到的生產缺陷：own 成員的版本沒有人比對

`REQ-F-F1-1` 說「每一個 bundled 都就位，且**版本為清單所定**」。對第三方成立，對 own 不成立：

- `packages/uniterra-startup-check/src/startup-check.js:221` 對 `origin === 'own'` 豁免版本比對；
- `manifests/bundled.json` 對 own 寫的是哨兵 `0.0.0-workspace`，本來就不是一個版本。

於是五個 own 成員（校驗、管理器、CLI、兩個技能）的版本面**既無人比對、清單也寫不出真版本**。這不是 `V01` 的模型漏寫，是需求有一半沒有承接者。

**決定**：清單對 own 成員寫**真版本**，由生成器讀 `packages/<bundle>/package.json` 填入；校驗對 own 成員比對「在場的版本 == 清單的版本」。哨兵只保留給「這個樹還沒建出該套件」的狀態，並且那種狀態由佈署器跳過、由校驗拒絕，不由哨兵靜默通過。

**這一項要動 `T02`（清單與生成器）與 `T03`（比對規則）的檔案**，屬下一輪的增量；在此之前 `REQ-F-F1-1` 的版本面對 own 成員記為**未成立**，不是通過。

## A15 · 2026-12-01 · `V02` 的紅列：不是缺陷，是我把不變式寫得比實作寬

`V02` 的 M3 格量到：六個第三方 bundled 成員在 `dependencies` 裡，所以 `dshmarket` 的 Installed 分頁會把它們當成可移除目標。這一列**留紅**，因為模型測的是需求，不是現狀。

我沒有把它改成綠，而是去量了另一件事：**刪掉一個 bundled 成員的宣告之後，下一次啟動會怎樣**。

```
移除 ds-bot 的 bundles 與 dependencies 條目
$ node scripts/install-uniterra.mjs --home …
[bundled] installed …/profiles/uniterra/package.json: 12 bundled, added [ds-bot], 0 user-installed kept
ds-bot back in bundles: True | in deps: True
```

所以「移除」在宣告層是**不持久**的：下一次啟動把它加回來，套件本身不在磁碟，於是校驗拒絕（`REQ-F-F4-1`）。佈署器刻意不代抓第三方套件，所以使用者看到的是「啟動失敗，請重裝」，而不是一個悄悄變小的應用。

**因此 `REQ-F-F2-1` 改成它真正的樣子**（三段：我方與 in-box 無動作；第三方市場可能提供移除；移除不持久），並在 §3 增一條不變式：「每一個 bundled 成員的宣告，在每一次啟動之前被同步還原」。`V02` 那一列紅的期望值要由一次 `V02` 增量改成這個新語句——在那之前它保持紅，且是**正確的紅**。

## A16 · 2026-12-01 · `V03` 的 code-read 紅：更新不會刪掉被移除成員的套件目錄

`scripts/build-bundled.mjs` 的 `planInstalled` 與 `scripts/install-uniterra.mjs` 對「清單不再列的成員」只刪 `dependencies` 與 `dsh.profile.bundles` 的條目，`<home>/profiles/<name>/node_modules/<member>` 的目錄留著。使用者看不到它（不再被選取、不再被校驗），但磁碟上還在。

`REQ-F-F3-1` 的措辭是「在啟動前消失」。**決定**：把「消失」讀成使用者的清單與載入，不讀成磁碟；同時補一個增量把套件目錄一起移除（它是我方 bundled，目錄內容不是使用者的資料）。在那之前，這一半記為**未成立**，不是通過。

`V03` 的其他紅都是範圍問題：彈窗渲染（A13 第 1 列）、換一份清單（A13 第 3 列）、bench 的 `keep` 不寫答案檔（儀器缺口，記在 A17）。

## A17 · 2026-12-01 · `V05` 的探針：`uniterra <詞>` 不由啟動目標解釋

`bin/uniterra` 的第三支 `*) exec dsh "$@"` 把整串原樣交給啟動器，而啟動器把第一個裸詞當成 **profile 名**：

```
$ dsh extra                → Error: dsh: profile "extra" does not exist   (exit 1)
$ dsh --resume abc         → error: --profile <name> is required          (exit 1)
```

所以 PRD F5 原本那句「帶額外參數，交由其後的啟動目標自行解釋」是錯的：只有 `uniterra --profile uniterra <word>` 才會把 `<word>` 送到 TUI。殼層若要去猜哪些詞屬於啟動器（`plugin`、`--profile`、`-h`…），就變成第二個啟動器——那正是 `REQ-A-C-2` 禁止的「第三件事」。

**決定**：F5 的邊界改成它真正的樣子——`desktop` 是動詞，其餘原樣交給啟動器；`uniterra plugin …` 因此仍是插件管理，其他詞由啟動器拒絕。這樣殼層仍然只做兩件事，而「額外參數」這件事在使用者面前也有一致的說法：不是被靜默轉發，就是被啟動器明確拒絕。

## A18 · 2026-12-01 · 同一個儀器缺口被兩個模型各記一次

`V02` 與 `V07` 都必須繞過 bench 的結果、去讀留下的機器（`keep: true`），因為 `testing/bench/index.mjs` 的回傳裡沒有 `dependencies` 與 `dsh.profile.bundles`。兩份模型因此各寫了一次同樣的繞道，並且都得自己保證「讀完就丟」。

**決定**：bench 的結果補上這兩個欄位，模型不再需要 `keep`。這一項屬 `T07` 的檔案（`testing/bench/**`），排進下一次 `T07` 增量；在那之前兩個模型的繞道是**已知的儀器缺口**，不是模型缺陷。

同一類的還有 `keep` 語義：bench 的 `keep` 什麼都不寫，產品的 `keep` 寫 `uniterra-plugin-manager.json`（`V03` U3、`V07` U6 各記一次）。同樣由 `T07` 增量處理：bench 應能表達「使用者在彈窗上按了保留」，並回讀那份答案檔。

## A19 · 2026-12-01 · `V06` 只走到 5 格裡的 1 格：`REQ-F-F6-1`／`-2` 的核心分支未驗證

`V06` 誠實地只走了 `desktop` 動詞的第一道門（沒有 checkout → 拒絕、不開視窗、不寫建置紀錄），並把另外四格（已建置、建置成功、建置失敗、建置中斷）列為未測——因為 bench 的樣本描述裡沒有「checkout」與「建置紀錄」這兩個維度，而動詞在讀紀錄之前就先拒絕了。

**因此 `REQ-F-F6-1`（未建置則建置，成功才啟動）與 `REQ-F-F6-2`（建置失敗不啟動）目前是未驗證，不是通過。** 已建置那一格不是「行為有問題」，是「沒有儀器」。

**決定**：`T07` 增量把樣本描述擴成可帶「一份 checkout（含一個假的建置入口腳本，能指定 exit 0 / 非零 / 被信號殺）與一份建置紀錄」，讓 `V06` 能取樣三種建置結果與已建置分支。這是儀器工作，不是產品工作；在那之前這一格留白。

同一批 `T07` 增量還要處理 A18（結果補 `dependencies`／`dsh.profile.bundles`、`keep` 要能表達使用者的保留）。

## A20 · 2026-12-01 · `V04` 抓到一個真漏洞：宣告的 patch 檔不見了，校驗照樣放行

`REQ-F-F4-1` 說「bundled 不齊備 → 啟動失敗」。`V04` 造了一台「成員的 `package.json` 在、但它宣告的 `cordis.patch.yml` 不在」的機器：

```
observed: { "outcome": "started", "ready": true, "exitCode": 0,
            "skippedMembers": ["dsh-context"],
            "skippedLines": ["dsh: skipping profile bundle \"dsh-context\": … failed to read overlay … cordis.patch.yml: ENOENT"] }
```

啟動成功，而**檔案是缺的**。原因兩層：校驗讀的是 `package.json` 裡的宣告（`packages.js:91-97`），沒有去看那個檔案在不在；啟動器的 skip 行被 bench 從 `failure.message` 濾掉，只留在 stderr。

**決定**：`T03` 增量——校驗對每一個第三方與 installation 成員，除了宣告的 name/version，還要驗它宣告的 patch 檔在磁碟上；缺檔即拒絕，訊息指名成員與缺哪個檔。這是 `REQ-F-F4-1` 的一半，不能留白。

**這也回答了 PRD §10 的半個未決**：「檔案被改內容」仍不判（`unsupported` 分支照舊），但「檔案不見」現在有判準了。

## A21 · 2026-12-01 · 沒有人安裝第三方的 bundled 套件

在最終樹上做了一次端到端：新 home → 佈署器 → 真實 launcher 組出 6 個層（`dsh-base` 加我方四個），六個第三方 missing，啟動會被校驗拒絕（`REQ-F-F4-1` 正確地擋）。佈署器自己印得很清楚：

```
[install] third-party bundles not installed under these profiles: dshmarket, … (install them with 'dsh plugin --profile <name> install'; this installer installs no packages)
```

而 `T09` 的任務檔把「不安裝第三方」寫成非目標。於是 `REQ-F-F1-1`（首次啟動 bundled 全就位）在真機上**只能靠使用者手動跑一條指令**才成立。

實測那條指令可行且快：

```
$ DSH_HOME=/tmp/final-home dsh plugin --profile uniterra install
… Added 1 entry to minimumReleaseAgeExclude … Done in 5.7s using pnpm v11.17.0   (exit 0)
```

裝完之後真實 launcher 組出全部 12 層（base ＋ 11，含我方四個與六個第三方），只剩第三方 bundle 自己的 patch 警告（`dsh-tui` 對 `dsh-base` 的目標列不存在），不是我們的程式碼。

**決定**：佈署器在建立或更新 profile 之後，對「宣告的依賴尚未齊備」的 profile 執行一次與 host 相同的安裝（`dsh plugin --profile <name> install` 等價物），並保持冪等：已齊備則不跑、離線失敗要指名而不是靜默。這一項動 `scripts/install-uniterra.mjs`（`T09`），排進下一輪。

## A22 · 2026-12-01 · A21 的安裝只能發生在「建立 profile」那一次

`T09c` 把 A21 實作得很好——新 home 現在組出 12 層、零 skip——但它同時讓 `F1` 的兩格翻紅：

```
D6 member-absent/all-selected × rebuild → fail: the run reached "started" instead of failing the start
```

因為佈署器每次轉交前都跑，於是「刪掉一個 bundled 成員 → 下一次啟動」變成「被裝回來 → 啟動成功」。那直接撞上 PRD §4 F4 的「必須永不發生：在校驗不通過時靜默替換或補上 bundled」，也撞上使用者最初的規則（Q3：直接刪檔，啟動檢查會不通過）。

**決定**：依賴安裝**只在佈署器這次真的建立了該 profile 時**發生（首次），不在既有 profile 上發生。這樣兩條都成立：新機器第一次啟動 bundled 就位（F1）；之後任何人刪掉一個 bundled 成員，下一次啟動由校驗拒絕、不補（F4）。`F1` 的 D6/D8 會自己回到綠。

`T09c` 已經在日誌裡分辨 `created` 與 `already installed`，所以這是把安裝步驟掛在 `created` 那一支，而不是新邏輯。

## A23 · 2026-12-01 · 選項 B：保留第三方 bundled 的 `dependencies`，改寫 `REQ-F-F1-2`

**決定（owner，2026-12-01）**：保留現行的安裝路徑——六個第三方 bundled 成員繼續留在 profile 的 `dependencies`（`profiles/uniterra` 六個；`profiles/desktop` 五個，少的是只屬終端 profile 的 `@deepseek-harness-tui/dsh-tui`）——並改寫 `REQ-F-F1-2`，使它描述交付樹真正的行為，而不是斷言一個交付樹不具備的「任何表面都沒有移除」。這是選項 B。

**Evidence**：

- `profiles/uniterra/package.json` 的 `dependencies` 恰好是六個第三方 bundled 成員：`dshmarket`、`@deepseek-harness-tui/dsh-tui`、`ds-bot`、`dsh-context`、`dsh-pet`、`@xmanrui/dsh-im`。
- `A12` 的讀法：`dshmarket@1.85.1` 的 Installed 分頁列出 profile 的全部 `dependencies`（只排除三個 in-box bundle），並提供 toggle 與 uninstall。
- `A15` 的量測：把 `ds-bot` 從 `dsh.profile.bundles` 與 `dependencies` 移除，跑一次佈署器，宣告被加回來；套件本身不在磁碟，因此下一次啟動被校驗拒絕，訊息點名該成員並要求重新建置。

**Ruling**：`REQ-F-F1-2` 現在只主張我方與 in-box 的 bundled 成員在我們擁有的表面（管理器、已安裝清單）沒有移除或關閉的控制；第三方的 bundled 成員在市場可能被提供移除，但那個移除不持久——下一次啟動還原宣告並拒絕，點名該成員與重建路徑——所以使用者總是被告知，不會在無聲中失去能力。`REQ-F-F2-1` 的三段措辭不變（我方與 in-box 無動作、第三方可能被提供移除、移除不持久）；`D15` 的發現不變（沒有第三方可用的排除入口），只有它對移除動作的結論改成這個讀法；§8 的市場列同步。§3 的三列 `refuse:無入口` 現在只覆蓋我方與 in-box，並新增一列市場移除（`apply`，不持久）；`D3` 保留原決策但限定在我們擁有的表面；不變式加上市場例外與「還原並拒絕」的保證。

**Affected ids**：`REQ-F-F1-2`（改寫）、`REQ-F-F2-1`（不變，現在與 F1-2 同一讀法）、`D15`（結論改寫，發現不變）、§8（市場列）、§3（三列 `refuse:無入口` 限於我方與 in-box，新增市場移除列，不變式加上市場例外）、`D3`（保留決策，限定在我們擁有的表面並指向本條）、`T02`（產出六個 `dependencies` 的生成器；本決定下不變）、`T09`（不安裝第三方的佈署器；本決定下不變）。

**Rejected（仍然開放）**：選項 A——把六個從 `dependencies` 拿掉，改由佈署器把第三方套件放進 profile。代價是首次安裝路徑要重做（佈署器目前明確不安裝第三方），而且 pnpm 之後可能把沒有被 `dependencies` 引用的套件剪掉。這條路隨時可以推回來；推回來時要改 `T02` 與 `T09`。
