---
id: SPB-085
title: commit.mjs --via studio-pro carries on when a push fails outright
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-085 — commit.mjs --via studio-pro carries on when a push fails outright

## Context

From the 2.24.0 changelog review (2026-12-09): commit.mjs:118-120 parks when the connection push times out or waits on the sign-in box, but a push that returns ok:false with no timeout and no box falls through and the run carries on with an unpushed commit. Pre-existing; park on any failed push.

## Acceptance criteria

- [x] On 11.17, `commit.mjs --via studio-pro` parks ("Never commit again; park") on any push that fails after Studio Pro's commit, including an outright failure with no timeout and no sign-in box
- [x] `pushRefusal` covers all three failure kinds and a fake connection answering a push without success comes back ok:false, in tests
- [x] run.md says what a run does on a failed push
- [x] Diff reviewed by a fresh no-context subagent; shipped in a release with a CHANGELOG line

## Notes

2026-12-10 (autonomous session wave 1):
- Code: 37420f0 (skills/autonomous/scripts/commit.mjs:121-123, test/vc-connection.test.mjs, run.md).
- Tests: 3 pushRefusal tests pass (planning/reviews/spb-058-evidence/spb-058-tests-review-fixes.txt); full suite 645/651 pass 0 fail on the branch.
- Review: no-context review round 2 found commit.mjs correct ("every push that fails now refuses with 'Never commit again; park'").
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
