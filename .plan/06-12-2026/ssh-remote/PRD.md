# SSH 遠端連線（issue #71–#77）實作規劃

- 狀態：規劃完成，待董事長拍板後可依批次動工
- 作者：Faber（技術總監）
- 日期：2026-12-06
- 依據：`proposals/uniterra/2026-12-06_SSH遠端連線_定稿_PRD.md`（v1.0）、`..._做成插件_SPEC.md`（Vitruvius）、GitHub issue #72–#77
- 閱讀前提：本文只寫「怎麼做得到、怎麼證明做到了」。產品要什麼以 PRD 為準，架構是否長期成立以 Vitruvius 的 canon 為準。

---

## 0. 先講三件會改變排序的事

寫這份規劃時重新開檔核實程式碼，發現三件 PRD 與 issue 都沒有指出的事。它們不推翻設計，但**改變了批次順序**。

### 0.1 「核心加一格 `remote`，行為委派給 bundle」在今天沒有現成通道

PRD §3.6 說核心加一個 `case 'remote':`，行為完全委派給 bundle。**這個通道今天不存在。**

- `bin/uniterra:39` 是 `import { commandSpace } from './lib/space.mjs'`——`space` 這個 bundle 的命令，是**核心直接 import 並呼叫**的（`bin/lib/space.mjs:188`）。
- bundle 側的 `@deepseek-ai/dsh-cmdline`（`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:15`）原始碼明寫：**"No row has launcher-level command-line status."**——bundle 拿到的只有 launcher 旗標之後的 `cmdlineArgs`，它可以擁有自己的 `--help` 與旗標，**但註冊不了頂層命令名**。

**後果**：`remote` 這九個子命令的實作，「住在 bundle」在今天只能是兩種之一——(a) 核心 `import` bundle 套件匯出的函式（照 `space` 先例），(b) 核心 `runLauncher(['--profile','uniterra', ...])` 把參數轉給 bundle。兩者的**載入時機、失敗形態、以及「bundle 不在時能否給出 `remote-plugin-missing`」都不同**。

PRD §9 第 4 項「桌面如何請求 CLI 的具體通道」留給實作，這沒錯；但**同一個洞在 CLI 側也存在，而 PRD 沒把它列為留給實作**。這要進 #74 的設計，不是實作細節。

### 0.2 桌面拿後端位址的唯一通道是「啟動時的環境變數」，這對 #77「就地切換」是硬限制

- `main.ts:580`：`const gatewayState = process.env.UNITERRA_GATEWAY_STATE`
- `main.ts:582`：有值 → `new DesktopRemoteHost(gatewayState)`；無值且已打包 → `EnsuredGatewayHost(ensureGateway(...))`

也就是說 **host 的種類在視窗建立時就決定了**。好的部分是 `DesktopBackendController`（`backend-controller.ts:60` 的 `start`、`:104` 的 `stop`）可以 `stop()` 後再 `start()`，而 `createHost`（`:44`）是**每次 start 都重新呼叫的工廠**。

**後果**：就地切換在架構上做得到，但需要一個新 seam——把 `createHost` 從「建構時固定的三元分支」改成「讀 `remote.json` 的 `current` 決定」。這是 #77 的主要工程量，不是「加一個按鈕」。

### 0.3 `ssh2` 不在 lockfile，且產品沒有任何憑證儲存能力

- `grep -c ssh2 pnpm-lock.yaml` → **0**。沒有既有的 ssh 依賴。
- `vendor/dsh-harness/apps/desktop/src/` 中 `keychain`／`keytar`／`safeStorage`／`SSH_AUTH_SOCK` 全部**零命中**。桌面的 keychain 字樣只出現在**簽章打包腳本**（`scripts/macos-signing-keychain.mjs`），與使用者憑證無關。

**後果**：#76 的「記住密碼存系統憑證」是**從零建**，不是接既有的。PRD 把它寫成一句「存系統憑證」，實際是 macOS `security` 指令／Linux `secret-tool` 的分支實作，加上 CLI 與桌面兩邊都要能讀。

---

## 1. 依賴與排序

### 1.1 真實依賴圖

issue 自己寫的依賴是：#72 是全部的前置，其餘五張「Related to #72」。但依賴的**粗細度不同**，這決定能不能並行：

```
                          ┌──────────────────────────────┐
                          │ #72 驗證七項假設（產出事實文件） │
                          └──────────────┬───────────────┘
                                         │
          ┌──────────────────────────────┼──────────────────────────────┐
          │ 只有 V1/V3/V5 會改變 #75 的實作                       │
          │ V2 會改變 #76 的實作                                   │
          │ V4/V6/V7 只影響固定埠策略（#73 的欄位與 #75 的驗證）     │
          │                                                         │
          ▼                                                         ▼
  ┌───────────────┐   強依賴    ┌───────────────┐   強依賴    ┌───────────────┐
  │ #73 remote.json│ ─────────► │ #74 CLI 九子命令│ ─────────► │ #75 隧道+lifecycle│
  │ + 單一讀寫模組 │             │ + 雙向命令檢查  │             │                │
  └───────────────┘             └───────┬───────┘             └───────┬───────┘
          │                             │                             │
          │ 強依賴                       │ 弱依賴（共用句子表）          │ 弱依賴
          ▼                             ▼                             ▼
  ┌───────────────┐             ┌───────────────┐             ┌───────────────┐
  │ #76 認證與憑證 │             │ #77 桌面體驗   │ ◄─────────── │ 兩者都需要    │
  │               │ ──────────► │               │  #75 的隧道   │ 連線狀態與句子 │
  └───────────────┘   強依賴    └───────────────┘              └───────────────┘

  ┌───────────────────────────────────────────────────────────────────────────┐
  │ #71 移除 dsh-im —— 與上面六張「零依賴」，可完全獨立並行                     │
  └───────────────────────────────────────────────────────────────────────────┘
```

### 1.2 依賴性質（哪些是真依賴，哪些只是「相關」）

| 從 → 到 | 性質 | 理由（檔案級證據） |
|---|---|---|
| #72 → #73 | **弱**（只需 V4） | #73 要寫 `localPort`，而 `localPort` 的合法性建立在「`listen(n)` 真的綁 `n`」上，即 V4。V4 是 Node 一行測試，**不必等整套 #72 做完** |
| #72 → #74 | **弱**（不需任何結果） | #74 是命令面、`--json` 形態、gate 雙向化。句子表（F1–F10）先寫成資料，`reason` 字串是 PRD 定死的，**與 ssh2 是否可用無關** |
| #72 → #75 | **強** | V1（`forwardOut` 能否辨識本機綁定失敗）與 V3（`err.code` 是否可列舉）直接決定實作路線；V5 決定功能是否存在 |
| #72 → #76 | **強** | V2（agent 簽章）決定「單路徑還是雙路徑」。這是 PRD 明寫「唯一需要兩案並存」的地方 |
| #73 → #74 | **強** | 九個子命令全部讀寫該記錄；沒有模組就沒有可被命令操作的對象 |
| #73 → #75 | **強** | 隧道要讀 `localPort`／`remotePort`／`auth` |
| #73 → #76 | **強** | `auth.credentialRef` 的形狀由 #73 定 |
| #74 → #75 | **強** | `connect`／`disconnect` 的參數與退出碼由 #74 定 |
| #74 → #77 | **弱／強混合** | 桌面要「請求 CLI」，需要 #74 的 `connect` 存在；但 #77 的「斷線不清空」「機器指標」可以先用假資料做 |
| #75 → #76 | **無直接依賴** | #76 是認證，#75 是隧道；共用一個 `ssh2` Client 工廠，但可先後實作 |
| #75 → #77 | **強** | 切換機器、斷線提示都建立在隧道之上 |
| #71 → 全部 | **無** | 見 1.3 |

### 1.3 #71 是孤島，且它是這七張裡**唯一會改動使用者現有安裝**的一張

#71（移除 `@xmanrui/dsh-im`）在 `manifests/bundled.json` 的 `im-bridge` 成員（`bundled.json` 中的 `"id": "im-bridge"`，`order: 110`，三個 profile 全載）。它與 SSH 零交集。

