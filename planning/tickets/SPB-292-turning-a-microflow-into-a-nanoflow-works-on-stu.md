---
id: SPB-292
title: Turning a microflow into a nanoflow works on Studio Pro 11.17
type: bug
status: done
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-292 — Turning a microflow into a nanoflow works on Studio Pro 11.17

## Context

Found by SPB-256's run on 11.17.0 (2026-12-23). On 11.17 the App Explorer names its rows "Expand X X" ("Expand App 'Throwaway' App 'Throwaway'", "Expand MyFirstModule MyFirstModule [1.0.0]"), and convert-ui.ps1 looks for a row starting "App '" or a bare module name, so it stops with "no App Explorer rows" and converts nothing. private-value.ps1 has read those names since 2.23.0. Never tried on 11.17 before (tested-limits.md). 11.18 is likely to need the same (SPB-258).

## Acceptance criteria

- [x] On 11.17.0, `prove-version.mjs 11.17.0 --parts nanoflows` passes both ways, and its entry in `EXPLAINED` (`prove-version/core.mjs`) is gone.
- [x] The same part still passes on 11.12.2, 11.12.6 and 11.15.0.
- [x] A row that only looks like the module or the document is never converted.
- [x] `tested-limits.md` says what was tried on 11.17. Released.

## Notes

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. prove-version 11.17.0, nanoflows part: 2 pass, 0 fail, there and back; again in the whole run. EXPLAINED in core.mjs has no 11.17.0 entry. planning/reviews/spb-292-evidence/version-runs-final/11.17.0.md
  2. The same part: 2 pass, 0 fail on 11.12.2, 11.12.6 and 11.15.0. planning/reviews/spb-292-evidence/version-runs-final/
  3. On 11.17.0, among 30 like-named flows and folders, only the flow asked for was converted: 'no other flow changed'. Tests for look-alike modules, folders and panes pass (convert-ui-search, 31 of 31). planning/reviews/spb-292-evidence/live-review-11.17.0.txt
  4. tested-limits.md, section 'Turning a microflow into a nanoflow and back on 11.17.0 (SPB-292)'. Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
- What the work showed to be wrong above:
  - Context names 11.17 only. 11.16.0 failed the same way ('no App Explorer rows', spb-259-evidence/11.16.0.md) and is fixed by the same change.
