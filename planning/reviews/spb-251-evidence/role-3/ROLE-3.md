# ROLE-3 — A first rule's amount is never saved as a negative number

**Status:** plan, awaiting approval · **Updated:** 2026-12-22

## What Josh approved

Today a first rule can be saved with an amount below zero, and nothing corrects it. After this change, a negative amount becomes zero at the moment the rule is saved, however the save came about. The goal is that anyone relying on a first rule's amount can trust it is never less than nothing.

The correction is silent: the save still goes through, no message appears, and no screen changes. An amount left blank stays blank. A first rule already stored with a negative amount is not touched until the next time it is saved.

**Acceptance criteria** (unchanged from the approved page):

- AC1: Saving a first rule with a negative amount stores zero instead, and the save goes through.
- AC2: An amount of zero or more is saved exactly as entered.
- AC3: An amount left blank is still blank after saving.
- AC4: A first rule's name is still saved without stray spaces, as it is today.
- AC5: No screen looks or behaves differently, and no new message appears.

Project Manager page: `work/project-manager/ROLE-3.html`
Design page: none: no screen changes

## Requirements

1. A new microflow `BCO_FirstRule_ZeroNegativeAmount` takes one `ZZ_FirstRule`, sets `Amount` to 0 when it is not empty and below 0, otherwise leaves its value as it is, and always returns true.
2. The change inside it does not commit or refresh, and the flow shows no message.
3. `ZZ_FirstRule` runs it before commit, passing the object, through a second event handler.
4. The existing handler and `BCO_FirstRule_TrimLabel` are unchanged.
5. The new flow has a Documentation text saying when it runs and what it does.

## Out of scope

- Correcting negative amounts already stored.
- The other entities that have an Amount (`ZZ_AccessItem`, `ZZ_AccessItem2`).
- Access rules: `ZZ_FirstRule` has none today and gets none.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| BCO_FirstRule_ZeroNegativeAmount | MyFirstModule | microflow | new |
| Domain model (`ZZ_FirstRule`: one event handler added) | MyFirstModule | domain model | modified |

## Security changes for Josh's approval

None.

## Approach

Same pattern as ROLE-2: a small before-commit flow in the module root, with one Change Object:
`if $FirstRule/Amount != empty and $FirstRule/Amount < 0 then 0 else $FirstRule/Amount`.
`Amount` is an Integer with default 0. The flow is created first, then the handler is added
(Before, Commit, pass the object, raise an error on false: the same settings as the existing one).
The two handlers change different attributes, so their order doesn't matter.

## Decision log

- **Decision:** A second flow with its own handler, not a second line in `BCO_FirstRule_TrimLabel`.
  **Why:** That flow's name and documentation say it only trims the label; this leaves ROLE-2's work untouched.
  **Alternatives:** Add the amount to the existing flow (one document fewer, but its name would mislead unless renamed).
  **Reversibility:** Easy: remove the handler, then the flow.
- **Decision:** Check the behaviour by reading the finished flow, not by running a save.
  **Why:** Nothing in the app creates or saves a first rule, and there is no Unit Testing module.
  **Alternatives:** Build a temporary flow that saves test first rules, run it, then remove it before the commit. This gives real proof at the cost of extra model writes.
  **Reversibility:** Easy: the temporary flow can still be added at QA.

## How we'll know it worked

- **Each criterion:**
  - AC1, AC2, AC3: read the finished flow and handler back, and work through -5, -1, 0, 7 and blank by hand. Reported as read, not run.
  - AC4: read back that the existing flow and handler are unchanged. Reported as read, not run.
  - AC5: the change list holds no page, and the new flow shows no message.
- **Claude checks:** error check clean on both documents.
- **Claude runs:** the local build and start, which proves the app still compiles and starts. No unit tests: there is no Unit Testing module.
- **Needs Josh:** nothing, unless he wants the temporary-flow proof above.
- **Demo:** none: nothing a user sees changes

## Review

**Tier:** logic — a new microflow and an event handler on one entity
**Level:** 2 — two small documents, following an existing pattern
**Plan critique:** not needed

## Status

Solution Architect: plan written, waiting on Josh's approval. Nothing built. Next: Developer.
