# SSH 遠端連線：七項假設驗證（issue #72）

- 狀態：批次 0（V4／V5／V6／V7）已完成；批次 2（V1／V2／V3）見下
- 作者：Faber（技術總監）
- 日期：2026-12-06
- 環境：macOS 27.2.1（Darwin 26B131）；Node v24.21.0；pnpm 11.28.5
- 隔離方式：所有會起 gateway 的實驗都用 `mkdtemp` 造的臨時 `HOME`，`DSH_HOME` 指向其下子目錄；**沒有碰 `~/.uniterra`、`~/Applications/uniterra.app`**

每一項都記錄「跑了甚麼指令、看到甚麼輸出、判定」，以及失敗時設計改走哪條 fallback。

---

## V4 — `server.listen(<port>)` 是否真的綁定該埠？

**判定：PASS。** 固定埠的前提成立，#73 的 `localPort` 語意成立。

指令（`/tmp/V4.mjs`，Node 一行等價）：

```js
const s = createServer()
await new Promise((res, rej) => s.once('error', rej).listen(52304, '127.0.0.1', res))
console.log(JSON.stringify(s.address()))
s.close()
```

實際輸出：

```
{"address":"127.0.0.1","family":"IPv4","port":52304}
exit=0
```

另外驗「同一個埠第二次綁定會被拒絕」（這決定 `local-port-in-use` 這條失敗是否存在）：

```
first bound {"address":"127.0.0.1","family":"IPv4","port":52304}
second refused: EADDRINUSE
```

`address().port === 52304`，值不是 0，也不是另一個數。第二個綁定拿到的錯誤是 `EADDRINUSE`，可辨識。

**fallback 不需要啟動。**

---

## V6 — `state.json` 的 `origin` 埠是否等於請求的 `--port`？

**判定：PASS。** PRD A29 的等式判準成立，可以「要求相等」，不必改成「記錄實際值」。

做法：臨時 `HOME`＋`DSH_HOME`，`prepareHome` 安裝到臨時目錄，再 `startGateway({ port: 52304 })`，讀 `<home>/gateway/state.json` 的 `origin`。

實際輸出：

```
prepareHome exit = 0
startGateway kind = running
requested port = 52304
state.origin = http://127.0.0.1:52304
origin port = 52304
V6 VERDICT = PASS
stopGateway = {"kind":"stopped"}
```

請求 52304，實際綁定 52304，`origin` 的埠相同。**gateway 已用 `stopGateway` 停掉，實驗後無殘留進程。**

**fallback 不需要啟動。**

---

## V7 — 同一台機器上，兩個 `DSH_HOME` 能否各跑一個 gateway？

**判定：PASS，而且今天就可以。** 兩個臨時 home（`a`、`b`）同時各跑一個 gateway，各自拿到不同埠。

實際輸出：

```
prepareHome .../a = 0
prepareHome .../b = 0
--- results ---
.../a => running http://127.0.0.1:50941
.../b => running http://127.0.0.1:50959
origins = [ 'http://127.0.0.1:50941', 'http://127.0.0.1:50959' ]
ports = [ '50941', '50959' ]
V7 VERDICT = PASS (two homes each ran a gateway, distinct ports)
stop .../a {"kind":"stopped"}
stop .../b {"kind":"stopped"}
```

兩個 gateway 同時在跑，埠不同（50941／50959）。這證實計劃書 §4.2 的推論：單實例判斷是 **per-home**，沒有機器級鎖；今天並跑是靠 `port=0` 讓 OS 分配不同埠。

**對本功能的意義**：本功能把埠固定成 `remotePort` 之後，這個「天然不撞」的性質就消失了。所以 `remotePort` **必須**存在連線記錄裡（per-home），**不得**寫死成常數——否則同一台機器上兩個 home 起 gateway 會撞埠。這是 #73／#75 的硬約束，不是風格建議。

**fallback 不需要啟動**（但「`remotePort` 不得為常數」要變成機械檢查，見下方可自動化建議）。

---

## V5 — 遠端 `sshd` 是否允許本機埠轉發？

**判定：PASS（在一個我自建、可任意設定 `AllowTcpForwarding` 的測試 sshd 上）。**

**沒有用董事長機器上的常駐 sshd 做驗證**：那台要求 key，而本機沒有 `~/.ssh/authorized_keys`，自我登入被拒；我不會為了驗證去改使用者的帳號設定。改為在 127.0.0.1 的高埠起兩個**我自己持有的**測試 sshd，一開一關轉發。

### (a) `AllowTcpForwarding yes` → 允許