但有兩個把它和其餘六張**在交付上**綁在一起的點：

1. **都會改 `manifests/bundled.json`**。#72–#77 要新增一個 `ssh` 成員（PRD §3.5），#71 要刪一個 `im-bridge` 成員。同一個檔案、同一個生成器（`scripts/build-bundled.mjs`），同時動會衝突。
2. **#71 的「第一版啟動要報告既有 dsh-im 設定為 inactive」是使用者可見行為**，而 #77 也在改使用者可見行為。兩者都不必一起交付，但**不能在同一批裡同時驗收**。

**建議**：#71 獨立成批，與 SSH 六張完全脫鉤（見 §3 批次 D）。

### 1.4 若 #72 某一項驗不過，哪些後續作廢

| 失敗項 | 作廢範圍 | 保留範圍 | 代價 |
|---|---|---|---|
| **V5**（遠端禁 `AllowTcpForwarding`） | **#75 整個作廢**，連帶 #77 的「切換機器」失去意義（#77 仍可做「本機機器指標」但無遠端可切） | #73、#74 仍成立（記錄與命令面不依賴隧道） | 回到董事長重新決定。**這是唯一會讓產品定義改變的失敗** |
| **V3**（`err.code` 不可用或太粗） | #75 的「十種失敗從 `err.code` 映射」作廢，退為字串映射 | #73、#74 完全不受影響；#76 的句子表保留（句子還是要，只是判定來源不同） | 測試成本上升一個量級（SPEC §9.6 的論證） |
| **V1**（`forwardOut` 無法辨識本機綁定失敗） | #75 的 N2／`local-port-in-use` 映射作廢 | 其餘相同 | 同 V3 |
| **V2**（agent 簽章不通） | **不作廢任何東西**，但路徑變雙路徑（系統 ssh fallback） | 全部保留 | #76 工程量增加，且「失敗分類」在 agent 路徑上退回字串 |
| **V4**（`listen(n)` 不綁 `n`） | **#73 的 `localPort` 欄位語意作廢**；#75 的「桌面自己算位址」整條簡化作廢 | 命令面與記錄其他欄位保留 | **這是 §1.4 唯一會回頭影響 #73 的一項**，所以 V4 必須最先做（它是 Node 一行，成本趨近零） |
| **V6**（`origin` ≠ 請求埠） | #75 的 A29 等式判準作廢，改為「記錄實際綁定值」 | 其餘保留 | 低 |
| **V7**（兩 home 不能同跑 gateway） | 若**今天就不行** → 不是本功能引入，不需處理；若**今天可以而固定埠破壞它** → #73 的**埠配置策略**要改成 per-home | 其餘保留 | 中 |

**結論**：真正會讓後續作廢的只有 **V5、V3、V1 打向 #75**，以及 **V4 打回 #73**。V6、V7 只改判準，不改結構。

### 1.5 可並行處

- **#71 ∥ 全部其餘**（零依賴，獨立批次）
- **#73 ∥ #74 的「句子表 + gate 雙向化」**——#74 有一半（F1–F10 句子資料、`check-cli-lifecycle` 雙向化、`remote-plugin-missing`）不讀 #73 的模組
- **#76 ∥ #75**——兩者共用 `ssh2` 包的引入（誰先做誰建 `packages/uniterra-ssh/src/client.js` 的連線工廠），但邏輯各自獨立
- **#77 的「機器指標 + 斷線不清空」∥ #75**——可用假 host 先做，最後接線

---

## 2. 每個 issue 的實作方向

規模單位：**S** ≈ 半天以內、**M** ≈ 1–2 天、**L** ≈ 3 天以上。行數是量級，不是承諾。

### #73 — `remote.json` 記錄與單一讀寫模組（P0，M）

**改哪個模組**

- **新增** `packages/uniterra/src/remote-record.js`（核心，照 `app-record.js` 的位置與形狀）。
  - `remoteRecordPathOf(home)` → `join(home, 'remote.json')`。**不要**放進 `bin/lib/paths.mjs` 的「重複一份」區——那一段的註解是給「gateway 套件尚未可解析前就要命名路徑」用的，遠端記錄沒有這個約束，第二份就是 PRD §4.3「只有一個模組」的直接違反。
  - `readRemoteRecord({ home })` → `{kind:'ok',record} | {kind:'absent'} | {kind:'unreadable',detail} | {kind:'unsupported',schemaVersion}`。四態，**`unreadable` 絕不返回空清單**（PRD §4.3「壞檔不刪」）。
  - `writeRemoteRecord({ home, record })` → **整段照抄 `app-record.js:149`–`:154`**：`temporary = \`${path}.${pid}.tmp\`` → `writeFileSync` → `renameSync` → catch 時 `rmSync(force)` 再 throw。額外加 `mkdirSync(dirname, {recursive:true, mode:0o700})` 與檔案 `mode: 0o600`（issue #73 驗收第 1 條）。
  - `assertSupported(record)`：`schemaVersion !== 1` → 回 `unsupported`，**呼叫端不得寫回**（驗收第 3 條）。
  - `pickFreeLocalPort({ from = 49152, to = 65535 })`：用 `net.createServer().listen(port,'127.0.0.1')` 逐一試，成功即 `close()` 並回傳該埠。**這裡不決定「要不要避開 3000/5173/8080」**——它們都在 49152 以下，range 本身已避開，PRD §4.4 的「避開」是自動成立的，不需要一張黑名單。
  - 欄位驗證：15 個欄位的一次性 `isRemoteEntry()`；`localPort`／`remotePort` 必須落在 `49152–65535`。

- **改** `packages/uniterra/src/index.js`：匯出上述函式（供 CLI 與桌面共用）。
- **改** `packages/uniterra/src/*.test.mjs` 新增 `remote-record.test.mjs`。

**規模**：約 300–400 行含測試。**S–M**。

**風險**

1. **`current` 的單獨寫入會與「整份 write」競爭**。`remote use` 只改 `current`，但如果它走「讀→改→整份寫」，一個同時在跑的 `remote add` 會被覆蓋。**這是我認為 #73 最實質的風險**，issue 沒寫。見 §4.1。
2. **`hostKeyFingerprint` 的寫入者**。PRD 欄位表寫「`add`（首次連線時寫入）」，但 `add` 時還沒連過，所以實際寫入者是 `test`／`connect` 路徑（bundle）。於是 #73 的模組必須允許「由 bundle 寫入單一欄位」——與第 1 點是同一個併發問題。
3. **桌面端的寫入**。PRD §3.5 說桌面要能讀；issue #73 沒有明說桌面是否要**寫**。如果設定頁能新增（#77 的 out of scope 寫「建立與編輯連線是 settings page，其 own surface」），那桌面也要寫。**這決定模組要不要跨進程鎖**。見 §4.1。

**建議先決**：與董事長／Praxis 確認「桌面設定頁是否直接寫 `remote.json`，還是只透過 CLI」。這一句沒定，#73 無法決定要不要鎖。

---

### #74 — CLI 九個子命令、核心一個字、雙向命令檢查（P0，L）

**改哪個模組**

- **新增** `packages/uniterra-remote/src/commands.js`（bundle 側）——九個子命令的實作本體，每個回 `{ok, ...}` 或丟具名失敗。
- **新增** `packages/uniterra-remote/src/messages.js`——**F1–F10 ＋ N1／N2 的單一來源**。這一份被 CLI 與桌面同時 import，是「逐字相同」的**唯一**做法（PRD §2.4）。形狀建議 `{ reason, sentence: (facts) => string, hint, nextStep }`。**不要**兩邊各寫一份再比對——比對會漂移，共享不會。
- **改** `bin/uniterra` 的 `dispatch` switch（`async function dispatch` 起於 `:670`，`switch (first)` 在 `:684`）→ 加 `case 'remote':`。**處理方式取決於 §0.1 的決定**：
  - 走 (a) `import { commandRemote } from '../packages/uniterra-remote/src/commands.js'`——照 `space` 先例，最直接，但核心就多了一個對 bundle 的 import，且 bundle 不存在時 import 會 throw（需要在 `try` 裡捕捉成 `remote-plugin-missing`）。
  - 走 (b) `runLauncher(['--profile','uniterra', ...])` 轉發——與 `plugin` 同形，但 launcher 啟動一整個 profile 只為跑一個命令，而且 dsh 側沒有頂層命令名（`cmdline/src/index.ts:15`），參數會被當成 app arg，需要 bundle 自己認 `remote` 這個字。
  - **我的判斷**：走 (a)。理由：`space` 已是先例（`bin/uniterra:39`、`bin/lib/space.mjs:188`），(b) 要繞一個 `dsh` 明確說不支援的界限。**但這要與 Vitruvius 確認**——它關係到「核心不變胖」那條原則的邊界在哪。
