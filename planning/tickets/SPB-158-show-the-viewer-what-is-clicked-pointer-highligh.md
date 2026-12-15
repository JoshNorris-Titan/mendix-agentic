---
id: SPB-158
title: Show the viewer what is clicked — pointer, highlight, hover and zoom
type: story
status: backlog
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

- [ ] Every `click`, `type`, `pick`, `dbl` and `radio` shows a pointer moving to the target and a click mark; on by default, `pointer: false` turns it off
- [ ] `d.highlight(name, text?)` outlines (or spotlights) a widget with an optional callout until cleared; `d.point(name)` moves the pointer without clicking; `d.hover(name)` hovers through the look-only check
- [ ] `d.zoom(name, factor)` eases in on a widget and back out
- [ ] The helpers are in the reference table and proven in a recording whose contact sheet shows the pointer and a highlight

## Notes

