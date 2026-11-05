---
id: SPB-144
title: "The reviewer reads the project's own rules and applies starter rules only to starter-style projects"
type: story
status: in-progress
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

- [ ] The reviewer applies the starter's naming and house-style rules only when `conventions` is `"starter"`
- [ ] `gate-5-review` passes the project's `workflow.rules` files to every reviewer, and a project rule that allows something (a named grant, files carried in the checkout) stops it being a finding
- [ ] The email catalog path comes from the project, not a fixed `docs/email-catalog.md`
- [ ] Proven on a Titan Time proof copy: a review of a change touching Main's security doesn't flag the intended Anonymous grant

## Notes

Groomed (2026-11-04, after SPB-163): criteria still match suite 1.11.3 (the reviewer still hard-codes `docs/email-catalog.md`, `rules/naming.json` and "any anonymous rule is a finding").

Started (2026-11-04). Gate 1 at `planning/reviews/spb-144-gate-1.html`, waiting on approval.

Gate 1 approved (2026-11-04, `planning/reviews/spb-144-gate-1.html`), recommended answers on all three: (1) the email list location is a project setting, starter apps default to the standard place, unset means no email-list check; (2) set on the practice copy only, and SPB-142 sets it on real Titan Time and drops the hand-pasted reviewer brief; (3) at the proof step Josh closes the open 11.12.2 Studio Pro and the practice copy is opened.
