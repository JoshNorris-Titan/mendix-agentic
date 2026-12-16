---
id: SPB-161
title: Keep test data and clutter off camera
type: story
status: in-progress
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

- [x] A project setting `screenDemo.hide` (selectors) is hidden after every page load
- [x] `d.mask({ text|regex: replacement })` replaces text on every load and as the page changes
- [x] Demo and tutorial runs list test-looking names and email addresses seen on screen (warning, with the frame time)
- [x] `setup` and `teardown` hooks run off camera so a retake starts clean
- [x] SKILL.md says how to find or make demo data, never to edit shipped data files to fake state, and that tutorials never send mail, upload or export for real

## Notes

Evidence (2026-12-15):
- `screenDemo.hide` (strings) and `screenDemo.mask` (new textMap kind) are in lib/settings.mjs, settings.test.mjs and the README table.
- Masks apply on load and as the page changes, only to changed nodes with the observer paused. A self-matching mask is refused (review finding: it grew without end and crashed the page).
- ON SCREEN lists test-looking names: the fixture and the first Titan Time takes listed them; the final Titan Time take lists none.
- setup/teardown run off camera (live test "setup runs off camera").
- SKILL.md *Rules* covers demo data, no fake state and no real side effects.
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
