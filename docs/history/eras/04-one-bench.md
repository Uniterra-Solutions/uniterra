# E4 — one bench samples every flow model

- **date**: 2026-12-01
- **before**: each of the seven flow models would build its own fixture, its own app start and stop, and its own
  plugin set
- **after**: one bench owns the scratch directory, the app's start and stop, and plugin-set placement; models only
  describe decision tables, and a constraint check enforces the monopoly
- **driven by**: `D016`
- **evidence**: `AMENDMENTS.md:7-13`, `PRD.md:262-266`, `tasks/T07-bench.md:21-37`

## Decisions

### D016 — seven flow models share one bench

- **date**: 2026-12-01
- **subject**: `shared-bench`
- **status**: accepted
- **decided**: one bench owns the scratch directory, the application's start and stop, and the placement of a plugin
  set; no flow model builds its own fixture; `REQ-A-C-3` is declared and its check enforces the monopoly, with `T07`
  building the harness (reclassified construction → verification by the delivery audit).
- **rejected**: let each flow build its own fixture and converge afterwards — once seven harnesses are written, the
  convergence round must change seven files and seven models at once, and a failure cannot be attributed to a single
  task.
- **because**: "讓每個流程自建 fixture，事後再收斂——七份 harness 都寫完之後，收斂的那一輪要同時改七個檔案與
  七份模型，失敗無法歸屬到單一任務。" — `AMENDMENTS.md:13`
- **source**: `AMENDMENTS.md:7-13` (A1); the requirement it added (`PRD.md:262`)
- **commit**: `869b58ac`
- **eras**: E4
