---
id: SPB-059
title: require-approval hook blocks any write that quotes the approval wording
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, hooks]
depends_on: []
requested_by: 
---

# SPB-059 — require-approval hook blocks any write that quotes the approval wording

## Context

Reported from WebCoQuote on 2026-11-19 (suite 2.20.0). `require-approval.mjs` blocks any tool call whose input matches its `APPROVAL` regex (`/\*\*plan\*\* approved \S+ on the review page/`), wherever it is going. The first draft of a bug report quoted the approval line's wording, and a Write to a scratch file outside `work/plans` was refused with "approval lines are written only by the review page".

If not fixed: writing about the approval flow (bug reports, docs, tickets) trips the hook.

## Acceptance criteria

- [x] A write that quotes the approval wording outside a plan file, without being a full approval line, passes
- [x] A full approval line (`APPROVAL_LINE`'s whole shape, with the sha256 and browser parts) is still blocked wherever it goes, and any edit to a plan's `## Approvals` section is still blocked as now
- [x] Tests cover both cases
- [x] Shipped in a plugin release with a CHANGELOG line; plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

Split from the SPB-057 report. Reporter's options: match the full line shape, or match only inside plan files. The first keeps a forged line out of anywhere it could be copied from; the second is looser.

2026-12-10 (autonomous session wave 1):
- A quote of the wording passes in an Edit/MultiEdit/Write/NotebookEdit of a file outside work/plans; refused in shell and other tools. An approval line's shape up to "· sha256" is refused anywhere; Approvals-section edits are checked by their applied result (hooks/require-approval.mjs).
- Code: b235327, d10b187, d8b7de0. Tests: approval-hook tests 6/6 (test/six-gates.test.mjs), full suite 642/648 pass 0 fail on the branch.
- Evidence: planning/reviews/spb-059-evidence/ (review-fixes/, final-review/ incl. final-forge-run.txt, final-forge-hand.txt, final-normal.txt).
- Reviews: three no-context rounds (round 1 CRITICAL forged approvals via escaped options; round 2: 28 forgeries incl. # comments, typographic quotes, path aliases). The orchestrator re-ran the reviewer's harness on the final code: the remaining forgeries are the documented limits only (git/tar restore, current-ticket swap, approvals.mjs/serve.mjs driven by hand); a write from inside work/plans was checked by hand and blocked.
- Known limits in the hook header; follow-ups filed for signed approvals and for a hand session's shell forging a plan's first approval.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
- Follow-ups: SPB-087 (signed approvals), SPB-088 (hand-session first approval).