- **改** `bin/lib/help.mjs:8`–`12` 的 `COMMANDS` → 加一個 `'remote'`；`DETAILS` 加 `remote` 的 help（`uniterra help remote` 要列出九個子命令與退出碼）。
- **改** `scripts/check-cli-lifecycle.mjs:59` 起的 `commands` 陣列 → 加 `'remote'`；並**改寫 `checkCommands()`（`:115`）為雙向**：
  - 現況：`for (const command of commands) { require(helpSource, ...); require(source, "case '<cmd>':", ...) }` —— 只有「清單 → 兩邊都要有」一個方向。
  - 新增反向：從 `bin/uniterra` 的 `dispatch` 抽出所有 `case '...'` 字面值（正規式 `case '([a-z-]+)':`），要求每個都在 `commands` 裡。**注意**：`help`／`version`／`-h`／`--help`／`-v`／`--version` 在 switch 裡是 `case` 但不是「命令」（它們在 `assertProductHome` 之前回答），要顯式列白名單。
  - 新增第二條 gate：掃 `help.mjs` 的 `remote` 子命令清單，比對 `packages/uniterra/src/remote-record.js` 匯出的可變欄位集合，**每個可變欄位至少一個子命令能改**（PRD §5.3、issue 驗收第 7 條）。做法：在 `remote-record.js` export `MUTABLE_FIELDS = [{field:'host', changedBy:['add','edit']}, ...]`，gate 讀它。

**規模**：九個子命令各 20–60 行，加句子表、加測試、加 gate 改寫。**L**（約 900–1200 行含測試）。

**風險**

1. **§0.1 的通道決定**，見上。
2. **`--json` 失敗也要給 JSON**：今天的 argv 錯誤路徑是 `throw new CliError` → `bin/uniterra` 末端 catch 印**散文**（`bin/uniterra` 末端 `catch (error)` 區塊）。所以「失敗也走 JSON」不能靠舊路徑，`remote` 的每個子命令要在自己的 handler 內判斷 `--json` 並自己印。**這一條要寫進 #74 的實作備註，issue 沒寫。**
3. **`check-user-messages.mjs` 會擋人話**。它的 `SOURCES`（`:64` 起白名單）目前不含新模組，一旦加入就會掃；`FORBIDDEN`／`PRD_FORBIDDEN` 含 `record`、`home`、`state.json`、`profile`、`loopback`。**F1–F10 的中文句子不受影響**，但 `--json` 的 `detail`／`hint` 若用英文寫且含這些字，gate 會紅。要嘛把新模組排除在 `SOURCES`（不誠實），要嘛讓英文 detail 避開這些詞。**建議後者**，並在 #74 的驗收裡跑 `node scripts/check-user-messages.mjs`。

---

### #75 — 隧道、固定埠、遠端 lifecycle（P0，L）

**改哪個模組**

- **新增** `packages/uniterra-remote/src/tunnel.js`（bundle 側）
  - `openTunnel({ host, username, port, privateKey/passphrase/agent, localPort, remotePort, hostVerifier })`：
    1. `new Client().connect(...)`（ssh2）
    2. `net.createServer()` → `listen(localPort, '127.0.0.1')`——**先 listen 再 forwardOut**。若 listen 失敗 → `local-port-in-use`（V4 決定這條是否成立）
    3. 每個本機連線 `conn.pipe(client.forwardOut(...)).pipe(...)` 雙向 pipe
    4. `keepaliveInterval`／`keepaliveCountMax`（沿用 SPEC §9.8 的建議值）
  - `closeTunnel()`：`server.close()` → `client.end()`
  - `hostVerifier`：TOFU，首次把 `SHA256:` 指紋寫進 `remote.json` 的 `hostKeyFingerprint`（**寫入者問題同 §4.1**）
- **新增** `packages/uniterra-remote/src/remote-lifecycle.js`
  - `requestRemoteStart({ client, remotePort, approve })`：
    - 未給 `--approve-remote-start` → 丟 `remote-backend-down`，**不執行任何遠端命令**
    - 已給 → 經 SSH `exec` 遠端指令 `uniterra start --port <remotePort>`
    - **遠端指令要用哪個 `uniterra`**：PRD 假設遠端 PATH 上有。若沒有 → `remote-cli-failed`（F9）。**不要**自己猜路徑。
  - `verifyPortAgreement({ stateJson, recordedRemotePort })`：`new URL(origin).port !== recordedRemotePort` → `remote-port-mismatch`（PRD §4.5）
- **改** `packages/uniterra-remote/package.json`（新增，`uniterra-remote`），`dependencies` 加 `ssh2`。
- **改** `manifests/bundled.json`：新增成員 `{ id:'remote', bundle:'uniterra-remote', origin:'own', order: 36, profiles:['desktop','gateway'] }`（照 `space` 的 `order: 35` 緊接其後）。
- **改** `packages/uniterra/src/commands.js`（或 `commands` 所在）→ `connect`／`disconnect` 呼叫 tunnel。
- **改** `scripts/check-runtime-environment.mjs` 的假設：**開 SSH 子進程（若走 fallback）必須用 runtime bundle 給的環境，不能自己讀 `process.env`**（SPEC §3.2 的約束）。而 `bin/lib/paths.mjs:141` 的 `childEnvironment` **本身就 `...process.env`**——那是核心既有的允許例外；**新 bundle 內不得再寫一份**，否則 `REQ-A-C-1` 的 gate 會紅。

**規模**：**L**（約 700–1000 行）。

**風險**

1. **`ssh2` 引入要進 `pnpm-lock.yaml`**，且要驗 `check-vendor-audit.mjs` 不會因此紅。（原文另提 `check-bench-monopoly.mjs`，該 gate 與 `testing/` 已於 2026-12-06 一併刪除。）**先跑一次 gate 再加依賴**，才能分清是不是自己弄紅的。
2. **遠端 gateway 的 parent 驗證（A27）**：本機 CLI 經 SSH 執行遠端 `uniterra start`，遠端 CLI 再 detach 一個 gateway。**A27 要求遠端 gateway 的 parent 是遠端 CLI**——但 `startGateway` 是 detached spawn（`bin/lib/gateway.mjs` 的 `spawnDetached`），detach 後 parent 會變成 `launchd`/`init`。**這條驗收標準今天的實作方式根本不可能滿足**（本機的 gateway 也同樣是 detached）。見 §4.4。
3. **token 不得進 SSH 參數或磁碟**（A25）。SSH 參數只含 host／user／port，token 在 HTTP 請求行內，這條天然成立；但**若實作把 URL 存進隧道狀態檔以求「重連不必重取」，就違反 PRD §4.6**。實作時**不要**寫任何隧道狀態檔。

---

### #76 — 認證：key、agent-held key、密碼（P1，L）

**改哪個模組**

**實作現況（2026-12-06，本輪補完）**：`keys.js` 的 `listKeys({ directory })` 是唯一的 key 清單來源，
`bin/lib/remote.mjs` 的 `remote keys` 與桌面讀的是同一個函式。指紋用 `fingerprintOf`（`SHA256:` 加 base64 去 padding），
**實測與 `ssh-keygen -lf` 逐字相同**；受密碼短語保護的私鑰仍列出並標 `needsPassphrase`。
密碼短語的判定在 `packages/uniterra-remote/src/gate.js` 的 `inspectKey`：讀 `parseKey` 的**回傳值**（它 resolve 一個
`Error`，不 throw）。`password-rejected` **沒有任何產生者**，理由與實測見 `VERIFICATION.md` 的 V3——那不是漏接，
是量測後認定不可達；PRD §2.4 已如實記錄並加上 F6b。

