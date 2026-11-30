# tool-skill

<!-- study:begin -->
## Scope

This plugin turns the skill registry into two model-facing surfaces and one user-facing gesture: a `skill` tool that returns a skill's full instruction body, a durable `<available_skills>` catalog message injected before each request, and `/name` injection for skills a human names in their own message. Callers get: the tool's JSON payload (name, provider, optional `resourceBase`, content) or a typed error; a `user/message` event whose `source.kind` is `'skill-catalog'` whenever the visible catalog set changes; and a `source.kind === 'skill-invocation'` instructions message whenever a recognized `/name` gesture loads. It owns no discovery, no skill parsing and no invocation policy — those live in `@deepseek-ai/dsh-skill`; it owns the selection of *which* of those skills a given agent sees and when the catalog is re-published.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `apply(ctx, config)` | `ctx.plugin(toolSkill, { catalogDescriptionMaxLength })` | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:80` |
| tool `skill` (model-facing) | `skill({ name })` through the tool executor; registered at `:165` | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:84` |
| `agent/pre-step` listener — user-explicit invocation | `/name` in a claimed user message | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:181` |
| `agent/pre-step` listener — session catalog | any step of a session whose agent can see this tool | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:217` |
| durable source `SkillCatalogSource` | read off `user/message` events by transcript/SDK consumers | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:35` |
| `Config` schema | validated by the Loader from `cordis.yml` | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:70` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid skill name | tool call fails with `invalid skill name "<input>"`; no provider is consulted | `!isSkillName(args.name)` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:131`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:131` | `skill({"name":"My Skill"})` | cross: grammar owned by `@deepseek-ai/dsh-skill` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:35`) |
| `B02` | unknown or vanished skill | fails with `skill "<name>" is unknown or no longer available`; nothing loaded | `!summary` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:139`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:139` | a name from an earlier catalog after its provider was disposed | re-checked after loading with `!skill` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:146`), same message, so the model cannot tell the two apart |
| `B03` | model invocation denied | fails with `skill "<name>" is not available for model invocation`; the body is never returned | `!isModelInvocable(summary)` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:142`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:142` | a skill whose frontmatter sets `disable-model-invocation` | cross: `dsh-skill` reads `skill.invocation.modelInvocable` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:126`); rechecked on the loaded definition at `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:149` |
| `B04` | success payload | returns `{ name, provider, content }` and adds `resourceBase` only when the skill defines one; `render` emits the body as one text block | `skill.resourceBase !== undefined` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:155`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:155` | `skill({"name":"cli-anything"})` on a filesystem skill → `resourceBase.kind === "directory"` | default; the three accepted kinds are declared at `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:97`–`:123` |
| `B05` | catalog suppressed for a shadowed or restricted tool | no entries and no call guidance are injected; a previously published catalog is replaced by the empty tombstone instead | `ctx.tools.get(skillTool.name, agent) === skillTool` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:224`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:224` | an agent preset that restricts away `skill`, or registers its own tool named `skill` | identity, not name: a scoped same-name definition fails the comparison, so it never inherits this catalog |
| `B06` | unchanged catalog | no new message; a catalog already proposed in this step is removed, leaving exactly one | `history.visibleDigest === digest` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:235`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:235` | two consecutive steps over an unchanged on-disk skill set | default; the digest covers the truncated descriptions and the `incomplete` marker (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:347`) |
| `B07` | no catalog at all | the step carries no catalog and a stale proposal is removed | `!history.published && skills.length === 0 && !incomplete` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:241`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:241` | a fresh session where every discovered skill is model-disabled and discovery is complete | the empty *published* baseline is silent; only a later non-empty change publishes |
| `B08` | replacement catalog | an `update: true` catalog that says it replaces every earlier available-skills list is injected in place of the current message | `history.published` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:246`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:246` | a skill file is added mid-session | zero entries on this arm is the removal tombstone (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:290`–`:296`) |
| `B09` | first catalog | one `<available_skills>` message with call guidance is published before the model's first request | `history.published` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:246`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:246` | first step of a session with one `runtime` skill | same predicate, other arm; text at `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:258`–`:287`, durable `entries` at `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:283` |
| `B10` | incomplete discovery notice | only confirmed skills are listed, a retry warning is appended, and the source records `incomplete: true` | `!snapshot.complete` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:231`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:231` | one skill provider throws during discovery | the marker feeds the digest (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:352`), so recovery republishes even when entries are unchanged |
| `B11` | model-disabled skills omitted | such a skill appears in neither the catalog lines nor the durable `entries`, yet `/name` can still load it | `snapshot.skills.filter(isModelInvocable)` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:229`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:229` | a `disable-model-invocation` skill on disk | cross: predicate body in `dsh-skill` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:126`) |
| `B12` | description cap | catalog lines carry whitespace-normalized text cut to `cap - 3` characters plus `...`; default cap 500 | `normalized.length <= maxLength` + config `catalogDescriptionMaxLength=500` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:71`, read at `:81`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:413` | `catalogDescriptionMaxLength: 20` over a 40-character description | entries store the truncated text (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:59`), so the cap changes catalog identity; a cap below 3 throws at load (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:82`) |
| `B13` | only direct user text is scanned | a `/name` in system, tool, or injected context loads nothing | `(message.source as { kind?: unknown }).kind !== 'user'` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:441`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:441` | a tool result whose text contains `/pdf` | non-text blocks skipped at `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:443`; the token grammar is `SKILL_GESTURE` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:429`) |
| `B14` | skill body injected | the rendered skill enters this step as an `instructions`-form user message with source `{kind:'skill-invocation'}` | `skill === undefined \|\| !isUserInvocable(skill)` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:199`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:199` | a user message starting `/pdf-convert`, after another injection in the same step | this is the only path for `disable-model-invocation` skills; the arm when the guard does *not* continue |
| `B15` | nothing injected | the step's messages are unchanged; the `/name` text stays ordinary prose | `names.length === 0` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:188`) | `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:188` | `/usr/bin` or `5/8` in a user message (broken boundary) | default; also taken when every candidate is unknown or user-disabled (`skill === undefined \|\| !isUserInvocable(skill)`, `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:199`) or nothing survived (`injections.length === 0`, `vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:206`) |