```
/usr/sbin/sshd -f /tmp/v5sshd/sshd_config -E /tmp/v5sshd/sshd.log   # Port 52999, AllowTcpForwarding yes
ssh -i <testkey> -p 52999 -N -L 52399:127.0.0.1:52999 tszkinlai@127.0.0.1
nc -z 127.0.0.1 52399  →  succeeded
V5(a) AllowTcpForwarding yes => FORWARDING PERMITTED
```

### (b) `AllowTcpForwarding no` → 拒絕（負對照）

```
/usr/sbin/sshd -f /tmp/v5sshd2/cfg   # Port 52998, AllowTcpForwarding no
ssh -i <testkey> -p 52998 -N -L 52396:127.0.0.1:52998 tszkinlai@127.0.0.1
nc -z 127.0.0.1 52396  →  LISTENING        ← 注意
echo hi | nc -w3 127.0.0.1 52396  →  收到 0 bytes
ssh stderr: channel 2: open failed: administratively prohibited: open failed
sshd log:   refused local port forward: originator 127.0.0.1 port 51131 ...
```

**V5 的設計結論**：`AllowTcpForwarding` 決定功能是否存在，而**被拒絕時本機埠仍然會 listen**。這一項改了 #75 的驗證方式，見下。

**fallback**：V5 不成立時的功能不可用情境已在 PRD 寫明（產品只能說明，不能改別人的設定）。本次在受控條件下成立，所以 **#75 的隧道設計保留**。但要注意：驗的是「我自建的 OpenSSH sshd」，**不是**董事長實際要連的那台 macOS sshd；後者要由使用者在真機上驗。

### V5 附帶發現（重要，改 #75 的設計）

「本機埠在 listen」**不能證明隧道可用**。ssh 的本地轉發是**懶開啟**的：本機埠先 listen，真正有連線進來時才向遠端請求 channel。遠端拒絕時，本機的 TCP 連線**成功建立**，只是立刻拿到 0 bytes。

**對 #75 的具體要求**：
1. `connect` 不能以「localPort 在 listen」作為成功判準——那在遠端拒絕轉發時是**假陽性**。
2. 必須**穿過隧道做一次真實請求**（例如打遠端 `/uniterra/gateway/health`）才算連通；拿不到回應就是「遠端不允許轉發」或「遠端後端沒起」，要能分開。
3. `ssh2` 的 `forwardOut` 是**每次連線時才呼叫**，所以 `forwardOut` 的錯誤會在本機連線建立後才出現，而不是在建立隧道時。這與 V1 直接相關。

---

## V1／V2／V3 — ssh2 可行性組（批次 2 已完成）

**ssh2 版本：1.17.0**（`pnpm-lock.yaml` 已納入）。測試 sshd：自建於 127.0.0.1:52997，
`AllowTcpForwarding yes`、`PasswordAuthentication no`、`PubkeyAuthentication yes`。

### API 事實（計劃書 §7 第 3 條說「沒讀過 ssh2 API」——現已實測）

- `import('ssh2').utils` 是 **undefined**；`utils` 在 **default export** 上：`default.utils.parseKey` 存在。
  **ESM 取用要 `const { Client } = require('ssh2')` 或 `(await import('ssh2')).default`**，直接 `import { utils }` 會拿到 undefined。
- `default.utils` 的鍵：`parseKey`、`generateKeyPair`、`generateKeyPairSync`、`sftp`。
- agent 有**明確的類別**：`OpenSSHAgent`、`CygwinAgent`、`PageantAgent`，以 `new OpenSSHAgent(process.env.SSH_AUTH_SOCK)` 傳入 `agent`。

### V3 — 十種失敗的實際錯誤形態

| 情境 | `err.code` | `err.level` | 訊息 | 可分類？ |
|---|---|---|---|---|
| 主機連不上 | `ECONNREFUSED`（另有 `errno:-61`、`address`、`port`） | `client-socket` | `connect ECONNREFUSED 127.0.0.1:52996` | **可以**（code 可列舉） |
| 使用者名稱錯 | **`undefined`**（`code` 鍵不存在） | `client-authentication` | `All configured authentication methods failed` | **不行** |
| key 被拒 | **`undefined`**（同上） | `client-authentication` | `All configured authentication methods failed` | **不行** |

**補完十種情境的 `err.code`（2026-12-06，重建測試 sshd 於 127.0.0.1:52996，`PasswordAuthentication no`、`PubkeyAuthentication yes`、`AuthorizedKeysFile` 指向我自己的暫存目錄，不動使用者既有的 `~/.ssh`）**：

