---
id: SPB-290
title: Lint register — a whole-app finding accepted once hides every new one of that rule
type: bug
status: backlog
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-290 — Lint register — a whole-app finding accepted once hides every new one of that rule

## Context

Found by SPB-288's fresh-context review (2026-11-15). lint-register.mjs accepts a finding when a row matches its rule and element. Some rules report every finding at one element for the whole app: CONV008 at ProjectSecurity (27 findings on Purchasing, one per multi-role module role), MPR003 at <Module>.DomainModel. Accepting today's findings therefore also accepts every future one, so the pre-commit lint can never stop a new one; the register reasons used to claim the rule stays on for new elements. Affects every project with a register (Purchasing, DataConnect, WebCoQuote, ...). Josh asked for a suite ticket on the SPB-288 evidence page: count such findings (or match on the message) so a new one still stops a commit.

## Acceptance criteria

- [ ] A new finding of a rule whose register row covers a single whole-app element (e.g. a 28th CONV008 at ProjectSecurity) is reported as not accepted by `lint-register.mjs`
- [ ] Existing registers keep passing on the findings they accepted, or the release notes say exactly what each project must change
- [ ] The lint-toolkit reference (`reference/lint-register.md`) explains how such findings are accepted
- [ ] The suite's tests cover it, and the change ships as a plugin release

## Notes
