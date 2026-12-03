# PRD — gateway-split

| Field | Value |
| --- | --- |
| Plan | `gateway-split` — 把 desktop 的前端（視窗）與後端（dsh agent）拆開，後端成為可獨立啟停的 gateway，並把產品生命週期收進 CLI |
| Date | 2026-12-03 |
| Owner | 產品負責人（本文件的需求由其裁定；`notes/summary.md` 記錄本輪的四個提問與答覆） |
| Source | 2026-12-03 的使用者對話；前一輪 archived plans 見 `docs/history/index.md` |

## 1. Outcome

一台機器上，dsh 的 agent 後端可以作為一個常駐的 **gateway** 獨立啟動、停止與觀察，不附帶任何視窗；desktop 應用與終端入口都只是它的前端。使用者從終端就能完成安裝、命令註冊、啟動、停止、狀態、日誌、更新與移除，不需要記住啟動器參數或手動管理背景程序。測試在一個可丟棄、可重現的環境裡執行，跑完不留下任何使用者 home 的痕跡。

## 2. Actors, terms and objects

| Actor | Who it is | What it may do | What it is refused |
| --- | --- | --- | --- |
| 使用者 | 機器的主人，從終端操作 | 安裝、更新、移除；啟動、停止、重啟 gateway；開 desktop；開 TUI；看狀態與日誌 | 在 gateway 執行中直接更新或移除（必須先停止或由 CLI 重啟）；非 loopback 綁定除非明示 |
| CLI | 使用者輸入的 `uniterra` 命令 | 解讀命令、轉交 gateway、登記命令、讀寫自己的狀態 | 不解讀插件語意、不代替 gateway 判斷 agent 行為、不自行渲染 UI |
| Gateway | 常駐的 dsh agent 後端 | 提供 Web GUI 與 agent API；持有 session、憑證、工作；接受 CLI 與前端的控制 | 不開啟 Electron 視窗；不成為第二個 CLI；不寫入 CLI 的安裝登記 |
| Desktop 前端 | Electron 視窗 | 連上既有 gateway、顯示同一個工作階段；離開時只關閉視窗 | 在「連外部 gateway」模式下另起一個後端；停止不是它啟動的 gateway |
| TUI 前端 | 終端介面 | 本輪仍以內嵌方式啟動 dsh 與 TUI | 本輪不支援連上外部 gateway |
| 測試者 | 維護者與 CI | 在隔離環境跑流程模型與 gates；保留失敗現場 | 以真實使用者 home 當測試場地；把 macOS 專屬行為假裝在 Linux 驗證 |

- **Terms**：
  - **gateway** — 一個沒有視窗的 dsh 後端程序，服務 Web GUI 與 agent API；它是一個 profile 加上我方 bundle，不是新的應用程式。名稱由本文件設定。
  - **前端** — 只呈現與操作 gateway 的程序：desktop 視窗或終端介面。
  - **生命週期命令** — 安裝、更新、移除、啟動、停止、重啟、狀態、日誌；每一個都只由 CLI 發起。
  - **命令註冊** — 在一個新開的 shell 裡打 `uniterra` 就能找到同一個 CLI；完成後不需要知道它住在哪個目錄。
  - **隔離測試環境** — 一個用完即丟的容器或等價沙箱；測試只能看見它自己的 home、暫存目錄與釘住的工具鏈。
- **Objects and quantities**：
  - **gateway 狀態紀錄** — 一份只有擁有者可讀的檔案，記住執行中的 gateway 的位址、控制憑證、程序識別與啟動時間；gateway 啟動時寫入、正常結束時刪除。可逆。
  - **日誌** — gateway 的標準輸出與錯誤，保存在產品 home 內；可截斷、可跟隨，不進版控。
  - **安裝登記** — 使用者的 PATH 目錄裡的一個命令入口，加上 shell 補完；移除時只刪除登記，不刪除 home。可逆。
  - **控制憑證** — 每次啟動產生的一次性秘密，只用於 CLI 與前端對這個 gateway 的控制面；不寫進日誌、不出現在說明文字。

## 3. Business rules

