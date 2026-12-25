---
id: SPB-302
title: "Studio Pro's hint window can be taken for its main window, and a save is then refused"
type: bug
status: in-progress
priority: P2
epic: SPB-253
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-302 — Studio Pro's hint window can be taken for its main window, and a save is then refused

## Context

Found on 2026-12-25 on a copy of Talon Scheduler on 11.18.0 (SPB-258; `planning/reviews/spb-258-evidence/real-project/07b-convert-save-commit.txt` and `08-hint-taken-for-the-main-window.png`). When the pointer rests on something with a hint, Windows can report the hint's little nameless window as Studio Pro's main window. The suite then lists the real window as an open dialog, and refuses to save or convert ("Studio Pro has a dialog open"). It clears by itself, so it comes and goes. In a run with no person it can stop a ticket.

## Acceptance criteria

- [ ] With a nameless window of Studio Pro's in front, every script that drives it still finds the real main window, and doesn't list it as a dialog
- [ ] A test shows it on real windows, and that other programs' windows are looked up as before
- [ ] The version runs still pass with it

## Notes
