---
id: SPB-104
title: "Add WebSearch to kickoff's allowed tools for hands-off runs"
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-104 — Add WebSearch to kickoff's allowed tools for hands-off runs

## Context

From SPB-102 (2026-12-10): Josh approved WebSearch in hands-off runs. Add it to kickoff's allowed list, update workspace-trust.test.mjs, release.

## Acceptance criteria

- [x] kickoff's allowed tools include WebSearch, and workspace-trust.test.mjs pins it
- Moved to SPB-114: a hands-off run makes a web search without being refused (not run live)
- [x] Shipped in a suite release, with a CHANGELOG note

## Notes

- Evidence (criterion 1): plugins/mendix-agentic/skills/autonomous/scripts/kickoff.ps1:164 `$allowed = '...,Grep,WebSearch,Workflow(mendix-agentic:model-review)'`; test/workspace-trust.test.mjs:61 pins the list; `planning/reviews/spb-104-evidence/tests.txt` 9/9.
- Evidence (criterion 3): CHANGELOG 2.27.0 "Kickoff allows WebSearch." Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Split (2026-12-11): no live hands-off run was made in this session, so 'a hands-off run makes a web search without being refused' moved to SPB-114, together with SPB-105's live check.
