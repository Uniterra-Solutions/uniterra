# ui-secret-mask

<!-- study:begin -->
## Scope

This package is the Web display-masking plugin for sent user text: it registers one UserText matcher (`secret`) and its keyed `conversation.user.text.node` renderer, so that a message bubble, a pending echo, a queued message, or a steering message draws every recognized credential masked. Masking is presentation only — the node payload carries a `masked` string, and the original characters stay in the message text, in copy actions, and in the model input. Interactive text adds one reveal control per value; non-interactive text draws the mask with no control. The Node half is an empty `apply`, present only so the plugin has a Loader row.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | Cordis client Loader runs `ctx.plugin({ inject, apply })` for the `./client` export declared by `package.json` `dsh.client` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/index.ts:27` |
| UserText matcher `secret` | `ctx.uiConversation.userText.register(createSecretRule())`, then the conversation scheduler calls `match(text, from)` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/secret-rule.ts:28` |
| Keyed node renderer `SecretText` | slot `conversation.user.text.node`, `key: 'secret'`, `priority: 100` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:48` |
| Node (host) plugin `apply` | Cordis Loader row for the package's `.` export; body is empty | `vendor/dsh-harness/packages/client/ui-secret-mask/src/index.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no credential | `match` returns `undefined`; the caller draws the text as written, no `secret` node, no mask, no control | `if (start < 0) return undefined` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:164` | text `my key is pending review` | default path |
| `B02` | prefixed key masked | the first 8 characters stay readable, every later character is a `*`; line breaks are preserved | `if (kind === PREFIXED) {` + `VISIBLE_PREFIX = 8` (`credential-masks.ts:10` of the same unit) | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-masks.ts:32` | `ghp_abcdefghijklmnopqrstuvwxyz0123456789` draws `ghp_abcd` + 32 `*` | `RUN` shape formats (`ghp_`, `npm_`, `hf_`, `glpat-`, `xoxb-`, `sk_live_`, `whsec_`) land here |
| `B03` | `sk-` key rejected | a digit-free `sk-` run stays identical prose, no mask | `end - start >= min && digit < end ? end : -1` (false arm) | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:341` | `sk-abcdefghijklmnopqrstuvwx` | the scan also rejects when the first digit is over 256 characters away (`credential-scanner.ts:339`) |
| `B04` | bounded cloud key ID | an `AKIA`/`ASIA`/`LTAI`/`AKID` ID inside its length window is masked; one character longer, or followed by a word character, stays plain | `length <= (this.literalMax[literal] as number) && !this.isWordAt(end) ? end : -1` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:349` | `AKIAIOSFODNN7EXAMPLE` masked; `AKIAIOSFODNN7EXAMPLEX` plain | `BOUNDED` shape only (`credential-formats.ts:84-87`) |
| `B05` | `eyJ` triple-run token | a JWT is masked only when the first run is followed by `.eyJ` and two further runs; a bare `eyJ`-prefixed blob stays plain | `if (length > (this.literalMax[literal] as number) \|\| !text.startsWith('.eyJ', end)) return -1` (false arm) | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:351` | `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIx.abcdefgh` masked; `eyJhbGciOiJIUzI1NiJ9.abc.def` plain | `JWT` shape (`credential-formats.ts:99`) |
| `B06` | private key block display | the `BEGIN` line, the `END` line, and every line break are kept; only the body is `*` | `return this.keyBlock(text, start, end)` (fall-through after the `ADDRESS` and `PREFIXED` arms) | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-masks.ts:36` | `-----BEGIN RSA PRIVATE KEY-----\nMIIE…\n-----END RSA PRIVATE KEY-----` | a block written on one line is masked whole (`credential-masks.ts:57-60`) |
| `B07` | key block extent | the masked range ends after the first well-formed `-----END … PRIVATE KEY-----`; a malformed `END` line does not close it, and an unterminated block runs to the end of the text | `if (end < 0) continue` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:258` | block whose body contains a stray line `-----END foo` before the real `-----END RSA PRIVATE KEY-----` | the end-of-text fallback is set before the loop (`credential-scanner.ts:255`) |
| `B08` | address password | only the password is masked, fully; scheme, user name, host, path stay readable | `if (kind === ADDRESS) return this.range(text, start, end)` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-masks.ts:31` | `postgres://user:s3cr3t@db.example.com/app` masks `s3cr3t` | a `sk-` token used as the password is masked completely, not prefix-visible |
| `B09` | address found from inside | a query offset inside the password (or just after the user name's `:`) still returns that address password, so a re-query never loses it | `if (text.startsWith('://', from - 1)) return this.addressPassword(from - 1)` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:305` | `from` = index of the second character of `s3cr3t` | the walk back stops 258 characters before the password, the user-name limit (`credential-scanner.ts:324`) |
| `B10` | overlapping candidates join | a later candidate that starts inside the current range extends the range and keeps the earliest candidate's mask, so no credential is drawn half masked | `else if (candidateEnd > end)` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:154` | `sk_live_eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIx.abcdefgh`: the `eyJ` candidate inside the `sk_live_` run pushes the masked end past the first `.` | same-start ties resolve by literal kind, `KEY_BLOCK` < `ADDRESS` < `PREFIXED` (`credential-formats.ts:32-36`) |
| `B11` | nearest credential only | one call reports one node; the scan stops at the first candidate starting at or after the range end, so the caller must re-query from that end to mask the rest | `if (start >= 0 && (at >= end \|\| end === length)) break` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:140` | `ghp_<36 chars>` then `npm_<36 chars>` — `from = 0` returns only the `ghp_` node | cross: the conversation scheduler owns the re-query loop |
| `B12` | non-interactive text | the masked value is drawn with no reveal control, no `aria-pressed`, no accessible name | `{interactive && (` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:55` | a pending echo of the message | owner prop `interactive` comes from the conversation domain |
| `B13` | reveal control | clicking the eye draws the original characters in place, flips `aria-pressed` to `true`, renames the button to `secret.hide`, and swaps the glyph to the struck eye | `setRevealedRaw(revealed ? undefined : raw)` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:61` | click the eye on a masked `sk-…` run | state holds the revealed value, not a flag (`SecretText.tsx:50`) |
| `B14` | different value re-masks | after a reveal, the same element re-rendered with another credential starts masked again | `const revealed = interactive && revealedRaw === raw` (false arm) | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:51` | reveal the first key, rerender the same position with a second key | the comparison against `raw` is the whole mechanism — a boolean flag would leak the second value |
| `B15` | renderer waits for the slot | the `secret` matcher registers immediately, but the renderer contribution installs only once the host declares `conversation.user.text.node`; without that declaration nothing is drawn masked | `ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-secret-mask/src/client/index.ts:30` | client composition without `dsh-client-ui-conversation` on the page | cross: `dsh-client-ui-conversation` owns the declaration |

Excluded, because they add no caller-visible decision: the `GOOGLE` shape (`credential-scanner.ts:348` — a fixed 35-character mask after `AIza`) is folded into `B02`'s mask form, as is the `RUN` shape (`credential-scanner.ts:347`); every memo hit (`credential-scanner.ts:202`, `:214`, `:223`, `:251`) returns what its miss would; `src/index.ts:9` has no predicate at all.

## Selection paths

```mermaid
flowchart TD
  E1(["match(text, from)<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:110"])
  P1{"if (start &lt; 0) return undefined<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:164"}
  PD{"const literalKind = this.literalKind[literal] as number<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:141"}
  P3{"if (text.startsWith('://', from - 1)) return this.addressPassword(from - 1)<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:305"}
  P4{"if (end &lt; 0) continue<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:258"}
  P6{"end - start &gt;= min &amp;&amp; digit &lt; end ? end : -1<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:341"}
  P7{"length &lt;= (this.literalMax[literal] as number) &amp;&amp; !this.isWordAt(end) ? end : -1<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:349"}
  P8{"if (length &gt; (this.literalMax[literal] as number) &#124;&#124; !text.startsWith('.eyJ', end)) return -1<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:351"}
  P9{"else if (candidateEnd &gt; end)<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:154"}
  P10{"if (start &gt;= 0 &amp;&amp; (at &gt;= end &#124;&#124; end === length)) break<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/credential-scanner.ts:140"}
  B01["B01 no credential: text drawn as written"]
  B08["B08 address password masked fully"]
  B09["B09 address found from inside"]
  B06["B06 BEGIN and END lines kept"]
  B07["B07 malformed END ignored, block extent"]
  B02["B02 prefixed key: 8 characters kept"]
  B03["B03 digit-free sk- stays plain"]
  B04["B04 bounded cloud key ID accepted or plain"]
  B05["B05 eyJ triple-run token masked"]
  B10["B10 overlapping candidate extends the range"]
  B11["B11 nearest credential only: caller re-queries"]
  E1 --> P1
  P1 -- "true: nothing left" --> B01
  P1 -- "false: candidate found" --> PD
  PD -- "ADDRESS" --> P3
  P3 -- "true" --> B09
  P3 -- "false: :// at or after from" --> B08
  PD -- "KEY_BLOCK" --> P4
  P4 -- "true: END line rejected" --> B07
  P4 -- "false: first valid END line" --> B06
  PD -- "PREFIXED, sk-" --> P6
  P6 -- "true" --> B02
  P6 -- "false" --> B03
  PD -- "PREFIXED, BOUNDED" --> P7
  P7 -- "true" --> B04
  P7 -- "false" --> B04
  PD -- "PREFIXED, eyJ" --> P8
  P8 -- "false: .eyJ present" --> B05
  E1 --> P9
  P9 -- "true" --> B10
  E1 --> P10
  P10 -- "true" --> B11
```

```mermaid
flowchart TD
  E2(["apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/index.ts:27"])
  P11{"ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/index.ts:30"}
  E3(["SecretText props<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:48"])
  P12{"{interactive &amp;&amp; (<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:55"}
  P13{"const revealed = interactive &amp;&amp; revealedRaw === raw<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:51"}
  P14{"setRevealedRaw(revealed ? undefined : raw)<br/>vendor/dsh-harness/packages/client/ui-secret-mask/src/client/SecretText.tsx:61"}
  B15["B15 renderer waits for the slot declaration"]
  B12["B12 non-interactive: mask only, no control"]
  B14["B14 different value re-masks"]
  B13["B13 eye control reveals this value"]
  E2 --> P11
  P11 -- "parent declares the slot" --> B15
  E3 --> P12
  P12 -- "false" --> B12
  P12 -- "true: interactive" --> P13
  E3 --> P14
  P14 -- "onClick" --> P13
  P13 -- "false: raw differs from the held value" --> B14
  P13 -- "true: held value is this raw" --> B13
```

## Invariants and traps

- **The mask is display-only.** The node payload holds `masked` and nothing else (`secret-rule.ts:16-19`), and the renderer chooses `revealed ? raw : node.data.masked` for drawing only (`SecretText.tsx:54`). A change that rewrites the message text or the copy source breaks the package's contract with the model input.
- **Reveal state is keyed by value, not by a flag.** `revealedRaw === raw` (`SecretText.tsx:51`) is what re-masks a different credential reusing the element; replacing it with `useState<boolean>` silently reveals the next value at that position.
- **The matcher memo belongs to one text.** The scanner clears its memo when the queried text changes (`credential-scanner.ts:111-114`) and keeps the last text until another query; one scanner instance is per rule (`secret-rule.ts:29`), never shared across concurrent texts.
- **Same-start precedence is the literal-kind order.** `KEY_BLOCK = 0`, `ADDRESS = 1`, `PREFIXED = 2` (`credential-formats.ts:32-36`), plus the address deferral at `credential-scanner.ts:129`. Reordering those constants changes which mask an overlapping credential gets.
- **Every format literal must be findable by the alternation.** `literalOverlap` lets the scan resume at a suffix that begins another literal (`format-tables.ts:17-21`, built at `:54`), so a key block whose first dash ends `sk-` is still seen; a new format whose literal can start inside another must keep that resume step.
- **`MASK` is the single source of the mask character.** `MASK` (`credential-masks.ts:8`) feeds both the masked text and the renderer's run pattern `new RegExp(...)` (`SecretText.tsx:13`); a hardcoded `'*'` in either place desynchronises the drawn runs from the copied characters.
- **Registrations must leave with the fiber.** Dictionaries go through `ctx.effect` (`src/client/index.ts:28`) and the renderer through `slots.inject` (`:30`); the matcher registration at `:29` is a bare `register()` whose removal relies on the registry's own disposal — verified by `tests/browser-plugin.client.spec.ts:42-44`, not enforced at this call site.
- **Owner props are the only channel.** The renderer takes `node`, `raw`, `interactive`, `t` (`SecretText.tsx:40`); it holds no `ctx` and subscribes to nothing.

## Verify

```
pnpm run test:gui                                          # the client suites plus the host GUI packages
pnpm vitest run packages/client/ui-secret-mask             # this unit: matcher, regex oracle, renderer, plugin disposal
pnpm --filter @deepseek-ai/dsh-client-ui-secret-mask bundle  # rebuild lib/client.js before probing a live dsh web server
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` holds plain modules with no manifest of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-secret-mask`
<!-- study:end -->
