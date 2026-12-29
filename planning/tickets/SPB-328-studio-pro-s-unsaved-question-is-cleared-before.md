---
id: SPB-328
title: "Studio Pro's unsaved question is cleared before a commit instead of after a timeout"
type: task
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-328 — Studio Pro's unsaved question is cleared before a commit instead of after a timeout

## Context

Found by SPB-300. After a microflow was changed through the model service, a commit over the connection often waits its full 30 s on Studio Pro's unsaved-changes question first. The guard could run `save-app.ps1 -ForCommit` before the commit.

## Acceptance criteria

- [x] A commit right after such a change doesn't time out on 11.15.0 and 11.17.0
- [x] Work a person has open and unsaved is never saved without saying so

## Notes

**Closed 2026-12-28, evidence:**

- #1: live on 11.15.0 and 11.17.0: the old guard timed out at 30 s on both; the new one committed in 9 to 14 s, by `vc.mjs` too. Limits, in the changelog: with every core busy 2 of 6 took over 30 s to answer (both landed and were reported so); and when no changed document is open in a tab, a person's own unsaved document can still hold the commit for 30 s (nothing saved, the document named).
- #2: live on both with a real mouse edit: the suite changed X, a person X_Cancel: refused, naming only X_Cancel, still unsaved. The same document changed by both: saved, and the answer says so. `live-*-round-2.txt` in `planning/reviews/spb-328-evidence/`.
- Two fresh reviews (2 high, then 1 high), fixed; the orchestrator reran the second one's probes: 16 of 16 save cases, 40 of 40 timing cases, 15 of 15 names.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.
