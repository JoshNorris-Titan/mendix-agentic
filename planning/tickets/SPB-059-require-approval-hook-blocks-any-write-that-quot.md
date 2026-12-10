---
id: SPB-059
title: require-approval hook blocks any write that quotes the approval wording
type: bug
status: in-progress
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

- [ ] A write that quotes the approval wording outside a plan file, without being a full approval line, passes
- [ ] A full approval line (`APPROVAL_LINE`'s whole shape, with the sha256 and browser parts) is still blocked wherever it goes, and any edit to a plan's `## Approvals` section is still blocked as now
- [ ] Tests cover both cases
- [ ] Shipped in a plugin release with a CHANGELOG line; plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes

Split from the SPB-057 report. Reporter's options: match the full line shape, or match only inside plan files. The first keeps a forged line out of anywhere it could be copied from; the second is looser.
