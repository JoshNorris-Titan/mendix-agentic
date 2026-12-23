# ROLE-2 — A first rule's name is saved without stray spaces

**Status:** plan approved; built, reviewed and tested; summary next · **Updated:** 2026-12-22

## What Josh approved

Today, when someone types a first rule's name with a space before or after it, the space is saved too. Two names that look the same can then count as different, and searching misses one of them.

After this change, spaces at the start and end of the name are removed whenever a first rule is saved. Spaces inside the name stay. Nothing looks different on any screen.

Settled: names saved before this change are left as they are until someone saves them again.

**Acceptance criteria** (written here from the approved summary; Josh has not seen them before):

- AC1: A first rule saved with spaces before or after its name is stored without them.
- AC2: Spaces inside the name are kept exactly as typed.
- AC3: This happens on every normal save, for a new first rule and for a changed one.
- AC4: Names already stored are not touched until that first rule is saved again.
- AC5: No screen looks different.

Project Manager page: work/gate-1/ROLE-2.html (old record, approved for round 1 on 2026-12-20)
Design page: none: no screen changes

## Requirements

1. Before a `ZZ_FirstRule` is committed, its `Label` is trimmed at both ends; inner spaces stay.
2. It runs on the entity's own commit, so any future screen or flow that saves with events gets it.
3. An empty `Label` stays empty and does not stop the save. A `Label` of only spaces is saved blank.
4. No migration of stored rows, and no access changes.

## Out of scope

- `ZZ_FirstRuleGroup.Name`, and the similar `ZZ_AccessItem` entities.
- Refusing blank or duplicate names.
- A screen for first rules (there is none today).

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| `BCO_FirstRule_TrimLabel` | MyFirstModule | microflow | new |
| Domain model (`ZZ_FirstRule`: one before-commit event handler) | MyFirstModule | domain model | modified |

Temporary, for the QA proof only, both gone before the commit:

| Document | Module | Kind | Change |
|---|---|---|---|
| `ZZ_ROLE2_Check` | MyFirstModule | microflow | new, then deleted |
| `Home_Web` (one button that runs the check) | MyFirstModule | page | modified, then put back |

## Security changes for Josh's approval

None that ship. The temporary check flow is runnable by `MyFirstModule.User` while QA runs, locally only.

## Approach

Known traps checked: none match. **Hypothesis:** the space is saved because nothing cleans the value on the way to the database. **Evidence (live read):** `ZZ_FirstRule` has `eventHandlers: []` and `validationRules: []`, and `Label` is a plain stored String (200). **Would disprove it:** a flow or Java action that already trims it; a search of the saved model found `ZZ_FirstRule` only in its own domain model. **Confidence:** high.

**Worth knowing:** nothing in the app creates or edits a first rule today: no page, no flow, no access rule. The bug can't be reproduced by hand, and the fix takes effect once something saves first rules.

The fix: `BCO_FirstRule_TrimLabel` takes the first rule, sets `Label` to its trimmed value when it isn't empty (no commit inside), and returns true. The entity calls it before each commit.

## Decision log

- **Decision:** "Name" in the approved summary means `ZZ_FirstRule.Label`.
  **Why:** the entity has only `Label` and `Amount`; `Label` is its only text.
  **Alternatives:** `ZZ_FirstRuleGroup.Name`, which belongs to the group, not the rule.
  **Reversibility:** easy.
- **Decision:** a before-commit event handler.
  **Why:** "whenever a first rule is saved" has to hold for every save, and there is no save flow to put it in.
  **Alternatives:** a save flow that trims, which any other save would bypass. The suite's starter style avoids event handlers, but this project isn't marked as starter style.
  **Reversibility:** easy: remove the handler and the flow.
- **Decision:** prove it with a temporary button and check flow.
  **Why:** no screen saves a first rule and the Unit Testing module isn't installed.
  **Alternatives:** error check and reading the model only, which would not show it running.
  **Reversibility:** both are removed before the commit; the reviewer and the change list confirm it.

## How we'll know it worked

- **Each criterion:** AC1, AC2 — the check flow saves `"  North  Gate  "`, reads it back from the database and shows `[North  Gate]`. AC3 — the same flow then changes the name to one with outer spaces, saves and reads it back; it also saves an empty name without an error. AC4 — by reading the model: nothing runs over stored rows. AC5 — the final change list holds no page.
- **Claude checks:** error check clean on the domain model and each flow, and on `Home_Web` after it is put back.
- **Claude runs:** the app locally, pressing the temporary button once as a user with the User role; the flow deletes its own test rows.
- **Needs Josh:** nothing beyond this approval.
- **Demo:** none: nothing a user sees changes.

## Review

**Tier:** logic — one new microflow and an entity event handler.
**Level:** 2 — small and contained, no security or data migration.
**Plan critique:** not needed

## Segments

None.

## Status

Solution Architect: plan written from a live read of the model; nothing in the app has been changed. Josh approved the plan in chat on 2026-12-22, including the five criteria. Developer: `BCO_FirstRule_TrimLabel` and the before-commit handler on `ZZ_FirstRule` are built, uncommitted. The temporary check flow and button are not built yet; QA makes and removes them. Code Reviewer: level 2 (Josh's pick), no blockers, nothing to fix; deploy list none. QA Tester: AC1 to AC5 met. The check run showed `New [North__Gate] Changed [South__Gate] Old [__Old__Gate__] Old saved again [Old__Gate] Empty [empty]` (`_` = space). Temporary flow and button removed; the final version builds and starts. Unit tests not run: no Unit Testing module. Sign-in is off in this app, so roles weren't tested. `Home_Web` still shows as modified: adding and removing the button regenerated its internal ids (1813 of 1817); everything else in it is identical to the last commit. Next: the Release Manager. Waiting on Josh: nothing yet.
