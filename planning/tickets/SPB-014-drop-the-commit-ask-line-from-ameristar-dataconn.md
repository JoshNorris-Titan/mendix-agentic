---
id: SPB-014
title: Drop the commit-ask line from Ameristar, DataConnect and Purchasing CLAUDE.md
type: chore
status: done
priority: P1
epic: 
estimate: S
assignee: josh
labels: [rollout]
depends_on: []
requested_by: 
---

# SPB-014 — Drop the commit-ask line from Ameristar, DataConnect and Purchasing CLAUDE.md

## Context

Split from SPB-007. Suite 2.4.0 removed the commit-ask rule, but Ameristar Orion X (CLAUDE.md:14), DataConnect (CLAUDE.md:16-23) and Purchasing (CLAUDE.md:17-24) still tell Claude that Josh commits himself unless he says "commit as you go". Project rules win over the suite, so until reworded those projects keep the old rule, and "commit as you go" now does nothing.

## Acceptance criteria

- [x] The commit-ask wording is removed or reworded in each of the three project CLAUDE.md files, with Josh's go-ahead
- [x] Each project is on mendix-agentic 2.4.0

## Notes

**2026-11-17.** All three are on suite 2.8.1 (installed_plugins.json: Ameristar Orion X, DataConnect, Purchasing all 2.8.1, updated 2026-11-17), so criterion 2 holds. Found at Gate 1: DataConnect and Purchasing also say "Josh saves; never press Ctrl+S", which overrides the suite saving Studio Pro itself (2.9.0, SPB-020); asked on the Gate 1 page (planning/reviews/spb-014-gate-1.html).

**Evidence (2026-11-17).** Gate 1 approved with the recommended answers (also drop DC/Purchasing's "Josh saves" note; one short commit line). Ameristar Orion X: workspace commits ba2ac57 and 784d2aa (not pushed: the push was refused in-session, left to Josh). DataConnect and Purchasing (`CLAUDE.md`, no git): the "Josh saves and commits / commit as you go" bullets are replaced by "Josh runs the app; never press F5. Saving is the suite's job", "a commit only goes through Studio Pro's own Version Control, never the git CLI or the connection", and "Work on `main`, no ticket branch". The hand-off no longer says "live but unsaved"; mxcli reads are "stale until the suite saves". Backups re-run (`backup.ps1` in both `*-agentic-config` folders). `grep "commit as you go|Ctrl+S|Josh saves|unsaved"` over the three projects finds nothing.

Fresh no-context review: 2 high (save wording claims behaviour 2.8.1 doesn't have on 11.12.2; hand-off no longer says unsaved), 2 low (wrapping; "through Studio Pro" could be read as the connection). Lows fixed. On the highs, Josh chose to update both to the latest release: `claude plugin update mendix-agentic@mendix-agentic --scope project` → "updated from 2.8.1 to 2.13.0" in DataConnect and Purchasing; installed_plugins.json shows 2.13.0 for both; `"suite": "2.13.0"` in each `mendix-project.json`; `save-app.ps1` is present in the 2.13.0 cache. Ameristar stays on 2.8.1 (11.15, where writes save themselves).

Close-out (2026-11-17): filed SPB-043 for moving the other three 2.8.1 projects to the latest release. Ameristar workspace commits ba2ac57 and 784d2aa are still local until Josh pushes.
