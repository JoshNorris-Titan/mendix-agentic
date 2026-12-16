---
id: SPB-164
title: Before and after, release reels and deployment-summary catch-up
type: story
status: in-progress
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-160, SPB-163]
requested_by: 
---

# SPB-164 — Before and after, release reels and deployment-summary catch-up

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

Improvements are only claimed in captions ("Before this change the tab listed 1"), never shown. A sprint review wants one video across several tickets; the library makes one file per demo. deployment-summary still says screen-demo records the local run only and tells the agent to draw a tab and hover by hand, both stale.

## Acceptance criteria

- [x] A before/after video can be made from two recordings (side by side or one after the other with labels)
- [x] A reel joins several videos with chapter cards between them into one file, reading deployment-summary's spec when given one
- [x] deployment-summary's screen-demo section points at screen-demo's rules, allows the deployed target, and uses `d.tab()` and `d.hover()`

## Notes

Evidence (2026-12-15):
- reel.mjs before/after side by side: fixture-side.mp4 and the Titan Time before-after-side.mp4. The review found the looped label bar never ended; fixed with vstack shortest=1 (test).
- One after the other with labels: seq.
- Reel with cards from its own spec: fixture-reel.mp4. Card text was unstyled (invalid `font` shorthand); fixed.
- deployment-summary spec read: test "reels".
- deployment-summary §5 rewritten: points at screen-demo's rules, allows target "deployed", uses d.tab()/d.hover(), links the reel; build-page plays .mp4.
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