- **新增** `packages/uniterra-remote/src/keys.js`
  - `listLocalKeys()`：掃 `~/.ssh/` 的 `id_*`、`*.pub`，用 `ssh2.utils.parseKey()` 取型別與指紋（`ssh2` 有 `ssh2.utils.parseKey`，需以實測確認 API 名）。**桌面與 CLI 共用同一份**，否則指紋格式會不一致。
  - `listAgentKeys()`：`ssh2` 的 `agent:'pageant'|'openssh'` + `SSH_AUTH_SOCK`。**V2 決定這條是否可用**。
  - `keySentenceOf(reason)`：F2/F3/F4/F5 的句子，**與 #74 的 `messages.js` 同一份**，不是第二份。
- **新增** `packages/uniterra-remote/src/credentials.js`——系統憑證
  - macOS：`security add-generic-password -a <credentialRef> -s uniterra -w <secret>` / `find-generic-password -w` / `delete-generic-password`
  - Linux：`secret-tool store/lookup/clear`
  - **兩者都用 `execFile` 傳參，不經 shell**（密碼不得出現在 argv 的 shell 解析中；`security -w` 的值仍會在 argv——需改用 `-i` stdin 或 `secret-tool` 的 stdin 避免）
  - 這**不在任何既有模組**（§0.3），全新。
- **改** `packages/uniterra/src/remote-record.js` 的驗證：`auth.kind:'key'` 時 `credentialRef` 若指向 passphrase 才合法；`kind:'password'` 時 `credentialRef` 可為 null（不記住）。
- **改** `packages/uniterra-remote/client/`（桌面的設定頁，見 #77 的邊界）。

**規模**：**L**，且**依賴 V2**。

**風險**

1. **V2 若不成立**，`useAgent` 這條路要改成 spawn 系統 `ssh`——屆時「失敗分類」在 agent 路徑上**又回到字串映射**。V2 本身通過了（見 `VERIFICATION.md`），但 F2（使用者名稱錯）與 F3（key 被拒）的分離**在 OpenSSH 下做不到，與走哪條路無關**——這一條已於 2026-12-06 定案，見本節末「#76 的驗收第 7 條」。
2. **「指紋尾碼」要顯示給使用者**（F3 句子）。`ssh2` 的指紋格式（`SHA256:` base64）與 `ssh-keygen -lf` 的輸出格式**可能不同**。若不同，使用者在 `authorized_keys` 裡比對會失敗。**必須以 `ssh-keygen -lf` 為準**，`ssh2` 只做內部比對。
3. **macOS keychain 的 agent key 沒有實體 key 檔時，`ssh2` 的 `agent` 選項需要 `SSH_AUTH_SOCK`**。桌面（Electron）進程由 launchd 啟動，**不一定繼承使用者的 `SSH_AUTH_SOCK`**。這是 V2 之外的一個環境問題。**已於 2026-12-06 實測**：launchd 的 user session 裡 `SSH_AUTH_SOCK` **有設定**，Finder 啟動的桌面會繼承它。

#### #76 的驗收第 7 條 —— 已定案（2026-12-06，董事長裁定）

**原條文**要求「使用者名稱錯」與「key 被拒」給出**兩句不同的話**。

**這條按字面做不到。** 在真實 OpenSSH sshd 上實測（`VERIFICATION.md` 的 V3）：

| 情況 | `err.code` | `err.level` | `err.message` | `methodsLeft` | `partialSuccess` |
|---|---|---|---|---|---|
| 使用者名稱錯 | **`undefined`** | `client-authentication` | `All configured authentication methods failed` | `null` | `null` |
| key 被拒 | **`undefined`** | 同上 | 同上 | `null` | `null` |

**逐欄相同。** 這是 OpenSSH 的刻意設計——伺服器不告訴你使用者名稱存不存在，否則就成了帳號探測工具。**與用 `ssh2` 還是系統 `ssh` 無關**，換哪條路都一樣。

**定案（A）**：產品**不猜**。新增 reason `auth-rejected`，句子同時點出兩種可能並給下一步：

> 「X 沒有接受這次連線。這台機器分不出是使用者名稱不對，還是這把 key 不被接受——你登入後檢查這兩件事就好。」
> 下一步：「檢查使用者名稱與授權的 key」

`user-rejected` 與 `key-rejected` **保留**，給產品真的知道是哪一種的情況（例如使用者自己在設定裡指定了以密碼登入卻被拒）。

**為什麼不選 B（維持分類、接受猜錯）**：這與產品一路的原則衝突。產品堅持「每一句失敗都是使用者能照著做的一句話」；在這裡**明知**分不出來還講一半機率錯的原因，等於叫人白跑一趟。講「兩種可能」是誠實的，也一樣能行動。

**實作位置**：`packages/uniterra-remote/src/tunnel.js` 的 `classifyClientError`（`level === 'client-authentication'` → `auth-rejected`），句子在 `packages/uniterra/src/remote-messages.js`。**已落地。**

**要改 #76 的驗收條文**（GitHub issue 由 Praxis 開）：第 7 條從「兩句必須不同」改成「認證失敗時不得指名單一原因；`user-rejected` 與 `key-rejected` 只在產品確實知道時使用」。

---

### #77 — 桌面：機器指標、就地切換、斷線不清空（P1，L）

**改哪個模組**

- **改** `vendor/dsh-harness/apps/desktop/src/main.ts:578`–`:600` 的 backend 三段分支：把「哪個 host」從建構時常數改成 **由 `remote.json` 的 `current` 決定**的 factory，保留原本三段的語意作為 factory 內的三個 case。
- **改** `vendor/dsh-harness/apps/desktop/src/backend-controller.ts`：**不需要改**——`stop()`（`:104`）→ `start()`（`:60`）已可重入，`createHost`（`:44`）每次呼叫。這比預期好。
- **新增** `vendor/dsh-harness/apps/desktop/src/remote-switch.ts`：`switchTo(name)` → 先 `backend.stop()` → 改 `remote.json.current` → `backend.start()` → `navigateMain(url)`（`main.ts:559` 已有 `navigateMain`）。
- **新增** 主視窗的機器指標（renderer 側；`packages/uniterra-remote/client/`）
- **新增** 斷線狀態機：退避 1/2/4/8/16 秒、顯示第 N 次、停止。

**規模**：**L**，且**大半在 vendored 樹內**。

**風險**

1. **改 `vendor/dsh-harness` 會與 `check-vendor-audit.mjs` 衝突**。vendored 樹的差異被 gate 釘住（SPEC §9.5 提到 `check-vendor-audit.mjs`）。**動 vendored 桌面碼之前必須先確認這條 gate 的規則**——這是 #77 的頭號成本，issue 完全沒提。見 §4.3。
2. **「斷線不清空」與 Electron 的 `navigateMain`**：斷線時若觸發 `loadURL` 會清空畫面。**正確做法是不 navigate**，只在原 document 上疊一層提示。這與「切換機器要 navigate」是相反方向，容易寫反。
3. **`current` 由誰寫**：桌面自己寫，還是呼叫 CLI？若桌面寫，就回到 §4.1 的併發問題；若呼叫 CLI，就要為桌面開一條「請求 CLI」通道（PRD §9 第 4 項留給實作）。**#77 的工程量有一半在這條通道上。**

---

### #72 — 驗證七項假設（P0，M）

**改哪個模組**：**不改產品碼**。產出是一份結果文件＋可重跑的腳本。

- **新增** `testing/remote/`（repo 內，非產品碼）——**註（2026-12-06 後續調整）：`testing/` 整個目錄已刪除，這批腳本從未建立；下述驗證實際是在 `/tmp/shimbin` 與臨時 home 上做的，見 `VERIFICATION.md`。**：
  - `V4.mjs`：`net.createServer().listen(52304)` → 印 `address().port`。**一行**。
  - `V6.mjs`：scratch `DSH_HOME` 起 gateway `--port 52304` → 讀 `state.json` → 印 `origin`。
  - `V7.mjs`：兩個 scratch home 各起一個 gateway → 印兩邊 `origin`。
  - `V1.mjs` / `V3.mjs` / `V2.mjs`：需要測試 sshd。
  - `V5.mjs`：`ssh -L`，可用系統 ssh（驗伺服器政策，不驗我們的實作）。
