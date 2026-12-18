---
id: SPB-116
title: "Workspace trust's known limits — byte-for-byte rewrite, CLAUDE_CONFIG_DIR, matcher anchoring, rename gap"
type: task
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-116 — Workspace trust's known limits — byte-for-byte rewrite, CLAUDE_CONFIG_DIR, matcher anchoring, rename gap

## Context

Known limits from SPB-105/SPB-108 review rounds (planning/reviews/orchestration-2026-12-10.md, reviewer A round 2): workspace-trust.mjs's rewrite of .claude.json isn't byte-for-byte (a BOM and CRLF line endings are not kept); an interactive window under a different CLAUDE_CONFIG_DIR may not see the trust; hooks.json matchers aren't anchored (N4); there is a microsecond gap before the rename (N6). Documented in the 2.27.0 CHANGELOG, not fixed.

## Acceptance criteria

- [ ] Each of the four limits is either fixed (with a test) or written down as accepted in the plugin README with why
- [ ] The CHANGELOG's known-limits line matches what is left

## Notes