| Operation | Precondition | Result | Must hold afterwards |
| --- | --- | --- | --- |
| 安裝 | 使用者第一次使用，或想重新登記命令 | `apply`：home 就位、命令與補完登記完成 | 重複安裝不產生第二份登記、不改動既有 home 的內容；新 shell 找得到命令 |
| 啟動 gateway | home 就位；沒有同一個 home 的 gateway 在跑 | `apply`：gateway 在 loopback 上服務，狀態紀錄出現，使用者看到可用的網址 | 只有一個 gateway 持有這個 home；前端不需要自己啟動後端 |
| 再次啟動 | 同一個 home 的 gateway 已在跑 | `refuse:already-running`，並印出既有位址；不產生第二個程序 | 既有 gateway 與其工作階段不受影響 |
| 停止 | 有狀態紀錄且程序活著 | `apply`：graceful 結束，狀態紀錄消失 | 沒有孤兒程序；日誌保留；再次啟動可以成功 |
| 停止（程序已不在） | 狀態紀錄指向一個不存在的程序 | `apply`：清掉過期紀錄，回報「已停止」 | 不誤殺其他程序；不留下無法啟動的狀態 |
| 重啟 | 任意 | `apply`：先停後起，最後只有一個新 gateway | 重啟不改變 home 內的使用者資料；前端需重新連線 |
| 狀態 | 任意 | `apply`：回報執行中／已停止、位址、啟動時間、版本 | 狀態命令不寫 home、不啟動 gateway |
| 日誌 | 任意 | `apply`：印出或跟隨日誌 | 日誌命令不啟動 gateway |
| 開 desktop | gateway 可由 CLI 確保在跑 | `apply`：視窗連上該 gateway，關閉視窗後 gateway 仍在跑 | desktop 不另起後端；不因關窗而停止使用者仍在用的 gateway |
| 開 TUI | 任意 | `apply`：與今日相同，終端內嵌 dsh 與 TUI | 本輪 TUI 不連 gateway，也不要求 gateway 先跑 |
| 更新 | gateway 已停止，或使用者同意由 CLI 重啟 | `apply`：home 的 bundled 清單同步到本次交付的版本 | 更新不替換使用者自己安裝的插件；不把執行中的 gateway 半途換掉 |
| 移除 | gateway 已停止 | `apply`：刪除安裝登記與補完；詢問後才刪 home | 不刪除使用者的 sessions、憑證或 workspace，除非明示 |
| 說明 | 任意 | `apply`：列出所有命令、每個命令的用法與退出碼 | 說明不寫 home、不啟動任何程序、不需要網路 |
| 未知命令 | 任意 | `refuse:unknown-command`，列出最接近的合法命令 | 不轉交給啟動器、不產生副作用 |

- **States and transitions**：
  - gateway：`absent` → `starting` → `running` → `stopping` → `absent`；`running` 只能由「停止」或程序死亡離開，不能由「再啟動」跳過。
  - 安裝登記：`absent` → `registered` → `absent`；重複安裝是 `registered → registered`，不新增第二份。
  - desktop 連線：`detached` → `attached` → `detached`；`attached` 期間 gateway 狀態不因視窗開關而改變。
  - 禁止：`running` 時出現第二個 gateway；`stopping` 時前端重新接上同一個程序；更新時 gateway 仍在服務。
- **Invariants**（對每一次 CLI 與 gateway 的生命週期量測）：
  - 一個 home 最多一個 gateway。
  - gateway 狀態紀錄的寫入者只有 gateway；CLI 只讀取或要求刪除，前端只讀取。
  - 前端不擁有它沒有啟動的 gateway 的停止權。
  - 任何生命週期命令失敗都不得留下「看起來在跑、其實不在」的狀態，也不得留下孤兒程序。
  - 測試對真實使用者 home 的寫入次數為零。

## 4. Behaviour

### F1 首次安裝與命令註冊

