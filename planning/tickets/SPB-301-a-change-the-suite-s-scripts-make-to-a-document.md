---
id: SPB-301
title: "A change the suite's scripts make to a document open in a tab stays unsaved, and Save All can't save it"
type: bug
status: in-progress
priority: P1
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-301 — A change the suite's scripts make to a document open in a tab stays unsaved, and Save All can't save it

## Context

Seen on 11.17.0 on 2026-12-25 (evidence: the `running/red` runs in `planning/reviews/orchestration-2026-12-23b.md`). A microflow was open in a tab and was changed through the suite's model service. The change was live but unsaved, and File > Save All stayed greyed out. So `save-app.ps1` says there is nothing to save, and:

- a commit is refused with "UNSAVED ... save the app, then commit again", and saving can't clear it, so it goes round in a circle (SPB-294's cases e1 and e2 on 11.12.6 look like the same thing);
- closing Studio Pro asks whether to save that document; answered No, the change is lost;
- `lib/error-check.mjs` takes a greyed-out Save All as "everything is on disk".

Starting the app is handled already: that question is answered Save and continue (`run-question.ps1`). If the rest isn't done, a ticket that uses the model service while its document is open can stop at the commit, or lose the change when Studio Pro is closed.

## Acceptance criteria

- [ ] It is known on 11.12.6, 11.15.0 and 11.17.0 or later when a change made through the model service leaves an open document unsaved, and what saves it
- [ ] After such a change the suite either gets it saved or says which document is unsaved; it never says "nothing to save"
- [ ] A commit after such a change goes through, or stops with a step that really clears it
- [ ] Closing Studio Pro after such a change never loses it without saying so

## Notes
