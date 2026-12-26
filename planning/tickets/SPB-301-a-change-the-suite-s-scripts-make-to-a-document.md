---
id: SPB-301
title: "A change the suite's scripts make to a document open in a tab stays unsaved, and Save All can't save it"
type: bug
status: done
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

- [x] It is known on 11.12.6, 11.15.0 and 11.17.0 or later when a change made through the model service leaves an open document unsaved, and what saves it
- [x] After such a change the suite either gets it saved or says which document is unsaved; it never says "nothing to save" (`save-app.ps1 -ForCommit`; naming it in plain `save-app.ps1` is SPB-315).
- [x] A commit after such a change goes through, or stops with a step that really clears it
- [x] Closing Studio Pro after such a change never loses it without saying so

## Notes

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. On 11.12.6, 11.15.0 and 11.17.0: a document open in a tab is asked about at a commit though its change is on disk within a second; the commit's Save and continue clears it. planning/reviews/spb-301-evidence/p4-<v>.txt, p5-<v>.txt
  2. save-app.ps1 -ForCommit saves and names the document, on 11.12.6, 11.15.0 and 11.17.0. planning/reviews/spb-301-evidence/p13-<v>.txt, p11-11.17.0.txt **Not shown:** Plain save-app.ps1 neither clears it nor names the document: exit 2, 'Save All has nothing it can save', and that Studio Pro may still count an open document as unsaved (p11, step 1).
  3. 11.12.6: the commit stopped with UNSAVED and the command; after save-app.ps1 -ForCommit it was committed and pushed. The same over 11.17.0's connection. planning/reviews/spb-301-evidence/p12-11.12.6.txt, p9-11.17.0.txt, p16-11.12.6.txt
  4. close-app.ps1: 'saved on closing, since Studio Pro took it for unsaved: SUB_Number_Double', the change on disk. Even answered Discard it was still there when reopened. planning/reviews/spb-301-evidence/p6-11.15.0.txt, p5-<v>.txt
- What the work showed to be wrong above:
  - Context: 'closing Studio Pro asks whether to save that document; answered No, the change is lost', and 'lose the change when Studio Pro is closed'. Wrong: it is on disk within a second and stays there after Discard (p5 on all three versions).
  - Context: 'The change was live but unsaved', and the title's 'stays unsaved'. It is saved; Studio Pro only goes on counting the open document as unsaved. So a greyed-out Save All does mean everything is on disk.
  - Title: 'Save All can't save it'. On 11.12.6 it could once the document's tab was in front (p4-11.12.6, step B). On 11.15.0 and 11.17.0 the tab didn't come to the front in that probe, so it isn't known there.
  - Context: SPB-294's e1 and e2 'look like the same thing'. That fits e1 (the unsaved question). e2 was 'updating the app has failed', and nothing ties it to this.