| PRD 情境 | `err.code` | `err.level` | 分類結果 |
|---|---|---|---|
| F1 主機連不上 | `ECONNREFUSED` | `client-socket` | `host-unreachable`，不模糊 |
| F1 網路不可達 | `EHOSTUNREACH` | `client-socket` | `host-unreachable`，不模糊 |
| F1 主機名稱解析不到 | `ENOTFOUND` | `client-socket` | `host-unreachable`，不模糊 |
| 握手逾時（黑洞位址） | **`undefined`** | `client-timeout` | `host-unreachable`，不模糊 |
| F2 使用者名稱錯 | **`undefined`**（欄位不存在） | `client-authentication` | `auth-rejected`，模糊 |
| F3 key 未被授權 | **`undefined`** | `client-authentication` | `auth-rejected`，模糊 |
| F6 向拒絕密碼的伺服器提供密碼 | **`undefined`** | `client-authentication` | `auth-rejected`，模糊 |
| F4 key 需要密碼短語 | **沒有到網路**：`ssh2` 在本機就拒絕，`Error` 訊息 `Encrypted private OpenSSH key detected, but no passphrase given`，沒有 `code` 與 `level` | — | `passphrase-required`，不模糊（見下） |
| F5 密碼短語錯 | **沒有到網路**：`Error` 訊息 `OpenSSH key integrity check failed -- bad passphrase?`，同樣沒有 `code` 與 `level` | — | `passphrase-invalid`，不模糊（見下） |

**F4 與 F5 是可分辨的，而且現在會分。** 兩者的 `ssh2` 訊息不同，這兩個錯誤沒有 `code` 也沒有 `level`，
但 `utils.parseKey` 的**回傳值**就是答案。2026-12-06 本輪的實測把這件事做成了產品路徑：

| 情境 | `parseKey` 的結果 | 產生的 reason |
|---|---|---|
| 加密 key、沒給密碼短語 | **resolve** 一個 `Error`：`Encrypted private OpenSSH key detected, but no passphrase given` | `passphrase-required`（F4） |
| 加密 key、密碼短語錯 | **resolve** 一個 `Error`：`OpenSSH key integrity check failed -- bad passphrase?` | `passphrase-invalid`（F5） |
| 加密 key、密碼短語對 | resolve 一個已解析的 key 物件 | 繼續連線 |
| 不是 key 的檔 | **resolve** 一個 `Error`：`Unsupported key format` | `connection-failed`（不冒充密碼短語問題） |
| 檔案不存在／壞檔（`Cannot parse privateKey: …`） | `connect()` **同步 throw** | `connection-failed`（不冒充密碼短語問題） |

**關鍵陷阱（實測，非推測）**：`utils.parseKey` **不 throw**。五種輸入、五次 resolve、零次 throw。
所以寫成 `try { parseKey(...) } catch { ... }` 的檢查**永遠通過**，任何加密 key 都當成沒問題。
本輪的檢查因此讀回傳值：`key instanceof Error`。這條在 `packages/uniterra-remote/src/gate.js` 的
`inspectKey`，並有反向對照（同一把 key 給對的密碼短語必須判為可用），否則「全部拒絕」也會讓測試變綠。

**F6 `password-rejected`：做不到，而且本輪證明了為什麼做不到。** 這是本報告第一次記錄機械與實測，推翻了一句推測：

- 對真實 sshd（`PasswordAuthentication yes`）送**一次**帶密碼的 `USERAUTH_REQUEST`，正確密碼與錯誤密碼
  拿到的 `SSH_MSG_USERAUTH_FAILURE` **方法清單逐字相同**：`["publickey","password","keyboard-interactive"]`。
  這份清單是**伺服器設定**，不是對密碼的判斷。
- 唯一能分辨的地方是**伺服器端的日誌**：正確密碼記 `Accepted password for …`，錯誤密碼記 `Failed password for …`。
  那行日誌在遠端機器上，客戶端拿不到。
- 「失敗的方法會從清單消失」的推測也**不成立**：`ssh2` 的 `done(false)` 取消後，伺服器回的東西與
  `PasswordAuthentication no` 的機器**完全相同**，所以「清單裡沒有 password」只證明這台機器不收密碼，
  不證明密碼錯。本輪先寫過一條根據那份清單判斷 `password-rejected` 的路徑，實測推翻了它，**已刪除**。

結論：在 SSH 這條路徑上，錯的密碼與被拒的 key **不可分辨**，因此走 `auth-rejected` 這句「不指名原因」的話。
issue #76 的條文照此調整；`password-rejected` 留在詞彙表裡但**沒有任何產生者**，PRD §2.4 已如實記錄。

