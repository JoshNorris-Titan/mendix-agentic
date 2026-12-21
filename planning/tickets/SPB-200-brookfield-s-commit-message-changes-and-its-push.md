---
id: SPB-200
title: "Brookfield's commit message 'changes' and its push are still unexplained"
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-200 — Brookfield's commit message 'changes' and its push are still unexplained

## Context

From SPB-150 (2026-12-17). On 11.12.6 with a local bare remote, Studio Pro's Commit locally never pushed in five rounds and kept the message exactly; Studio Pro never fills in a message itself. Brookfield's earlier commit (planning/reviews/SPB-091-evidence/brookfield-commit.txt) was pushed with the message 'changes', which this didn't reproduce. A real Team Server remote, or a no-saved-sign-in Team Server, wasn't tried.

## Acceptance criteria

- [x] The next sighting, or a run against a Team Server proof copy, is logged step by step (button pressed, message box contents, HEAD and the server before and after). Josh accepted the step-by-step reconstruction from the 12-11 logs in its place on 2026-12-21 (no new sighting; a Team Server proof copy would be an outward app made only for the test)
- [x] The cause is written into tested-limits.md, or the ticket is closed as not reproduced with that log

## Notes

Evidence (2026-12-21): cause found read-only from the laptop's records (planning/reviews/SPB-200-evidence/investigation-log.txt). A one-off script (bf-commit-local.ps1) found the message box by its id alone, hit 11.12.6's GroupBox with the same id, threw before choosing Commit locally, and left Studio Pro's Commit window open with an empty message; about 3 minutes later someone typed "changes" and pressed Commit and Push (Studio Pro's git log: the push at 15:24:14, libgit2 note; the reflog: "commit: changes", origin "update by push"). Not the suite. Written into tested-limits.md ("Why Brookfield's commit was "changes" and pushed (SPB-200)"). Who typed it is inferred, not confirmed. The suite fix: sp-commit.ps1 and sp-merge.ps1 never leave the Commit window open behind a failed step (commit b81c6fd9, squashed from 0b5dc5ca, 2017b92f, 35ee24c4); three no-context reviews, all findings fixed, and I re-ran the reviewer's probe on the final code. Released in mendix-agentic 2.41.0 (527b2b29). Criterion 1 is met only by this reconstruction, not a new sighting or a Team Server proof run (which would need a Team Server app made for the test): waiting on Josh to accept it. Email, laptop address and Brookfield's Team Server address are masked in the evidence.

2026-12-21: Josh said close it on the log reconstruction (criterion 1 reworded to say so). The fix shipped in mendix-agentic 2.41.0.
