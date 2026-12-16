---
id: SPB-155
title: screen-demo makes tutorials and feature demos as well as proof
type: epic
status: in-progress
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

- [ ] Every child ticket is done or cancelled with a reason
- [x] Released as one mendix-agentic plugin version with `release` moved

## Notes

Gate 1 approved 2026-12-15 (planning/reviews/spb-155-gate-1.html), with the recommended answers: Q1 artifacts tutorials/demos folders per project; Q2 install the full ffmpeg once into the suite's Playwright folder; Q3 subtitles only, no voice-over; Q4 pointer in all three kinds; Q5 re-record one Titan Time help video on dev, look only, as a before/after; Q6 check the WebCoQuote caption now, leave the Titan Time help videos to Josh once shipped.

Release (2026-12-15): mendix-agentic 2.33.0, commit c2c6169, tag mendix-agentic--v2.33.0; git ls-remote shows refs/heads/release at c2c6169. SPB-156..164 closed with evidence (approved). Still open: SPB-165 (Josh's Q6 call on the Titan Time help videos) and SPB-166 (two review nits).
