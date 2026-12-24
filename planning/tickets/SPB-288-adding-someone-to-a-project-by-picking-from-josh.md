---
id: SPB-288
title: "Adding someone to a project by picking from Josh's other projects"
type: spike
status: in-progress
priority: P3
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-288 — Adding someone to a project by picking from Josh's other projects

## Context

Adding a member takes the person's Mendix number, since only a Mendix Admin can look one up by e-mail. The members of Josh's other projects carry their numbers, so a pick list could spare him the search. Decision for Josh, is reading his other projects' teams for this fine?

## Acceptance criteria

- [x] Josh names a person and gets the matching people with their Mendix number, from projects his token can see
- [x] No other project's name or team is shown, and adding the person still waits for his typed yes

## Notes

- The question was not answered by Josh. In the autonomous session ("go ahead and do all of this") the cautious option was taken; he can have it taken out.
- Evidence: 'find a person' tests in `test/portal-project.test.mjs`; tried read-only on the real account with Josh's own name: one match, 17 projects looked at.
- Two reviews, nothing high, findings fixed. Mendix gives no e-mail address there, so it works by name.
- Released in 3.5.0 (starter 3.1.1).
