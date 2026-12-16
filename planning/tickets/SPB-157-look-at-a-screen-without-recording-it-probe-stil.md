---
id: SPB-157
title: Look at a screen without recording it — probe, stills and device sizes
type: story
status: in-progress
priority: P2
epic: SPB-155
estimate: S
assignee: josh
labels: [screen-demo]
depends_on: [SPB-156]
requested_by: 
---

# SPB-157 — Look at a screen without recording it — probe, stills and device sizes

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

TT-852 left nine videos for one change: seven were probes, screenshot runs and a 6-minute loop of 18 failed sign-ins, because `startDemo` always records into the deliverables folder. The help-page TM agent wrote 18 probe scripts for 7 videos. Stills, phone-width checks and reading page state were hand-written Playwright each time, and shrinking a 1440x900 page to phone width left grey filling the frame.

## Acceptance criteria

- [x] A no-video mode (`startDemo({ record: false })` or a `look` entry point) signs in and out the same way and writes no .webm
- [x] A probe helper lists the `mx-name-*` widgets and visible text on the current screen and saves a screenshot
- [x] `d.shot(file, { name | region })` saves a still; `d.device("phone" | "tablet")` opens a correctly sized context instead of shrinking the page
- [x] SKILL.md says a probe is not a demo and uses the no-video mode; only demo videos land in `recordings\<project>\<ticket>\`

## Notes

Evidence (2026-12-15): `startDemo({ record: false })` ends with `LOOKED: no video kept` (live test "helpers on a Mendix-like page", which also checks `probe()`'s widget list, masked text and screenshot). Used for real: three probes of Titan Time dev's HR dashboard before recording (no videos). `role-screens.mjs` now uses record: false. `d.shot(file, { target, region, fullPage })`.
Deviation: the device is a `startDemo({ device: "phone" | "tablet" })` option, not a `d.device()` call; a new context mid-run would lose the sign-in. present.mjs DEVICES 390x844 / 820x1180, isMobile + hasTouch (screen-demo-present.test.mjs "sizes"). SKILL.md step 3 "Probe, don't record".
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
