---
id: SPB-162
title: Check every finished video automatically
type: story
status: in-progress
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-159]
requested_by: 
---

# SPB-162 — Check every finished video automatically

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

The step 5 check is a 9-frame evenly spaced contact sheet read by eye. It missed: videos opening on the sign-in page with the username typed, blank white first frames, endings on the sign-in page under the last caption (finish signs out while the caption is still painted), 25-40 s frozen tails and spinners, videos twice the length limit, and a caption that contradicts the screen. On TT-852 no contact sheet was made at all. frames.mjs and contact.mjs load the whole video as base64, wait a fixed 500 ms for the duration, never time out a seek, and assume 1440x900.

## Acceptance criteria

- [x] `finish()` cuts the tail at the last step (before sign-out) and runs the checks itself, printing their result and the contact sheet path
- [x] The checks fail a video whose first frame is the sign-in page or blank, and flag any still stretch over about 6 s, a length over the kind's budget, and a missing cut
- [x] The contact sheet takes one still per caption (caption + frame pairs), falling back to even spacing
- [x] frames.mjs and contact.mjs load the file by URL, poll for the duration, time out a stuck seek, read the video's own size and check their arguments

## Notes

Evidence (2026-12-15):
- finish() ends the video at the last step and runs the checks (CHECK FAILED / CHECK / CHECKS OK + CONTACT).
- The first Titan Time take printed `CHECK FAILED: the first frame is blank` (the card hadn't faded in yet; fixed: the video starts once it has) and `CHECK: nothing moves from 25 s to 34 s`. The final take printed CHECKS OK.
- Still threshold is 8 s, not 6 s: a 6 s threshold flagged normal reading holds.
- Blank test: max-min < 24 only. Review finding: a sparse white page counted as blank.
- With cutSignIn: false the video starts at the first page (test "keeping the sign-in").
- Contact sheet: one still per caption.
- frames.mjs/contact.mjs are on inspect.mjs (file URL, duration poll, seek time limit, video size, argument checks).
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