## Selection paths

```mermaid
flowchart TD
  E0(["ctx.plugin(toolSkill, config)"])
  P0{"config.catalogDescriptionMaxLength ?? DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:81"}
  P0b{"normalized.length <= maxLength<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:413"}
  B12["B12 description cap"]
  E0 --> P0 --> P0b --> B12

  E1(["skill({ name })"])
  P1{"!isSkillName(args.name)<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:131"}
  P2{"!summary<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:139"}
  P3{"!isModelInvocable(summary)<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:142"}
  B01["B01 invalid skill name"]
  B02["B02 unknown or vanished skill"]
  B03["B03 model invocation denied"]
  B04["B04 success payload"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
```

```mermaid
flowchart TD
  E2(["agent/pre-step — user-explicit /name (vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:181)"])
  P5{"(message.source as { kind?: unknown }).kind !== 'user'<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:441"}
  P6{"names.length === 0<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:188"}
  P7{"skill === undefined || !isUserInvocable(skill)<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:199"}
  P8{"injections.length === 0<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:206"}
  B13["B13 only direct user text is scanned"]
  B14["B14 skill body injected"]
  B15["B15 nothing injected"]
  E2 --> P5
  P5 -- "continue: not user text" --> B13
  P5 -- "user text blocks" --> P6
  P6 -- "yes" --> B15
  P6 -- "no" --> P7
  P7 -- "yes: unknown or user-disabled" --> B15
  P7 -- "no" --> P8
  P8 -- "yes: nothing survived" --> B15
  P8 -- "no" --> B14

  E3(["agent/pre-step — session catalog (vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:217)"])
  P9{"ctx.tools.get(skillTool.name, agent) === skillTool<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:224"}
  P10{"snapshot.skills.filter(isModelInvocable)<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:229"}
  P11{"!snapshot.complete<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:231"}
  P12{"history.visibleDigest === digest<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:235"}
  P13{"!history.published && skills.length === 0 && !incomplete<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:241"}
  P14{"history.published<br/>vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:246"}
  B05["B05 catalog suppressed"]
  B11["B11 model-disabled skills omitted"]
  B10["B10 incomplete discovery notice"]
  B06["B06 unchanged catalog"]
  B07["B07 no catalog at all"]
  B08["B08 replacement catalog"]
  B09["B09 first catalog"]
  E3 --> P9
  P9 -- "no: not this definition" --> B05
  P9 -- "yes" --> P10
  P10 -- "model-disabled dropped" --> B11
  P10 -- "kept entries" --> P11
  P11 -- "also, when incomplete" --> B10
  P11 -- "catalog proceeds" --> P12
  P12 -- "yes: unchanged" --> B06
  P12 -- "no: changed" --> P13
  P13 -- "yes" --> B07
  P13 -- "no" --> P14
  P14 -- "yes" --> B08
  P14 -- "no: first publication" --> B09
```

## Invariants and traps

- Both pre-step listeners compute `const decision = await next()` and return it untouched on `decision.kind === 'reject'` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:185`–`:186`, `:221`–`:222`); a listener that returns without `next()` short-circuits the waterfall and silently disables every later listener.
- The two listeners are registered in one order and depend on it: gesture injection is registered first so it extends the catalog-bearing message list, which is why injected bodies land after the catalog and every other injection (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:167`–`:180`, `:207`). The tool is registered before both so teardown removes guidance first (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:210`).
- Catalog identity is a sha256 over `JSON.stringify([name, description])` pairs plus a leading `incomplete` marker (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:347`–`:355`). Because descriptions are already truncated when the entries are built (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:57`–`:60`), changing the cap republishes the catalog.
- `visibleDigest` is taken only from the newest catalog event that is on `agent.session.surface.nodes` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:382`–`:395`); a catalog hidden by compaction is not the identity, so the catalog is re-established rather than suppressed.
- An unreadable durable record is treated as "not this plugin's catalog" and skipped, never thrown (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:368`–`:379`) — a resumed or forked seed must not fail every subsequent turn. The one deliberate throw is `eventAt` returning `undefined` below the current seq (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:387`).
- The model-visible catalog and the durable `entries` are the same list: the prose is rendered from the source entries and escaping is applied at render time only (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:339`–`:341`), so a consumer must read `source.entries`, not re-parse `<available_skills>`.
- User input is scanned only when `message.source.kind === 'user'` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:441`); external text must never be able to forge a skill load. The name `/name` must match `SKILL_GESTURE` (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:429`), which excludes paths and fractions.
- `catalogDescriptionMaxLength` is validated at load: a non-integer or a value below 3 throws from `apply()` before the tool is registered (`vendor/dsh-harness/packages/skill/tool-skill/src/index.ts:82`, predicate at `:417`).

## Verify

```
pnpm vitest run packages/skill/tool-skill            # from vendor/dsh-harness, keyless
pnpm run typecheck                                   # from vendor/dsh-harness
```

The spec `vendor/dsh-harness/packages/skill/tool-skill/tests/tool-skill.spec.ts` boots a real registry with a filesystem provider and asserts the model-visible catalog text, the durable `entries`, the tool payload, and the dispose/removal path.

## Nested package roots

None — this directory is a leaf; `locale/` is data and `tests/` holds the spec, so no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/skill/tool-skill`
<!-- study:end -->