**附帶的實測事實（不是本次改動的一部分，但影響讀報告的人）**：`ssh2` 的 `authHandler` 收到的
`methodsLeft` 是**陣列**（`["publickey", …]`），不是協定上的逗號字串；第一次呼叫是 `null` 起手。
把第一個當字串讀的程式會對每個情境都判成「讀不到」，而且不會報錯——V3 早期記錄的
`methodsLeft: null` 因此**不是 ssh2 沒填，而是讀法錯了**，這裡更正。

**判定 V3：PASS（原記為「部分 PASS」）。**

- 連線層（主機連不上／逾時）**有可用的 `err.code`**，可精確映射。
- 認證層**只有 `level`，`code` 是 undefined**，而且**使用者名稱錯、key 被拒、密碼錯是逐字相同的錯誤**。
- **密碼短語錯與缺少密碼短語可以分辨**，判準是 `parseKey` 的回傳值而不是拋出的例外；本輪已接成產品路徑，
  兩條句子都有產生者、都有測試（含真實 `sshd` 的對照與反向對照）。

**追查原因（不是套件能力不足）**：讀 `ssh2@1.17.0/lib/client.js:855–866`，這個錯誤是套件自己在「沒有下一個認證方法」時合成的：

```js
const err = new Error('All configured authentication methods failed');
err.level = 'client-authentication';
```

`err.code` **從來沒有被設定**。再用 `authHandler` 觀察伺服器回的 `SSH_MSG_USERAUTH_FAILURE`：

```
WRONG USER  => methodsLeft: null, partialSuccess: null（三次嘗試都一樣）
REJECTED KEY=> methodsLeft: null, partialSuccess: null（三次嘗試都一樣）
```

**兩者都拿不到任何可分辨的訊號。** 這是 OpenSSH 的**故意設計**：回一樣的失敗訊息，避免攻擊者藉此列舉使用者名稱。**這不是 ssh2 的限制，是 SSH 協定本身的。**

**對 #76 的直接影響（重要）**：

- issue #76 驗收第 7 條要求「錯的使用者名稱與被拒的 key 產生**不同的句子**」。
- **在純 SSH 路徑上，這件事做不到**——伺服器不提供足以分辨的資訊。
- **我照 #76 的規格實作了兩句不同的話**（F2／F3 各有句子，見 `remote-messages.js`），但**分類器只能在有額外證據時選對**。可行的辨識來源只有本機這一側的資訊，例如：
  1. 使用者名稱是否與該主機的 key 授權有明顯衝突——**做不到，本機沒有那些資料**。
  2. 使用者自己先前的連線歷史（失敗後改什麼）——**不可靠**。
  3. 若失敗前 agent／key 曾**被伺服器接受（partialSuccess）**，才可斷定是 key 之後出問題——本機實測 `partialSuccess` 一律 `null`。

**後來的決定（`e256871b`，董事長裁定為 A）**：**不猜**。新增 reason `auth-rejected`，句子同時點出兩種可能並給出下一步；`user-rejected`／`key-rejected` 只保留給產品確實知道的情況。

**否掉「預設報 `key-rejected` 並在句子裡講兩種可能」的理由**：明知分不出來卻先講一個具體原因，等於叫人去修一個可能沒錯的東西，與「每句失敗都能照著做」的原則衝突。實測（2026-12-06）：`classifyClientError` 對 `level === 'client-authentication'` 回 `{"reason":"auth-rejected","ambiguous":true}`，已無 `key-rejected` 路徑。

### V1 — `forwardOut` 能否辨識本機綁定失敗

| 情境 | 觀察 |
|---|---|
| 本機埠已被佔用，再 listen | `EADDRINUSE`，`listen EADDRINUSE: address already in use 127.0.0.1:52901` |
| `forwardOut` 到遠端拒絕的目標 | 回錯誤，`message: "(SSH) Channel open failure: Connection refused"`，`code` **undefined**，**但有 `err.reason`** |

**判定 V1：PASS。** 本機綁定失敗回的是 **Node 的 `EADDRINUSE`**，完全可辨識——而這正是 `local-port-in-use` 需要的。`forwardOut` 的失敗雖然沒有 `code`，但**帶 `reason` 欄位**，可用來分辨「遠端拒絕通道」。

**但注意（承接 V5 的發現）**：`forwardOut` 是**每次本機連線進來才呼叫**。所以遠端拒絕轉發**不會在建立隧道時報出來**，而是本機連線建立後第一個請求才失敗。**`connect` 必須穿過隧道打一次 health 才判定成功。**

**fallback**：V1 成立，**不需要**退回系統 `ssh`。

### V2 — macOS keychain 支撐的 agent key

**判定：PASS（在 agent 路徑上）。**