- **執行環境**：V4／V6／V7 原定用 `testing/docker/run.sh` 的既有容器（**該容器已於 2026-12-06 隨 `testing/` 刪除**；實際做法是臨時 `HOME` 與 `/tmp/shimbin` 的 shim，見 `VERIFICATION.md`）。V5／V1／V2／V3 需要一台真 sshd（Linux 容器內起 sshd 即可）。
- **產出**：`proposals/uniterra/_verification/…`——**不，** 那是 Ergon 的地盤。**給我**：`reports/2026-12-XX_SSH七項驗證_REPORT.md`；或交 Ergon 產 `_verification/`。

**規模**：**M**（腳本 S，真正的成本在取得一台可任意改 sshd 的測試機）。

**風險**

1. **V2 需要 macOS + keychain**，Linux 容器給不了。要嘛在董事長的 mac 上用**臨時 `HOME`** 跑（不是 `DSH_HOME`——`SSH_AUTH_SOCK` 與 keychain 是 `HOME` 級的），要嘛承認 V2 未驗、留待董事長自己驗。**這是 #72 唯一不能靠容器完成的一項。**
2. **V5 需要一台「與目標遠端同類」的 sshd**。若董事長的機器是 macOS，用 Linux 容器的 sshd 驗 `AllowTcpForwarding` **不足以代表**——macOS 的 sshd 預設值與 Linux 不同。**要誠實記錄「驗的是哪個平台的 sshd」。**

---

## 3. 分批建議

每批都能**獨立驗收**，且每批結束時產品是可交付狀態。

### 批次 0 — 驗證（#72 的 V4、V5、V6、V7）

**理由**：這四項成本低、不需要 ssh2、且 V4 會回頭影響 #73。**先做這批，#73 就可以開工，不必等整套 #72。**

**驗收**：`reports/` 內一份結果文件，四項各有指令、實際輸出、判定。

### 批次 1 — 記錄與命令面（#73 + #74 不含隧道的部分）

可以並行的兩半：
- **1a**：`remote-record.js` + 測試（#73）
- **1b**：`messages.js`（F1–F10 句子）+ `check-cli-lifecycle` 雙向化 + `remote` 進 `COMMANDS`（#74 的一部分）

**驗收**：issue #73 的九條驗收（其中第 9 條依賴批次 0 的 V4）；#74 的第 6、7、8 條（gate 雙向、注入欄位 gate 會紅、help 列出 `remote`）。

**這批結束時**：`uniterra remote list`／`add`／`edit`／`remove`／`use`／`current` 可用。**沒有連線能力，但 agent 已能管理清單。**

### 批次 2 — 驗證 ssh2（#72 的 V1、V2、V3）

**理由**：#75 與 #76 都要 ssh2，而這三項決定**用不用 ssh2**。V2 只能在 macOS 做，要最早安排。

**驗收**：同批次 0 的格式，三項各有實際 `err.code` 表。

### 批次 3 — 認證（#76）

**驗收**：issue #76 十條。其中「agent key」（第 4 條）、「密碼機」（第 5 條）需要測試機；「no keys 時的說明」（第 3 條）可在臨時 `HOME` 造。

### 批次 4 — 隧道與 lifecycle（#75）

**驗收**：issue #75 十條。A27（parent）有結構問題，見 §4.4，要與 Vitruvius 先談判準。

### 批次 5 — 桌面（#77）

**驗收**：issue #77 九條。其中 1、2、3、4、5、6、7、8 需人眼；9（無遠端時介面不變）可自動。

### 批次 6 — 移除 dsh-im（#71）

**完全獨立**。放最後是為了避免與批次 1–5 搶 `manifests/bundled.json`。

**驗收**：issue #71 八條。

### 批次依賴與交接點

| 批次 | 開始條件 | 結束條件（可交接） |
|---|---|---|
| 0 | 無 | 四項判定寫入文件 |
| 1 | 批次 0 的 V4 | #73 驗收通過；gate 雙向化通過 |
| 2 | 無（可與 0、1 並行） | 三項判定寫入文件 |
| 3 | 批次 1（記錄）＋批次 2（V2） | #76 驗收通過 |
| 4 | 批次 1＋批次 2（V1/V3/V5） | #75 驗收通過 |
| 5 | 批次 4 | #77 驗收通過 |
| 6 | 無 | #71 驗收通過 |

---

## 4. 我自己發現的風險

以下六項是 PRD 與 issue 都沒有寫的。前三項是任務指定的檢查點，後三項是我讀碼時撞到的。

### 4.1 `remote.json` 的併發與舊用戶相容

**(a) 併發：現有寫法會丟資料**

`app-record.js` 的原子寫只保證「讀者不會看到半份」，**不保證「兩個寫者的改動都會留下」**。若 `remote use` 走「讀→改 `current`→整份寫」，同時一個 `remote add` 也在做同樣的事，後寫者會蓋掉先寫者。

**我的建議**：不要引入檔案鎖（現有產品沒有鎖的慣例，`gateway.mjs:71` 的 `acquireStartLock` 是唯一的鎖，且是為啟動流程寫的）。改用**兩份檔案**：

- `<home>/remote.json`：連線清單（`add`／`edit`／`remove` 寫）
- `<home>/remote-current.json`：只有 `{schemaVersion, current}`（`use` 寫）

**但這與 issue #73 驗收第 5 條衝突**——它明寫「`current` 出現在任何其他檔案或儲存都不行」。**所以這是需要董事長裁決的取捨**：

| 方案 | 好處 | 壞處 |
|---|---|---|
| 一份檔（現行 PRD） | 單一真相，驗收條文直接滿足 | 併發丟改動；必須引入鎖 |
| 兩份檔 | 無併發問題 | 違反 #73 第 5 條的字面 |

**我傾向「一份檔 + 鎖」**，因為 `current` 與清單的原子性本身就是產品要的（刪掉正在用的那台時，`current` 必須同時清掉，否則桌面會指向不存在的機器——這是 A11 的驗收）。把 `current` 拆出去反而讓 A11 需要跨兩檔的一致性。

**代價**：要有一個跨進程鎖，形狀可照 `bin/lib/gateway.mjs:71`–`:91` 的 `acquireStartLock`（`openSync(path,'wx')` + 寫 pid + 存活檢查 + 過期清除）。約 40 行。

**(b) 舊用戶相容：今天沒有 `remote.json`，所以沒有遷移**——但有一個**下載**方向的風險：**新版本寫的 `remote.json`，舊版本讀不到**。舊版本不認識這個檔案，所以**不會破壞它**（沒有讀也沒有寫），這點是安全的。真正要防的是**新版本寫入後使用者降版，再升回來**——`remote.json` 若含 `schemaVersion: 1`，舊版本不理它，升回來仍然可讀。**結論：相容性風險低**，但 **issue #73 驗收第 3 條（讀到新版 `schemaVersion` 要拒絕且不覆寫）**必須真的做到「拒絕寫入」，否則降版再升版會丟資料。

**(c) `REQ-A-J-1` 的檢查：`remote.json` 是否違規？**

`REQ-A-J-1` 的語境（`bin/lib/banner.mjs:16`–`:18`）是：

> "The dismissal lives in the user's own file, never in the file another owner rewrites on every start (D7, REQ-A-J-1)."

所以規則是：**使用者的 UI 選擇必須放在使用者自己的檔案，不能放在另一個擁有者每次啟動都重寫的檔案**。

**檢查結論：`remote.json` 不違反，但有一個條件必須守住。**

