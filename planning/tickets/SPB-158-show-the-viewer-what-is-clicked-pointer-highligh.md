---
id: SPB-158
title: Show the viewer what is clicked — pointer, highlight, hover and zoom
type: story
status: in-progress
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-156]
requested_by: 
---

# SPB-158 — Show the viewer what is clicked — pointer, highlight, hover and zoom

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

The biggest gap found by every lens: the hidden browser draws no pointer, so screens just change and a viewer can't tell what was pressed. The PM and HR tutorials each built their own orange or yellow highlight box, all different. Small changes (TT-852's tab dot, a download icon) are a few pixels in a 1440x900 frame. deployment-summary tells the agent to hover a button, but the library has no hover. Playwright 1.59+ has `page.screencast.showActions` (cursor option from 1.61, the pinned version) and `showOverlay`/`showChapter`.

## Acceptance criteria

- [x] Every `click`, `type`, `pick`, `dbl` and `radio` shows a pointer moving to the target and a click mark; on by default, `pointer: false` turns it off
- [x] `d.highlight(name, text?)` outlines (or spotlights) a widget with an optional callout until cleared; `d.point(name)` moves the pointer without clicking; `d.hover(name)` hovers through the look-only check
- [x] `d.zoom(name, factor)` eases in on a widget and back out
- [x] The helpers are in the reference table and proven in a recording whose contact sheet shows the pointer and a highlight

## Notes

Evidence (2026-12-15): Playwright's showActions pointer was misplaced under the page zoom, so the suite draws its own (`pointTo`: glide + ripple). Every acting helper calls it; `pointer: false` turns it off. `highlight(name, label, { spot })` / `highlight(false)`, `hover`/`point`, `zoom(name, factor)`.
Contact sheets: fixture-zoom-and-end.png (zoom on the New button, pointer on Submit) and new-contact.png (Titan Time dev: pointer on Manager approval, the consultant box, Weekly to process). Zoom bug found on the way: the limit double-counted the page zoom; fixed and re-recorded. Reference table in reference/writing-a-demo.md.
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
