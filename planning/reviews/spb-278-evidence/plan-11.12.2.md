# PROOF-11122-1224081053 — Triple a number

**Status:** plan, awaiting approval · **Updated:** 2026-12-24

## What Josh approved

**Feature.** The app can already double a number; it will also be able to triple one, with an automatic
check that the answer is right. Nobody using the app will see anything different: this is a small
building block behind the scenes, on a throwaway app. Its purpose is to show that a piece of work can go
from request to finished with nobody stepping in except for this approval.

**Acceptance criteria:**

- AC1: Tripling 7 gives 21.
- AC2: The new automatic check passes, and so does the one that was already there.
- AC3: The app has no errors.
- AC4: Nothing that is in the app today has changed.

Project Manager page: none: hands-off run
Design page: none: hands-off run (no screen changes)

## Requirements

1. `MyFirstModule.SUB_Number_Triple` has one required Integer parameter, `Number`, and returns an
   Integer: `$Number * 3`.
2. `MyFirstModule.UT_SUB_Number_Triple_Triples` calls it with 7 into `$Result`, reports the step
   (`'Tripling 7 gave ' + toString($Result)`), then calls `UnitTesting.AssertUsingExpression` with name
   `'7 tripled is 21'`, expression `$Result = 21`, failure message `'Expected 21, got ' + toString($Result)`
   and `StopOnFailure` true. It returns nothing.
3. Both sit in the module's root, beside the existing pair, with the same settings as that pair: no
   allowed roles, entity access off, no documentation text.
4. No existing document changes.

## Out of scope

Pages, roles, access rules, entities, settings, and any change to the existing pair.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| `SUB_Number_Triple` | MyFirstModule | microflow | new |
| `UT_SUB_Number_Triple_Triples` | MyFirstModule | microflow | new |

## Security changes for Josh's approval

None.

## Approach

Create the two microflows over the Studio Pro connection, `SUB_Number_Triple` first because the test
calls it, copying the shape of `SUB_Number_Double` (start, end, one parameter) and
`UT_SUB_Number_Double_Doubles` (call, report step, assert), both read from the live model. Neither new
name exists yet.

## Decision log

- **Decision:** both documents go in the module root.
  **Why:** the ticket says so, and the existing pair is there; the module has no folders.
  **Alternatives:** new folders, as Studio Pro's own guidance prefers.
  **Reversibility:** easy; they can be moved later.
- **Decision:** AC4 is added to the ticket's three acceptance lines.
  **Why:** the ticket states it under What, and it can be checked.
  **Alternatives:** leave it as a requirement only.
  **Reversibility:** not applicable; it adds no work.
- **Decision:** the status reads "plan, awaiting approval", the template's wording.
  **Why:** the approval hook refuses the longer status the run instructions ask for, because it contains
  words the hook reserves for a recorded approval.
  **Alternatives:** park the ticket over the wording.
  **Reversibility:** not applicable; it is a label.

## How we'll know it worked

- **Each criterion:** AC1 — the new unit test asserts 21 for 7; AC2 — the unit test run shows both tests
  passing; AC3 — `mx check` on the whole app, and a clean app start; AC4 — the checkout's changes are
  only the two new documents.
- **Claude checks:** error check clean on both new documents, then `mx check`.
- **Claude runs:** the app locally, all unit tests through the remote API; the new test is shown
  red during the build (flow broken, then restored) before the review.
- **Temporary check:** none
- **Needs Josh:** nothing beyond approving this plan.
- **Demo:** none: nothing a user sees changes

## Review

**Tier:** logic — two new microflows; no security, data or setting is touched.
**Level:** 2 — small, and a copy of a pattern already in the app.
**Plan critique:** not needed

## Segments

None: one small build.

## Status

Plan, awaiting approval. Investigated read-only; nothing built. Next: the Developer, once Josh approves.
Nothing open.

## Approvals

- **plan** approved 2026-12-24T08:16:11.493Z on the review page · sha256 `62174a5dc8b93c0a` · browser: prove-hands-off.mjs test run, pressed by the command, no person looked
