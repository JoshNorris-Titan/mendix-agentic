---
id: SPB-112
title: "Gate 5 --no-logic reads a mixed tier line such as 'cosmetic / logic' as cosmetic"
type: bug
status: in-review
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-112 — Gate 5 --no-logic reads a mixed tier line such as 'cosmetic / logic' as cosmetic

## Context

Known limit from SPB-106 (released in 2.27.0, CHANGELOG): gate-result.mjs 5 green --no-logic accepts a tier line written 'cosmetic / logic' or 'cosmetic, then logic after the fix' as cosmetic, so a change that turned into logic could pass Gate 5 without a clean unit-test run. Found by re-running review-b probes on 76d4314 (planning/reviews/orchestration-2026-12-10.md, 2026-12-11).

## Acceptance criteria

- [x] A tier line naming any logic or risk tier anywhere in it (including 'cosmetic / logic' and 'cosmetic, then logic after the fix') refuses `--no-logic`
- [x] Tests cover both wordings; the CHANGELOG's known-limit line is removed in the release that fixes it

## Notes
- 2026-12-17 (autonomous session, merged adf1c99, released in 2.35.0): AC1 — unit-gate.mjs refuses `--no-logic` for a cosmetic tier line naming any word that starts logic or risk, NFKC-normalised, in the plan and in decisions-file tier lines (label, re-tier, "tiered to/as", "tier logic"). Evidence: `SPB-112-evidence/old-code-fails.txt` (3 fail on 5e0a786), `new-code-passes.txt`, `review-fix-4-5.txt`, `review2-fix-C-D.txt` (14/14).
- AC2 — tests cover "cosmetic / logic", "cosmetic, then logic after the fix" and variants (`test/unit-gate.test.mjs`, end-to-end through gate-result.mjs); the 2.27.0 known-limit sentence is removed in 2.35.0's CHANGELOG.
- Review: fresh no-context reviewer, three rounds (mixed lines, denials such as "no logic", full-width letters, re-tier forms, honest "pricing tier"/"Risk Score" notes wrongly refused); all fixed. Orchestrator re-ran the reviewer's tier and NFKC probes on the final code.
- Known limits (gate-5-prove SKILL.md and the code comment): look-alike letters from other alphabets, NFKC-mapped letters (ª, small capitals), and a mixed tier that names no logic word.