- `remote.json` 的寫者只有 #73 的模組（`add`／`edit`／`remove`／`use`／`test`），**它不是「每次啟動被重寫」的檔案**——它只在使用者動作時寫。與 `source.json`（installer 重寫）、`state.json`（gateway 每次啟動重寫）性質不同。後者才是 `REQ-A-J-1` 要防的。
- **必須守住的條件**：`remote.json` **不得**被 `install`／`update`／`start` 任何路徑寫入。一旦某個 installer 流程「順手補一下 `remote.json`」，它就變成第二個擁有者。**建議在 `check-cli-lifecycle.mjs` 加一條：`install.mjs`／`update.mjs`／`gateway.mjs` 不得出現 `remote.json` 或 `remoteRecordPathOf`。** 這是把 `REQ-A-J-1` 機械化的做法，issue 沒要求，我建議加上。
- **憑證部分**：`remote.json` 只存 `credentialRef`（名稱），密碼／passphrase 走系統憑證。**這正是 `REQ-A-J-1` 要的方向**——UI 選擇（記住與否、指哪個 key）在 `remote.json`，秘密在金鑰圈。**不違規。**

### 4.2 固定 localPort 與「兩個 `DSH_HOME` 各跑一個 gateway」（V7）

**這是我發現最值得說的一項。**

**今天的實際狀況（讀碼得出）**：
- gateway 的單實例判斷是 **per-home** 的：`readGateway(home)`（`bin/lib/gateway.mjs:98`–`:112`）讀的是 `statePathOf(home)`＝`<home>/gateway/state.json`；`startGateway` 的 `already-running` 只擋同一個 home。
- 啟動鎖 `acquireStartLock(home)`（`:71`）也是 **per-home** 的 `<home>/gateway/start.lock`。
- **沒有任何機器級（machine-wide）的鎖。**
- `webserver` 的 `listen(this.config.port, this.config.host, ...)`（`vendor/dsh-harness/packages/host/webserver/src/index.ts:621`）——**port 為 0 時由 OS 挑，兩個 home 各挑一個，不會撞。**

**所以 V7 的答案可以預先給出，不必等實驗**：**今天兩 home 可以並跑，正是因為 port=0 讓 OS 配了不同埠。**

**而本功能會破壞它嗎？**取決於 `remotePort` 的來源：

- **若 `remotePort` 由「第一次連上時問遠端」決定並寫進 `remote.json`（PRD §4.4 現在的做法）** → 每個 home 的 `remote.json` 各自記錄自己那一台機器，**天然 per-home**，不會撞。✅
- **若實作把它寫死成常數（例如程式裡 `52304`）** → 同一台機器上兩個 home 起 gateway 會**同一個埠**，第二個起不來。❌

**結論：PRD §4.4「不寫死在程式裡」這一句不是風格建議，它是 V7 的唯一保護。** 而 issue #73 的驗收第 9 條（`localPort`「chosen once and stored, not re-derived on every read」）只約束 `localPort`，**沒有對應地約束 `remotePort` 不得是常數**。

**建議**：在 #73 或 #75 的驗收裡加一條**機械檢查**——`grep` 新程式碼中是否有 `49[0-9]{3}`–`65[0-9]{3}` 字面值賦給 `remotePort` 或作為 `--port` 的預設。gate 可加進 `check-cli-lifecycle.mjs`。

**另外一個 V7 的隱藏變數**：`childEnvironment`（`bin/lib/paths.mjs:141`–`:149`）是 `{ ...process.env, DSH_HOME: home, ... }`——它**繼承呼叫者的 `DSH_HOME` 以外的所有環境**。若董事長的 shell 已 `export DSH_HOME=/a`，而在 `/a` 裡跑 `DSH_HOME=/b uniterra start`，子進程拿到的是 `/b`（正確覆蓋）。這一條沒問題。但若遠端 `ssh` 的 `SendEnv` 把本機的 `DSH_HOME` 帶過去，遠端會意外啟動到錯誤的 home——**F8 的遠端自啟必須在 SSH 命令中顯式帶 `DSH_HOME`，或明確不帶**。PRD 沒定，見 §4.6。

### 4.3 桌面改動與 `check-vendor-audit.mjs`

`vendor/dsh-harness` 的差異被 gate 釘住（SPEC §9.5 提到它）。#77 要改 `vendor/dsh-harness/apps/desktop/src/main.ts`（backend 三分支）與新增 `remote-switch.ts`。**這幾乎確定會踩到 vendor audit。**

**我不知道 gate 的具體規則**（沒有讀那份檔案），所以這是**待確認項不是結論**。但它是 #77 能否動工的**第一道門**，必須在批次 5 開始前確認：

- 若 gate 只允許「新增檔案」不允許「修改既有 vendored 檔案」→ #77 必須找一個不改 `main.ts` 的 seam（例如在 `remote-host.ts` 擴充，或透過既有 IPC）。
- 若 gate 有白名單機制 → 要把 `main.ts` 的修改登記進去。

**建議**：批次 5 開始前，先花半小時讀 `scripts/check-vendor-audit.mjs` 並實際跑一次，確認「改 `main.ts:578`–`:600`」會不會紅。**不要假設。**

### 4.4 A27（遠端 gateway 的 parent 必須是遠端 CLI）在今天的實作下不成立

issue #75 驗收第 5 條、PRD §7 A27：

> the gateway process's parent is that machine's own CLI — not the local CLI, and not the desktop.

但 `startGateway` 的 detach 路徑（`bin/lib/gateway.mjs` 的 `spawnDetached`）會讓子進程脫離父進程。**本機的 gateway 也一樣**——它不是 `uniterra` 的子進程，它的 parent 是 launchd／init。

**所以 A27 按字面理解，連本機的既有行為都不滿足。**

**正確的判準應該是**「遠端 gateway 的 **lifecycle 擁有者**是遠端 CLI」，而這在今天是用 `<remotehome>/gateway/state.json`＋`<remotehome>/gateway/start.lock` 表達的——**證據不是 parent pid，是「遠端 home 的 state.json 存在且由遠端 CLI 的啟動流程產生」**。

**這需要與 Vitruvius／Praxis 確認判準修正**，否則 #75 會有一條永遠無法通過的驗收。**建議改為**：遠端 gateway 的 `state.json.home` 等於遠端 home 的路徑，且本機 `uniterra status`（在遠端 home 上）能回答它——這可自動化，且真的驗證了「只有一個 lifecycle owner」。

### 4.5 桌面進程不一定有 `SSH_AUTH_SOCK`（打擊 #76 的主要路徑）

PRD M2b 說「ssh-agent 是第一版必須」。但：

- `ssh2` 的 `agent` 選項需要 `process.env.SSH_AUTH_SOCK`。
- 打包後的桌面由 **launchd** 啟動（不是從使用者的 shell）。macOS 的 launchd 進程**不一定繼承 `SSH_AUTH_SOCK`**——它在登入時由 `launchd` 的 user session 提供，但取決於是否由 shell 登入。
- **若 `SSH_AUTH_SOCK` 缺失，agent 路徑在桌面裡直接不可用**，而 CLI 從終端跑則可用。**這會造成「CLI 能連、桌面不能連」的不一致**，正好違反本功能的核心承諾（兩個入口同一份真相）。

**建議**：這要進 #72 的 V2 擴充——**V2 除了驗「agent 簽章可行」，還要驗「在 launchd 環境下的桌面進程裡 `SSH_AUTH_SOCK` 是否存在」**。若不存在，第一版的 agent 路徑必須走 `uniterra remote connect` 由 CLI 建立隧道（桌面只連 loopback），**而這正好是 PRD 的設計**——所以真正要驗的是「隧道由 CLI 建，桌面不需要 agent」。**這條我認為會通過，但必須寫進 V2 的記錄，否則實作時會誤以為桌面也要能簽章。**

### 4.6 遠端自啟的 `DSH_HOME` 語意未定

PRD §3.4 寫：`ssh <host> 'uniterra start --port <remotePort>'`。但**遠端那台機器可能有多個 home**（V7 正是這個情境）。若遠端 shell 的 `DSH_HOME` 不是預設值，`uniterra start` 會啟動**另一個 home 的 gateway**，而 `remote.json` 記的 `remotePort` 屬於另一個。

**今天沒有欄位記錄「遠端用哪個 home」**。`remote.json` 的 15 個欄位（PRD §4.2）裡沒有它。

**建議**：加一個 `remoteHome` 欄位（預設 `~/.uniterra`），或**明確約定第一版只支援遠端的預設 home**並寫進 F8／F9 的句子。我傾向前者——加一個欄位比事後解釋便宜。**但要與 Praxis 確認**，因為它改的是 PRD §4.2 的欄位表。

