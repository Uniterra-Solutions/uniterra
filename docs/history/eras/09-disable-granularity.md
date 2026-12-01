# E9 — "temporarily disabled" is a bundle-layer state

- **date**: 2026-12-01
- **before**: the plan left open whether a user plugin is disabled as a whole bundle or as one row
- **after**: the check removes the bundle's name from `dsh.profile.bundles` and keeps it in `dependencies`;
  row-level `disabled` is left to the profile's own patch layer
- **driven by**: `D026`
- **evidence**: `PRD.md:311`, `AMENDMENTS.md:96-98`
- **cost accepted**: the disable unit is the whole bundle; the host's row-level flag is unused

## Decisions

### D026 — "temporarily disabled" is a bundle-layer state

- **date**: 2026-12-01
- **subject**: `disable-granularity`
- **status**: accepted
- **decided**: disabling a plugin means removing the bundle's name from `dsh.profile.bundles` while keeping it in
  `dependencies`; the host's row-level `disabled` is left to the profile's own patch layer.
- **rejected**: row-level disable — the unit the user installs and the check judges is a bundle, so a row flag would
  leave the bundle selected and loaded.
- **because**: "`T03` 讀了 host 的兩種表達並選了 bundle 層（名字移出 `dsh.profile.bundles`、留在
  `dependencies`），因為產品裡的用戶插件就是 bundle。" — `AMENDMENTS.md:98`
- **source**: `AMENDMENTS.md:96-98`; it closes the open question at `PRD.md:311`
- **commit**: `869b58ac`
- **eras**: E9