- **Who, and when it triggers**：使用者在一個新機器上第一次執行產品目錄裡的命令。
- **Happy path**：CLI 準備產品 home 與兩個 profile → 把命令入口登進使用者的 PATH 目錄 → 寫入 shell 補完 → 印出下一步（啟動 gateway 或開 TUI）。新開一個 shell，`uniterra --help` 找得到命令並列出所有生命週期命令。
- **Refusal path**：PATH 目錄不可寫、或同一路徑已有不是本產品的檔案 → `refuse:registration-conflict`，指出衝突路徑，保留既有檔案；安裝其餘部分已完成的部分要能重跑。
- **Boundary behaviour**：重複安裝；PATH 目錄不在目前 shell 的搜尋路徑；補完目錄不存在；非互動 shell。
- **Must never happen**：覆蓋別人的執行檔；把命令登記寫進系統目錄而不告知；安裝時啟動 gateway。
- **Where it is visible**：新 shell 的 `uniterra --help`；`uniterra doctor` 的登記檢查。

### F2 啟動 gateway

- **Who, and when it triggers**：使用者要讓 desktop 或瀏覽器連上同一個後端，或要讓 agent 在背景工作。
- **Happy path**：CLI 確認沒有同一個 home 的 gateway → 以背景程序啟動 gateway → 等到它回報可用 → 寫入狀態紀錄 → 印出網址與停止方式。程序在前景時，使用者看得到日誌並用中斷鍵停止。
- **Refusal path**：同一個 home 已有 gateway → `already-running`，印出既有網址；home 不可用 → `home-unusable`，指出原因；埠被占用 → `bind-failed`，不留下狀態紀錄；非 loopback 綁定未被明示 → `bind-refused`。
- **Boundary behaviour**：第一次啟動要 provision 環境；背景啟動時 parent 退出後子程序仍活著；狀態紀錄寫入前的短暫視窗；同時兩個 `start`。
- **Must never happen**：兩個 gateway 爭同一個 home；`start` 回報成功但沒有可連的位址；把控制憑證印進日誌或一般輸出。
- **Where it is visible**：`uniterra status`；`uniterra logs`；瀏覽器打開印出的網址。

### F3 停止、重啟、狀態與日誌

- **Who, and when it triggers**：使用者要收工、換版本、或調查問題。
- **Happy path**：停止要求 gateway graceful 結束並在期限內消失；狀態從執行中變成已停止；日誌保留。重啟是先停後起。狀態印出執行中／已停止、位址、啟動時間與版本。日誌印出最近內容或跟隨。
- **Refusal path**：程序不回應 graceful 期限 → 升級為強制終止，回報 `stop-forced`；狀態紀錄指向不存在的程序 → 清掉並回報已停止；日誌不存在 → 說明尚未啟動過，不是錯誤。
- **Boundary behaviour**：停止時有進行中的工作；程序被外部殺掉；狀態紀錄損壞；重啟時舊程序尚未完全退出。
- **Must never happen**：停止一個不屬於這個 home 的程序；留下狀態紀錄說在跑；日誌命令啟動 gateway。
- **Where it is visible**：`uniterra status` 與 `uniterra logs` 的輸出；`uniterra doctor`。

### F4 Desktop 連上 gateway

- **Who, and when it triggers**：使用者執行開 desktop 的命令。gateway 已在跑時視窗連上它；沒有 gateway 時 desktop 維持內嵌模式，`--start` 才要求 CLI 先啟動一個 gateway。
- **Happy path**：CLI 讀取狀態紀錄 → 以「連外部 gateway」模式啟動 desktop → 視窗通過 gateway 的認證載入同一個工作階段 → 使用者關窗 → gateway 繼續服務，CLI 回報視窗已關閉。
- **Refusal path**：gateway 不在跑 → CLI 先啟動它；gateway 在跑但不可連 → `gateway-unreachable`，不啟動視窗；gateway 版本與 desktop 不符 → `version-mismatch`，說明更新或重啟哪一邊。
- **Boundary behaviour**：gateway 在視窗開著時被停止；CLI 程序被中斷；多個 desktop 視窗連同一個 gateway。
- **Must never happen**：desktop 在外部模式下另起後端；關窗停止使用者仍在用的 gateway；視窗顯示另一個 home 的工作階段。
- **Where it is visible**：desktop 視窗內的 session 清單與工作階段；`uniterra status` 在關窗後仍顯示執行中。

