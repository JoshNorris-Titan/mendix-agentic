---
id: SPB-159
title: Captions that stay out of the way and leave a subtitle file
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

# SPB-159 — Captions that stay out of the way and leave a subtitle file

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

In most help-page and proof videos the caption bar — fixed bottom centre — covers the Save, Cancel, Process or Load-more button it describes. Captions outlive their screen (a WebCoQuote caption claims the Urgency column is hidden while it is visible; another stays up for 40 s over the result). Hand-set waits made long holds over unchanged screens. Curly quotes came out garbled, so the help brief demanded ASCII. Captions are only burned in: no subtitle file, chapters or step article for a help page.

## Acceptance criteria

- [x] The caption moves to the top when the element being acted on (or highlighted) is in the lower part of the screen; `captionPosition` can force top or bottom
- [x] A caption clears when the screen changes (navigation, popup open or close) unless pinned
- [x] `d.say(text)` captions and holds for a time set by word count; `d.step(text)` numbers it ("Step 2")
- [x] Quotes and dashes render correctly (or are normalised)
- [x] `finish()` writes `<name>.vtt` (captions, timed to the cut video) and, when steps or chapters were used, `<name>.chapters.vtt` and a `<name>.md` step list with one still per step

## Notes

Evidence (2026-12-15):
- Caption moves top/bottom: present.mjs captionSide + test; seen in fixture frames ("The footer's button is low on the screen, so the caption moves up").
- Clears on a screen change: the page runtime polls path/title/popup count. The clear time is stamped when it happens (exposeBinding arrival time).
- `say` holds for holdFor(words); `step` adds the "Step n" badge.
- plainText normalises curly quotes and dashes.
- finish() writes .vtt, .chapters.vtt and .md with a still per step: live test "a recorded tutorial", and on Titan Time dev (C:\Users\josh52\Desktop\artifacts\tutorials\titan-time\help-page\hr-find-a-timesheet-not-where-expected.{vtt,chapters.vtt,md}, -steps\01..04.png).
- The last subtitle ends at the end card.
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
