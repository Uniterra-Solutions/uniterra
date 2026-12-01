# T08 — 兩個純技能 bundle

| Field | Value |
| --- | --- |
| Task | `T08` |
| Class | `construction` |
| Requirement | `REQ-F-F1-1` |
| Depends on | `T02` |
| Seam | `packages/uniterra-skill-pdd-software-development/package.json` |
| Owned files | `packages/uniterra-skill-pdd-software-development/**`<br>`packages/uniterra-skill-tidy-up-your-thoughts/**` |
| REQs | `REQ-F-F1-1` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F1、D8 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Self-sufficiency**: reading only this file and PRD §4 F1 is enough to start.

**Boundaries**: write only the two package directories. Do not write the manifest, the profiles, or any other package.

## Construction

- **Purpose**：兩個純技能 bundle 以我們自己的名字存在，各自宣告 `dsh.bundle.patch`，被清單列為 bundled 之後能真的被 profile 載入。
- **Seam**：`packages/uniterra-skill-pdd-software-development/package.json` — 本任務建立的第一個 bundle。
- **Flow it feeds**：F1（bundled 就位）。
- **Files owned**：
  - `packages/uniterra-skill-pdd-software-development/**` — bundle 套件：`package.json`（含 `dsh.bundle.patch`）、它自己的插件列、技能內容。
  - `packages/uniterra-skill-tidy-up-your-thoughts/**` — 同上。
- **Steps**：
  1. 兩個套件的名字必須與 `manifests/bundled.json` 的成員名一致（`uniterra-skill-pdd-software-development`、`uniterra-skill-tidy-up-your-thoughts`）；改了名字要回頭改清單，不能只改一邊。
  2. 各自宣告 `dsh.bundle.patch` 指向自己的插件列；列裡把技能目錄註冊給 harness 的技能載入能力。
  3. 技能內容取自兩個既有的 skill 套件（PDD 工作流、思考整理），以 submodule 或複製皆可；若用 submodule，`package.json` 要能離開 submodule 單獨安裝。
  4. 明確不做：不改 harness、不新增執行期依賴、不寫 UI。
- **Refusal**：無使用者可見的拒絕；失敗樣貌是 profile 載入時找不到這個 bundle。
- **Untouched**：`manifests/`、`profiles/` 由 `T02` 生成。

## Report format

1. Result：兩個 bundle 的名稱、各自的 `dsh.bundle.patch`、被 profile 載入的證據。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 未交付部分與它需要的決定。