### F5 TUI（本輪不變）

- **Who, and when it triggers**：使用者在終端直接執行產品命令。
- **Happy path**：與今日相同：終端內嵌啟動 dsh 與 TUI，不開視窗，不要求 gateway。
- **Refusal path**：與今日相同（啟動檢查、環境、插件判定）。
- **Boundary behaviour**：gateway 正在跑時仍可開 TUI；兩者使用同一個 home，但 TUI 不接管 gateway 的工作階段。
- **Must never happen**：裸命令偷偷啟動 gateway；TUI 被當成 gateway 的前端而改變既有啟動語意。
- **Where it is visible**：終端畫面；`uniterra status` 仍顯示 gateway 的獨立狀態。

### F6 更新

- **Who, and when it triggers**：使用者拿到新版本的交付樹，要讓 home 跟上。
- **Happy path**：CLI 確認 gateway 已停止（或先停止）→ 依本次交付的 bundled 清單同步 home → 保留使用者自裝的插件與其版本範圍 → 重建 own 成員的連結 → 印出變更摘要。
- **Refusal path**：gateway 仍在跑且使用者不允許重啟 → `update-needs-stop`；清單讀不到 → `manifest-unreadable`；同步失敗 → `update-failed`，home 維持同步前的可用狀態。
- **Boundary behaviour**：沒有變更時不寫任何檔案；清單移除成員；使用者自裝插件的版本被保留；更新後第一次啟動要跑校驗。
- **Must never happen**：在 gateway 服務中時換掉它的程式；刪除使用者自裝插件；把更新失敗留成半套 home。
- **Where it is visible**：`uniterra update` 的摘要；下一次啟動的校驗紀錄；`uniterra plugin` 清單。

### F7 隔離的測試環境

- **Who, and when it triggers**：維護者在本機或 CI 跑流程模型與 gates。
- **Happy path**：一個命令建立或重用釘住 Node、pnpm、git 與 C 工具鏈的容器 → 在容器內跑 Linux 可跑的全部流程模型、installer 與 gates → 輸出写到掛載的生成目錄 → 容器結束後不影響主機的 home。macOS 專屬的 Electron／圖示／launchd 行為在本機或 macOS runner 跑。
- **Refusal path**：Docker 不可用 → 說明並回退到本機模式（若使用者要求）；映像建置失敗 → 指出步驟，不執行任何測試；測試試圖寫入真實 home → 立即失敗並指出樣本。
- **Boundary behaviour**：第一次建置較慢；並行跑兩個 harness；容器內的 `dsh` 與主機不同版本；macOS 測試不在容器內。
- **Must never happen**：測試污染真實 `~/.uniterra` 或 `~/.dsh`；把 macOS 專屬測試在 Linux 記成通過；失敗現場被容器刪掉而無法診斷。
- **Where it is visible**：runner 的退出碼與摘要；`testing/generated/` 的結果；CI 的 job 名稱。

## 5. Architecture

- **Module boundaries and responsibilities**：
  - CLI — 命令解析、help、安裝登記、生命週期編排、對 gateway 的控制請求。它不提供 Web 或 agent 能力。
  - gateway profile + 我方 gateway bundle — 常駐後端、狀態紀錄、控制面、開機注入。它不解析 CLI 命令，也不知道安裝登記。
  - desktop 前端 — 只連線與呈現；唯一的 vendored 接縫是「外部 gateway 模式」。
  - TUI — 本輪保持內嵌；不新增遠端模式。
  - 測試 bench — 提供隔離機器；本輪只增加容器化的執行邊界，不重寫既有樣本契約。
- **Dependency direction**：CLI 可以依賴 gateway 的公開控制面；gateway 不得依賴 CLI 的內部模組。前端只能依賴 gateway 的公開控制面與 Web 介面，不得依賴 CLI。
- **Public surface**：gateway 的控制面（狀態、停止、開機注入）是 CLI 與 desktop 唯一可用的介面；其餘是內部。
- **Layers / partitions and cycles**：`bin`（命令入口）→ `packages/uniterra-gateway`（後端能力）與 `packages/uniterra`（desktop 動詞）不得互相 import；兩者共享的只有 gateway 控制面的資料形狀。
- **Performance**：`uniterra --help` 與 `uniterra status` 必須在一個終端互動可接受的時間內返回（不啟動 dsh、不連網、不做環境 provision）；以「不啟動 gateway、不寫 home」的結構性事實保證，而不是靠延遲數字。
- **Structure left alone this time**：上游 TUI 的內嵌啟動、desktop 的原生 IPC 全套、vendored dsh 的其他行為、既有七個流程模型的決策表。

