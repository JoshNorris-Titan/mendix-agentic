---
id: SPB-161
title: Keep test data and clutter off camera
type: story
status: backlog
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-160]
requested_by: 
---

# SPB-161 — Keep test data and clutter off camera

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

Every tutorial showed test data ("Renamed Consultant Two", "E2E TT729 ...", "Seeded rejection for regression testing", "Manual ...") and five showed real staff emails and names. The release banner, Rhea chat bubble and Feedback tab sat over the content. Failed retakes left customers, projects and assignments that appear in later videos; one tutorial really sent an email to 7 people. Nothing in the skill sets up or tears down demo data.

## Acceptance criteria

- [ ] A project setting `screenDemo.hide` (selectors) is hidden after every page load
- [ ] `d.mask({ text|regex: replacement })` replaces text on every load and as the page changes
- [ ] Demo and tutorial runs list test-looking names and email addresses seen on screen (warning, with the frame time)
- [ ] `setup` and `teardown` hooks run off camera so a retake starts clean
- [ ] SKILL.md says how to find or make demo data, never to edit shipped data files to fake state, and that tutorials never send mail, upload or export for real

## Notes

