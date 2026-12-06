# bin/lib — the lifecycle's modules

<!-- study:begin -->
## Scope

`bin/lib/` holds the modules `bin/uniterra` dispatches to. A caller gets one function per command, each
module owning one subject and nothing else: the gateway lifecycle, the registration, the readings shared
across commands, the environment and home resolution, the update steps, the install-time close, the
measurement record, the space surfaces, the reclamation, the refusals and the status line. The directory
grew a second kind of module in E15 and the split is the point: **a presenting path never measures**. The
modules that walk the disk (`walk.mjs`, `footprint-write.mjs`, `reclaim-space-write.mjs`) are separated from
the modules that read a record and render it (`space.mjs`, `overview.mjs`, `banner.mjs`), and
`bin/lib/authority.test.mjs` walks the import graph to prove the second group cannot reach the first. That
is a structural fact rather than a review rule, because the earlier rule — "do not walk the disk while
rendering" — survived review and failed the violation test: an injected walk that discarded its result left
every behavioural test green (`REVIEW.md:30-40`, `D073`).

## Entry points

| Entry point                   | Invocation                                                                   | Site                                               |
| ----------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------- |
| Measurement (the only walker) | `measure(path, {excludes})`                                                  | `bin/lib/walk.mjs:28`                              |
| Record, read side             | `readFootprint`, `writeFootprint`, `freshnessOf`, `FOOTPRINT_SCHEMA_VERSION` | `bin/lib/footprint.mjs:105`, `:142`, `:230`, `:33` |
| Record, write side            | `measureFootprint`                                                           | `bin/lib/footprint-write.mjs:38`                   |
| Space overview                | `spaceModelOf`, `spaceJsonOf`, `commandSpace`                                | `bin/lib/space.mjs:68`, `:120`, `:188`             |
| Overview grouping             | `groupsOf`, `footprintBytesOf`, `reclaimableBytesOf`, `offersOf`             | `bin/lib/overview.mjs:56`, `:76`, `:85`, `:102`    |
| Reclaim planning              | `planRetention`, `runRetention`, `tooDangerousToRemove`                      | `bin/lib/reclaim.mjs:115`, `:233`, `:91`           |
| Reclaim door (read)           | `reclaimPlanOf`, `reclaimListingOf`, `RECLAIM_WORD`                          | `bin/lib/reclaim-space.mjs:47`, `:83`, `:27`       |
| Reclaim door (write)          | `reclaimItems`                                                               | `bin/lib/reclaim-space-write.mjs:30`               |
| Banner decision               | `bannerVerdictOf`, `recordShown`, `dismissBanner`, `SHOWN_LIMIT`             | `bin/lib/banner.mjs:131`, `:202`, `:179`, `:47`    |
| Launch log                    | `appendLaunch`, `readLaunches`, `runningVersionsOf`                          | `bin/lib/launches.mjs:34`, `:56`, `:90`            |
| Service self-testimony        | `recordSession`, `readSessions`                                              | `bin/lib/sessions.mjs:113`, `:59`                  |
| Deferred tidy                 | `notePendingTidy`, `readPendingTidy`, `clearPendingTidy`                     | `bin/lib/pending-tidy.mjs:34`, `:58`, `:74`        |
| Plain-language refusals       | `plainRefusalOf`, `refusalLines`, `OUT_OF_SCOPE`                             | `bin/lib/refusals.mjs:82`, `:96`, `:66`            |
| Status line                   | `serviceLinesOf`, `momentTextOf`, `serviceLineOf`                            | `bin/lib/status.mjs:62`, `:32`, `:50`              |
| Uninstall                     | `purgePathsOf`, `residualLinesOf`, `PURGE_WORD`                              | `bin/lib/uninstall.mjs:56`, `:86`, `:28`           |
| Locations                     | `sourceRootFor`, `treesOf`, `boundLocationsOf`, `TRASH_PREFIX`               | `bin/lib/locations.mjs:51`, `:61`, `:121`, `:29`   |

## Branches

| id    | branch             | behaviour (observable)                                                                           | trigger (quoted)                                  | site                                                                      | example                                     | notes                                          |
| ----- | ------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------- |
| `B01` | record ok          | the overview renders the measured numbers and their age                                          | `reading.kind === 'ok'`                           | `bin/lib/readFootprint` branch on `reading.kind` (`bin/lib/space.mjs:68`) | a home measured a minute ago                |                                                |
| `B02` | never measured     | the overview says "not measured yet" and offers no total                                         | `reading.kind === 'absent'`                       | `bin/lib/footprint.mjs:105` returns `absent`                              | a machine that has just installed 1.0.2     |                                                |
| `B03` | damaged record     | the overview says it cannot read its own record and shows no number                              | `reading.kind === 'corrupt'` or `'future'`        | `bin/lib/footprint.mjs:105` returns `corrupt` or `future`                 | a truncated `footprint.json`                | never reports 0 (`I8`)                         |
| `B04` | retention refuses  | the tidy removes nothing and writes one line saying why                                          | `reading.kind !== 'ok'`                           | `bin/lib/reclaim.mjs:233`                                                 | a machine the product cannot account for    | the gate that failed the first delivery (`I7`) |
| `B05` | retention runs     | the trees beyond the running version and one rollback point are renamed to `.trash-` and removed | update completed + new version started            | `bin/lib/reclaim.mjs:233`                                                 | three trees after a second update           |                                                |
| `B06` | pending tidy       | the tidy is deferred and paid on the next successful start of that version                       | `pendingTidy.version === running version`         | `bin/lib/pending-tidy.mjs:58`                                             | an update whose new version has not started |                                                |
| `B07` | reclaim declines   | nothing is deleted and the refusal says so                                                       | non-interactive, or the typed word does not match | `bin/lib/reclaim-space.mjs:83`                                            | `echo "" \| uniterra space --reclaim`       |                                                |
| `B08` | banner speaks once | the banner renders on the crossing and stays silent afterwards                                   | `shownCount < SHOWN_LIMIT`                        | `bin/lib/banner.mjs:131`                                                  | a second launch after a dismissal           |                                                |

## Invariants and traps

- `I1` — the parts add to the whole: `inUse + reclaimable + leftover === total`, and no byte is counted
  twice. The tree entry excludes what its own reclaimable entries already count, and that exclusion list is
  **stored in the record**, because without it the first measurement is right and the second is wrong.
- `I7` — nothing is removed before the product can prove what it is removing. `runRetention` gates on the
  record before it plans anything.
- `I8` — a damaged record and a never-measured machine are two different states, and neither is reported as a
  number. The record carries a schema version and a reader that cannot parse it must not overwrite it.
- `I9` — one writer at a time: the second writer is refused by name rather than queued and overwritten.
- `K6` — `installedAppPath()` resolves through the real `homedir()`, and so does the completion path in
  `register.mjs`. **`DSH_HOME` does not isolate a test run.** Redirecting `HOME` does. A verification that
  set only `DSH_HOME` deleted the owner's installed application (`VERIFY.md:1-30`).
- The presenting path imports nothing that can walk the disk. `authority.test.mjs` asserts this over the
  import graph; a dynamic import counts as a reach.

## Verify

```
node --test bin/lib/*.test.mjs
node scripts/check-cli-lifecycle.mjs
node scripts/check-user-messages.mjs
```

`check-user-messages.mjs` scans every user-facing sentence in `bin/lib/` and `bin/uniterra` for the eight
words the PRD forbids in a message a person reads. It is the gate that catches a sentence written in the
product's own nouns, and it scans the entry point as well as the modules.

## Nested package roots

None. `bin/lib/` carries modules only.
