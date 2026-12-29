---
id: SPB-327
title: A push a server hook refused still reached the bare remote on 11.17.0
type: spike
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-327 — A push a server hook refused still reached the bare remote on 11.17.0

## Context

Seen during SPB-300. A local bare remote's hook refused Studio Pro's push, and the commit was on that remote all the same. What wrote it isn't known. It matters because the suite tells "pushed" from "not pushed" by asking the server.

## Acceptance criteria

- [x] What wrote it is known, or five more tries didn't show it again
- [x] If the suite's answer could be wrong, that is fixed or has its own ticket

## Notes

**Closed 2026-12-28, evidence:**

- #1: known. Studio Pro's own git library wrote it: in pushes watched on 11.17.0 the hook refused git.exe's push, and the remote's log has the library's empty message where git.exe writes "push"; the library alone landed 5 of 5 and ran the hook 0 times. `planning/reviews/spb-327-evidence/`.
- #2: the suite asks the remote, and the commit was there, so its answer was right and nothing needed a fix. A server over the network wasn't tried. Written in `tested-limits.md` and the research notes.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.
