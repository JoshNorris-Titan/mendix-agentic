---
id: SPB-155
title: screen-demo makes tutorials and feature demos as well as proof
type: epic
status: done
priority: P2
epic: 
estimate: XL
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-155 — screen-demo makes tutorials and feature demos as well as proof

## Context

Josh asked (2026-12-15) to improve the screen-demo skill so it can make end-user tutorials and stakeholder feature demos, not only proof of a ticket's change. Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

The headline finding: the skill is built to prove a change to Josh. Every tutorial and demo problem traces back to that — no visible pointer, test data and clutter on screen, captions covering the buttons they describe, long videos with dead time, stale captions, sign-in filmed, text too small for a help page. The help-page set worked around it with hand-made captions, highlights and helpers that bypassed the library (and its look-only check).

## Acceptance criteria

- [x] Every child ticket is done or cancelled with a reason
- [x] Released as one mendix-agentic plugin version with `release` moved

## Notes

Gate 1 approved 2026-12-15 (planning/reviews/spb-155-gate-1.html), with the recommended answers: Q1 artifacts tutorials/demos folders per project; Q2 install the full ffmpeg once into the suite's Playwright folder; Q3 subtitles only, no voice-over; Q4 pointer in all three kinds; Q5 re-record one Titan Time help video on dev, look only, as a before/after; Q6 check the WebCoQuote caption now, leave the Titan Time help videos to Josh once shipped.

Release (2026-12-15): mendix-agentic 2.33.0, commit c2c6169, tag mendix-agentic--v2.33.0; git ls-remote shows refs/heads/release at c2c6169. SPB-156..164 closed with evidence (approved). Still open: SPB-165 (Josh's Q6 call on the Titan Time help videos) and SPB-166 (two review nits).

Retro (2026-12-15):
- Closed: SPB-156 to SPB-165 done, SPB-166 cancelled (folded into SPB-167). Shipped in 2.33.0. Exercised on real input: the Titan Time dev help videos hr-find-a-timesheet-not-where-expected and hr-which-invoice-month-a-week-belongs-to, recorded look only, CHECKS OK.
- Surprise: a second audit by eight no-context agents found safety gaps that the first round's tests missed: a sign-in left open on error, a look-only guard that only checks clicks, and a trim that can destroy a file. The signal was there earlier: the test app is unlike real Mendix and no test ran the dev guard live. Follow-up is epic SPB-167.
- Josh's rules from the review: name and personal-data checks only on production; nothing may make a video longer.
- Decision records: none (planning/decisions/ does not exist).
- Ready going into SPB-167: yes. SPB-176 is first, and SPB-168 to SPB-175, SPB-177 and SPB-178 follow.
