---
id: SPB-163
title: Sharper video and formats people can play
type: story
status: in-progress
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-162]
requested_by: 
---

# SPB-163 — Sharper video and formats people can play

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

Playwright records about 1 Mb/s VP8 and the cut re-encodes it again at low quality; app text is about 11 px at 1440x900 and unreadable embedded on a help page; 16:10 letterboxes on 16:9 screens. Output is WebM only, which PowerPoint, Teams and many client machines won't play.

## Acceptance criteria

- [x] Size presets: `tutorial` (1280x800 at 125% zoom or similar) and `1080p`; `deviceScaleFactor` passes through
- [x] The final encode is visibly sharper than today's (higher bitrate / better settings), shown on the same recording
- [x] `export.mjs <video> mp4|gif` makes an H.264 MP4 and a GIF with a full ffmpeg when one is found, and prints the one-time install otherwise

## Notes

Evidence (2026-12-15):
- Presets: standard 1440x900, hd 1920x1080 at 125 %, tutorial 1920x1080 at 150 %. Deviation from the criterion: `deviceScaleFactor` does not enlarge Playwright's video (the page sits in a corner), so the larger app is CSS zoom on a 1920x1080 viewport. Recorded in research-notes.
- Sharper: the same recording cut with the old settings (VP8 crf 8, 1 Mb/s) and the new (crf 4, 6 Mb/s): sharpness-old-top-new-bottom.png.
- export.mjs makes an H.264 MP4 and a GIF (fixture.gif) with ffmpeg-static@5, installed once into the suite's Playwright folder; NO-FULL-FFMPEG gives the install line.
- Demos and tutorials get an .mp4 from finish().
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