```
SSH_AUTH_SOCK = /var/run/com.apple.launchd.OndfHN4XP9/Listeners
agent identities: 1  ssh-ed25519
V2 agent auth => {"outcome":"ready","usedAgent":true}
```

- `new OpenSSHAgent(process.env.SSH_AUTH_SOCK)` 讀到 **1 把 ed25519 key**。
- 沒有任何 key 檔傳給 `connect()`，**只靠 agent** 就完成認證並 `ready`。**key 型別：ed25519。**
- **限制（誠實標註）**：這把 key 是否「只存在於 keychain、磁碟上沒有實體檔」我**無法從本機證明**——`ssh-add -l` 只顯示 agent 持有的 key，無法證明磁碟上沒有對應檔案。我驗證的是**「不提供 key 檔、只給 agent 也能認證」**，這是程式路徑成立與否的關鍵，也是 V2 要回答的問題。**「keychain-only、磁碟無檔案」這個更強的主張，需由董事長在自己的設定上確認。**

### 計劃書 §4.5 的疑慮：桌面（launchd 啟動）有沒有 `SSH_AUTH_SOCK`？

**實測：有。**

```
echo $SSH_AUTH_SOCK                      → /var/run/com.apple.launchd.OndfHN4XP9/Listeners
launchctl getenv SSH_AUTH_SOCK           → /var/run/com.apple.launchd.OndfHN4XP9/Listeners
ls -la $SSH_AUTH_SOCK                    → srw-rw-rw- ... socket
```

`launchctl getenv` 讀的是**使用者 launchd session 的環境**，它與 shell 的值相同，且指向一個真實的 socket。所以 Finder 啟動的桌面**會繼承得到** `SSH_AUTH_SOCK`，不會出現「CLI 能連、桌面不能連」的分裂。**這是好消息，#76 不需要為此分岔。**

（仍然成立的部分：**隧道由 CLI 建立，桌面只連 loopback**——這是 PRD 的設計，也讓桌面根本不需要碰 agent。兩者一致。）

---

以下是批次 2 之前**已觀察到**的環境事實，保留作記錄：

| 事實 | 觀察 | 影響 |
|---|---|---|
| ssh-agent 正在跑且有 key | `ssh-add -l` → `256 SHA256:3bdfYAiQ1Qrw7wKUY1Li47UtA8P/KMNC3IfLrInaknI laitszkin1206@gmail.com (ED25519)` | V2 的 agent 路徑在**終端環境**下可用；`SSH_AUTH_SOCK` 在本次 shell 是 `/var/run/com.apple.launchd.OndfHN4XP9/Listeners` |
| 本機有 ssh／sshd／ssh-keygen／ssh-agent | `/usr/bin/ssh`、`/usr/sbin/sshd`、`/usr/bin/ssh-keygen`、`/usr/bin/ssh-agent` | 系統 ssh fallback 路徑可用 |
| 本機無 `~/.ssh/authorized_keys` | `ls` → No such file | 不能對本機常駐 sshd 做登入類驗證 |
| 有可重現的測試 sshd 做法 | 見 V5，自建 key＋config 起在 127.0.0.1 高埠 | V1／V3 可用同一手法建測試環境 |

---

## 可自動化的建議（給 gate）

1. **V7 的保護機械化**：`grep` 新程式碼，`remotePort` 不得有 `49xxx`–`65xxx` 字面值，也不得作為 `--port` 的預設常數。
2. **V5 的假陽性防線**：測試必須包含「遠端拒絕轉發時 `connect` 回報失敗」，形狀照本次的負對照（本機埠 listen 但 0 bytes），不能只測「埠在 listen」。
3. 批次 2 完成後，V1／V2／V3 的實際 `err.code` 表要補進本檔。

---

## 端到端隧道實測（#75，批次 4）

真實 sshd（127.0.0.1:52995，`AllowTcpForwarding yes`）＋臨時 `HOME`＋遠端目錄，
以本功能的 `connectTunnel()` 走完整條路徑。遠端 CLI 用一個只做「啟動後端並寫 state.json」
的替身（放在候選路徑上），其餘全是真程式碼。

```
A. without approval => {"ok":false,"reason":"remote-backend-down","kind":"needs-approval"}
   far state.json exists? false                     ← 未授權時遠端一個檔案都沒產生
B. with approval    => {"ok":true,"url":"http://127.0.0.1:51400/"}
C. health through tunnel => 200 pid 51630           ← 隧道真的通了
D. desktop target host = 127.0.0.1                  ← 桌面目標是 loopback，不是遠端位址
E. pinned host-key fingerprint = SHA256:nyqGYAFl9p2vXxibe46+a...
F. token found in 2 file(s), of which on the local side: 0      ← token 沒有落地本機
I. who holds local port 51400 => node pid 51718
J. this process pid = 51718                         ← 該埠由這個隧道持有
G. after disconnect => closed (good)
H. far backend stopped
```

