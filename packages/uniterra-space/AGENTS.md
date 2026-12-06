# uniterra-space — the one banner that mentions disk use

<!-- study:begin -->
## Scope

A bundled profile bundle with two halves and one job: tell a person, once, that the product occupies a lot of
disk and that some of it can be reclaimed. The host half answers a question — should this launch say
anything at all — and the browser half renders that one sentence into the window with two buttons.

The bundle exists because the answer was already computed in the CLI and nothing in the desktop application
could reach it. `bin/lib/banner.mjs` decides from the records `bin/lib/footprint.mjs` writes, and the desktop
`About` panel and this banner are two surfaces over the same figures. The host half calls the **same four
functions the CLI calls**, so a window and a terminal cannot disagree about the same machine.

It is a bundle rather than application code for the reason every other member of this product is: it can be
enabled, disabled and versioned with the rest, it carries no privileged channel to the core, and its removal
is visible in the profile rather than hidden in a conditional.

## Entry points

| Entry point                | Invocation                                                   | Site                                                                       |
| -------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Host half, bundle identity | `name`, `inject`                                             | `packages/uniterra-space/src/index.js:31`, `:34`                           |
| Host half, mount           | `apply(ctx)`                                                 | `packages/uniterra-space/src/index.js:122`                                 |
| Host half, HTTP            | `GET /uniterra/space/banner`, `POST /uniterra/space/dismiss` | `packages/uniterra-space/src/index.js:37`, `:40`; routes at `:129`, `:135` |
| Browser half, mount        | the client module's `apply`                                  | `packages/uniterra-space/client/client.js:129`                             |
| Browser half, fetch        | `fetch(BANNER_PATH)`, `fetch(DISMISS_PATH)`                  | `packages/uniterra-space/client/client.js:43`, `:59`                       |

## Branches

| id    | branch           | behaviour (observable)                                                    | trigger (quoted)                                   | site                                          | example                                      | notes                                            |
| ----- | ---------------- | ------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| `B01` | quiet            | the window renders nothing and no request reaches the host                | `bannerVerdictOf` returns nothing to show          | `bin/lib/banner.mjs:131`                      | a machine under both thresholds              | the default path                                 |
| `B02` | show             | one banner renders with the total, the reclaimable figure and two buttons | `shownCount < SHOWN_LIMIT` and a threshold crossed | `bin/lib/banner.mjs:131`                      | 12 GB total with 5.2 GB reclaimable          |                                                  |
| `B03` | silent after one | the banner does not render again until the person answers or 30 days pass | `shownCount >= SHOWN_LIMIT`                        | `bin/lib/banner.mjs:47`, `:131`               | a second launch after the first banner       | `SHOWN_LIMIT` is asserted directly by a test     |
| `B04` | dismissed        | the dismissal is remembered and a 2 GB growth re-opens the question       | the person presses "不用了"                        | `bin/lib/banner.mjs:202`                      | dismiss, then reclaim 3 GB less              | the footprint at dismissal is recorded beside it |
| `B05` | host unreachable | the window renders nothing and the terminal keeps working                 | the fetch rejects                                  | `packages/uniterra-space/client/client.js:43` | the gateway stopped between launch and fetch |                                                  |

## Invariants and traps

- **The browser half never computes a number.** It renders what the host answered, and the host answered with
  the same functions `uniterra space` prints from. A second arithmetic in the client would be a second truth.
- **`pending` is not `model`.** The first delivery passed a `Promise` where the component expected a resolved
  model, so `model.show` was always `undefined` and the component returned `null` on every render — a banner
  that could not be drawn while every test stayed green. The fix awaits the answer and re-renders; the test
  loads the real `client.js` through `vm` rather than re-implementing the component (`REVIEW.md:1-20`).
- **Two `show` guards.** The component and `apply` both check the flag, and removing either alone is not
  caught by any test. That is recorded in both places rather than left to be rediscovered.
- **`SHOWN_LIMIT` is the requirement's number, not an implementation's.** A test asserts the constant itself,
  because a test that hard-codes `shownCount: 1` stays green when the constant is changed to a value the
  requirement still permits.
- **The bundle is declared in `manifests/bundled.json`** and the profiles are generated from it. Editing a
  profile by hand is a change the generator will overwrite, and `check-bench-monopoly.mjs` fails a tree whose
  bundled membership disagrees with the manifest.

## Verify

```
node --test packages/uniterra-space/src/index.test.mjs packages/uniterra-space/client/client.test.mjs
pnpm run test:unit
```

The client test is the one that matters: it loads the shipped module, gives it a React stub that actually
holds state, answers the fetch, and asserts that something was drawn — a title, a body and two buttons. A
test that asserts the component _declares_ a banner is not evidence that a banner appears.

## Nested package roots

None. The bundle is one package: `src/` for the host half, `client/` for the browser half.
