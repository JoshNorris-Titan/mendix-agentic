---
id: SPB-163
title: Sharper video and formats people can play
type: story
status: backlog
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

- [ ] Size presets: `tutorial` (1280x800 at 125% zoom or similar) and `1080p`; `deviceScaleFactor` passes through
- [ ] The final encode is visibly sharper than today's (higher bitrate / better settings), shown on the same recording
- [ ] `export.mjs <video> mp4|gif` makes an H.264 MP4 and a GIF with a full ffmpeg when one is found, and prints the one-time install otherwise

## Notes