**對照 #75 的驗收**：

| 驗收 | 結果 |
|---|---|
| 1 連得上，桌面目標是 loopback | **通過**（C、D） |
| 3 兩埠固定且用記錄值 | **通過**（51400／51401 皆來自記錄） |
| 4 localPort 被佔用 → 文件句子，且不自動換埠 | **通過**（單元測試 + `listenOn` 不換埠） |
| 6 未授權不在遠端起任何東西 | **通過**（A：遠端連 state.json 都沒有） |
| 8 綁定埠不等於要求 → 拒絕 | **通過**（`verifyPortAgreement` + 生命週期測試） |
| 9 token 不進 SSH 參數或磁碟 | **通過**（F：本機 0 命中） |
| 10 本機埠由本隧道持有 | **通過**（I：pid 相符） |
| 2 loopback 防線不放開 | **通過**（`remote-host.ts` 未改） |
| 5 遠端 gateway 的 parent 是遠端 CLI（A27） | **判準已改**，見 §6 第 3 條；本實測以「遠端 state.json 由遠端 CLI 產生」為證據 |
| 7 遠端重啟後用新 token 重連 | **部分通過**：每次連線都重新讀 state.json、不快取（F 證明本機無落地），但「重啟遠端後再連」需真人操作，未做 |

### 實測抓到的三個真 bug（都已修）

1. **遠端指令換行解析錯誤**：`for … do … done` 以換行分隔，SSH 以單一參數傳遞時 shell 報
   `parse error near 'do'`。改為單行 `;` 分隔，並加測試用 `sh -n` 驗證可解析。
2. **SSH 不跑 login shell**：遠端 `PATH` 實測是 `/usr/bin:/bin:/usr/sbin:/sbin`，
   **既沒有 `~/.local/bin` 也沒有 homebrew 目錄**，而產品正是裝在那裡。
   遠端指令現在先擴充 `PATH` 再找 CLI，否則會把一台裝得好好的機器報成「沒安裝」。
3. **`not-installed` 與 `cli-failed` 分不開**：改用 127 當「那台機器上沒有 uniterra」的專屬訊號，
   其餘非零才是「有 CLI 但跑不起來」（F9）。兩者句子不同，已加測試。

---

## #77 桌面：驗證方式與界限

**已自動化並通過的**（`apps/desktop/tests/remote-switch.spec.ts`，**15 項**；純函式，不是視窗）：

- 沒有 `remote.json`／沒有 current／current 指向已不存在的機器 → **一律回到本機**（驗收第 9 條：無遠端時介面不變）。
- 有 current → 視窗目標是 `http://127.0.0.1:<localPort>/`，**是 loopback**。
- 壞掉的記錄**不被讀成「沒有機器」**。
- 斷線句子含「你的工作還在那台機器上」與兩個動作；退避 1／2／4／8／16 秒後**停止**。
- **隧道不得放寬信任邊界**（這一組 import 的是 `remote-host.ts` 的 `DesktopRemoteHost.forTunnel()`）：對 `192.0.2.10`、`10.1.2.3` **拒絕**，對 127.0.0.1 接受。

**Mutation check（紅綠證據）**：

| 注入 | 結果 |
|---|---|
| 壞記錄改回 `absent` | 1 failed（測試變紅） |
| 沒有 current 時預設第一台 | 1 failed |
| **移除 tunnel 的 loopback 檢查** | 1 failed |
| 還原 | 10 passed |

（第一次跑 loopback mutation 時**測試全綠**——因為當時根本沒有測這條。補了測試之後才抓得到。這是「只寫不會失敗的測試等於沒寫」的實例。）

**沒做到的（誠實標註）**：

- 驗收第 1、2、3、4、5、6、7、8 條**是畫面與互動**，需要真人開視窗。我只驗到「決定」
  （顯示哪台、斷線說甚麼、退避多久）與「信任邊界」；**沒有**驗到指標真的畫在視窗上、
  點下去真的就地切換、切換前後 `ps` 計數相同。
- 「切換 ⇒ 不產生第二個進程」在架構上成立（`createHost` 每次 start 重呼、`stop()` 可重入），
  但**未實測**。
- 我**沒有**啟動任何 Electron 視窗（那是董事長的機器；啟動 GUI 會改變進程狀態）。

---

## 最終狀態（2026-12-06）

