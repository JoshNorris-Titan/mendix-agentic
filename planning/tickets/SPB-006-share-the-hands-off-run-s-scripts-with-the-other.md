---
id: SPB-006
title: "Share the hands-off run's scripts with the other skills"
type: chore
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-006 — Share the hands-off run's scripts with the other skills

## Context

autonomous/scripts (~4,200 lines) duplicates open-studio-pro, mendix-nanoflows and version-control scripts. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] Duplicated scripts replaced by calls to the shared ones (or moved to lib/)
- [x] Plugin tests pass
- [x] Proof run on the throwaway app recorded in Notes, or listed as pending for Josh
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** lib/mcp-rpc.mjs and lib/mpr-settle.mjs replace 3 + 3 copies (8 files, +77/−80; the real duplication was ~80 lines, not the ~4,200 the Context guessed). Same output and exit codes checked against a closed port and a fake MCP server. Throwaway-app proof split to SPB-013. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
