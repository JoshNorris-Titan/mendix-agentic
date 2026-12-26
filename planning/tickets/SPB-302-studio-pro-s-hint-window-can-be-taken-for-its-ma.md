---
id: SPB-302
title: "Studio Pro's hint window can be taken for its main window, and a save is then refused"
type: bug
status: done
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

- [x] With a nameless window of Studio Pro's in front, every script that drives it still finds the real main window, and doesn't list it as a dialog
- [x] A test shows it on real windows, and that other programs' windows are looked up as before
- [x] The version runs still pass with it

## Notes

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. main-window.ps1, loaded by uia.ps1 and so by every script that drives Studio Pro's windows, corrects the main window. Test: with a hint in front the real window is found and isn't listed as a dialog. plugins/mendix-agentic/test/main-window.test.mjs
  2. 'a nameless window in front isn't the main window, for Studio Pro; another program keeps .NET's answer' passes, on real windows, also on release code. plugins/mendix-agentic/test/main-window.test.mjs, fixtures/main-window-harness.ps1
  3. With it in: 11.18.0's screen steps 20 pass, 0 fail; whole runs of 11.12.2, 11.12.6 and 11.17.1 0 fail; hands-off passes on all 16. planning/reviews/spb-302-evidence/11.18.0-screen-cf752582.md, planning/reviews/version-runs/11.12.2-final.md, 11.12.6-final.md, 11.17.1.md
- What the work showed to be wrong above:
  - Context: a save or convert is refused, and 'It clears by itself'. It was worse: closing had it too, and a request to close could go to the hint, after which Studio Pro was stopped by force (CHANGELOG.md 3.6.0).
