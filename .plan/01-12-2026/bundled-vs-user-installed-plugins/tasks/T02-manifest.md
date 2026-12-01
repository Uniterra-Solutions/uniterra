# T02 — 打包清單是唯一權威，並生成兩個 profile

| Field | Value |
| --- | --- |
| Task | `T02` |
| Class | `construction` |
| Requirement | `REQ-F-F1-1` |
| Depends on | — |
| Seam | `scripts/build-bundled.mjs` |
| Owned files | `manifests/bundled.json`<br>`scripts/build-bundled.mjs`<br>`scripts/build-vendored-dsh.mjs`<br>`profiles/uniterra/package.json`<br>`profiles/desktop/package.json` |
| REQs | `REQ-F-F1-1`, `REQ-F-F2-2`, `REQ-F-F3-1`, `REQ-F-F3-2`, `REQ-A-J-1` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §3、§4 F1/F2/F3、§5 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract（第二版：2026-12-01 修訂為 bundle 清單模型） |

**Self-sufficiency**: reading only this file and PRD §3 with §4 F1/F3 is enough to start.

**Boundaries**: write only the five owned paths. Do not touch `bin/`, `packages/`, or anything under `vendor/`.

## Construction

- **Purpose**：一份清單決定「哪些 bundle、哪個版本、什麼次序」是 bundled；兩個 profile 的 bundle 清單由它生成；更新時清單上不再有的 bundled 被移出清單，而使用者自裝的 bundle 一個都不動。
- **Seam**：`scripts/build-bundled.mjs` — 本任務建立的生成器入口。
- **Flow it feeds**：F1（bundled 就位）、F2（使用者自裝的不被動）、F3（更新後的集合）。
- **Files owned**：
  - `manifests/bundled.json` — 唯一權威：每個成員的 bundle 套件名、釘住的版本、所屬 profile、載入序、來源（第三方必填）。
  - `scripts/build-bundled.mjs` — 讀清單，寫出兩個 profile 的 manifest；比對已安裝的 profile，移出「不在清單且屬於 bundled」的 bundle，保留其他。
  - `profiles/uniterra/package.json` — 生成物：`dsh.profile.bundles` 依載入序排列。
  - `profiles/desktop/package.json` — 生成物：桌面那條路的 bundle 清單（名字由上游 Electron 應用決定）。
  - `scripts/build-vendored-dsh.mjs` — 既有的建置入口；在尾端加一次對生成器的呼叫。這是本任務對外的呼叫點。
- **Steps**：
  1. **模型**：profile 的組成單位是 bundle 清單，不是手寫的列。每個 bundle 套件自己宣告 `dsh.bundle.patch` 帶一份插件列，profile 只宣告「哪些 bundle、什麼次序」（`@deepseek-ai/dsh-base` 永遠排第一，啟動校驗緊接其後）。清單因此只需要記 bundle 名、版本、次序、profile、來源。
  2. 定義清單格式：上述五欄；第三方必須有 `source`；own 成員的版本必須是**真版本**且等於 `packages/<bundle>/package.json`（A14），哨兵 `0.0.0-workspace` 只代表「這個樹還沒建出該套件」。
  3. 寫生成器：清單 → 兩份 `package.json`（`dsh.profile.bundles` 有序），原子寫入；清單缺欄位、重複次序、重複 bundle 名、未知 profile、第三方缺來源、校驗不是第一個非 base 的 bundle → fail loud 並指名哪一筆。
  4. 寫更新路徑：讀已安裝 profile 的 bundle 清單，把「清單曾擁有而現在沒有」的移出；不在 bundled 名單裡的（使用者自裝）原樣保留；同一命令重跑必須是冪等的。
  5. 生成器要能被單獨執行（`node scripts/build-bundled.mjs`）；把這個命令寫進任務報告。
  6. 明確不做：不安裝、不啟動、不判斷相容性（那是 `T03`）、不改任何 bundle 自己的插件列。
- **Refusal**：清單不合法時生成中止、指名那一筆、不寫出任何檔案。
- **Untouched**：`vendor/`、`packages/`、`bin/` 不在本任務範圍。
- **刪除**：上一版（commit `3d5bf8e0`）生成的 `profiles/uniterra/cordis.patch.yml` 與 `profiles/uniterra-desktop/cordis.patch.yml` 由本版取代，刪除它們；這兩個檔案是本任務上一版的產物，不是別人的。
- **J 的走查（`REQ-A-J-1`）**：報告要寫下——清單的權威如何被啟動校驗（`T03`）、佈署器（`T09`）、管理器與 bench 各自引用（市場那一半已由 `A5`、`D15` 撤除），以及「下一個人加一個 bundled 時要在清單之外改哪一處」的答案必須是「不用改」。

## Report format

1. Result：清單幾個成員、兩份 profile 的 bundle 清單各幾項、更新時移出了什麼、重跑是否冪等。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未能在 owned files 內交付的部分與它需要的決定；以及 `REQ-A-J-1` 的走查紀錄。