## 6. Requirements

### 6.1 Functional requirements

#### REQ-F-F1-1 安裝會把命令登記到使用者的 PATH，且重複安裝不產生第二份登記。

- **Failure shape**：使用者在新 shell 打 `uniterra` 得到「command not found」，或 PATH 裡出現兩個版本，第一個跑的是舊的。

#### REQ-F-F1-2 `uniterra --help` 與 `uniterra help <command>` 在不寫 home、不啟動程序的前提下，列出所有生命週期命令與用法，退出碼為 0。

- **Failure shape**：使用者必須先讓安裝跑完才能看說明；或說明把安裝副作用帶進來，導致第一次使用就被寫入 home。

#### REQ-F-F1-3 未知命令以非零退出碼拒絕，列出最接近的合法命令，且不轉交給啟動器。

- **Failure shape**：打錯字被當成 profile 名稱而啟動了別的東西，或得到一個沒有線索的啟動器錯誤。

#### REQ-F-F2-1 gateway 可以在沒有視窗的情況下啟動，服務 Web GUI 與 agent API，並在 loopback 上印出可用的網址。

- **Failure shape**：使用者只能透過開 desktop 才能得到後端，或 gateway 綁定了非預期的介面。

#### REQ-F-F2-2 同一個 home 同時最多一個 gateway；第二次啟動以 `already-running` 拒絕並指出既有位址。

- **Failure shape**：兩個後端爭同一個 home 的 session 與憑證，使用者看到兩個不一致的工作階段。

#### REQ-F-F3-1 停止會讓 gateway 在期限內 graceful 結束；程序不回應時升級為強制終止，並回報 `stop-forced`。

- **Failure shape**：停止命令說成功但程序還在跑，或程序被殺後狀態紀錄仍說在跑。

#### REQ-F-F3-2 狀態與日誌只讀取現況：狀態不啟動 gateway、不寫 home；日誌不存在時說明尚未啟動過。

- **Failure shape**：看狀態順手啟動了一個後端；或看日誌把產品 home 弄成另一個狀態。

#### REQ-F-F4-1 在連上 gateway 的模式下，desktop 不啟動自己的後端；關閉視窗不停止 gateway。沒有 gateway 時 desktop 可以維持內嵌模式，但必須先說出它正在那樣做。

- **Failure shape**：一個視窗背後跑兩個後端，使用者的 session 分散；或關窗讓背景工作消失。

#### REQ-F-F4-2 外部模式下無法代理的原生能力（至少檔案拖放、平台帳號內嵌、更新任務、離開前的工作檢查）必須以具名方式降級或拒絕，不得靜默假裝可用。

- **Failure shape**：使用者拖檔進視窗沒有反應且沒有訊息；或更新流程以為後端可以安全地停。

#### REQ-F-F5-1 裸命令仍進入 TUI，且不啟動 gateway；`uniterra tui` 與裸命令語意相同。

- **Failure shape**：既有終端使用者突然被要求先開 gateway，或 TUI 啟動時順手佔用了一個背景後端。

#### REQ-F-F6-1 更新只同步 home 的 bundled 清單與我方成員連結；不替換使用者自裝插件，不在 gateway 服務中時換掉它。

- **Failure shape**：更新後使用者自裝插件消失，或執行中的 gateway 被換成半套程式。

#### REQ-F-F7-1 容器 runner 能跑 Linux 可跑的全部流程模型、installer 與 gates；跑完不寫真實 home。

- **Failure shape**：測試通過但污染了維護者的 `~/.uniterra`；或只有 CI 能重現，本機跑不動。

### 6.2 Architectural requirements

