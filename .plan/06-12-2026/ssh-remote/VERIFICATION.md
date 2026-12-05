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

## V1／V2／V3 — ssh2 可行性組

**判定：批次 2，目前 UNVERIFIED（未驗）。** 原因：本機沒有任何 `ssh2` 依賴（`pnpm-lock.yaml` 內 0 命中），批次 2 才引入；引入後才能跑。**不編造結果。**

以下是**已觀察到、與這三項直接相關的環境事實**，供批次 2 使用：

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
