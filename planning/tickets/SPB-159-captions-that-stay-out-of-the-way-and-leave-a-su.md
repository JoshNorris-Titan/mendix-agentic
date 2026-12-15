---
id: SPB-159
title: Captions that stay out of the way and leave a subtitle file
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

# SPB-159 — Captions that stay out of the way and leave a subtitle file

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

In most help-page and proof videos the caption bar — fixed bottom centre — covers the Save, Cancel, Process or Load-more button it describes. Captions outlive their screen (a WebCoQuote caption claims the Urgency column is hidden while it is visible; another stays up for 40 s over the result). Hand-set waits made long holds over unchanged screens. Curly quotes came out garbled, so the help brief demanded ASCII. Captions are only burned in: no subtitle file, chapters or step article for a help page.

## Acceptance criteria

- [ ] The caption moves to the top when the element being acted on (or highlighted) is in the lower part of the screen; `captionPosition` can force top or bottom
- [ ] A caption clears when the screen changes (navigation, popup open or close) unless pinned
- [ ] `d.say(text)` captions and holds for a time set by word count; `d.step(text)` numbers it ("Step 2")
- [ ] Quotes and dashes render correctly (or are normalised)
- [ ] `finish()` writes `<name>.vtt` (captions, timed to the cut video) and, when steps or chapters were used, `<name>.chapters.vtt` and a `<name>.md` step list with one still per step

## Notes

