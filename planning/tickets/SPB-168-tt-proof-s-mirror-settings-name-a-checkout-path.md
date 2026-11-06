---
id: SPB-168
title: "tt-proof's mirror settings name a checkout path with its backslashes stripped"
type: bug
status: done
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-168 — tt-proof's mirror settings name a checkout path with its backslashes stripped

## Context

Found in SPB-128 (2026-11-04): C:\Users\Josh\Mendix\tt-proof\ui\mirror.config.json has checkout "C:UsersJoshMendix<TAB>t-proofmain" (backslashes lost, the \t read as a tab), so the proof copy's mirror can't find its checkout and its provenance never matches. Likely written through a shell heredoc that ate the backslashes. Fix the value (forward slashes, as wq-proof uses) and check whether the tool that wrote it can do this again.

## Acceptance criteria

- [x] tt-proof's ui/mirror.config.json names a valid checkout path the mirror reads
- [x] The writer is found and whether a tool can write it again is known

## Notes

Closed 2026-11-06: value fixed to C:/Users/Josh/Mendix/tt-proof/main (tt-proof ui 8e63a99); npm run sync runs against it. The writer was a one-off `node -e` in an archived session that lost a level of backslash escaping; the suite engine no longer reads mirror.config.json (it reads mendix-project.json), so no tool can write it again (planning/reviews/spb-168-evidence/findings.txt). Review: fix correct.
