---
id: SPB-306
title: Studio Pro boxes that still hold a run up
type: bug
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-306 — Studio Pro boxes that still hold a run up

## Context

Seen in the version runs: a Sign In box left open for 26 s before it was declined; a Crash Report box on a second Studio Pro (11.17.1, 11.18.0) that keeps it from closing (only the proof closes it, unsent); "WebView2 process failed" when calls keep running out of time.

## Acceptance criteria

- [x] A Crash Report box is closed unsent by the suite's own close and open scripts, or named with what to do
- [x] A Sign In box during a commit is declined within 10 s
- [x] What to do on "WebView2 process failed" is written down, from a real case

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-306-evidence/` unless another place is named.
  - #1: the open and close scripts close the box unsent. **Shown on stand-ins only**, no real box having turned up; a real one is its own ticket (SPB-331).
  - #2: live on 11.17.0 and 11.18.0, the longest any Sign In box stayed was 1.4 s (`how-long-each-box-stayed.txt`). A real Team Server with no saved sign-in: SPB-320.
  - #3: in `tested-limits.md`, from the real case on 11.16.0, and named in `run.md` and the authoring skill.
