# E5 — the market excludes nothing; the requirement follows measured behaviour

- **date**: 2026-12-01
- **before**: a bundled market bridge would hand the market an exclusion set so bundled members never appeared as
  installable, and the requirements claimed a bundled member could not be removed on any surface
- **after**: no bridge and no faked block — a present bundle renders as "installed" with no action for our and
  in-box members, a third-party removal is possible but not durable, and the requirements state exactly that
- **driven by**: `D015` `D021` `D025`
- **evidence**: `AMENDMENTS.md:67-77`, `AMENDMENTS.md:174-189`, `AMENDMENTS.md:281-295`, `PRD.md:154`
- **cost accepted**: the six third-party members stay removable on the market; the guarantee is restore-and-refuse,
  and option A is left open in `D025`'s `rejected`

`D012` was withdrawn here; its block is in [`03-profile-as-bundle-list.md`](03-profile-as-bundle-list.md).

## Decisions

### D015 — we do not touch the market and do not fake a block

- **date**: 2026-12-01
- **subject**: `no-market-exclusion`
- **status**: accepted
- **decided**: `dshmarket@1.85.1` has no third-party exclusion entry, so we neither touch the market nor fake a
  block; the requirement is restated as what the market really does — a present bundle renders as "installed" and
  does not become a package-manager target — and the market task and the bridge member are withdrawn.
- **rejected**: submit a real exclusion entry upstream (uncontrollable, and out of this version); derive our own
  catalogue (`publicCatalog: false`), which turns the "community catalogue" into "our catalogue", a product
  decision; seed block state, which tells users they blocked something they never blocked and offers a button to
  undo it.
- **because**: "種入 block 狀態——市場會告訴使用者封鎖了他們從未封鎖的東西，並給出一個能撤銷排除的按鈕。"
  — `PRD.md:282`
- **supersedes**: `D012` (the market bridge member)
- **source**: `AMENDMENTS.md:67-77` (A5) and `PRD.md:282` (D15) — one decision, two restatements
- **commit**: `869b58ac`
- **eras**: E5

### D021 — the requirement states the measured behaviour, plus a restore invariant

- **date**: 2026-12-01
- **subject**: `market-removal-non-durable`
- **status**: accepted
- **decided**: the market requirement states three things — our and in-box members have no action; third-party
  members may be offered removal on the market; removal is not durable — and §3 gains the invariant that every
  bundled member's declaration is synchronised back before every start.
- **rejected**: turn the model's red row green by weakening the model — the model measures the requirement, not the
  status quo, so the row stays red until its expectation is rewritten to the new sentence.
- **because**: "這一列**留紅**，因為模型測的是需求，不是現狀。" — `AMENDMENTS.md:176`
- **source**: `AMENDMENTS.md:174-189` (A15); the invariant it added (`PRD.md:57`)
- **commit**: `869b58ac`
- **eras**: E5

### D025 — option B: keep the six in `dependencies`, rewrite the requirement

- **date**: 2026-12-01
- **subject**: `third-party-dependencies`
- **status**: accepted
- **decided**: the current install path is kept — the six third-party bundled members stay in the profile's
  `dependencies` (`profiles/uniterra` six; `profiles/desktop` five, the terminal-only TUI member missing) — and the
  requirement is rewritten to describe the delivered tree's behaviour instead of asserting "no removal on any
  surface". This is option B, ruled by the owner on 2026-12-01.
- **rejected**: option A — strip the six from `dependencies` and let the installer place the third-party packages.
  Cost: the first-install path must be redone, and pnpm may later prune packages no `dependencies` entry
  references. The road stays open; reviving it means changing the profile generator and the installer.
- **because**: "使它描述交付樹真正的行為，而不是斷言一個交付樹不具備的「任何表面都沒有移除」。" — `AMENDMENTS.md:283`
- **note**: closes the review's market finding by decision; the market's rendering stays unobservable and the
  requirement no longer claims it (`REVIEW.md:710`, `REVIEW.md:718`)
- **stale**: the option-A cost estimate rests on "佈署器目前明確不安裝第三方" (`AMENDMENTS.md:295`), a premise
  `A21`/`A22` replaced — see [`../decisions.md`](../decisions.md) §Conflicts, item 3
- **source**: `AMENDMENTS.md:281-295` (A23)
- **commit**: `869b58ac`
- **eras**: E5
