---
id: SPB-127
title: "Re-run module-hang burst rounds with Studio Pro's auto git fetch switched off"
type: spike
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [11.12]
depends_on: []
requested_by: 
---

# SPB-127 — Re-run module-hang burst rounds with Studio Pro's auto git fetch switched off

## Context

From SPB-101 (verdict: the failing background fetch isn't shown to cause the module hang, p about 0.21). A cleaner test switches the fetch off entirely (EnableAutoGitFetch false in Studio Pro's settings) and re-runs repro-module-hang.mjs --modes burst on the throwaway. One Studio Pro at a time on studio-box until its blue screens are fixed.

## Acceptance criteria

- [ ] Burst rounds run with EnableAutoGitFetch off (git log shows no automatic fetches); stall count recorded
- [ ] research-notes and scripts.md updated with the result; the 15 s gap kept or dropped accordingly

## Notes

Cancelled 2026-12-17: Josh dropped the experiment tickets. The question here was not answered.