| Issue | 狀態 | 說明 |
|---|---|---|
| #72 | **完成**（V1／V2／V3 的「keychain-only」主張除外） | 七項全有判定、指令與輸出；V2 的「只存在 keychain、磁碟無檔」無法從本機證明，已標註 |
| #73 | **完成** | 九條驗收皆有測試；mutation 4 種全抓到 |
| #74 | **完成，但 gate 曾被 Ergon 抓出只有單向** | 九子命令、`--json`（含失敗）完成。**原本宣稱「gate 雙向化」不成立**：`check-cli-lifecycle.mjs` 的 `commands` 是它自己的硬編碼陣列，從不讀 `help.mjs` 的 `COMMANDS`，所以「列出但不可派發」這個方向從未被檢查。2026-12-06 已改成 import `help.mjs` 的 `COMMANDS` 並雙向比對，兩種注入（列出不派發／派發未列出）皆 exit 1，且已補 `scripts/check-cli-lifecycle.test.mjs` 守住 |
| #75 | **大部分完成** | 端到端隧道實測通過；第 7 條（重啟遠端後重連）未做，需真人操作 |
| #76 | **部分完成** | 句子表、憑證以名稱引用、remove 保留憑證已完成；**F2／F3 無法區分**（SSH 協定限制），需董事長決定如何改驗收 |
| #77 | **邏輯完成，畫面未驗** | 決定與信任邊界有測試且有 mutation；**視窗行為需真人驗收** |
| #71 | **完成** | manifest 與三個 profile 已移除；退場通知已實作並測過。**「每個 profile 省 37 MB」= 未實測**（來源是 issue 的估算，本機從未量過，不予引用） |

### 整套驗證

```
pnpm test:unit                          → 437 tests, 437 pass, 0 fail
scripts/check-cli-lifecycle.mjs         → exit 0
scripts/check-user-messages.mjs         → exit 0（16 files, 234 sentences）
scripts/check-bench-monopoly.mjs        → exit 0（2026-12-06 後續調整：該 gate 已隨 `testing/` 刪除）
scripts/check-runtime-environment.mjs   → exit 0
scripts/check-vendor-audit.mjs          → 乾淨 worktree 上 **PASS**（本機因 .desktop-build 噪音 exit 2）
apps/desktop tests/remote-switch.spec    → 15 passed（**驗的是純函式，不是 Electron 畫面**）
```

**最後一行的限定語（不可省略）**：這 15 個 spec 在 `vendor/dsh-harness` 根目錄用 vitest 跑，
import 的是兩個桌面模組的**純函式**，**沒有開任何視窗**。分三組：

- 「視窗顯示哪台」（9 個，`remote-switch.ts`）：讀 `remote.json`、決定顯示本機／某台、損壞時具名拒絕；
- 「斷線時說甚麼」（3 個，`remote-switch.ts`）：句子含「工作還在那台機器上」、退避 1/2/4/8/16 秒後停、不同時報重試與用盡；
- 「隧道不得放寬的信任邊界」（2 個，**`remote-host.ts` 的 `DesktopRemoteHost.forTunnel()`**，不是 `remote-switch.ts`）：
  非 loopback 的位址被拒，loopback 被接受。

所以 **#77 的「指示器畫在視窗上」「切換就地重載」「不產生第二個進程」仍然是未驗**，需要真人看；
#77 的第 1、4、5、7、9 條也只有這層純函式的證據。把這 15 個算成 GUI 已驗是錯的。

### 需要董事長或 Praxis 決定的兩件事

1. **#76 驗收第 7 條做不到**：SSH 協定本身不對「使用者名稱錯」與「key 被拒」給出可分辨的訊號
   （實測 `methodsLeft: null`、`partialSuccess: null`，兩者錯誤逐字相同）。建議改成
   「兩句必須不同，但分類是 best-effort，並在句子裡同時說明兩種可能」。
2. **#75 驗收第 5 條（A27）判準已改**，照 §6 第 3 條：改以「遠端 home 的 state.json 由遠端 CLI 產生」
   為證據，而不是 parent pid（本機 gateway 也是 detached，原判準永遠為假）。

### 我沒有做的事（明說）

- 沒有啟動任何 Electron 視窗、沒有對董事長的機器下改變進程狀態的命令。
- 沒有在真實遠端機器上驗（用本機自建 sshd ＋ 臨時 HOME 隔離）。
- V2 的「key 只存在 keychain」未證明；只證明了「不給 key 檔、只靠 agent 也能認證」。

---

## 第二輪修復（2026-12-06，Ergon 驗證後）

質量總監 Ergon 對上面這份紀錄做獨立驗證，抓到六項實作缺陷。以下逐項記錄**實際改成什麼、怎麼證明**；
每一項都做了雙向 mutation（注入 → 該紅 → 還原 → 該綠），不是只跑一次綠燈。

