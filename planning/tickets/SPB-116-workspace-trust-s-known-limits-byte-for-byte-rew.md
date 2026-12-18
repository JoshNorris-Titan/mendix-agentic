---
id: SPB-116
title: "Workspace trust's known limits — byte-for-byte rewrite, CLAUDE_CONFIG_DIR, matcher anchoring, rename gap"
type: task
status: done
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

- [x] Each of the four limits is either fixed (with a test) or written down as accepted in the plugin README with why
- [x] The CHANGELOG's known-limits line matches what is left

## Notes
- 2026-12-18: 2.37.0's notes (Hands-off runs) say 2.27.0's "isn't byte-for-byte (BOM, line endings)" no longer holds and list the three accepted limits that match the README's Workspace trust section; a no-context notes review checked them against the code (accurate). The notes also now say the anchored matchers narrow the outward-wording hook. Shipped at bf656f4; notes corrected on main after the review.
- 2026-12-18 (wave 3): merged as 8e5ac16 (a742e0e + review fixes 182b5bb). Fixed with tests: the rewrite keeps encoding/BOM, line end (CRLF, LF, CR), indentation (incl. none and >10) and exact ending (`test/workspace-trust-write.test.mjs`, 15 layouts byte-exact); every hooks.json tool matcher is `*` or anchored `^(...)$`, checked by behaviour (BashOutput, KillBash, PowerShellX, mcp__x__run_Bash don't reach the shell group; the test fails on `^Bash|PowerShell$`, `SPB-116-evidence/matcher-test-fails-on-weak-anchor.txt`). Accepted in README *Workspace trust: what it keeps, and its accepted limits*: another CLAUDE_CONFIG_DIR, the pre-rename gap, mixed line ends, non-stringify layouts, UTF-16 odd byte, JSON.parse losses. No-context review: AC1 met; probes re-run after fixes (`SPB-116-evidence/probe-trust-round2.txt`).