---

## 5. 怎麼證明

### 5.1 可自動化的（進 CI／gate）

| 驗收 | 方式 | 引用 |
|---|---|---|
| #73 第 1、2、3、7、8 條 | `remote-record.test.mjs`：臨時 HOME + 壞 JSON + 新版 schema + 兩進程讀寫 + scratch `DSH_HOME` | issue #73 |
| #73 第 4 條（只有一個模組） | **gate**：`grep -rn "remote\.json" --include=*.js --include=*.mjs packages/ bin/` 只能命中 `remote-record.js` | issue #73 |
| #73 第 9 條（埠在範圍內） | 單元測試 + 依批次 0 的 V4 | PRD A28 |
| #74 第 2、3 條（`--json` 可解析、失敗也 JSON） | `jq .` 對每個子命令的成功與失敗輸出 | PRD A14、A15 |
| #74 第 5 條（句子逐字相同） | **結構性**：兩邊 import 同一份 `messages.js`，加一個測試斷言「desktop 與 CLI 的句子函式是同一物件」 | PRD A16 |
| #74 第 6、7、8 條（gate 雙向） | 改 `check-cli-lifecycle.mjs`；測試注入一個「只 dispatch 不列」與「只列不 dispatch」與「新可變欄位」三種汙染，確認各自變紅 | PRD A18、A19 |
| #75 第 8 條（埠不等就拒絕） | 單元測試：假 `state.json` 的 `origin` 埠 ≠ 記錄 → 回 `remote-port-mismatch` | PRD A29 |
| #75 第 3 條（兩埠固定且在同次連線內不變） | 單元測試 | PRD A28 |
| #75 第 9 條（token 不入 argv／磁碟） | 掃 ssh argv 字串與 `<home>` 下所有檔案，找 `?token=` 或 `url` 中的 token 片段 | PRD A25 |
| #75 第 2 條（loopback 防線不放開） | **gate**：`remote-host.ts` 的 `isLoopback` 與 `:56` 的拒絕邏輯不得被刪改（可在 `check-cli-lifecycle.mjs` 加 require） | PRD A23 |
| #76 第 6 條（密碼不入 `remote.json`） | 掃 `remote.json` 全文找已知測試密碼字串 | PRD A6 |
| #77 第 3 條（不產生第二個進程） | 切換前後 `ps` 計數（必要時人工看） | PRD A22 |
| #77 第 9 條（無遠端時介面不變） | 無 `remote.json` 時的 renderer 測試 | issue #77 |
| #72 全部七項 | 原定 `testing/docker/run.sh` 容器（已於 2026-12-06 刪除；實際以臨時 `HOME` + 系統 `sshd` 完成）；V2 另需 macOS | issue #72 |
| #71 全部 | `manifests/bundled.json` 無 `im-bridge`；三個 profile 無 dsh-im；`node_modules` 無 dsh-im；四個 gate exit 0 | issue #71 |

### 5.2 必須人工或測試機的

| 驗收 | 為什麼不能自動 |
|---|---|
| #73 第 5 條（`current` 只在這一檔） | 「不留另一份」是**不存在**的證明，無法窮舉；需 code review 加 `remote.json` 單一寫者 gate |
| #75 第 1、5、6 條（隧道真的通、parent 是遠端 CLI、未授權不啟動） | 需要一台真的遠端+sshd；且 A27 判準待修正（§4.4） |
| #75 第 7 條（重啟遠端後用新 token） | 要真的重啟遠端 gateway |
| #76 第 1、4、5、7 條（`PasswordAuthentication no` 的 key 連線、agent key、密碼機、兩句不同） | 要真的 sshd，且第 4 條要 macOS keychain |
| #77 第 1、2、4、5、6、7、8 條 | 全部是畫面與互動；可半自動（Playwright），但「斷網」「退避 1/2/4/8/16」要人工計時 |
| #72 的 V2 | 需要 macOS + keychain，容器給不了（§4.2 的 V2 補充也在此） |

### 5.3 每批的 gate 清單（每次都要全綠）

```
node scripts/check-cli-lifecycle.mjs
node scripts/check-runtime-environment.mjs
node scripts/check-vendor-audit.mjs
node scripts/check-user-messages.mjs
node --test bin/lib/*.test.mjs packages/*/src/*.test.mjs
```

**注意**：批次 2 引入 `ssh2` **之前**先跑一次全部綠，加入後再跑一次；這樣「紅了是不是我弄的」才有答案。

---

## 6. 五件事的定案（2026-12-06）

董事長授權「有明顯優劣的自行判斷」，以下五件已定案並寫進本節，動工不需再問：

**1. `remote` 命令怎麼進核心 → `import` bundle 匯出的函式，照 `space` 的先例。**
`runLauncher` 要另起一個 dsh 進程，那個進程拿不到本 home 的路徑、`start.lock`、與 `childEnvironment`；而 `bin/uniterra:39` 的 `space` 已經是「核心 import、呼叫 `commandSpace()`」的形式。跟它一致，行為與錯誤分類都在同一個進程裡，才可能做到 PRD 要求的「每一句失敗都是可讀的」。

**2. `current` 與清單 → 同一份 `remote.json`，加寫入鎖。**
issue #73 的規格本來就寫「`current` lives in this file and nowhere else」。拆兩檔會出現「兩份互相矛盾、無人裁決」的狀態，而鎖的成本只是照抄 `gateway.mjs:71` 的 `acquireStartLock` 形狀。**這一條要同時改 #73 驗收第 5 條的字面**：原文只說 `current` 不得出現在別處，要補「寫入是單寫者，第二個寫者被拒絕」。

**3. A27 的判準 → 改成「遠端 home 的 `state.json` 由遠端 CLI 產生」。**
原判準要求 parent 是 CLI 進程，但遠端 gateway 是 detached 的，本機的也一樣——parent 是 launchd。按字面這條永遠為假，不是實作沒做到。

**4. `remoteHome` → 加。**
沒有這個欄位時，F8 的「遠端自啟」只能猜遠端預設 home，猜錯就是啟動了另一個 home 的 gateway——那是資料錯誤，不是風格問題。

**5. vendor audit 是否允許改 `main.ts` → 可以，`main.ts` 已在 divergence 表裡。**
`vendor/dsh-harness/VENDOR.md` 的 divergence 表第 3 列（`apps/desktop/src/main.ts`, `product-home.ts`, …）已經列出 `main.ts`，所以改它是被記錄過的合法路徑。**但改完要更新「Changed vendored files」表裡 `main.ts` 的 SHA-256**，否則 `check-vendor-audit.mjs` 的 read 6 會紅。#77 因此不需要繞道，工程量回到正常範圍。

---

## 7. 我沒有驗證的事（誠實清單）

1. **沒有跑任何測試或 gate**。本文所有檔案行號是讀碼得到的，不是執行結果。每個 `:NNN` 都可以被重讀推翻。
2. ~~沒有讀 `check-vendor-audit.mjs` 的規則~~ → **已讀**（2026-12-06）：`main.ts` 在 divergence 表內，改它是合法的，改完更新「Changed vendored files」的 SHA-256 即可，見 §6 第 5 條。
3. **沒有讀 `ssh2` 的實際 API 文件**；`ssh2.utils.parseKey`、`agent` 選項的確實形式要等 V2／V3 實測。
4. **沒有在董事長的機器上跑任何命令**，沒有動任何進程。
5. **`REQ-A-J-1` 的語境**我以 `bin/lib/banner.mjs:16`–`:18` 的註解為準。`docs/history/eras/` 下同編號的定義**與此不同**（era 10、12、14 各有一個 `REQ-A-J-1`），說明這個編號在不同時代被重用過。**若董事長指的是另一條，§4.1(c) 的結論要重做。**
6. **`im-bridge` 在 `bundled.json` 的 order 是 110**，我讀到的是這一版；#71 動工前要重讀。

---

## 8. 重構：把核心收進來，把「散著長」堵死（2026-12-06，`55521a65`→`2c0b3cfb`）

