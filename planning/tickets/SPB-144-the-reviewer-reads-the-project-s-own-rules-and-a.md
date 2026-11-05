---
id: SPB-144
title: "The reviewer reads the project's own rules and applies starter rules only to starter-style projects"
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [titan-time]
depends_on: []
requested_by: 
---


# SPB-144 — The reviewer reads the project's own rules and applies starter rules only to starter-style projects

## Context

Found drafting Titan Time's CLAUDE.md cut (SPB-137). agents/model-reviewer.md checks rules/naming.json and the starter's no-default-values and no-validation-rules rules without looking at conventions; hard-codes docs/email-catalog.md (Titan's is docs/reference/EMAIL-CATALOG.md); treats any anonymous rule on a stored entity as a finding (Titan's AssignmentAttachment_AssignmentEntry grant is intended); and exempts a checkout carrying .claude or CLAUDE.md only when the project's rules say so, but gate-5-review never passes workflow.rules to the reviewer. Titan works around it with a project rule that every reviewer brief carries its Model rules and This checkout sections. Until fixed, reviews on Titan Time and WebCoQuote raise starter findings that don't apply.

## Acceptance criteria

- [x] The reviewer applies the starter's naming and house-style rules only when `conventions` is `"starter"`
- [x] `gate-5-review` passes the project's `workflow.rules` files to every reviewer, and a project rule that allows something (a named grant, files carried in the checkout) stops it being a finding
- [x] The email catalog path comes from the project, not a fixed `docs/email-catalog.md`
- [x] Proven on a Titan Time proof copy: a review of a change touching Main's security doesn't flag the intended Anonymous grant

## Notes

Groomed (2026-11-04, after SPB-163): criteria still match suite 1.11.3 (the reviewer still hard-codes `docs/email-catalog.md`, `rules/naming.json` and "any anonymous rule is a finding").

Started (2026-11-04). Gate 1 at `planning/reviews/spb-144-gate-1.html`, waiting on approval.

Gate 1 approved (2026-11-04, `planning/reviews/spb-144-gate-1.html`), recommended answers on all three: (1) the email list location is a project setting, starter apps default to the standard place, unset means no email-list check; (2) set on the practice copy only, and SPB-142 sets it on real Titan Time and drops the hand-pasted reviewer brief; (3) at the proof step Josh closes the open 11.12.2 Studio Pro and the practice copy is opened.

Built and proven (2026-11-04), suite 1.15.0. Evidence in `planning/reviews/spb-144-evidence/`, page `planning/reviews/spb-144-evidence.html`:

- **Starter rules only for starter projects:** the reviewer's naming and house-style rows are one block, and everything starter-only (naming.json beyond the project's own rules, numbered folders, unit-test placement, no defaults or validation rules, ACT_ flows, Core 998 constants, the environment register, Atlas, `shared_`) applies only when the brief says `House style: starter`. `reviewer.test.mjs` checks those rows appear only in that block. On the proof (Titan Time, not starter) the review raised no house-style finding (`proof-review.txt`).
- **Rule files to every reviewer, and allowances win:** `node lib/settings.mjs review` prints the project facts; Gate 5 passes them word for word (levels 1–3, and the level 4–5 workflow's `projectFacts`), and the adjudicator gets them too. The proof's BRIEF shows them passed through; the reviewer read `main/CLAUDE.md` and left the intended grant and the agent files in the checkout alone ("intentional per the project rules").
- **Email list from the project:** new setting `docs.emailCatalog`; a starter project defaults to `docs/email-catalog.md`, none set means no check. The proof copy sets Titan's `main/docs/reference/EMAIL-CATALOG.md`, and the brief names it.
- **Proven on a Titan Time proof copy:** `C:\Users\Josh\Mendix\spb-144-proof\titan-time` (a clone of the real checkout's committed history, no remote; the hand-pasted reviewer brief removed in setup commit `c48d0441`). Over the connection: a planned ProjectManager read rule on `Main.StatusOption`, and an unplanned Anonymous read rule; Josh saved. A fresh `claude -p` with the suite from this repo ran Gate 5 at level 2, risk surface: the intended `AssignmentAttachment_AssignmentEntry` grant was not flagged (kept, among 14), and the unplanned Anonymous rule was a BLOCKER (`proof-review.txt`, `proof-anon-access.txt`).
- **Tests and release:** 257 of 257 suite tests pass (`suite-tests.txt`). Version 1.15.0 and its CHANGELOG entry. A fresh-context review found 7 issues: 5 fixed with tests, 1 refuted with evidence, the test gaps filled (`code-review.txt`). The fixes came after the proof run and only add to the brief (unit tests, settings problems, a missing naming file) and the adjudicator; the reviewer behaviour proven is unchanged. `proof-brief-after-fixes.txt` is the proof copy's brief with them in.
- **Found along the way:** SPB-170 (the design-options check uses the starter's screen rules on every project). SPB-142 now notes what Titan Time sets and drops on its move.

Approved by Josh on the evidence page (2026-11-04): "Approved, close it".
