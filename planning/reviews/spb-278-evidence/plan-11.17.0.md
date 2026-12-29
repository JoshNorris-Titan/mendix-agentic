# PROOF-11170-1224075609 — Triple a number

**Status:** plan, awaiting approval · **Updated:** 2026-12-24

## What Josh approved

**Feature.** The app can already double a number; it will also be able to triple one, with an automatic check that proves the answer is right. Nobody using the app will see anything different: this is a building block behind the scenes, on a test app, and its purpose is to show that a piece of work can go from request to finished with no person involved. Everything the app does today stays as it is.

**Acceptance criteria:**

- AC1: Tripling 7 gives 21.
- AC2: The new automatic check for tripling passes, and the existing one for doubling still passes.
- AC3: The app has no errors.
- AC4: Nothing that is in the app today has changed, including what people see and who can do what.

Project Manager page: none: hands-off run
Design page: none: no screen changes

## Requirements

1. `SUB_Number_Triple` has one required Integer parameter `Number`, returns an Integer, and its end event returns `$Number * 3`.
2. `UT_SUB_Number_Triple_Triples` has no parameters and returns nothing. In order, it calls `SUB_Number_Triple` with 7 into `$Result`, calls `UnitTesting.ReportStep` with `'Tripling 7 gave ' + toString($Result)`, then calls `UnitTesting.AssertUsingExpression` with name `'7 tripled is 21'`, expression `$Result = 21`, failure message `'Expected 21, got ' + toString($Result)` and stop on failure `true`.
3. Both sit at the root of `MyFirstModule` and match the existing pair's settings: no allowed roles, entity access not applied, concurrent execution allowed, no documentation.
4. No existing document changes.

## Out of scope

Pages, roles, access rules, entities, settings, and any change to the existing doubling pair.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| `SUB_Number_Triple` | MyFirstModule | microflow | new |
| `UT_SUB_Number_Triple_Triples` | MyFirstModule | microflow | new |

## Security changes for Josh's approval

None.

## Approach

Create `SUB_Number_Triple` first, then its test, over the Studio Pro connection, both modelled on `SUB_Number_Double` and `UT_SUB_Number_Double_Doubles`. Studio Pro lays the flows out. During the build, show the new test red once by temporarily breaking `SUB_Number_Triple`, then restore it, so the review sees the final files.

Read from the live model on 2026-12-24: the existing pair is at the module root, neither new name is taken, the whole-app error check found no problems, and there are no uncommitted changes.

## Decision log

- **Decision:** put both flows at the module root.
  **Why:** the ticket says so, and the existing pair is there. Studio Pro's own guidance prefers folders.
  **Alternatives:** a new folder, which would split the pair from its neighbours.
  **Reversibility:** easy; they can be moved later.
- **Decision:** add AC4 to the ticket's three criteria.
  **Why:** the ticket states it under "What" but not under "Acceptance", and it can be checked.
  **Alternatives:** leave it as a requirement only.
  **Reversibility:** not applicable; it adds a check, not scope.

Nothing else was open.

## How we'll know it worked

- **Each criterion:**
  - AC1 — the new unit test asserts 21 for 7.
  - AC2 — run all the unit tests; both tests pass.
  - AC3 — the local build and start succeed, and `mx check` reports 0 errors.
  - AC4 — the uncommitted change list holds only the two new flows.
- **Claude checks:** error check clean on both new flows.
- **Claude runs:** the app once for the finished build, plus the restarts for the red showing; all unit tests through the remote API. No screens to look at.
- **Temporary check:** none
- **Needs Josh:** nothing beyond approving this plan
- **Demo:** none: nothing a user sees changes

## Review

**Tier:** logic — two new microflows; no security, data or settings.
**Level:** 2 — one line of arithmetic and a test copied from an existing pattern.
**Plan critique:** not needed

## Segments

None; one small build.

## Status

Phase A done: summary and plan written. Nothing is built. Next: Josh's approval, then the Developer.

## Approvals

- **plan** approved 2026-12-24T07:59:53.830Z on the review page · sha256 `a8927c2c1701a87e` · browser: prove-hands-off.mjs test run, pressed by the command, no person looked
