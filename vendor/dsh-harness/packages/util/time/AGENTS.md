# dsh-util-time

<!-- study:begin -->
## Scope

The shared time vocabulary for every boundary that accepts a caller-reported zone, a wall-clock selector, an elapsed span, or a recurrence expression. Callers get one of four things: a canonical IANA zone name, a strict parse of untrusted text as a discriminated result whose `rejected` arm carries a stable reason string, a frozen millisecond span split into whole parts, or a bounded `Cron`/`RRule` value that computes occurrences from an explicit decision time. This package owns no task state, no timers, no model-facing text, and no failure vocabulary a caller can emit directly: each consumer maps a reason onto its own domain code and diagnostic (`vendor/dsh-harness/packages/util/time/src/index.ts:1-15`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `canonicalClientTimeZone` | `canonicalClientTimeZone(value)` → canonical zone or `undefined` | `vendor/dsh-harness/packages/util/time/src/index.ts:42` |
| exported fn `canonicalizeTimeZone` | `canonicalizeTimeZone(value)` → `{kind:'accepted',timeZone}` or a `TimeZoneRejection` | `vendor/dsh-harness/packages/util/time/src/instant.ts:275` |
| exported fn `parseLocalCalendar` | `parseLocalCalendar(date, time)` | `vendor/dsh-harness/packages/util/time/src/instant.ts:158` |
| exported fn `parseOffsetInstant` | `parseOffsetInstant(value)` | `vendor/dsh-harness/packages/util/time/src/instant.ts:189` |
| exported fn `fourDigitYearEpoch` | `fourDigitYearEpoch(value)` → accepted epoch or `InstantRejection` | `vendor/dsh-harness/packages/util/time/src/instant.ts:229` |
| exported fn `formatFourDigitYearInstant` / `isFourDigitYearInstant` | `formatFourDigitYearInstant(epoch)` → string or `undefined`; `isFourDigitYearInstant(epoch)` → boolean | `vendor/dsh-harness/packages/util/time/src/instant.ts:258`, `vendor/dsh-harness/packages/util/time/src/instant.ts:246` |
| exported fn `resolveLocalInstant` | `resolveLocalInstant(calendarFields, timeZone)` → epoch or `undefined` | `vendor/dsh-harness/packages/util/time/src/instant.ts:303` |
| exported class `Duration` | `Duration.fromMilliseconds(ms).decompose()` | `vendor/dsh-harness/packages/util/time/src/duration.ts:69` |
| exported class `Cron` | `Cron.parse(expr, zone)`, `.next(after)`, `.resolve(scheduledAt, acceptedAt)` | `vendor/dsh-harness/packages/util/time/src/cron.ts:458` |
| exported class `RRule` | `RRule.parse(twoLine, options?)`, `.next(after)`, `.resolve(scheduledAt, acceptedAt)` | `vendor/dsh-harness/packages/util/time/src/rrule.ts:654` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | client zone admitted | answers the canonical zone name; every refusal collapses to `undefined` with no reason, so the caller raises its own code | `resolved.kind === 'accepted'` | `vendor/dsh-harness/packages/util/time/src/index.ts:44` | `canonicalClientTimeZone('US/Eastern')` → `'America/New_York'`; `'PST'` → `undefined` | cross: `dsh-api-session-controller` / `dsh-subagent` own the refusal codes; the accept path is the default |
| `B02` | zone blank | `{kind:'rejected',reason:'blank'}` | `value.length === 0` | `vendor/dsh-harness/packages/util/time/src/instant.ts:276` | `canonicalizeTimeZone('')` | the adjacent `value.trim() !== value` (`vendor/dsh-harness/packages/util/time/src/instant.ts:277`) answers `padded` for `' UTC'` |
| `B03` | zone not Area/Location | `{kind:'rejected',reason:'not_area_location'}`, so an abbreviation never reaches a durable record | `value !== 'UTC' && !IANA_TIME_ZONE.test(value)` | `vendor/dsh-harness/packages/util/time/src/instant.ts:278` | `canonicalizeTimeZone('PST')`, `canonicalizeTimeZone('+08:00')` | `IANA_TIME_ZONE` requires at least one `/` (`vendor/dsh-harness/packages/util/time/src/instant.ts:43`) |
| `B04` | zone alias canonicalized | `{kind:'accepted',timeZone}` carrying the platform spelling, not the one asked for; `US/Eastern` and `America/New_York` compare equal afterwards | `new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone` | `vendor/dsh-harness/packages/util/time/src/instant.ts:281` | `canonicalizeTimeZone('US/Eastern').timeZone === 'America/New_York'` | default: reached when no refusal above fires; `dsh-time-context` refuses an alias rather than rewriting it, so it reads this arm |
| `B05` | local calendar date the calendar lacks | `{kind:'rejected',reason:'not_a_calendar_date'}`, distinct from a malformed spelling | `plainDateTime(parts) === undefined` | `vendor/dsh-harness/packages/util/time/src/instant.ts:176` | `parseLocalCalendar('2026-02-30', '09:00:00')` | `malformed` (`vendor/dsh-harness/packages/util/time/src/instant.ts:163`) and `out_of_range` (`vendor/dsh-harness/packages/util/time/src/instant.ts:173`) are the other two reasons of this entry |
| `B06` | instant zone read from input | `Z` keeps the wall clock as the UTC epoch; a numeric offset is subtracted | `groups['zone'] === 'Z'` | `vendor/dsh-harness/packages/util/time/src/instant.ts:207` | `'2026-03-08T02:30:00+02:00'` → epoch two hours before the same text with `Z` | an out-of-range offset and a negative zero are refused with `invalid_numeric_offset` (`vendor/dsh-harness/packages/util/time/src/instant.ts:210`) |
| `B07` | non-canonical instant text | `{kind:'rejected',reason:'not_rfc3339'}`, so a stored profile without milliseconds is refused before any date is built | `!UTC_INSTANT.test(value)` | `vendor/dsh-harness/packages/util/time/src/instant.ts:230` | `fourDigitYearEpoch('2026-03-08T02:30:00Z')` | canonical spelling but an impossible date or a `toISOString()` mismatch answers `not_a_calendar_date` (`vendor/dsh-harness/packages/util/time/src/instant.ts:232`) |
| `B08` | four-digit range admitted | `formatFourDigitYearInstant` answers the canonical text and `isFourDigitYearInstant` answers `true`; outside the bound both answer `undefined` / `false` without throwing | `Number.isSafeInteger(epoch) && epoch >= MIN_FOUR_DIGIT_YEAR_MS && epoch <= MAX_FOUR_DIGIT_YEAR_MS` | `vendor/dsh-harness/packages/util/time/src/instant.ts:126` | `formatFourDigitYearInstant(Date.UTC(2026, 0, 1))`; `formatFourDigitYearInstant(-1)` → `undefined` | default for `formatFourDigitYearInstant`; the bound is `0001-01-01`..`9999-12-31` (`vendor/dsh-harness/packages/util/time/src/instant.ts:19`, `vendor/dsh-harness/packages/util/time/src/instant.ts:22`) |
| `B09` | wall clock inside a DST gap | answers `undefined`, so the caller skips the candidate minute instead of inventing an instant | `zoned.toPlainDateTime().equals(local)` | `vendor/dsh-harness/packages/util/time/src/instant.ts:312` | `resolveLocalInstant({year:2026,month:3,day:8,hour:2,minute:30,second:0,millisecond:0}, 'America/New_York')` | an overlap resolves to the earlier instant via `{ disambiguation: 'earlier' }` (`vendor/dsh-harness/packages/util/time/src/instant.ts:311`) |
| `B10` | negative span decomposed | `decompose()` throws `RangeError`; `fromMilliseconds` accepted the same span, so the sign policy stays with the caller | `this.span < 0` | `vendor/dsh-harness/packages/util/time/src/duration.ts:92` | `Duration.fromMilliseconds(-1500).decompose()` | non-finite or above `Number.MAX_SAFE_INTEGER` throws `TypeError` at build (`vendor/dsh-harness/packages/util/time/src/duration.ts:70`, `vendor/dsh-harness/packages/util/time/src/duration.ts:73`) |
| `B11` | cron day-of-month/day-of-week semantics | both fields restricted → either matching suffices; otherwise both must match, which is Vixie's `DOM_STAR`/`DOW_STAR` behaviour | `dayOfMonthRestricted && dayOfWeekRestricted` | `vendor/dsh-harness/packages/util/time/src/cron.ts:323` | `0 0 13 * 5` fires on the 13th **or** any Friday; `0 0 */2 * 5` requires both | the flag is the field **text** starting with `*` (`vendor/dsh-harness/packages/util/time/src/cron.ts:239`), so a stepped star still restricts; when the predicate fails, `vendor/dsh-harness/packages/util/time/src/cron.ts:324` requires `dayOfMonth && dayOfWeek` |
| `B12` | cron search bounded at 400 years | `next()` answers `undefined` (exhaustion) instead of scanning to year 9999 | `Temporal.PlainDate.compare(horizon, ceiling) < 0` | `vendor/dsh-harness/packages/util/time/src/cron.ts:359` | `Cron.parse('0 0 30 2 *', 'UTC').next(Date.UTC(2026, 0, 1))` → `undefined` (February 30 never matches) | `CRON_SEARCH_HORIZON_YEARS = 400` (`vendor/dsh-harness/packages/util/time/src/cron.ts:8`); the backward walk mirrors it (`vendor/dsh-harness/packages/util/time/src/cron.ts:408`) |
| `B13` | committed target is the floor | `resolve()` never answers an occurrence before the committed `scheduledAt`, even when current tzdata resolves the rule earlier; a rule that no longer matches keeps the committed target | `Math.max(candidate, savedTarget)` | `vendor/dsh-harness/packages/util/time/src/cron.ts:433` | `resolve('2026-03-08T02:30:00.000Z', <later acceptedAt>)` on a rule whose local minute no longer exists | the same floor for RRULE is `Math.max(window.latest ?? savedTarget, savedTarget)` (`vendor/dsh-harness/packages/util/time/src/rrule.ts:685`) |
| `B14` | recurrence density refusal | `RRule.parse` answers `{kind:'rejected',reason:'density'}`, which a caller reports as an unsupported rule rather than a syntax error | `text === 'SECONDLY'` | `vendor/dsh-harness/packages/util/time/src/rrule.ts:197` | `RRule.parse('DTSTART:20260101T000000Z\nRRULE:FREQ=SECONDLY')` | `COUNT` above 1000 (`vendor/dsh-harness/packages/util/time/src/rrule.ts:273`), a period above 10080 candidates (`vendor/dsh-harness/packages/util/time/src/rrule.ts:370`), and a multi-value `BYSECOND` (`vendor/dsh-harness/packages/util/time/src/rrule.ts:295`) answer the same reason |
| `B15` | COUNT rule enumerates from DTSTART | a rule with `COUNT` is enumerated from its start and answers at most that many distinct instants; without `COUNT` the window starts two days before the decision and doubles | `prepared.count === undefined` | `vendor/dsh-harness/packages/util/time/src/rrule.ts:682` | `FREQ=DAILY;COUNT=3` resolved far past its third occurrence answers the third one as `occurrenceAt` and no `nextScheduledAt` | exhaustion is the other arm: `next()` answers `undefined` (`vendor/dsh-harness/packages/util/time/src/rrule.ts:634`); `MIN_RRULE_YEAR = 100` (`vendor/dsh-harness/packages/util/time/src/rrule.ts:27`) because the library reads 0000-0099 as 1900-1999 |

Excluded, because the caller cannot tell which way it went through a separate predicate: the platform-throw arm `unsupported` with `cause` has no predicate to quote (`vendor/dsh-harness/packages/util/time/src/instant.ts:282-285`); `not_canonical_shape` is annotated unreachable (`vendor/dsh-harness/packages/util/time/src/instant.ts:288`); `Cron.parse`'s zone refusal (`vendor/dsh-harness/packages/util/time/src/cron.ts:462`), the RRULE `syntax` combination refusals (`vendor/dsh-harness/packages/util/time/src/rrule.ts:289`), the `BYSETPOS` authoring check (`vendor/dsh-harness/packages/util/time/src/rrule.ts:377`), and the RRULE candidate scan (`vendor/dsh-harness/packages/util/time/src/rrule.ts:553`) share a reason pipeline with a rowed branch and add no new caller-visible outcome. Error logging and the `/* v8 ignore */` guards are implementation.

## Selection paths

```mermaid
flowchart TD
  E1(["canonicalClientTimeZone(value)"])
  P1{"resolved.kind === 'accepted'<br/>vendor/dsh-harness/packages/util/time/src/index.ts:44"}
  B01["B01 canonical zone name"]
  X1["undefined — caller raises its own code"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> X1

  E2(["canonicalizeTimeZone(value)"])
  P2{"value.length === 0<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:276"}
  P3{"value !== 'UTC' && !IANA_TIME_ZONE.test(value)<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:278"}
  B02["B02 rejected blank"]
  B03["B03 rejected not_area_location"]
  B04["B04 accepted canonical spelling (default)"]
  E2 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04

  E4(["parseLocalCalendar(date, time)"])
  P5{"plainDateTime(parts) === undefined<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:176"}
  B05["B05 not_a_calendar_date"]
  X5["accepted LocalCalendarTime"]
  E4 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> X5

  E5(["parseOffsetInstant(value)"])
  P6{"groups['zone'] === 'Z'<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:207"}
  B06["B06 Z: wall clock is the UTC epoch"]
  X6["accepted epoch minus the numeric offset"]
  E5 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> X6

  E7(["fourDigitYearEpoch(value)"])
  P7{"!UTC_INSTANT.test(value)<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:230"}
  B07["B07 not_rfc3339"]
  X7["accepted epoch, or not_a_calendar_date"]
  E7 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> X7

  E8(["formatFourDigitYearInstant / isFourDigitYearInstant"])
  P8{"Number.isSafeInteger(epoch) && epoch >= MIN_FOUR_DIGIT_YEAR_MS && epoch <= MAX_FOUR_DIGIT_YEAR_MS<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:126"}
  B08["B08 canonical text / true"]
  X8["undefined / false"]
  E8 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> X8

  E9(["resolveLocalInstant(fields, timeZone)"])
  P9{"zoned.toPlainDateTime().equals(local)<br/>vendor/dsh-harness/packages/util/time/src/instant.ts:312"}
  B09["B09 undefined — wall clock in a DST gap"]
  X9["epoch of the earlier instant"]
  E9 --> P9
  P9 -- "no" --> B09
  P9 -- "yes" --> X9

  E10(["Duration.fromMilliseconds(ms).decompose()"])
  P10{"this.span < 0<br/>vendor/dsh-harness/packages/util/time/src/duration.ts:92"}
  B10["B10 RangeError — caller owns the sign policy"]
  X10["frozen whole parts"]
  E10 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> X10
```

```mermaid
flowchart TD
  E20(["Cron.next(after) / Cron.resolve(scheduledAt, acceptedAt)"])
  P20{"dayOfMonthRestricted && dayOfWeekRestricted<br/>vendor/dsh-harness/packages/util/time/src/cron.ts:323"}
  B11["B11 either day-of-month or day-of-week matches"]
  X20["both fields must match (star prefix on either field text)"]
  E20 --> P20
  P20 -- "yes" --> B11
  P20 -- "no" --> X20

  E21(["Cron.next(after) forward walk"])
  P21{"Temporal.PlainDate.compare(horizon, ceiling) < 0<br/>vendor/dsh-harness/packages/util/time/src/cron.ts:359"}
  B12["B12 bounded at 400 years — undefined on exhaustion"]
  X21["bounded at the 9999-12-31 ceiling"]
  E21 --> P21
  P21 -- "yes" --> B12
  P21 -- "no" --> X21

  E22(["Cron.resolve(savedTarget, decision)"])
  B13["B13 committed target stays the floor — Math.max(candidate, savedTarget)<br/>vendor/dsh-harness/packages/util/time/src/cron.ts:433"]
  E22 --> B13

  E23(["RRule.parse(twoLine)"])
  P23{"text === 'SECONDLY'<br/>vendor/dsh-harness/packages/util/time/src/rrule.ts:197"}
  B14["B14 rejected reason density"]
  X23["accepted RRule, or a syntax refusal"]
  E23 --> P23
  P23 -- "yes" --> B14
  P23 -- "no" --> X23

  E24(["RRule.resolve(scheduledAt, acceptedAt)"])
  P24{"prepared.count === undefined<br/>vendor/dsh-harness/packages/util/time/src/rrule.ts:682"}
  B15["B15 COUNT enumeration from DTSTART"]
  X24["bounded window walk from two days before the decision"]
  E24 --> P24
  P24 -- "no" --> B15
  P24 -- "yes" --> X24
```

## Invariants and traps

- Untrusted text never throws: parsers answer a discriminated result, and the only throws on the public surface are `RangeError` for a non-representable decision instant (`vendor/dsh-harness/packages/util/time/src/cron.ts:475`, `vendor/dsh-harness/packages/util/time/src/rrule.ts:668`, `vendor/dsh-harness/packages/util/time/src/recurrence.ts:51`), plus `TypeError`/`RangeError` from `Duration` alone.
- `parseRecurrence` rethrows anything that is not a `RecurrenceInputError` (`vendor/dsh-harness/packages/util/time/src/recurrence.ts:36`), so an internal defect after acceptance escapes as an exception rather than being reported as `syntax`.
- Overlap policy is fixed at the earlier instant (`vendor/dsh-harness/packages/util/time/src/instant.ts:311`); changing it silently shifts every cron and RRULE target inside a fall-back hour.
- A recurrence value is frozen at parse (`vendor/dsh-harness/packages/util/time/src/cron.ts:464`, `vendor/dsh-harness/packages/util/time/src/rrule.ts:657`) and the resolved occurrence objects are frozen too — an accepted value cannot be mutated into a different rule after validation.
- The committed `scheduledAt` is a floor, not a hint: current tzdata may move a rule earlier and `resolve()` still answers at or after the record (`vendor/dsh-harness/packages/util/time/src/cron.ts:433`, `vendor/dsh-harness/packages/util/time/src/rrule.ts:685`).
- Cron day matching keys on field text, not on the matched value set (`vendor/dsh-harness/packages/util/time/src/cron.ts:239`): `1-31` and `*` cover the same days but select opposite AND/OR semantics, and the canonical expression preserves a leading `*` (`vendor/dsh-harness/packages/util/time/src/cron.ts:206-226`).
- The recurrence library reads DTSTART and UNTIL years 0000-0099 as 1900-1999, which is why the accepted floor is year 100 (`vendor/dsh-harness/packages/util/time/src/rrule.ts:27`).
- Static limits are input policy, not cost tuning: `COUNT` at most 1000 (`vendor/dsh-harness/packages/util/time/src/rrule.ts:18`), at most 10080 candidates per FREQ period (`vendor/dsh-harness/packages/util/time/src/rrule.ts:21`), at most 31 `BYSETPOS` values (`vendor/dsh-harness/packages/util/time/src/rrule.ts:24`), 400-year cron horizon (`vendor/dsh-harness/packages/util/time/src/cron.ts:8`).
- `formatFourDigitYearInstant` and `isFourDigitYearInstant` share `inFourDigitYearRange`, so the accepted range has one owner (`vendor/dsh-harness/packages/util/time/src/instant.ts:126`); re-deriving it from the two constants reintroduces the non-integral case.

## Verify

Run from `vendor/dsh-harness`; cheapest first.

```
pnpm exec vitest run packages/util/time
pnpm exec vitest run --coverage packages/util/time   # per-file 100% gate on packages/*/*/src
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf (`src/*.ts` plus `tests/*.spec.ts`); no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/time`
<!-- study:end -->
