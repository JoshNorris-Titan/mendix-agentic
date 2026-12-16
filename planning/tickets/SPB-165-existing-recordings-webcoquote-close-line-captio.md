---
id: SPB-165
title: "Existing recordings — WebCoQuote close-line caption and the Titan Time help videos' real data"
type: bug
status: done
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo, titan-time, webcoquote]
depends_on: [SPB-160, SPB-161]
requested_by: 
---


# SPB-165 — Existing recordings — WebCoQuote close-line caption and the Titan Time help videos' real data

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

Found in recordings already made: (1) WebCoQuote JJ4784-63 salesassociate-close-line-from-quote at about 118 s captions "the Urgency column is still hidden" while the grid shows it — either the caption is false or the fix regressed. (2) Titan Time's 30 help-page tutorials, uploaded to the dev Help page, show real staff emails and names, test data and the sign-in; hr-email-a-group-of-staff really sent a test email to 7 people. This is project work, done with the suite once the screen-demo changes ship.

## Acceptance criteria

- [x] The WebCoQuote caption is checked against the app and the finding recorded (caption wrong, or a bug filed in WebCoQuote)
- [x] Josh decides whether to re-record the Titan Time help videos with the tutorial kind; the decision is recorded here

## Notes

WebCoQuote check (2026-12-15), from the recording's frames (webcoquote-urgency.png on the evidence page):
- At 117 s the column chooser is open with Urgency unticked.
- At 118 s the Urgency column is in the grid, and the caption "the Urgency column is still hidden" stays up until 121 s.
- So the recording's own click on the chooser turned Urgency on. The caption is wrong; the app did what it was told. No WebCoQuote bug filed.
- The test account's saved column settings on that environment may now have Urgency on.

Titan Time: one help video re-recorded on dev with the tutorial kind, look only (hr-find-a-timesheet-not-where-expected): 88.6 s at 1440x900 with the sign-in and test names, down to 48.5 s at 1920x1080 with none, CHECKS OK. The side by side is on the evidence page. Waiting for Josh's decision on the other 29 (Q6).

Decision 2026-12-15 (Josh, SPB-167 Gate 1): don't re-record the other 29. Name and personal-data checks run only on production; dev holds test data, so the names on the dev help videos are not a problem. The one re-recorded video (and the invoice-month one) stay as they are.