#### REQ-A-C-1 gateway 是 manifest 宣告的 profile 加上我方 bundle；它的能力不來自修改 vendored dsh。

- **Scope**：`packages/` 與 `manifests/bundled.json`、`profiles/`；不含 desktop 的外部 gateway 接縫。
- **Violation appearance**：gateway 的啟動邏輯出現在 `vendor/` 的檔案裡，或 profile 清單出現一個沒有 manifest 宣告的成員。
- **How it is checked**：manifest 與 profile 生成器的既有檢查，加上 vendored audit。

#### REQ-A-C-2 gateway 狀態紀錄只有 gateway 寫；CLI 與前端只讀或要求刪除。

- **Scope**：CLI、gateway bundle、desktop 接縫。
- **Violation appearance**：CLI 在啟動失敗後自行偽造一份「執行中」紀錄，或前端寫入位址。
- **How it is checked**：以原始碼掃描與流程模型判讀「誰寫了狀態檔」。

#### REQ-A-C-3 預設只綁 loopback；非 loopback 綁定需要使用者明示，且不因預設值意外發生。

- **Scope**：gateway 啟動參數與 CLI。
- **Violation appearance**：任何未明示的啟動在 `0.0.0.0` 上服務。
- **How it is checked**：以流程模型或啟動樣本判讀實際綁定位址。

#### REQ-A-C-4 測試的每一個 boot 都使用隔離 home；真實 `~/.uniterra` 與 `~/.dsh` 的寫入次數為零。

- **Scope**：`testing/bench`、七個 harness、容器 runner。
- **Violation appearance**：樣本沒帶 home 就啟動，或 harness 讀到使用者的 sessions。
- **How it is checked**：bench 的既有 scratch 契約加上容器 runner 的 home 斷言。

#### REQ-A-C-5 desktop 唯一的 vendored divergence 是「外部 gateway 模式」，且記錄在 `VENDOR.md`。

- **Scope**：`vendor/dsh-harness/apps/desktop`。
- **Violation appearance**：為了拆分而改動其他 vendored 檔案，或接縫沒有記錄。
- **How it is checked**：`node scripts/check-vendor-audit.mjs`。

## 7. Decisions

- **D1 gateway 的實作位置**：新的我方 gateway bundle 加上 manifest 宣告的 gateway profile；不改 vendored dsh。Rejected：把 gateway 寫成 vendored 的新 app——每次升 dsh 都要重放，且違反 `REQ-A-C-1`。
- **D2 desktop 的接縫**：在 vendored Electron main 加一個「外部 gateway 模式」，其餘原生行為不變。Rejected：自家 host shim 替換建置產物——長期要追蹤 upstream IPC 契約，且更難審查。
- **D3 TUI**：本輪維持內嵌，不新增遠端模式。Rejected：本輪同時改上游 TUI——TUI 不是本樹的程式，改動無法由本樹的測試守住。
- **D4 常駐方式**：使用者層級 daemon，狀態紀錄與 pid 由 CLI 管理；launchd 只是可選的開機啟動登記。Rejected：一律用 launchd——跨平台與測試都更難，且把系統服務變成必要條件。
- **D5 gateway 的停止權與 desktop 的預設**：只有 CLI 能停止它啟動的 gateway；desktop 關窗只 detach。gateway 已在跑時 desktop 預設連上它；沒有 gateway 時維持內嵌模式，`--start` 才先啟動一個。Rejected：desktop 一律自動啟動 gateway——一個唯讀的「開視窗」動作會在背後 provision 一個後端，且讓既有 F5 的殼層交接多出未被要求的副作用。Rejected：desktop 結束時順手停 gateway——使用者的背景工作會被視窗關閉帶走。
- **D6 控制憑證**：每次啟動產生，只存在擁有者可讀的狀態紀錄，僅用於控制面。Rejected：固定憑證或寫進日誌——本機的其他程序可以重放。
- **D7 更新範圍**：只同步 home 的 bundled 清單與我方連結，不自我替換交付樹。Rejected：`update` 順便 `git pull` 或重裝 npm 套件——把交付與執行中的程式綁在一起，失敗不可逆。
- **D8 測試邊界**：Linux 可跑的（F1–F5、F7、installer、gates）進容器；F6 的 Electron／圖示與 launchd 留在 macOS。Rejected：全部進容器——Linux 容器無法驗證 macOS Electron 行為。
- **D9 命令面**：`start`、`stop`、`restart`、`status`、`logs`、`gateway`、`desktop`、`tui`、`install`、`update`、`uninstall`、`doctor`、`plugin`、`help`、`version`；其餘轉交啟動器。Rejected：只做 `start/stop`——使用者仍要記住安裝與更新。
- **D10 說明的位置**：`uniterra help` 由 CLI 自己印，不轉交 dsh。Rejected：把 help 轉給 dsh——使用者看到的是啟動器的旗標，不是產品的生命週期。

