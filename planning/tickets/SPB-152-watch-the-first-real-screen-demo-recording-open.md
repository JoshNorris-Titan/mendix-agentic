---
id: SPB-152
title: Watch the first real screen-demo recording open past the sign-in (2.31.0)
type: task
status: ready
priority: P3
epic: 
estimate: S
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---

# SPB-152 — Watch the first real screen-demo recording open past the sign-in (2.31.0)

## Context

From SPB-151 (2026-12-11): 2.31.0 cuts the sign-in off every screen-demo recording. It was proven end to end only against a stand-in sign-in page on localhost, not a real Mendix sign-in (local app or deployed). The first real demo after a project takes 2.31.0 is the proof.

## Acceptance criteria

- [ ] A real screen-demo recording made on 2.31.0 or later (any project, either target) opens on the first signed-in screen with its caption, with no sign-in page and no NOT CUT line; its contact sheet path is in Notes.
- [ ] If it doesn't, a bug ticket is filed with the video path and what the first frames show.

## Notes