> 本節記錄一個已完成的結構決定，與前七節的「規劃」性質不同。§6 第 1 條的「`remote` 命令 `import` bundle 匯出的函式」已被本節取代：核心不再 import bundle 執行碼，只透過一個介面找它。

### 8.1 原因是什麼

七個 issue 做完之後，remote 功能有四個地方各自「伸手」穿過 bundle 邊界：

- `bin/lib/remote.mjs:34` 靜態 import `keys.js`——繞過「bundle 可能沒安裝」的設計；
- `:335`、`:611`、`:665` 各寫一遍 `loadTransportFrom('…/credentials.js')`；
- `:686` 再伸一次拿 `commands.js`。

另外 `fingerprintOf` 逐字寫了兩遍（`commands.js:50`、`keys.js:54`），而失敗原因的產生點散在 `tunnel.js`／`remote-lifecycle.js`／`gate.js`／`commands.js`，句子表卻只有 `remote-messages.js` 一份。

**問題不是層太多，是「明天加一個功能，它會從哪裡長出來？」沒有答案。** 每一次伸手在寫的那天都合理，合起來就是一道沒有鎖的門。

### 8.2 判準：從「存在性」到「同一性」

原本用「少了它，這個功能還算不算存在」切核心／組件。架構師（Vitruvius）指出這個判準不完整，並給了反例：**設定檔解析**少了它讀不懂設定，功能確實不存在，但它不該進核心——因為它讀的是**我們自己寫入的格式**，是實作的細節；而 `keys.js` 讀的是**使用者已經有的東西**（`~/.ssh/` 裡的金鑰），是玩法的輸入。

升級後的判準：

> **核心放本質的——少了它，這件事就不是這件事。組件放偶然的——我們選了這個做法才有。**
>
> 「少了它功能不存在」要用在「使用者能不能完成這件事」上，不是「程式跑不跑得起來」上。

技術性質（碰不碰網路、碰不碰 keychain）**不是判準，是第二道檢查工具**：先用存在性切，再用技術性質回頭抓「不可拔但其實是實作細節」的東西被錯放進核心。只有同時「碰硬體」又「不可拔」時（憑證儲存），答案才是**把它拆開**。

### 8.3 搬到哪裡、為什麼

| 原本 | 現在 | 少了它，這件事還是這件事嗎 |
| --- | --- | --- |
| `uniterra-remote/src/keys.js` | **核心** `uniterra/src/remote-keys.js` | 否——沒有清單，使用者沒有東西可選，功能不存在。而它只讀本機檔案、不碰網路，本來就不屬於傳輸 |
| `fingerprintOf` ×2 | **核心** `uniterra/src/remote-fingerprint.js`（一份） | 否——功能的整個前提是「你看到的指紋就是遠端顯示的指紋」，那是兩個字串的比較，這個檔案就是那個字串的定義 |
| `remote.mjs`（843 行一個檔） | **核心** `bin/lib/remote/` 一個主題一個檔 | 否——十個子命令、六個主題擠在一個檔，改一句話要讀一千行；AI 每次只需讀有限範圍這個目標被破壞了 |
| `credentials.js`（決定＋I/O 混在一起） | **拆兩半**：`bin/lib/remote/credential.mjs`（決定）＋ `uniterra-remote/src/credential-store.js`（I/O） | 存不存、叫什麼名字、何時問使用者——否，那是使用者感受得到的部分。真的寫進 keychain——是偶然的，換一個存放方式功能不變 |
| `tunnel.js`、`gate.js`、`remote-lifecycle.js`、`commands.js`、`ssh2` | **留在組件** | 是——換成 WireGuard、HTTP tunnel 或序列線，核心的記錄、清單、句子與命令都不變 |

### 8.4 一個介面，四個域

`bin/lib/remote/transport.mjs` 是**核心唯一會去找組件的地方**，也是介面的唯一定義：

```js
tunnel       open, close
test         connection
backend      request, read, verify, exec
credential   resolve, typedSecretFor, readStored, deleteStored, storeStored, nameOf
```

組件側 `uniterra-remote/src/transport.js` 匯出**同一個形狀**，`INDEX` 與 bundle 兩邊必須逐域逐方法相等（`bin/lib/remote.test.mjs` 驗證）。

介面刻意窄：**不預留用不到的位置**。跳板機、主機指紋確認 UI 這種新功能，只能落在三個地方——(1) 核心自己能回答的，放 `bin/lib/remote/`，不需要門；(2) 是「對一台機器問一件事」，加在其中一個域，並且要在這裡寫下來；(3) 換掉整個傳輸，改 `transport.mjs` 那一行地址。**不能是第四個地方：某個命令檔再直接 import 一次組件。**

### 8.5 拆完之後的檔案與行數

```
bin/lib/remote/index.mjs        147  分派與 help
bin/lib/remote/machines.mjs     310  list/add/edit/use/current/remove
bin/lib/remote/credential.mjs   259  憑證決定
bin/lib/remote/probe.mjs        171  這條規矩本身（可被測）
bin/lib/remote/arguments.mjs    136  旗標解析、輸出、失敗句子
bin/lib/remote/transport.mjs     95  唯一的門
bin/lib/remote/keys.mjs          74  keys 子命令
bin/lib/remote/tunnel.mjs        70  connect/disconnect
bin/lib/remote/secret.mjs        65  終端機讀密碼
bin/lib/remote/test.mjs          48  test 子命令
bin/lib/remote/seek.mjs          44  這次嘗試給哪一個 secret
```

最大的檔 310 行（原本 843 行一個檔）。

### 8.6 怎麼證明「它不能再散開」

`bin/lib/remote.test.mjs` 把規矩變成會紅的測試，四個方向：

1. **只有那道門可以點名組件**。`probe.mjs` 讀整個目錄的原始碼，任何一行寫了 `packages/uniterra-remote/src/…` 就回報檔名與行號並轉紅。
2. **核心與組件的形狀必須相等**。逐域逐方法比對，核心長了第五個域、或組件多給一個沒人問的方法，都會紅。
3. **域只有四個**。把介面加寬是一個「要有人決定」的動作，不能是一個檔案不小心長出來的位置。
4. **新模組一定要被使用者訊息 gate 掃到**。`check-user-messages.mjs` 只讀它被告知的檔案；功能變成目錄之後，新增一個會印句子的模組可能永遠不被掃。這條測試把兩份清單綁在一起。

### 8.7 驗證（全在 main 上跑）

- `npm run test:unit`：**484 pass, 0 fail**（重構前 477；+7 是 `bin/lib/remote.test.mjs` 6 條與 `bin/lib/remote/credential.test.mjs` 17 條，扣掉原來的 1 條搬移後重寫 → 淨 +7）。
- 四道 gate（`check-cli-lifecycle`、`check-runtime-environment`、`check-user-messages`、`check-bench-monopoly`）→ exit 0。**（2026-12-06 後續調整：`check-bench-monopoly` 已隨 `testing/` 刪除，現為三道。）**
- `check-vendor-audit` 在乾淨 worktree → exit 0（主工作區因 `.desktop-build` 的 rsync 警告而 exit 2，動工前就存在）。
- `apps/desktop` 的 `remote-switch.spec` + `gateway-ensure.spec` → 25 passed。
- mutation：指紋、主機金鑰、金鑰清單、憑證決定、門本身，共 15+ 種注入全部轉紅。

### 8.8 新增的依賴事實

`keys.js` 搬進核心後，核心也會 `import ssh2`（讀金鑰要 `utils.parseKey`）。因此 `packages/uniterra/package.json` 新增 `dependencies: { "ssh2": "^1.16.0" }`，`pnpm-lock.yaml` 同步。**這不代表核心拿到 SSH 傳輸能力**——它只讀本機金鑰檔；但「核心不需要 ssh2」這個原本成立的事實，在這次搬動後不再成立，必須記下來。

### 8.9 沒有做到的

- 沒有在真實遠端主機上跑；沒有開任何 Electron 視窗。
- 沒有改 `bin/lib/AGENTS.md`（未追蹤、非我所有）、`bin/AGENTS.md`、`packages/uniterra/AGENTS.md` 這幾份 study 檔的新分支列，只做了重構本身。**這是下一次 `pdd-study` 應該補的落差。**