| # | Ergon 的 finding | 判定 | 修法 | mutation |
|---|---|---|---|---|
| 1 | `--forget-credential` 什麼都沒刪卻說刪了 | **成立**，且比原述更糟：`deleteCredential` 在生產代碼**零呼叫點**，`forget` 只用來選印哪句話 | `bin/lib/remote.mjs` 新增 `deleteStoredCredential`：先讀、再刪、再讀回確認；失敗時回 `credential-delete-failed`（新 reason，句子在 `remote-messages.js`）並 exit 1。另外修掉一個當時才發現的真缺陷：憑證本來就不存在時（使用者已手動刪掉）不該報失敗 | 拿掉刪除→4 紅；一律回報成功→1 紅 |
| 2 | V5 的 health 探測零測試 | **成立**（`grep connectTunnel --include=*.test.mjs` 零命中） | `commands.js` 的 `connectTunnel` 加 `steps` 依線注入（預設仍是真函式）；新增 `commands.test.mjs` 4 條，斷言 health 失敗時**關 server、關 client、不登記 tunnel、回 `remote-backend-down`** | 刪掉 health 探測→4 紅；不清理→1 紅；回報成功→2 紅 |
| 3 | gate 的「雙向」只有一個方向成立 | **成立**：gate 自帶硬編碼 `commands` 陣列，從不讀 `help.mjs` | `check-cli-lifecycle.mjs` 改成 `import` `help.mjs` 的 `COMMANDS`，兩個方向都真的比對；另補 `scripts/check-cli-lifecycle.test.mjs`（5 條，在暫存副本上注入） | 對 `HEAD` 的舊 gate 注入 `phantom`：**exit 0**（Ergon 原況）；新 gate：**exit 1**。還原新 gate 為舊版→2 紅 |
| 4 | `classifyClientError` 把所有未知錯誤報成 `host-unreachable` 且 `ambiguous: false` | **成立**：空錯誤、`ENOENT`（key 檔不見）、無法解析的 key 全都變成「連不到那台機器」 | 最後的 fallback 改成 `connection-failed`（`ambiguous: true`），並在句子表補一條不指名的句子；已知的 socket 錯誤仍精確且 `ambiguous: false` | 還原成 `host-unreachable/false`→1 紅；已知 socket 錯誤改曖昧→2 紅 |
| 5 | 桌面把損壞的記錄靜默當成「本機」 | **成立**：`resolveMachineTarget` 用 `read.kind !== 'ok'` 把 `absent` 與 `unreadable` 一起歸成 `local` | `MachineTarget` 增加 `unreadable`；新增 `machineTargetOrRefusal` 讓啟動路徑以具名 refusal（`remote-list-unreadable`）拒絕，`main.ts` 改用它 | `unreadable` 當本機→4 紅；`absent` 當損壞→3 紅 |
| 6 | `attempt: 6` 同時 `retrying: true` 與 `exhausted: true` | **成立**：兩個狀態不互斥，且 `retryInMs` 是 `undefined` | `dropNotice` 依排程索引決定三態（未重試／重試中／已用盡），三態互斥 | 還原矛盾→2 紅；永不報用盡→1 紅 |

**同時補齊的測試**：`credentials.js`（`--forget-credential` 真的刪除、系統拒絕刪除時誠實報錯、密碼不進 argv）、
`check-cli-lifecycle.mjs` 本身。

測試憑證用的是**注入的憑證存放**（`packages/uniterra/src/remote-test-support/`，以 Node module hook 導向），
斷言直接讀該存放的檔案，所以能區分「真的刪了」與「只印了那句話」。

**本輪實測數字**（2026-12-06，Node 24.21.0）：

```
npm run test:unit                       → 437 tests, 437 pass, 0 fail
scripts/check-cli-lifecycle.mjs         → exit 0（17 commands）
scripts/check-user-messages.mjs         → exit 0（16 files, 234 sentences）
scripts/check-bench-monopoly.mjs        → exit 0（2026-12-06 後續調整：該 gate 已隨 `testing/` 刪除）
scripts/check-runtime-environment.mjs   → exit 0
apps/desktop tests/remote-switch.spec   → 15 passed（純函式，不是 GUI；見上一節的限定語）
```

**本輪仍然沒做到的事**：沒有在真正的 macOS keychain 上驗刪除（用注入的存放驗邏輯，不是驗 `security` 指令本身）；
沒有開任何 Electron 視窗，所以第 5 項的「畫面怎麼顯示損壞的記錄」仍需真人看。