## 8. External interface

| Surface | Who uses it | What they see | What they see on error |
| --- | --- | --- | --- |
| `uniterra --help` / `uniterra help <command>` | 使用者 | 命令清單、每個命令的用法、退出碼 | 未知命令列出最接近的合法命令，非零退出 |
| `uniterra install` | 使用者 | 已登記的命令路徑、補完、下一步 | 衝突路徑與可重跑的指示 |
| `uniterra start` / `gateway` | 使用者 | 網址、狀態、停止方式；前景時日誌 | `already-running` / `bind-failed` / `home-unusable` |
| `uniterra stop` / `restart` | 使用者 | 已停止或已重啟 | `stop-forced` 或程序不存在的說明 |
| `uniterra status` / `logs` | 使用者 | 執行中／已停止、位址、啟動時間、版本；日誌 | 尚未啟動過 |
| `uniterra desktop` | 使用者 | 連上既有 gateway 的視窗 | `gateway-unreachable` / `version-mismatch` |
| `uniterra tui` / 裸命令 | 使用者 | 與今日相同的終端介面 | 與今日相同的啟動檢查拒絕 |
| `uniterra update` | 使用者 | 變更摘要 | `update-needs-stop` / `manifest-unreadable` / `update-failed` |
| `uniterra uninstall` | 使用者 | 已移除的登記；home 是否保留 | 執行中拒絕，先停止 |
| `uniterra doctor` | 使用者 | 安裝登記、home、gateway 狀態、工具鏈 | 各項的具名失敗 |
| 容器 runner | 維護者／CI | 通過的模型與 gates、生成目錄 | 映像或測試的具名失敗 |

## 9. Not in this change

- **N1** TUI 的遠端模式：TUI 不是本樹的程式，改動無法由本樹守住；本輪只保證它不被拆分的副作用影響。
- **N2** desktop 原生 IPC 的完整代理：檔案拖放、平台帳號內嵌、更新任務、離開前工作檢查在外部模式下只保證「具名降級」，不保證等價。
- **N3** 非 loopback 的多人 gateway：本輪只做單一使用者的本機後端；遠端存取、TLS 與多使用者授權不在內。
- **N4** 自我更新與簽章：`update` 只同步 home，不替換交付樹，也不處理 macOS 簽章或公證。
- **N5** 既有七個流程模型的決策表重寫：本輪只加隔離邊界與 gateway 的新流程，不改舊模型的判定詞。
- **N6** Windows：與今日相同，desktop 與 launchd 行為只承諾 macOS。

## 10. Handover

- Defaulted decisions：
  - **`update` 不自我替換交付樹**（D7）— defaulted — vetoable until work starts；替代方案是把 `git pull` 與重裝綁進 update，但失敗不可逆且與執行中的 gateway 衝突。
  - **`uninstall` 預設保留 home，刪除要再確認** — defaulted — vetoable until work starts；替代方案是連 sessions 一起刪，對使用者不可逆。
  - **`doctor` 是唯讀命令** — defaulted — vetoable until work starts；替代方案是順便修復，會讓診斷與變更混在一起。
  - **gateway profile 與 desktop profile 的成員清單分開宣告** — defaulted — vetoable until work starts；替代方案是共用一份清單，但 desktop 的 Electron 專屬成員不該進 gateway。
- Next: `pdd-review`, once the change is built.
